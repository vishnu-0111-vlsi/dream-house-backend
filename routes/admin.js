const express = require("express");
const mongoose = require("mongoose");
const sharp = require("sharp");
const config = require("../config");
const Property = require("../model/Property");
const User = require("../model/User");
const Payment = require("../model/Payment");
const { Message } = require("../model/Chat");
const { Report, Blacklist, AuditLog } = require("../model/Trust");
const { requireAuth, requireRole } = require("../middleware/auth");
const { HttpError, asyncHandler } = require("../middleware/errors");
const { loadProperty } = require("./properties");
const { readEncrypted, deleteEncrypted } = require("../services/security");
const { scanForDuplicateGroups } = require("../services/duplicates");
const { refreshRisk, refreshRiskForOwner } = require("../services/riskScore");
const { refundAllForProperty } = require("../services/escrow");
const { sendMail } = require("../services/mailer");

const router = express.Router();
router.use(requireAuth, requireRole("admin"));

const audit = (req, action, targetType, targetId, meta) =>
    AuditLog.create({ actor: req.user._id, action, targetType, targetId, meta });

async function watermark(buffer) {
    const { width = 800, height = 600 } = await sharp(buffer).metadata();
    const size = Math.max(14, Math.round(width / 30));
    const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
<text x="50%" y="50%" text-anchor="middle" font-size="${size}" font-family="sans-serif" fill="rgba(200,0,0,0.35)"
transform="rotate(-30 ${width / 2} ${height / 2})">${config.brandName} - FOR VERIFICATION ONLY</text></svg>`;
    return sharp(buffer).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
}

router.get(
    "/stats",
    asyncHandler(async (req, res) => {
        const [listings, pending, highRisk, flaggedDuplicates, openReports, heldTokens, blacklisted, flaggedMessages] = await Promise.all([
            Property.countDocuments({ status: { $in: ["active", "reserved"] } }),
            Property.countDocuments({ "verification.status": "pending" }),
            Property.countDocuments({ "risk.level": "high", status: { $in: ["active", "reserved"] } }),
            Property.countDocuments({ "duplicateReview.flagged": true, status: { $in: ["active", "reserved"] } }),
            Report.countDocuments({ status: "open" }),
            Payment.countDocuments({ status: "held" }),
            Blacklist.countDocuments(),
            Message.countDocuments({ "flags.severity": "high" }),
        ]);
        res.json({ listings, pendingVerifications: pending, highRisk, flaggedDuplicates, openReports, heldTokens, blacklisted, flaggedMessages });
    })
);

router.get(
    "/verifications",
    asyncHandler(async (req, res) => {
        const status = req.query.status || "pending";
        const items = await Property.find({ "verification.status": status }).populate("owner").sort({ updatedAt: 1 });
        res.json({
            items: items.map((p) => ({
                id: p._id,
                title: p.title,
                address: `${p.address}, ${p.locality}, ${p.city}`,
                registrationNumber: p.registrationNumber,
                owner: { id: p.owner._id, name: p.owner.name, nameOnId: p.owner.kyc?.nameOnId, kyc: p.owner.kyc?.status },
                verification: p.verification,
                risk: p.risk,
                documents: p.documents.map((d) => ({
                    id: d._id,
                    docType: d.docType,
                    mimeType: d.mimeType,
                    purged: d.purged,
                    ocr: { status: d.ocr?.status, nameMatchScore: d.ocr?.nameMatchScore, addressMatchScore: d.ocr?.addressMatchScore, surveyNumberFound: d.ocr?.surveyNumberFound },
                })),
            })),
        });
    })
);

router.get(
    "/properties/:id/documents/:docId",
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        const doc = property.documents.id(req.params.docId);
        if (!doc) throw new HttpError(404, "Document not found");
        if (doc.purged) throw new HttpError(410, "Document was deleted after verification; only its hash and OCR result are kept");
        let file = await readEncrypted(doc.storedFile);
        let type = doc.mimeType;
        if (type.startsWith("image/")) {
            file = await watermark(file);
            type = "image/png";
        }
        await audit(req, "viewed_document", "Property", property._id, { documentId: doc._id, docType: doc.docType });
        res.setHeader("Content-Type", type);
        res.setHeader("Cache-Control", "no-store");
        res.send(file);
    })
);

router.get(
    "/properties/:id/documents/:docId/ocr",
    asyncHandler(async (req, res) => {
        const property = await Property.findById(req.params.id).select("+documents.ocr.text");
        const doc = property?.documents.id(req.params.docId);
        if (!doc) throw new HttpError(404, "Document not found");
        await audit(req, "viewed_document_text", "Property", property._id, { documentId: doc._id });
        res.json({ ocr: doc.ocr });
    })
);

router.post(
    "/properties/:id/verify",
    asyncHandler(async (req, res) => {
        const { decision, reason } = req.body;
        if (!["verified", "rejected"].includes(decision)) throw new HttpError(400, "decision must be verified or rejected");
        if (decision === "rejected" && !reason) throw new HttpError(400, "A reason is required when rejecting");
        const property = await loadProperty(req.params.id);
        if (!property.documents.length) throw new HttpError(400, "No documents to review");

        property.verification.status = decision;
        property.verification.reviewedBy = req.user._id;
        property.verification.reviewedAt = new Date();
        property.verification.rejectionReason = decision === "rejected" ? reason : undefined;
        if (decision === "verified" && config.purgeDocumentsAfterVerify) {
            for (const d of property.documents) {
                if (d.storedFile) await deleteEncrypted(d.storedFile);
                d.storedFile = undefined;
                d.purged = true;
            }
        }
        await property.save();
        await audit(req, `verification_${decision}`, "Property", property._id, { reason });
        const risk = await refreshRisk(property);

        const owner = await User.findById(property.owner);
        sendMail(owner.email, decision === "verified" ? "Your listing is verified" : "Your documents need attention", owner.name,
            decision === "verified"
                ? [`"${property.title}" now shows the Verified Owner badge. Buyers can pay tokens to you safely through escrow.`]
                : [`We couldn't verify "${property.title}".`, `Reason: ${reason}`, "Please upload clearer or matching documents."]);
        res.json({ verification: property.verification, risk });
    })
);

router.get(
    "/duplicates",
    asyncHandler(async (req, res) => {
        const groups = await scanForDuplicateGroups();
        const flagged = await Property.find({ "duplicateReview.flagged": true, status: { $in: ["active", "reserved"] } })
            .select("title duplicateReview createdAt");
        res.json({ groups, flaggedOnCreate: flagged });
    })
);

router.post(
    "/duplicates/resolve",
    asyncHandler(async (req, res) => {
        const { keepId, removeIds = [] } = req.body;
        if (!mongoose.isValidObjectId(keepId) || !removeIds.length || !removeIds.every(mongoose.isValidObjectId)) {
            throw new HttpError(400, "keepId and a non-empty removeIds list are required");
        }
        if (removeIds.includes(keepId)) throw new HttpError(400, "keepId can't also be removed");
        let refunded = 0;
        for (const id of removeIds) refunded += await refundAllForProperty(id, "Listing removed as a duplicate");
        const result = await Property.updateMany({ _id: { $in: removeIds } }, { status: "removed" });
        await Property.updateOne({ _id: keepId }, { "duplicateReview.flagged": false, "duplicateReview.reasons": [], "duplicateReview.matches": [] });
        await audit(req, "duplicates_removed", "Property", keepId, { removeIds });
        res.json({ removed: result.modifiedCount, refundedTokens: refunded });
    })
);

router.post(
    "/duplicates/:id/clear",
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        property.duplicateReview = { flagged: false, reasons: [], matches: [] };
        await property.save();
        await audit(req, "duplicate_flag_cleared", "Property", property._id);
        res.json({ risk: await refreshRisk(property) });
    })
);

router.get(
    "/reports",
    asyncHandler(async (req, res) => {
        const items = await Report.find({ status: req.query.status || "open" })
            .populate("property", "title status")
            .populate("reporter reportedUser", "name email")
            .sort({ createdAt: 1 });
        res.json({ items });
    })
);

async function blacklistOwner(req, owner) {
    const withBank = await User.findById(owner._id).select("+bankAccount.accountNumber");
    const props = await Property.find({ owner: owner._id });
    const entries = [
        { kind: "phone", value: owner.phone },
        { kind: "email", value: owner.email },
        withBank.bankAccount?.accountNumber && { kind: "bank_account", value: withBank.bankAccount.accountNumber },
        ...props.flatMap((p) => p.photos.flatMap((ph) => [{ kind: "photo_hash", value: ph.sha256 }, { kind: "photo_hash", value: ph.dhash }])),
    ].filter((e) => e && e.value);
    for (const e of entries) {
        await Blacklist.updateOne({ kind: e.kind, value: e.value }, { $setOnInsert: { ...e, reason: "Confirmed fraud", addedBy: req.user._id } }, { upsert: true });
    }
    owner.isBlocked = true;
    await owner.save();
    for (const p of props) {
        await refundAllForProperty(p._id, "Owner blocked for confirmed fraud");
        if (p.status !== "removed") await Property.updateOne({ _id: p._id }, { status: "blocked" });
    }
    return entries.length;
}

router.post(
    "/reports/:id/resolve",
    asyncHandler(async (req, res) => {
        const { decision, blockListing = false, blacklistOwner: banOwner = false } = req.body;
        if (!["confirmed", "dismissed"].includes(decision)) throw new HttpError(400, "decision must be confirmed or dismissed");
        if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, "Report not found");
        const report = await Report.findById(req.params.id);
        if (!report) throw new HttpError(404, "Report not found");
        report.status = decision;
        report.resolvedBy = req.user._id;
        report.resolvedAt = new Date();
        await report.save();

        const outcome = { report };
        if (decision === "confirmed" && blockListing && report.property) {
            outcome.refundedTokens = await refundAllForProperty(report.property, "Listing blocked after a confirmed report");
            await Property.updateOne({ _id: report.property }, { status: "blocked" });
        }
        if (decision === "confirmed" && banOwner && report.reportedUser) {
            const owner = await User.findById(report.reportedUser);
            if (owner) outcome.blacklistEntries = await blacklistOwner(req, owner);
        }
        if (report.property) await refreshRisk(report.property);
        await audit(req, `report_${decision}`, "Report", report._id, { blockListing, blacklistOwner: banOwner });
        res.json(outcome);
    })
);

router.get(
    "/blacklist",
    asyncHandler(async (req, res) => res.json({ items: await Blacklist.find().sort({ createdAt: -1 }) }))
);

router.post(
    "/blacklist",
    asyncHandler(async (req, res) => {
        const { kind, value, reason } = req.body;
        if (!kind || !value) throw new HttpError(400, "kind and value are required");
        const entry = await Blacklist.findOneAndUpdate(
            { kind, value: String(value).trim() },
            { $setOnInsert: { kind, value: String(value).trim(), reason, addedBy: req.user._id } },
            { upsert: true, new: true, runValidators: true }
        );
        if (kind === "phone") {
            const owner = await User.findOne({ phone: entry.value });
            if (owner) await refreshRiskForOwner(owner._id);
        }
        await audit(req, "blacklist_added", "Blacklist", entry._id, { kind });
        res.status(201).json({ entry });
    })
);

router.get(
    "/flagged-messages",
    asyncHandler(async (req, res) => {
        const items = await Message.find({ "flags.0": { $exists: true } })
            .sort({ createdAt: -1 })
            .limit(100)
            .populate("sender", "name email role redFlagCount");
        res.json({ items });
    })
);

router.get(
    "/audit-logs",
    asyncHandler(async (req, res) => {
        res.json({ items: await AuditLog.find().sort({ createdAt: -1 }).limit(200).populate("actor", "name email") });
    })
);

module.exports = router;

const Property = require("../model/Property");
const User = require("../model/User");
const { Report, Blacklist } = require("../model/Trust");
const { fairPriceCheck } = require("./fairPrice");
const { buildPlotReport } = require("./plotCheck");

const DAY_MS = 24 * 3600 * 1000;

// Each signal adds points; verified ownership subtracts. 0-29 low, 30-59 medium, 60+ high.
async function computeRisk(property) {
    const owner = await User.findById(property.owner);
    const signals = [];
    const add = (points, reason) => signals.push({ points, reason });

    const fair = await fairPriceCheck(property);
    if (fair.label === "below_market") add(fair.ratio < 0.6 ? 30 : 15, `Price is ${Math.round((1 - fair.ratio) * 100)}% below similar listings`);

    if (property.duplicateReview?.flagged) add(25, `Possible duplicate: ${property.duplicateReview.reasons.join("; ")}`);

    const status = property.verification?.status;
    if (status === "rejected") add(40, "Ownership documents were rejected");
    else if (status === "verified") add(-20, "Ownership verified by admin");
    else if (!property.documents?.length) add(15, "No ownership documents uploaded");
    else add(5, "Ownership documents not yet reviewed");

    const docScores = (property.documents || []).map((d) => d.ocr?.nameMatchScore).filter((s) => s != null);
    if (docScores.length && Math.max(...docScores) < 0.6) add(20, "Owner name on documents doesn't match the account");

    if (owner) {
        if (Date.now() - owner.createdAt.getTime() < 7 * DAY_MS) add(10, "Owner account is less than a week old");
        if (owner.kyc?.status !== "verified") add(10, "Owner identity (KYC) not verified");
        if (!owner.bankAccount?.verified) add(5, "Owner bank account not verified");
        if (owner.redFlagCount > 0) add(Math.min(30, owner.redFlagCount * 10), `Owner's chat messages matched ${owner.redFlagCount} scam pattern(s)`);
        const banned = await Blacklist.findOne({ kind: "phone", value: owner.phone });
        if (banned) add(50, "Owner's phone number is on the scam blacklist");
    }

    const openReports = await Report.countDocuments({ property: property._id, status: { $in: ["open", "confirmed"] } });
    if (openReports) add(Math.min(30, openReports * 10), `${openReports} user report(s) against this listing`);

    if (property.category === "plot" && owner) {
        const report = await buildPlotReport(property, owner);
        const high = report.flags.filter((f) => f.severity === "high");
        if (high.length) add(Math.min(60, high.length * 25), `Plot checks failed: ${high.map((f) => f.message).join("; ")}`);
    }

    const score = Math.max(0, Math.min(100, signals.reduce((s, x) => s + x.points, 0)));
    const level = score >= 60 ? "high" : score >= 30 ? "medium" : "low";
    return {
        score,
        level,
        trustScore: 100 - score,
        reasons: signals.filter((s) => s.points > 0).map((s) => s.reason),
        positives: signals.filter((s) => s.points < 0).map((s) => s.reason),
        fairPrice: fair,
    };
}

async function refreshRisk(propertyOrId) {
    const property = propertyOrId instanceof Property ? propertyOrId : await Property.findById(propertyOrId);
    if (!property) return null;
    const risk = await computeRisk(property);
    property.risk = { score: risk.score, level: risk.level, reasons: risk.reasons, updatedAt: new Date() };
    await property.save();
    return risk;
}

async function refreshRiskForOwner(ownerId) {
    const props = await Property.find({ owner: ownerId, status: { $in: ["active", "reserved"] } });
    for (const p of props) await refreshRisk(p);
}

module.exports = { computeRisk, refreshRisk, refreshRiskForOwner };

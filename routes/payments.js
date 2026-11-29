const express = require("express");
const mongoose = require("mongoose");
const Payment = require("../model/Payment");
const Visit = require("../model/Visit");
const User = require("../model/User");
const Property = require("../model/Property");
const { requireAuth } = require("../middleware/auth");
const { HttpError, asyncHandler } = require("../middleware/errors");
const { loadProperty } = require("./properties");
const { nameMatchScore } = require("../services/textMatch");
const { refreshRisk } = require("../services/riskScore");
const { simulatedRef, refundPayment } = require("../services/escrow");
const { buildAgreementPdf } = require("../services/agreementPdf");
const { sendMail } = require("../services/mailer");
const { emitTo } = require("../services/realtime");

const router = express.Router();
const SIGNATURE_MATCH = 0.8;

async function loadPayment(id, user) {
    if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Payment not found");
    const payment = await Payment.findById(id);
    if (!payment) throw new HttpError(404, "Payment not found");
    const role = String(payment.buyer) === String(user._id) ? "buyer" : String(payment.owner) === String(user._id) ? "owner" : null;
    if (!role && user.role !== "admin") throw new HttpError(403, "Not your payment");
    return { payment, role };
}

// "No visit, no pay": a token can only be paid after a verified in-person visit, only to the
// owner's verified bank account, and only on a verified, non-high-risk listing. The money is held
// (simulated escrow) until both parties sign the agreement.
router.post(
    "/token",
    requireAuth,
    asyncHandler(async (req, res) => {
        const amount = Number(req.body.amount);
        if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, "amount must be a positive number");
        const property = await loadProperty(req.body.propertyId);
        if (property.status === "reserved") throw new HttpError(409, "Already reserved: another token is held on this property");
        if (property.status !== "active") throw new HttpError(409, `Property is ${property.status}`);

        const visit = await Visit.findOne({ property: property._id, buyer: req.user._id, status: "completed" }).sort({ completedAt: -1 });
        if (!visit) {
            throw new HttpError(403, "No visit, no pay: complete a verified visit to this property before paying a token");
        }
        if (property.verification?.status !== "verified") {
            throw new HttpError(409, "Payments are only enabled once the owner's documents are verified");
        }
        const risk = await refreshRisk(property);
        if (risk.level === "high") throw new HttpError(409, "Payment blocked: this listing has a high scam-risk score", { reasons: risk.reasons });

        const owner = await User.findById(property.owner);
        if (!owner.bankAccount?.verified) throw new HttpError(409, "The owner has not verified a bank account yet");
        const payeeScore = nameMatchScore(owner.kyc?.nameOnId || owner.name, owner.bankAccount.holderName);

        // Atomic reservation lock so two buyers can't both hold a token on the same property.
        const locked = await Property.findOneAndUpdate({ _id: property._id, status: "active" }, { status: "reserved" });
        if (!locked) throw new HttpError(409, "Already reserved: another token is held on this property");

        const payment = await Payment.create({
            property: property._id,
            buyer: req.user._id,
            owner: owner._id,
            visit: visit._id,
            amount,
            kind: req.body.kind === "deposit" ? "deposit" : "token",
            payee: { holderName: owner.bankAccount.holderName, accountLast4: owner.bankAccount.accountLast4, nameMatchScore: payeeScore },
            simulatedRef: simulatedRef(),
            history: [{ status: "held", note: "Token received into platform escrow (simulated)" }],
        });
        for (const [user, line] of [
            [req.user, `Your token of INR ${amount} for "${property.title}" is held safely in escrow. It is released to the owner only after you both sign.`],
            [owner, `${req.user.name} paid a token of INR ${amount} for "${property.title}". It will be released to your verified account after you both sign the agreement.`],
        ]) {
            sendMail(user.email, "Token held in escrow", user.name, [line, `Reference: ${payment.simulatedRef}`]);
        }
        emitTo(`user:${owner._id}`, "payment:held", { paymentId: payment._id });
        res.status(201).json({ payment, message: "Token held in escrow (simulated). Both parties must now sign the agreement." });
    })
);

router.get(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
        const items = await Payment.find({ $or: [{ buyer: req.user._id }, { owner: req.user._id }] })
            .sort({ createdAt: -1 })
            .populate("property", "title city status");
        res.json({ items });
    })
);

router.get(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { payment } = await loadPayment(req.params.id, req.user);
        res.json({ payment });
    })
);

router.post(
    "/:id/sign",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { payment, role } = await loadPayment(req.params.id, req.user);
        if (!role) throw new HttpError(403, "Only the buyer or owner can sign");
        if (payment.status !== "held") throw new HttpError(409, `Payment is ${payment.status}`);
        const signature = String(req.body.fullName || "").trim();
        if (nameMatchScore(req.user.name, signature) < SIGNATURE_MATCH) {
            throw new HttpError(400, "Type your full name exactly as on your account to sign");
        }
        payment.agreement[`${role}SignedAt`] = new Date();
        payment.agreement[`${role}Signature`] = signature;
        payment.history.push({ status: "held", note: `${role} signed the agreement` });

        if (payment.agreement.buyerSignedAt && payment.agreement.ownerSignedAt) {
            payment.status = "released";
            payment.history.push({ status: "released", note: `Released to ${payment.payee.holderName} (XXXX${payment.payee.accountLast4})` });
            await Property.updateOne({ _id: payment.property }, { status: "closed" });
        }
        await payment.save();
        emitTo(`user:${role === "buyer" ? payment.owner : payment.buyer}`, "payment:signed", { paymentId: payment._id, by: role });
        res.json({ payment });
    })
);

router.post(
    "/:id/cancel",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { payment, role } = await loadPayment(req.params.id, req.user);
        if (!role) throw new HttpError(403, "Only the buyer or owner can cancel");
        if (payment.status !== "held") throw new HttpError(409, `Payment is ${payment.status}`);
        await refundPayment(payment, req.body.reason || `Cancelled by ${role}`);
        res.json({ payment });
    })
);

router.get(
    "/:id/agreement.pdf",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { payment } = await loadPayment(req.params.id, req.user);
        const [property, buyer, owner] = await Promise.all([
            Property.findById(payment.property),
            User.findById(payment.buyer),
            User.findById(payment.owner),
        ]);
        const pdf = await buildAgreementPdf({ payment, property, buyer, owner });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `inline; filename="agreement-${payment.simulatedRef}.pdf"`);
        res.send(pdf);
    })
);

module.exports = router;

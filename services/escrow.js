const crypto = require("crypto");
const Payment = require("../model/Payment");
const Property = require("../model/Property");
const User = require("../model/User");
const { sendMail } = require("./mailer");

const simulatedRef = () => `DH-ESC-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;

async function refundPayment(payment, reason) {
    if (payment.status !== "held") return payment;
    payment.status = "refunded";
    payment.refundReason = reason;
    payment.history.push({ status: "refunded", note: reason });
    await payment.save();
    await Property.updateOne({ _id: payment.property, status: "reserved" }, { status: "active" });
    const buyer = await User.findById(payment.buyer);
    if (buyer) {
        sendMail(buyer.email, "Token refunded", buyer.name, [
            `Your token of INR ${payment.amount} (ref ${payment.simulatedRef}) has been refunded in full.`,
            `Reason: ${reason}`,
        ]);
    }
    return payment;
}

async function refundAllForProperty(propertyId, reason) {
    const held = await Payment.find({ property: propertyId, status: "held" });
    for (const p of held) await refundPayment(p, reason);
    return held.length;
}

module.exports = { simulatedRef, refundPayment, refundAllForProperty };

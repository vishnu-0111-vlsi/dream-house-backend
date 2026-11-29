const mongoose = require("mongoose");

const PaymentSchema = new mongoose.Schema(
    {
        property: { type: mongoose.Schema.Types.ObjectId, ref: "Property", required: true, index: true },
        buyer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        visit: { type: mongoose.Schema.Types.ObjectId, ref: "Visit", required: true },
        amount: { type: Number, required: true, min: 1 },
        kind: { type: String, enum: ["token", "deposit"], default: "token" },
        status: { type: String, enum: ["held", "released", "refunded"], default: "held", index: true },
        payee: {
            holderName: String,
            accountLast4: String,
            nameMatchScore: Number,
        },
        // Simulated escrow: no real money moves; the reference mimics a gateway transaction id.
        simulatedRef: { type: String, required: true },
        agreement: {
            buyerSignedAt: Date,
            ownerSignedAt: Date,
            buyerSignature: String,
            ownerSignature: String,
        },
        refundReason: String,
        history: [
            {
                status: String,
                note: String,
                at: { type: Date, default: Date.now },
                _id: false,
            },
        ],
    },
    { timestamps: true, collection: "payments" }
);

module.exports = mongoose.model("Payment", PaymentSchema);

const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        phone: { type: String, required: true, trim: true },
        passwordHash: { type: String, required: true, select: false },
        role: { type: String, enum: ["buyer", "seller", "admin"], default: "buyer" },
        phoneVerified: { type: Boolean, default: false },
        phoneOtpHash: { type: String, select: false },
        kyc: {
            status: { type: String, enum: ["none", "verified"], default: "none" },
            idType: { type: String },
            idLast4: { type: String },
            nameOnId: { type: String },
            verifiedAt: { type: Date },
        },
        bankAccount: {
            accountNumber: { type: String, select: false },
            accountLast4: { type: String },
            ifsc: { type: String },
            holderName: { type: String },
            verified: { type: Boolean, default: false },
            verifiedAt: { type: Date },
        },
        redFlagCount: { type: Number, default: 0 },
        isBlocked: { type: Boolean, default: false },
    },
    { timestamps: true, collection: "users" }
);

UserSchema.methods.toPublic = function () {
    return {
        id: this._id,
        name: this.name,
        email: this.email,
        phone: this.phone,
        role: this.role,
        phoneVerified: this.phoneVerified,
        kyc: this.kyc,
        bankAccount: {
            accountLast4: this.bankAccount?.accountLast4,
            ifsc: this.bankAccount?.ifsc,
            holderName: this.bankAccount?.holderName,
            verified: Boolean(this.bankAccount?.verified),
        },
        redFlagCount: this.redFlagCount,
        createdAt: this.createdAt,
    };
};

module.exports = mongoose.model("User", UserSchema);

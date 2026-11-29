const mongoose = require("mongoose");

const ReportSchema = new mongoose.Schema(
    {
        reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        property: { type: mongoose.Schema.Types.ObjectId, ref: "Property", index: true },
        reportedUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
        reason: {
            type: String,
            enum: ["fake_listing", "asked_payment_before_visit", "not_owner", "duplicate", "wrong_details", "other"],
            required: true,
        },
        details: String,
        status: { type: String, enum: ["open", "confirmed", "dismissed"], default: "open", index: true },
        resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        resolvedAt: Date,
    },
    { timestamps: true, collection: "reports" }
);

const BlacklistSchema = new mongoose.Schema(
    {
        kind: { type: String, enum: ["phone", "bank_account", "photo_hash", "email"], required: true },
        value: { type: String, required: true },
        reason: String,
        addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    },
    { timestamps: true, collection: "blacklist" }
);
BlacklistSchema.index({ kind: 1, value: 1 }, { unique: true });

const AuditLogSchema = new mongoose.Schema(
    {
        actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        action: { type: String, required: true },
        targetType: String,
        targetId: mongoose.Schema.Types.ObjectId,
        meta: mongoose.Schema.Types.Mixed,
    },
    { timestamps: { createdAt: true, updatedAt: false }, collection: "auditlogs" }
);

module.exports = {
    Report: mongoose.model("Report", ReportSchema),
    Blacklist: mongoose.model("Blacklist", BlacklistSchema),
    AuditLog: mongoose.model("AuditLog", AuditLogSchema),
};

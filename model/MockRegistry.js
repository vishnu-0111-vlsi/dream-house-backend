const mongoose = require("mongoose");

// Stand-ins for government land records and bank account verification APIs, which need
// partner onboarding. The service layer only talks to these through services/registry.js,
// so a real integration can replace them without touching the routes.

const MockLandRecordSchema = new mongoose.Schema(
    {
        state: { type: String, required: true },
        surveyNumber: { type: String, required: true },
        ownerName: { type: String, required: true },
        areaSqft: Number,
        landUse: { type: String, enum: ["residential", "agricultural", "commercial"], default: "residential" },
        encumbrances: [{ holder: String, kind: String, active: Boolean, _id: false }],
        litigationPending: { type: Boolean, default: false },
    },
    { collection: "mock_land_records" }
);
MockLandRecordSchema.index({ state: 1, surveyNumber: 1 }, { unique: true });

const MockLayoutApprovalSchema = new mongoose.Schema(
    {
        authority: { type: String, required: true },
        approvalNumber: { type: String, required: true, unique: true },
        layoutName: String,
        surveyNumbers: [String],
        state: String,
    },
    { collection: "mock_layout_approvals" }
);

const MockBankAccountSchema = new mongoose.Schema(
    {
        accountNumber: { type: String, required: true, unique: true },
        ifsc: { type: String, required: true },
        holderName: { type: String, required: true },
    },
    { collection: "mock_bank_accounts" }
);

module.exports = {
    MockLandRecord: mongoose.model("MockLandRecord", MockLandRecordSchema),
    MockLayoutApproval: mongoose.model("MockLayoutApproval", MockLayoutApprovalSchema),
    MockBankAccount: mongoose.model("MockBankAccount", MockBankAccountSchema),
};

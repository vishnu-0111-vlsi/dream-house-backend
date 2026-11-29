const mongoose = require("mongoose");

const PhotoSchema = new mongoose.Schema(
    {
        file: { type: String, required: true },
        sha256: { type: String, index: true },
        dhash: { type: String },
        capturedLat: { type: Number },
        capturedLng: { type: Number },
    },
    { _id: true }
);

const DocumentSchema = new mongoose.Schema(
    {
        docType: {
            type: String,
            enum: ["sale_deed", "tax_receipt", "electricity_bill", "encumbrance_certificate", "rera_certificate", "other"],
            default: "other",
        },
        storedFile: { type: String },
        mimeType: { type: String },
        originalName: { type: String },
        sha256: { type: String, index: true },
        ocr: {
            status: { type: String, enum: ["pending", "done", "failed", "skipped"], default: "pending" },
            text: { type: String, select: false },
            nameMatchScore: { type: Number },
            addressMatchScore: { type: Number },
            surveyNumberFound: { type: Boolean },
        },
        purged: { type: Boolean, default: false },
        uploadedAt: { type: Date, default: Date.now },
    },
    { _id: true }
);

const TitleLinkSchema = new mongoose.Schema(
    {
        fromName: { type: String, required: true },
        toName: { type: String, required: true },
        deedNumber: { type: String },
        date: { type: Date, required: true },
    },
    { _id: false }
);

const PlotSchema = new mongoose.Schema(
    {
        state: { type: String },
        surveyNumber: { type: String },
        layoutApprovalNumber: { type: String },
        approvingAuthority: { type: String },
        landRecordRef: { type: String },
        ecFrom: { type: Date },
        ecTo: { type: Date },
        declaredAreaSqft: { type: Number },
        boundary: {
            type: { type: String, enum: ["Polygon"] },
            coordinates: { type: [[[Number]]], default: undefined },
        },
        computedAreaSqft: { type: Number },
        boundarySubmittedOnSite: { type: Boolean },
        titleChain: { type: [TitleLinkSchema], default: [] },
        checklist: {
            type: Map,
            of: Boolean,
            default: {},
        },
    },
    { _id: false }
);

const PropertySchema = new mongoose.Schema(
    {
        owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        listingType: { type: String, enum: ["rent", "sale"], required: true },
        category: { type: String, enum: ["flat", "house", "villa", "plot", "pg"], required: true },
        tier: { type: String, enum: ["standard", "signature"], default: "standard" },
        title: { type: String, required: true, trim: true },
        description: { type: String, trim: true },
        address: { type: String, required: true, trim: true },
        city: { type: String, required: true, trim: true },
        locality: { type: String, required: true, trim: true },
        geo: {
            type: { type: String, enum: ["Point"], default: "Point" },
            coordinates: { type: [Number], required: true },
        },
        price: { type: Number, required: true, min: 0 },
        areaSqft: { type: Number, min: 0 },
        bhk: { type: Number, min: 0 },
        furnishing: { type: String, enum: ["unfurnished", "semi", "full"] },
        amenities: [{ type: String }],
        vastuCompliant: { type: Boolean },
        registrationNumber: { type: String, trim: true },
        normalizedRegistration: { type: String, index: true },
        fingerprint: { type: String, index: true },
        photos: { type: [PhotoSchema], default: [] },
        documents: { type: [DocumentSchema], default: [] },
        verification: {
            status: { type: String, enum: ["unsubmitted", "pending", "verified", "rejected"], default: "unsubmitted" },
            nameMatchScore: { type: Number },
            addressMatchScore: { type: Number },
            reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
            reviewedAt: { type: Date },
            rejectionReason: { type: String },
        },
        duplicateReview: {
            flagged: { type: Boolean, default: false },
            reasons: [{ type: String }],
            matches: [{ type: mongoose.Schema.Types.ObjectId, ref: "Property" }],
        },
        plot: { type: PlotSchema },
        status: {
            type: String,
            enum: ["active", "reserved", "closed", "blocked", "removed"],
            default: "active",
            index: true,
        },
        risk: {
            score: { type: Number, default: 0 },
            level: { type: String, enum: ["low", "medium", "high"], default: "low" },
            reasons: [{ type: String }],
            updatedAt: { type: Date },
        },
    },
    { timestamps: true, collection: "properties" }
);

PropertySchema.index({ geo: "2dsphere" });
PropertySchema.index({ listingType: 1, category: 1, city: 1, locality: 1 });

module.exports = mongoose.model("Property", PropertySchema);

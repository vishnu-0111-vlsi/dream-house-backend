const mongoose = require("mongoose");

const CheckInSchema = new mongoose.Schema(
    {
        lat: Number,
        lng: Number,
        distanceMeters: Number,
        at: Date,
    },
    { _id: false }
);

const VisitSchema = new mongoose.Schema(
    {
        property: { type: mongoose.Schema.Types.ObjectId, ref: "Property", required: true, index: true },
        buyer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        scheduledAt: { type: Date, required: true },
        status: {
            type: String,
            enum: ["requested", "confirmed", "completed", "cancelled"],
            default: "requested",
        },
        buyerCheckIn: CheckInSchema,
        ownerCheckIn: CheckInSchema,
        otpHash: { type: String, select: false },
        otpAttempts: { type: Number, default: 0 },
        completedAt: Date,
    },
    { timestamps: true, collection: "visits" }
);

module.exports = mongoose.model("Visit", VisitSchema);

const express = require("express");
const mongoose = require("mongoose");
const config = require("../config");
const Visit = require("../model/Visit");
const User = require("../model/User");
const { requireAuth } = require("../middleware/auth");
const { HttpError, asyncHandler } = require("../middleware/errors");
const { loadProperty } = require("./properties");
const { distanceMeters } = require("../services/geo");
const { generateOtp, hashOtp, otpMatches } = require("../services/security");
const { sendMail } = require("../services/mailer");
const { emitTo } = require("../services/realtime");

const router = express.Router();
const MAX_OTP_ATTEMPTS = 5;

async function loadVisit(id, user) {
    if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Visit not found");
    const visit = await Visit.findById(id).select("+otpHash");
    if (!visit) throw new HttpError(404, "Visit not found");
    const role = String(visit.buyer) === String(user._id) ? "buyer" : String(visit.owner) === String(user._id) ? "owner" : null;
    if (!role) throw new HttpError(403, "Not your visit");
    return { visit, role };
}

const view = (v) => {
    const o = v.toObject();
    delete o.otpHash;
    return o;
};

router.post(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.body.propertyId);
        if (property.status !== "active") throw new HttpError(409, `Property is ${property.status}`);
        if (String(property.owner) === String(req.user._id)) throw new HttpError(400, "You can't book a visit to your own listing");
        const scheduledAt = new Date(req.body.scheduledAt);
        if (Number.isNaN(scheduledAt.getTime())) throw new HttpError(400, "scheduledAt must be a valid date");

        const visit = await Visit.create({ property: property._id, buyer: req.user._id, owner: property.owner, scheduledAt });
        const owner = await User.findById(property.owner);
        sendMail(owner.email, "New visit request", owner.name, [
            `${req.user.name} wants to visit "${property.title}" on ${scheduledAt.toLocaleString("en-IN")}.`,
            "Please confirm the visit in the app. Both of you will check in at the property and confirm with a one-time code.",
        ]);
        emitTo(`user:${owner._id}`, "visit:requested", { visitId: visit._id });
        res.status(201).json({ visit: view(visit) });
    })
);

router.get(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
        const visits = await Visit.find({ $or: [{ buyer: req.user._id }, { owner: req.user._id }] })
            .sort({ scheduledAt: -1 })
            .populate("property", "title address city status");
        res.json({ items: visits.map(view) });
    })
);

router.post(
    "/:id/confirm",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { visit, role } = await loadVisit(req.params.id, req.user);
        if (role !== "owner") throw new HttpError(403, "Only the owner can confirm");
        if (visit.status !== "requested") throw new HttpError(409, `Visit is ${visit.status}`);
        visit.status = "confirmed";
        await visit.save();
        emitTo(`user:${visit.buyer}`, "visit:confirmed", { visitId: visit._id });
        res.json({ visit: view(visit) });
    })
);

router.post(
    "/:id/cancel",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { visit } = await loadVisit(req.params.id, req.user);
        if (visit.status === "completed") throw new HttpError(409, "Visit already completed");
        visit.status = "cancelled";
        await visit.save();
        res.json({ visit: view(visit) });
    })
);

// Both parties must be physically at the property. When the owner checks in they receive a
// one-time code, which the buyer enters after meeting them; that proves the visit happened.
router.post(
    "/:id/check-in",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { visit, role } = await loadVisit(req.params.id, req.user);
        if (visit.status !== "confirmed") throw new HttpError(409, "Visit must be confirmed by the owner first");
        const lat = Number(req.body.lat);
        const lng = Number(req.body.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new HttpError(400, "lat and lng are required");

        const property = await loadProperty(visit.property);
        const [pLng, pLat] = property.geo.coordinates;
        const distance = Math.round(distanceMeters(lat, lng, pLat, pLng));
        if (distance > config.checkInRadiusMeters) {
            throw new HttpError(422, `You are ${distance} m from the property; check in when you are there`, { distanceMeters: distance });
        }
        const checkIn = { lat, lng, distanceMeters: distance, at: new Date() };
        const response = { distanceMeters: distance };
        if (role === "buyer") {
            visit.buyerCheckIn = checkIn;
        } else {
            visit.ownerCheckIn = checkIn;
            const otp = generateOtp();
            visit.otpHash = hashOtp(otp);
            visit.otpAttempts = 0;
            response.visitCode = otp;
            response.instructions = "Show this code to the visitor in person. They enter it to confirm the visit.";
        }
        await visit.save();
        emitTo(`user:${role === "buyer" ? visit.owner : visit.buyer}`, "visit:check-in", { visitId: visit._id, who: role });
        res.json({ visit: view(visit), ...response });
    })
);

router.post(
    "/:id/complete",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { visit, role } = await loadVisit(req.params.id, req.user);
        if (role !== "buyer") throw new HttpError(403, "The visitor enters the code");
        if (visit.status !== "confirmed") throw new HttpError(409, `Visit is ${visit.status}`);
        if (!visit.buyerCheckIn?.at || !visit.ownerCheckIn?.at) throw new HttpError(409, "Both of you must check in at the property first");
        if (visit.otpAttempts >= MAX_OTP_ATTEMPTS) throw new HttpError(429, "Too many wrong codes; ask the owner to check in again");
        if (!otpMatches(req.body.code, visit.otpHash)) {
            visit.otpAttempts += 1;
            await visit.save();
            throw new HttpError(400, "Incorrect visit code");
        }
        visit.status = "completed";
        visit.completedAt = new Date();
        visit.otpHash = undefined;
        await visit.save();
        emitTo(`user:${visit.owner}`, "visit:completed", { visitId: visit._id });
        res.json({ visit: view(visit), message: "Visit verified. You can now pay a token safely through the platform." });
    })
);

module.exports = router;

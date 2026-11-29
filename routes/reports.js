const express = require("express");
const { Report } = require("../model/Trust");
const { requireAuth } = require("../middleware/auth");
const { HttpError, asyncHandler } = require("../middleware/errors");
const { loadProperty } = require("./properties");
const { refreshRisk } = require("../services/riskScore");

const router = express.Router();

router.post(
    "/",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { propertyId, reason, details } = req.body;
        const property = await loadProperty(propertyId);
        if (String(property.owner) === String(req.user._id)) throw new HttpError(400, "You can't report your own listing");
        const existing = await Report.findOne({ reporter: req.user._id, property: property._id, status: "open" });
        if (existing) throw new HttpError(409, "You already have an open report on this listing");
        const report = await Report.create({ reporter: req.user._id, property: property._id, reportedUser: property.owner, reason, details });
        const risk = await refreshRisk(property);
        res.status(201).json({ report, risk: { score: risk.score, level: risk.level } });
    })
);

router.get(
    "/mine",
    requireAuth,
    asyncHandler(async (req, res) => {
        res.json({ items: await Report.find({ reporter: req.user._id }).sort({ createdAt: -1 }) });
    })
);

module.exports = router;

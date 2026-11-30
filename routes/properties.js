const express = require("express");
const mongoose = require("mongoose");
const config = require("../config");
const Property = require("../model/Property");
const User = require("../model/User");
const { requireAuth, requireRole } = require("../middleware/auth");
const { propertyUpload } = require("../middleware/upload");
const { HttpError, asyncHandler } = require("../middleware/errors");
const { normalizeRegistration, addressFingerprint } = require("../services/textMatch");
const { checkForDuplicates } = require("../services/duplicates");
const { hashPhotos, savePhotos, hashDocuments, storeDocuments, summarizeOcr } = require("../services/listing");
const { fairPriceCheck } = require("../services/fairPrice");
const { computeRisk, refreshRisk } = require("../services/riskScore");
const { buildPlotReport } = require("../services/plotCheck");
const { distanceMeters, ringAreaSqft, ringCentroid, validateRing } = require("../services/geo");
const { escapeRegex } = require("../services/registry");

const router = express.Router();

const parseJson = (value, fallback) => {
    if (value == null || value === "") return fallback;
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch (e) {
        return value.split(",").map((s) => s.trim()).filter(Boolean);
    }
};
const toNumber = (v) => (v === undefined || v === null || v === "" ? undefined : Number(v));
const toBool = (v) => (v === undefined || v === "" ? undefined : v === true || v === "true");

async function loadProperty(id) {
    if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Property not found");
    const property = await Property.findById(id);
    if (!property) throw new HttpError(404, "Property not found");
    return property;
}

const assertOwner = (property, user) => {
    if (String(property.owner) !== String(user._id) && user.role !== "admin") throw new HttpError(403, "Not your listing");
};

function badges(property, owner) {
    const list = [];
    if (property.verification?.status === "verified") list.push("verified_owner");
    if (owner?.kyc?.status === "verified") list.push("identity_verified");
    if (owner?.bankAccount?.verified) list.push("bank_verified");
    if (property.tier === "signature") list.push("signature");
    return list;
}

function publicView(property, owner) {
    const p = property.toObject ? property.toObject() : property;
    return {
        id: p._id,
        title: p.title,
        description: p.description,
        listingType: p.listingType,
        category: p.category,
        tier: p.tier,
        address: p.address,
        locality: p.locality,
        city: p.city,
        location: { lat: p.geo.coordinates[1], lng: p.geo.coordinates[0] },
        price: p.price,
        areaSqft: p.areaSqft,
        bhk: p.bhk,
        furnishing: p.furnishing,
        amenities: p.amenities,
        vastuCompliant: p.vastuCompliant,
        photos: p.photos.map((ph) => `/uploads/${ph.file}`),
        documents: p.documents.map((d) => ({ id: d._id, docType: d.docType, uploadedAt: d.uploadedAt, ocrStatus: d.ocr?.status })),
        verificationStatus: p.verification?.status,
        status: p.status,
        risk: p.risk,
        duplicateFlagged: Boolean(p.duplicateReview?.flagged),
        badges: badges(p, owner),
        owner: owner
            ? {
                  id: owner._id,
                  name: owner.name,
                  identityVerified: owner.kyc?.status === "verified",
                  bankVerified: Boolean(owner.bankAccount?.verified),
                  memberSince: owner.createdAt,
              }
            : undefined,
        plot: p.plot
            ? {
                  state: p.plot.state,
                  surveyNumber: p.plot.surveyNumber,
                  layoutApprovalNumber: p.plot.layoutApprovalNumber,
                  approvingAuthority: p.plot.approvingAuthority,
                  declaredAreaSqft: p.plot.declaredAreaSqft,
                  computedAreaSqft: p.plot.computedAreaSqft,
                  boundary: p.plot.boundary?.coordinates ? p.plot.boundary : undefined,
                  boundarySubmittedOnSite: p.plot.boundarySubmittedOnSite,
              }
            : undefined,
        createdAt: p.createdAt,
    };
}

function readPlotFields(body) {
    const plot = parseJson(body.plot, null);
    if (!plot || typeof plot !== "object" || Array.isArray(plot)) return null;
    const allowed = ["state", "surveyNumber", "layoutApprovalNumber", "approvingAuthority", "landRecordRef", "ecFrom", "ecTo", "declaredAreaSqft", "titleChain", "checklist"];
    return Object.fromEntries(Object.entries(plot).filter(([k]) => allowed.includes(k)));
}

router.get(
    "/",
    asyncHandler(async (req, res) => {
        const q = req.query;
        const filter = { status: { $in: ["active", "reserved"] } };
        if (q.listingType) filter.listingType = q.listingType;
        if (q.category) filter.category = q.category;
        if (q.city) filter.city = new RegExp(`^${escapeRegex(q.city)}$`, "i");
        if (q.locality) filter.locality = new RegExp(`^${escapeRegex(q.locality)}$`, "i");
        if (q.bhk) filter.bhk = Number(q.bhk);
        if (q.minPrice || q.maxPrice) {
            filter.price = {};
            if (q.minPrice) filter.price.$gte = Number(q.minPrice);
            if (q.maxPrice) filter.price.$lte = Number(q.maxPrice);
        }
        if (q.verifiedOnly === "true") filter["verification.status"] = "verified";
        if (q.hideHighRisk === "true") filter["risk.level"] = { $ne: "high" };
        if (q.vastu === "true") filter.vastuCompliant = true;
        if (q.lat && q.lng) {
            filter.geo = {
                $geoWithin: { $centerSphere: [[Number(q.lng), Number(q.lat)], (Number(q.radiusKm) || 5) / 6378.1] },
            };
        }
        const sort = { price_asc: { price: 1 }, price_desc: { price: -1 }, trust: { "risk.score": 1 } }[q.sort] || { createdAt: -1 };
        const limit = Math.min(Number(q.limit) || 20, 100);
        const page = Math.max(Number(q.page) || 1, 1);
        const [items, total] = await Promise.all([
            Property.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate("owner"),
            Property.countDocuments(filter),
        ]);
        res.json({ total, page, items: items.map((p) => publicView(p, p.owner)) });
    })
);

router.get(
    "/mine",
    requireAuth,
    asyncHandler(async (req, res) => {
        const items = await Property.find({ owner: req.user._id, status: { $ne: "removed" } }).sort({ createdAt: -1 });
        res.json({ items: items.map((p) => ({ ...publicView(p, req.user), verification: p.verification, duplicateReview: p.duplicateReview })) });
    })
);

router.get(
    "/:id",
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        if (property.status === "removed") throw new HttpError(404, "Property not found");
        const owner = await User.findById(property.owner);
        const risk = await computeRisk(property);
        res.json({ property: publicView(property, owner), fairPrice: risk.fairPrice, risk: { ...risk, fairPrice: undefined } });
    })
);

router.get(
    "/:id/fair-price",
    asyncHandler(async (req, res) => res.json(await fairPriceCheck(await loadProperty(req.params.id))))
);

router.get(
    "/:id/risk",
    asyncHandler(async (req, res) => {
        const risk = await refreshRisk(await loadProperty(req.params.id));
        res.json(risk);
    })
);

router.post(
    "/",
    requireAuth,
    requireRole("seller"),
    propertyUpload,
    asyncHandler(async (req, res) => {
        const b = req.body;
        const lat = toNumber(b.lat);
        const lng = toNumber(b.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new HttpError(400, "lat and lng are required");
        const category = b.category;
        const plot = category === "plot" ? readPlotFields(b) || {} : undefined;
        const registration = b.registrationNumber || plot?.surveyNumber;

        const draft = new Property({
            owner: req.user._id,
            listingType: b.listingType,
            category,
            tier: b.tier === "signature" ? "signature" : "standard",
            title: b.title,
            description: b.description,
            address: b.address,
            city: b.city,
            locality: b.locality,
            geo: { type: "Point", coordinates: [lng, lat] },
            price: toNumber(b.price),
            areaSqft: toNumber(b.areaSqft),
            bhk: toNumber(b.bhk),
            furnishing: b.furnishing || undefined,
            amenities: parseJson(b.amenities, []),
            vastuCompliant: toBool(b.vastuCompliant),
            registrationNumber: registration,
            normalizedRegistration: normalizeRegistration(registration),
            plot,
        });
        draft.fingerprint = addressFingerprint(draft);
        await draft.validate();

        const photoFiles = req.files?.photos || [];
        if (!photoFiles.length) throw new HttpError(400, "At least one photo is required");
        const hashedPhotos = await hashPhotos(photoFiles);
        const hashedDocs = hashDocuments(req.files?.documents || []);

        const dup = await checkForDuplicates({
            ownerId: req.user._id,
            fingerprint: draft.fingerprint,
            normalizedRegistration: draft.normalizedRegistration,
            photos: hashedPhotos,
            documentHashes: hashedDocs.map((d) => d.sha256),
        });
        if (dup.strong.length) {
            throw new HttpError(409, "This property looks like a duplicate of an existing listing", { matches: dup.strong });
        }

        draft.photos = await savePhotos(hashedPhotos);
        if (hashedDocs.length) {
            draft.documents = await storeDocuments(hashedDocs, parseJson(b.documentTypes, []), {
                ownerName: req.user.kyc?.nameOnId || req.user.name,
                address: `${draft.address} ${draft.locality} ${draft.city}`,
                registration,
            });
            draft.verification.status = "pending";
            summarizeOcr(draft);
        }
        if (dup.weak.length) {
            draft.duplicateReview = { flagged: true, reasons: [...new Set(dup.weak.map((w) => w.reason))], matches: dup.weak.map((w) => w.propertyId).filter(Boolean) };
        }
        await draft.save();
        const risk = await refreshRisk(draft);
        res.status(201).json({
            property: publicView(draft, req.user),
            verification: draft.verification,
            warnings: [...new Set(dup.weak.map((w) => w.reason))],
            risk,
        });
    })
);

router.post(
    "/:id/documents",
    requireAuth,
    propertyUpload,
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        assertOwner(property, req.user);
        const hashedDocs = hashDocuments(req.files?.documents || []);
        if (!hashedDocs.length) throw new HttpError(400, "Upload at least one file in the 'documents' field");

        const dup = await checkForDuplicates({ ownerId: property.owner, documentHashes: hashedDocs.map((d) => d.sha256), excludeId: property._id });
        if (dup.strong.length) throw new HttpError(409, "Document already used for another listing", { matches: dup.strong });

        const owner = await User.findById(property.owner);
        const docs = await storeDocuments(hashedDocs, parseJson(req.body.documentTypes, []), {
            ownerName: owner.kyc?.nameOnId || owner.name,
            address: `${property.address} ${property.locality} ${property.city}`,
            registration: property.registrationNumber,
        });
        property.documents.push(...docs);
        property.verification.status = "pending";
        property.verification.rejectionReason = undefined;
        summarizeOcr(property);
        await property.save();
        const risk = await refreshRisk(property);
        res.status(201).json({ verification: property.verification, documents: publicView(property).documents, risk });
    })
);

router.put(
    "/:id/plot",
    requireAuth,
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        assertOwner(property, req.user);
        if (property.category !== "plot") throw new HttpError(400, "Only plot listings have plot details");
        const updates = readPlotFields({ plot: req.body });
        if (updates.surveyNumber && updates.surveyNumber !== property.plot?.surveyNumber) {
            const normalized = normalizeRegistration(updates.surveyNumber);
            const dup = await checkForDuplicates({ ownerId: property.owner, normalizedRegistration: normalized, excludeId: property._id });
            if (dup.strong.length) throw new HttpError(409, "Survey number is already listed", { matches: dup.strong });
            property.registrationNumber = updates.surveyNumber;
            property.normalizedRegistration = normalized;
        }
        property.plot = { ...(property.plot?.toObject?.() || {}), ...updates };
        await property.save();
        const risk = await refreshRisk(property);
        res.json({ plot: publicView(property).plot, risk });
    })
);

// The seller draws the boundary on a satellite map; GPS only confirms they're at the plot,
// because phone GPS error (several metres) is too large to measure small plots by walking.
router.post(
    "/:id/plot/boundary",
    requireAuth,
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        assertOwner(property, req.user);
        if (property.category !== "plot") throw new HttpError(400, "Only plot listings have a boundary");
        const ring = req.body.coordinates;
        const error = validateRing(ring);
        if (error) throw new HttpError(400, error);

        const centroid = ringCentroid(ring);
        const here = req.body.currentLocation;
        const distance = here ? distanceMeters(here.lat, here.lng, centroid.lat, centroid.lng) : null;
        property.plot = property.plot || {};
        property.plot.boundary = { type: "Polygon", coordinates: [ring] };
        property.plot.computedAreaSqft = ringAreaSqft(ring);
        property.plot.boundarySubmittedOnSite = distance != null && distance <= config.checkInRadiusMeters;
        await property.save();
        const risk = await refreshRisk(property);
        res.json({
            computedAreaSqft: property.plot.computedAreaSqft,
            declaredAreaSqft: property.plot.declaredAreaSqft,
            submittedOnSite: property.plot.boundarySubmittedOnSite,
            distanceFromPlotMeters: distance == null ? null : Math.round(distance),
            risk,
        });
    })
);

router.get(
    "/:id/plot-report",
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        if (property.category !== "plot") throw new HttpError(400, "Plot report is only available for plots");
        const owner = await User.findById(property.owner);
        res.json(await buildPlotReport(property, owner));
    })
);

router.delete(
    "/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.params.id);
        assertOwner(property, req.user);
        if (property.status === "reserved") throw new HttpError(409, "A token is held on this listing; cancel it first");
        property.status = "removed";
        await property.save();
        res.json({ message: "Listing removed" });
    })
);

module.exports = { router, publicView, loadProperty };

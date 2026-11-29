const Property = require("../model/Property");
const { Blacklist } = require("../model/Trust");
const { hammingDistance, NEAR_DUPLICATE_DISTANCE } = require("./imageHash");

const LIVE_STATUSES = ["active", "reserved", "closed", "blocked"];

// Strong matches block a new listing; weak matches let it through but flag it for admin review.
async function checkForDuplicates({ ownerId, fingerprint, normalizedRegistration, photos = [], documentHashes = [], excludeId }) {
    const strong = [];
    const weak = [];
    const base = { status: { $in: LIVE_STATUSES } };
    if (excludeId) base._id = { $ne: excludeId };
    const isSameOwner = (p) => String(p.owner) === String(ownerId);

    if (normalizedRegistration) {
        const match = await Property.findOne({ ...base, normalizedRegistration }).select("_id owner");
        if (match) strong.push({ reason: "Same registration / survey number is already listed", propertyId: match._id });
    }

    if (documentHashes.length) {
        const match = await Property.findOne({ ...base, "documents.sha256": { $in: documentHashes } }).select("_id");
        if (match) strong.push({ reason: "The same ownership document was already used for another listing", propertyId: match._id });
    }

    if (fingerprint) {
        const matches = await Property.find({ ...base, fingerprint }).select("_id owner");
        for (const m of matches) {
            if (isSameOwner(m)) strong.push({ reason: "You have already listed a property at this address", propertyId: m._id });
            else weak.push({ reason: "Another account has listed a property at the same address", propertyId: m._id });
        }
    }

    const sha = photos.map((p) => p.sha256).filter(Boolean);
    if (sha.length) {
        const banned = await Blacklist.findOne({ kind: "photo_hash", value: { $in: [...sha, ...photos.map((p) => p.dhash)] } });
        if (banned) strong.push({ reason: "A photo matches one from a confirmed scam listing", propertyId: null });

        const exact = await Property.find({ ...base, "photos.sha256": { $in: sha } }).select("_id");
        for (const m of exact) strong.push({ reason: "An identical photo is already used in another listing", propertyId: m._id });
    }

    const dhashes = photos.map((p) => p.dhash).filter(Boolean);
    if (dhashes.length) {
        const exactIds = new Set(strong.map((s) => String(s.propertyId)));
        const candidates = await Property.find({ ...base, "photos.0": { $exists: true } }).select("_id photos.dhash").lean();
        for (const c of candidates) {
            if (exactIds.has(String(c._id))) continue;
            const nearCount = dhashes.filter((h) => c.photos.some((p) => hammingDistance(h, p.dhash) <= NEAR_DUPLICATE_DISTANCE)).length;
            // One similar photo can be coincidence (same building, same interior); two is a copied listing.
            if (nearCount >= 2) strong.push({ reason: `${nearCount} photos look like edited copies of another listing's photos`, propertyId: c._id });
            else if (nearCount === 1) weak.push({ reason: "One photo looks very similar to another listing's photo", propertyId: c._id });
        }
    }

    return { strong: dedupe(strong), weak: dedupe(weak) };
}

function dedupe(list) {
    const seen = new Set();
    return list.filter((x) => {
        const key = `${x.reason}|${x.propertyId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

// Groups every live listing that shares a registration number, address, document or photo.
async function scanForDuplicateGroups() {
    const props = await Property.find({ status: { $in: LIVE_STATUSES } })
        .select("_id owner title fingerprint normalizedRegistration photos.sha256 photos.dhash documents.sha256 createdAt status")
        .sort({ createdAt: 1 })
        .lean();

    const parent = props.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const reasons = new Map();
    const union = (a, b, reason) => {
        const [ra, rb] = [find(a), find(b)];
        if (ra !== rb) parent[rb] = ra;
        const key = [a, b].sort().join("-");
        if (!reasons.has(key)) reasons.set(key, new Set());
        reasons.get(key).add(reason);
    };

    const indexBy = (keyFn, reason) => {
        const seen = new Map();
        props.forEach((p, i) => {
            for (const key of keyFn(p)) {
                if (!key) continue;
                if (seen.has(key)) union(seen.get(key), i, reason);
                else seen.set(key, i);
            }
        });
    };
    indexBy((p) => [p.normalizedRegistration], "same registration number");
    indexBy((p) => [p.fingerprint], "same address");
    indexBy((p) => (p.documents || []).map((d) => d.sha256), "same ownership document");
    indexBy((p) => (p.photos || []).map((ph) => ph.sha256), "identical photo");

    for (let i = 0; i < props.length; i++) {
        for (let j = i + 1; j < props.length; j++) {
            const near = (props[i].photos || []).filter((a) =>
                (props[j].photos || []).some((b) => a.sha256 !== b.sha256 && hammingDistance(a.dhash, b.dhash) <= NEAR_DUPLICATE_DISTANCE)
            ).length;
            if (near >= 2) union(i, j, "edited copies of photos");
        }
    }

    const groups = new Map();
    props.forEach((p, i) => {
        const root = find(i);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root).push(i);
    });

    return [...groups.values()]
        .filter((members) => members.length > 1)
        .map((members) => {
            const groupReasons = new Set();
            for (const [key, set] of reasons) {
                const [a, b] = key.split("-").map(Number);
                if (members.includes(a) && members.includes(b)) set.forEach((r) => groupReasons.add(r));
            }
            const listings = members.map((i) => ({
                id: props[i]._id,
                title: props[i].title,
                owner: props[i].owner,
                status: props[i].status,
                createdAt: props[i].createdAt,
            }));
            return { keep: listings[0].id, remove: listings.slice(1).map((l) => l.id), reasons: [...groupReasons], listings };
        });
}

module.exports = { checkForDuplicates, scanForDuplicateGroups };

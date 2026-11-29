const EARTH_RADIUS_M = 6371008.8;
const SQFT_PER_SQM = 10.7639;
const rad = (deg) => (deg * Math.PI) / 180;

function distanceMeters(lat1, lng1, lat2, lng2) {
    const dLat = rad(lat2 - lat1);
    const dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

// Spherical polygon area for a GeoJSON ring of [lng, lat] points.
function ringAreaSqm(ring) {
    if (!Array.isArray(ring) || ring.length < 4) return 0;
    let total = 0;
    for (let i = 0; i < ring.length - 1; i++) {
        const [lng1, lat1] = ring[i];
        const [lng2, lat2] = ring[i + 1];
        total += rad(lng2 - lng1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
    }
    return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

const ringAreaSqft = (ring) => Math.round(ringAreaSqm(ring) * SQFT_PER_SQM);

function ringCentroid(ring) {
    const pts = ring.slice(0, -1);
    const lng = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return { lat, lng };
}

function validateRing(ring) {
    if (!Array.isArray(ring) || ring.length < 4) return "Boundary needs at least 3 corners plus the closing point";
    const ok = ring.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
    if (!ok) return "Each corner must be [longitude, latitude]";
    const [first, last] = [ring[0], ring[ring.length - 1]];
    if (first[0] !== last[0] || first[1] !== last[1]) return "Boundary must be closed (first point equals last point)";
    return null;
}

module.exports = { distanceMeters, ringAreaSqm, ringAreaSqft, ringCentroid, validateRing };

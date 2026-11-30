const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const PHOTO_DIR = path.join(__dirname, "..", "..", "assets", "photos");

// AI-generated listing photos in assets/photos, all far apart in perceptual hash.
const realPhoto = (name) => fs.readFileSync(path.join(PHOTO_DIR, `${name}.jpg`));

// Deterministic pseudo-random generator so the same seed always produces the same "photo".
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
}

const escapeXml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

async function propertyPhoto(seed, label) {
    const r = rng(seed);
    const hue = Math.floor(r() * 360);
    const shapes = Array.from({ length: 9 }, () => {
        const x = Math.floor(r() * 560);
        const y = Math.floor(r() * 400);
        const w = 40 + Math.floor(r() * 200);
        const h = 40 + Math.floor(r() * 160);
        const light = 20 + Math.floor(r() * 60);
        return r() > 0.5
            ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="hsl(${(hue + r() * 120) % 360},45%,${light}%)"/>`
            : `<circle cx="${x}" cy="${y}" r="${w / 2}" fill="hsl(${(hue + r() * 120) % 360},45%,${light}%)"/>`;
    }).join("");
    const svg = `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="g" x1="0" y1="0" x2="${r() > 0.5 ? 1 : 0}" y2="1">
<stop offset="0" stop-color="hsl(${hue},55%,85%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},45%,35%)"/></linearGradient></defs>
<rect width="640" height="480" fill="url(#g)"/>${shapes}
<rect x="0" y="430" width="640" height="50" fill="rgba(0,0,0,0.55)"/>
<text x="16" y="463" font-size="22" font-family="DejaVu Sans, sans-serif" fill="#f5d77a">${escapeXml(label)}</text></svg>`;
    return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}

// What a scammer does with stolen photos: resize, brighten, recompress. SHA-256 changes; dHash barely moves.
async function editedCopy(buffer) {
    return sharp(buffer).resize(600, 450).modulate({ brightness: 1.08, saturation: 1.1 }).jpeg({ quality: 70 }).toBuffer();
}

async function ownershipDocument({ title = "SALE DEED", ownerName, address, registrationNumber, extraLines = [] }) {
    const lines = [
        `Registration No: ${registrationNumber}`,
        `Owner: ${ownerName}`,
        `Property: ${address}`,
        ...extraLines,
        "Sub-Registrar Office, Government of Telangana",
    ];
    const svg = `<svg width="1500" height="${260 + lines.length * 70}" xmlns="http://www.w3.org/2000/svg">
<rect width="100%" height="100%" fill="white"/>
<text x="750" y="90" text-anchor="middle" font-size="52" font-family="DejaVu Sans, sans-serif" font-weight="bold">${escapeXml(title)}</text>
${lines.map((l, i) => `<text x="60" y="${190 + i * 70}" font-size="36" font-family="DejaVu Sans, sans-serif">${escapeXml(l)}</text>`).join("")}
</svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

const METERS_PER_DEG_LAT = 111320;

// A closed GeoJSON ring for a rectangular plot of the given size in feet, centred on lat/lng.
function rectanglePlot(lat, lng, widthFt, depthFt) {
    const halfW = (widthFt * 0.3048) / 2 / (METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
    const halfD = (depthFt * 0.3048) / 2 / METERS_PER_DEG_LAT;
    return [
        [lng - halfW, lat - halfD],
        [lng + halfW, lat - halfD],
        [lng + halfW, lat + halfD],
        [lng - halfW, lat + halfD],
        [lng - halfW, lat - halfD],
    ];
}

module.exports = { realPhoto, propertyPhoto, editedCopy, ownershipDocument, rectanglePlot };

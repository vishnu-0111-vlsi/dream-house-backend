const sharp = require("sharp");

// Difference hash: survives resizing, recompression and small colour edits, unlike SHA-256.
async function dHash(buffer) {
    const pixels = await sharp(buffer).rotate().greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    let bits = "";
    for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
            bits += pixels[row * 9 + col] > pixels[row * 9 + col + 1] ? "1" : "0";
        }
    }
    let hex = "";
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
}

function hammingDistance(hexA, hexB) {
    if (!hexA || !hexB || hexA.length !== hexB.length) return Infinity;
    let distance = 0;
    for (let i = 0; i < hexA.length; i++) {
        let x = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
        while (x) {
            distance += x & 1;
            x >>= 1;
        }
    }
    return distance;
}

// Out of 64 bits; 0-6 is "visually the same photo" for dHash in practice.
const NEAR_DUPLICATE_DISTANCE = 6;

module.exports = { dHash, hammingDistance, NEAR_DUPLICATE_DISTANCE };

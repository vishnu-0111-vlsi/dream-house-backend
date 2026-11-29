const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const config = require("../config");
const { sha256, storeEncrypted } = require("./security");
const { dHash } = require("./imageHash");
const { extractText } = require("./ocr");
const { nameMatchScore, addressMatchScore, containsRegistration } = require("./textMatch");

const EXTENSIONS = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf" };

async function hashPhotos(files = []) {
    return Promise.all(
        files.map(async (f) => ({ buffer: f.buffer, mimeType: f.mimetype, sha256: sha256(f.buffer), dhash: await dHash(f.buffer) }))
    );
}

async function savePhotos(hashed) {
    await fs.mkdir(config.paths.uploads, { recursive: true });
    return Promise.all(
        hashed.map(async (p) => {
            const file = `photo_${crypto.randomUUID()}${EXTENSIONS[p.mimeType] || ".jpg"}`;
            await fs.writeFile(path.join(config.paths.uploads, file), p.buffer);
            return { file, sha256: p.sha256, dhash: p.dhash };
        })
    );
}

const hashDocuments = (files = []) => files.map((f) => ({ file: f, sha256: sha256(f.buffer) }));

// Encrypts each document and reads it with OCR to compare the owner name, address and
// registration/survey number against the listing.
async function storeDocuments(hashedDocs, docTypes, { ownerName, address, registration }) {
    const results = [];
    for (const [i, { file, sha256: hash }] of hashedDocs.entries()) {
        const storedFile = await storeEncrypted(file.buffer);
        const text = await extractText(file.buffer, file.mimetype);
        const ocr =
            text == null
                ? { status: file.mimetype.startsWith("image/") && config.ocrEnabled ? "failed" : "skipped" }
                : {
                      status: "done",
                      text,
                      nameMatchScore: nameMatchScore(ownerName, text),
                      addressMatchScore: addressMatchScore(address, text),
                      surveyNumberFound: registration ? containsRegistration(registration, text) : undefined,
                  };
        results.push({
            docType: docTypes[i] || "other",
            storedFile,
            mimeType: file.mimetype,
            originalName: file.originalname,
            sha256: hash,
            ocr,
        });
    }
    return results;
}

function summarizeOcr(property) {
    const done = property.documents.filter((d) => d.ocr?.status === "done");
    if (!done.length) return;
    property.verification.nameMatchScore = Math.max(...done.map((d) => d.ocr.nameMatchScore || 0));
    property.verification.addressMatchScore = Math.max(...done.map((d) => d.ocr.addressMatchScore || 0));
}

module.exports = { hashPhotos, savePhotos, hashDocuments, storeDocuments, summarizeOcr };

const fs = require("fs");
const config = require("../config");

const OCR_TIMEOUT_MS = 45000;

// Returns extracted text, or null when OCR is disabled, unsupported, or fails.
// The first run downloads English language data (~10 MB) and caches it under storage/ocr-cache.
async function extractText(buffer, mimeType) {
    if (!config.ocrEnabled || !mimeType.startsWith("image/")) return null;
    const { createWorker } = require("tesseract.js");
    fs.mkdirSync(config.paths.ocrCache, { recursive: true });
    let worker;
    try {
        worker = await createWorker("eng", 1, { cachePath: config.paths.ocrCache });
        const result = await Promise.race([
            worker.recognize(buffer),
            new Promise((_, reject) => setTimeout(() => reject(new Error("OCR timed out")), OCR_TIMEOUT_MS)),
        ]);
        return result.data.text || "";
    } catch (err) {
        console.warn("OCR failed:", err.message);
        return null;
    } finally {
        if (worker) await worker.terminate().catch(() => {});
    }
}

module.exports = { extractText };

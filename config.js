require("dotenv").config({ quiet: true });

const crypto = require("crypto");

const isTest = process.env.NODE_ENV === "test";

function docKey() {
    const hex = process.env.DOC_ENCRYPTION_KEY;
    if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) return Buffer.from(hex, "hex");
    if (!isTest) {
        console.warn("DOC_ENCRYPTION_KEY missing or not 64 hex chars; using a temporary key. Uploaded documents will be unreadable after restart.");
    }
    return crypto.randomBytes(32);
}

module.exports = {
    port: Number(process.env.PORT) || 4000,
    mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/dreamhouse",
    jwtSecret: process.env.JWT_SECRET || (isTest ? "test-secret" : crypto.randomBytes(32).toString("hex")),
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
    docEncryptionKey: docKey(),
    purgeDocumentsAfterVerify: process.env.PURGE_DOCUMENTS_AFTER_VERIFY === "true",
    // Demo mode returns OTPs in API responses instead of sending SMS.
    demoMode: process.env.DEMO_MODE !== "false",
    ocrEnabled: process.env.OCR_ENABLED !== "false" && !isTest,
    checkInRadiusMeters: Number(process.env.CHECK_IN_RADIUS_METERS) || 300,
    mail: {
        user: process.env.MAIL_USER,
        pass: process.env.MAIL_PASS,
        from: process.env.MAIL_FROM || process.env.MAIL_USER || "no-reply@dreamhouse.local",
    },
    brandName: process.env.BRAND_NAME || "Dream House",
    paths: {
        uploads: require("path").join(__dirname, "uploads"),
        documents: require("path").join(__dirname, "storage", "documents"),
        ocrCache: require("path").join(__dirname, "storage", "ocr-cache"),
    },
};

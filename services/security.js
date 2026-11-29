const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const config = require("../config");

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

// Documents are stored as [12-byte IV][16-byte auth tag][ciphertext] using AES-256-GCM.
async function storeEncrypted(buffer) {
    await fs.mkdir(config.paths.documents, { recursive: true });
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", config.docEncryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
    const name = `${crypto.randomUUID()}.enc`;
    await fs.writeFile(path.join(config.paths.documents, name), Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
    return name;
}

function safeDocPath(name) {
    if (!/^[0-9a-f-]+\.enc$/.test(name)) throw new Error("Invalid stored document name");
    return path.join(config.paths.documents, name);
}

async function readEncrypted(name) {
    const data = await fs.readFile(safeDocPath(name));
    const decipher = crypto.createDecipheriv("aes-256-gcm", config.docEncryptionKey, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
}

async function deleteEncrypted(name) {
    await fs.rm(safeDocPath(name), { force: true });
}

const generateOtp = () => String(crypto.randomInt(100000, 1000000));
const hashOtp = (otp) => crypto.createHmac("sha256", config.jwtSecret).update(String(otp)).digest("hex");
const otpMatches = (otp, hash) => {
    if (!hash) return false;
    const a = Buffer.from(hashOtp(otp));
    const b = Buffer.from(hash);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const maskAll = (value, keep = 4) => {
    const s = String(value || "").replace(/\s+/g, "");
    return s.slice(-keep);
};

module.exports = { sha256, storeEncrypted, readEncrypted, deleteEncrypted, generateOtp, hashOtp, otpMatches, maskAll };

const multer = require("multer");
const { HttpError } = require("./errors");

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const DOCUMENT_TYPES = [...IMAGE_TYPES, "application/pdf"];

// Files are kept in memory so they can be hashed (and documents encrypted) before touching disk.
const propertyUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 15 },
    fileFilter: (req, file, cb) => {
        const allowed = file.fieldname === "documents" ? DOCUMENT_TYPES : IMAGE_TYPES;
        if (!allowed.includes(file.mimetype)) {
            return cb(new HttpError(400, `Unsupported file type for ${file.fieldname}: ${file.mimetype}`));
        }
        cb(null, true);
    },
}).fields([
    { name: "photos", maxCount: 10 },
    { name: "documents", maxCount: 5 },
]);

module.exports = { propertyUpload, IMAGE_TYPES, DOCUMENT_TYPES };

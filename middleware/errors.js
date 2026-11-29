class HttpError extends Error {
    constructor(status, message, details) {
        super(message);
        this.status = status;
        this.details = details;
    }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFound(req, res) {
    res.status(404).json({ error: "Route not found" });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
    if (err.name === "MulterError") {
        return res.status(400).json({ error: err.message });
    }
    if (err.name === "ValidationError" || err.name === "CastError") {
        return res.status(400).json({ error: err.message });
    }
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    const body = { error: status >= 500 ? "Internal Server Error" : err.message };
    if (err.details) body.details = err.details;
    res.status(status).json(body);
}

module.exports = { HttpError, asyncHandler, notFound, errorHandler };

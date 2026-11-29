const jwt = require("jsonwebtoken");
const config = require("../config");
const User = require("../model/User");
const { HttpError, asyncHandler } = require("./errors");

function signToken(user) {
    return jwt.sign({ sub: user._id.toString(), role: user.role }, config.jwtSecret, {
        expiresIn: config.jwtExpiresIn,
    });
}

const requireAuth = asyncHandler(async (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) throw new HttpError(401, "Login required");
    let payload;
    try {
        payload = jwt.verify(token, config.jwtSecret);
    } catch (e) {
        throw new HttpError(401, "Invalid or expired token");
    }
    const user = await User.findById(payload.sub);
    if (!user) throw new HttpError(401, "User no longer exists");
    if (user.isBlocked) throw new HttpError(403, "Account blocked");
    req.user = user;
    next();
});

const requireRole = (...roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
        return next(new HttpError(403, `Requires role: ${roles.join(" or ")}`));
    }
    next();
};

module.exports = { signToken, requireAuth, requireRole };

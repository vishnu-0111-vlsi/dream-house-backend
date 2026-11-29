const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const config = require("../config");
const User = require("../model/User");
const { Blacklist } = require("../model/Trust");
const { signToken, requireAuth } = require("../middleware/auth");
const { HttpError, asyncHandler } = require("../middleware/errors");
const { generateOtp, hashOtp, otpMatches, maskAll } = require("../services/security");
const { nameMatchScore } = require("../services/textMatch");
const { verifyBankAccount } = require("../services/registry");
const { refreshRiskForOwner } = require("../services/riskScore");
const { sendMail } = require("../services/mailer");

const router = express.Router();
// Only failed attempts count, so normal use (demos, switching accounts) never locks anyone out.
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: process.env.NODE_ENV === "test" ? 1000 : 30,
    skipSuccessfulRequests: true,
    message: { error: "Too many failed attempts. Please wait 15 minutes and try again." },
});

const NAME_MATCH_THRESHOLD = 0.8;

function issuePhoneOtp(user) {
    const otp = generateOtp();
    user.phoneOtpHash = hashOtp(otp);
    // A real deployment sends this by SMS; demo mode returns it so the flow can be shown live.
    return config.demoMode ? { demoOtp: otp } : {};
}

router.post(
    "/register",
    authLimiter,
    asyncHandler(async (req, res) => {
        const { name, email, phone, password, role = "buyer" } = req.body;
        if (!name || !email || !phone || !password) throw new HttpError(400, "name, email, phone and password are required");
        if (String(password).length < 8) throw new HttpError(400, "Password must be at least 8 characters");
        if (!["buyer", "seller"].includes(role)) throw new HttpError(400, "role must be buyer or seller");
        if (!/^(\+91)?[6-9]\d{9}$/.test(String(phone).replace(/[\s-]/g, ""))) throw new HttpError(400, "Enter a valid Indian mobile number");

        const normalizedPhone = String(phone).replace(/[\s-]/g, "").replace(/^\+91/, "");
        const banned = await Blacklist.findOne({
            $or: [{ kind: "phone", value: normalizedPhone }, { kind: "email", value: String(email).toLowerCase() }],
        });
        if (banned) throw new HttpError(403, "This phone number or email is blocked due to confirmed fraud");
        if (await User.exists({ email: String(email).toLowerCase() })) throw new HttpError(409, "Email already registered");

        const user = new User({ name, email, phone: normalizedPhone, role, passwordHash: await bcrypt.hash(password, 10) });
        const otpInfo = issuePhoneOtp(user);
        await user.save();
        sendMail(user.email, "Welcome", user.name, [
            `Welcome to ${config.brandName}. Every listing here is checked for ownership, duplicates and scam patterns, so you can search with confidence.`,
        ]);
        res.status(201).json({ token: signToken(user), user: user.toPublic(), ...otpInfo });
    })
);

router.post(
    "/login",
    authLimiter,
    asyncHandler(async (req, res) => {
        const { email, password } = req.body;
        const user = await User.findOne({ email: String(email || "").toLowerCase() }).select("+passwordHash");
        if (!user || !(await bcrypt.compare(String(password || ""), user.passwordHash))) {
            throw new HttpError(401, "Invalid email or password");
        }
        if (user.isBlocked) throw new HttpError(403, "Account blocked");
        res.json({ token: signToken(user), user: user.toPublic() });
    })
);

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user.toPublic() }));

router.post(
    "/phone/resend-otp",
    requireAuth,
    asyncHandler(async (req, res) => {
        const otpInfo = issuePhoneOtp(req.user);
        await req.user.save();
        res.json({ message: "OTP sent", ...otpInfo });
    })
);

router.post(
    "/phone/verify",
    requireAuth,
    asyncHandler(async (req, res) => {
        const user = await User.findById(req.user._id).select("+phoneOtpHash");
        if (!otpMatches(req.body.otp, user.phoneOtpHash)) throw new HttpError(400, "Incorrect OTP");
        user.phoneVerified = true;
        user.phoneOtpHash = undefined;
        await user.save();
        res.json({ user: user.toPublic() });
    })
);

// Simulated identity check: validates the ID format and that the name on the ID matches the account.
// A production system would call a licensed KYC provider or DigiLocker here.
router.post(
    "/kyc",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { idType, idNumber, nameOnId } = req.body;
        const id = String(idNumber || "").replace(/\s+/g, "").toUpperCase();
        const formats = { aadhaar: /^\d{12}$/, pan: /^[A-Z]{5}\d{4}[A-Z]$/ };
        if (!formats[idType]) throw new HttpError(400, "idType must be aadhaar or pan");
        if (!formats[idType].test(id)) throw new HttpError(400, `Invalid ${idType} number format`);
        if (!nameOnId) throw new HttpError(400, "nameOnId is required");

        const score = nameMatchScore(req.user.name, nameOnId);
        if (score < NAME_MATCH_THRESHOLD) {
            throw new HttpError(422, "Name on ID does not match your account name", { score });
        }
        req.user.kyc = { status: "verified", idType, idLast4: maskAll(id), nameOnId, verifiedAt: new Date() };
        await req.user.save();
        await refreshRiskForOwner(req.user._id);
        res.json({ user: req.user.toPublic(), nameMatchScore: score });
    })
);

// Simulated "penny drop": the mock bank returns the registered holder name, which must match the
// verified identity. Payments on the platform can only go to this account.
router.post(
    "/bank",
    requireAuth,
    asyncHandler(async (req, res) => {
        const { accountNumber, ifsc } = req.body;
        if (!accountNumber || !ifsc) throw new HttpError(400, "accountNumber and ifsc are required");
        if (req.user.kyc?.status !== "verified") throw new HttpError(400, "Complete identity verification first");

        const account = String(accountNumber).replace(/\s+/g, "");
        if (await Blacklist.exists({ kind: "bank_account", value: account })) {
            throw new HttpError(403, "This bank account is blocked due to confirmed fraud");
        }
        const bank = await verifyBankAccount(account, ifsc);
        if (!bank) throw new HttpError(404, "Bank could not find this account");

        const score = nameMatchScore(req.user.kyc.nameOnId, bank.holderName);
        if (score < NAME_MATCH_THRESHOLD) {
            throw new HttpError(422, "Bank account holder name does not match your verified identity", {
                bankHolderName: bank.holderName,
                score,
            });
        }
        req.user.bankAccount = {
            accountNumber: account,
            accountLast4: maskAll(account),
            ifsc: String(ifsc).toUpperCase(),
            holderName: bank.holderName,
            verified: true,
            verifiedAt: new Date(),
        };
        await req.user.save();
        await refreshRiskForOwner(req.user._id);
        res.json({ user: req.user.toPublic(), nameMatchScore: score });
    })
);

module.exports = router;

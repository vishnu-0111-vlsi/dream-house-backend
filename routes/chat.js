const express = require("express");
const mongoose = require("mongoose");
const User = require("../model/User");
const { Conversation, Message } = require("../model/Chat");
const { requireAuth } = require("../middleware/auth");
const { HttpError, asyncHandler } = require("../middleware/errors");
const { loadProperty } = require("./properties");
const { analyzeMessage, redactContacts, RULES } = require("../services/scamDetector");
const { refreshRiskForOwner } = require("../services/riskScore");
const { emitTo } = require("../services/realtime");

const router = express.Router();
const WARNINGS = Object.fromEntries(RULES.map((r) => [r.id, r.warning]));
const MAX_MESSAGE_LENGTH = 2000;

async function loadConversation(id, user) {
    if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Conversation not found");
    const convo = await Conversation.findById(id);
    if (!convo) throw new HttpError(404, "Conversation not found");
    const isParticipant = [convo.buyer, convo.owner].some((p) => String(p) === String(user._id));
    if (!isParticipant && user.role !== "admin") throw new HttpError(403, "Not your conversation");
    return convo;
}

// Readers see warnings on messages the *other* person sent; senders see a notice on their own.
function messageView(msg, readerId) {
    const o = msg.toObject();
    const fromReader = String(o.sender) === String(readerId);
    o.warnings = fromReader ? [] : o.flags.map((f) => WARNINGS[f.rule]).filter(Boolean);
    return o;
}

router.post(
    "/conversations",
    requireAuth,
    asyncHandler(async (req, res) => {
        const property = await loadProperty(req.body.propertyId);
        if (String(property.owner) === String(req.user._id)) throw new HttpError(400, "You can't message yourself");
        const convo = await Conversation.findOneAndUpdate(
            { property: property._id, buyer: req.user._id },
            { $setOnInsert: { owner: property.owner } },
            { upsert: true, new: true }
        );
        res.status(201).json({ conversation: convo });
    })
);

router.get(
    "/conversations",
    requireAuth,
    asyncHandler(async (req, res) => {
        const items = await Conversation.find({ $or: [{ buyer: req.user._id }, { owner: req.user._id }] })
            .sort({ updatedAt: -1 })
            .populate("property", "title city")
            .populate("buyer owner", "name");
        res.json({ items });
    })
);

router.get(
    "/conversations/:id/messages",
    requireAuth,
    asyncHandler(async (req, res) => {
        const convo = await loadConversation(req.params.id, req.user);
        const messages = await Message.find({ conversation: convo._id }).sort({ createdAt: 1 });
        res.json({ items: messages.map((m) => messageView(m, req.user._id)) });
    })
);

router.post(
    "/conversations/:id/messages",
    requireAuth,
    asyncHandler(async (req, res) => {
        const convo = await loadConversation(req.params.id, req.user);
        const raw = String(req.body.text || "").trim();
        if (!raw) throw new HttpError(400, "Message text is required");
        if (raw.length > MAX_MESSAGE_LENGTH) throw new HttpError(400, "Message is too long");

        const flags = analyzeMessage(raw);
        const { text, redactions } = redactContacts(raw);
        const message = await Message.create({
            conversation: convo._id,
            sender: req.user._id,
            text,
            redactions,
            flags: flags.map(({ rule, severity }) => ({ rule, severity })),
        });
        convo.updatedAt = new Date();
        await convo.save();

        if (flags.some((f) => f.severity === "high")) {
            await User.updateOne({ _id: req.user._id }, { $inc: { redFlagCount: 1 } });
            if (String(convo.owner) === String(req.user._id)) await refreshRiskForOwner(req.user._id);
        }

        const recipient = String(convo.buyer) === String(req.user._id) ? convo.owner : convo.buyer;
        emitTo(`user:${recipient}`, "chat:message", messageView(message, recipient));
        res.status(201).json({
            message: messageView(message, req.user._id),
            notice: flags.length
                ? "This message matched patterns seen in property scams. The other person has been shown a safety warning."
                : undefined,
            redacted: redactions.length ? "Contact details were hidden. Keep the conversation on the platform." : undefined,
        });
    })
);

module.exports = router;

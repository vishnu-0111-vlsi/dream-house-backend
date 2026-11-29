const mongoose = require("mongoose");

const ConversationSchema = new mongoose.Schema(
    {
        property: { type: mongoose.Schema.Types.ObjectId, ref: "Property", required: true },
        buyer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    },
    { timestamps: true, collection: "conversations" }
);
ConversationSchema.index({ property: 1, buyer: 1 }, { unique: true });

const MessageSchema = new mongoose.Schema(
    {
        conversation: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
        sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        text: { type: String, required: true },
        redactions: [{ type: String }],
        flags: [
            {
                rule: String,
                severity: { type: String, enum: ["low", "medium", "high"] },
                _id: false,
            },
        ],
    },
    { timestamps: true, collection: "messages" }
);

module.exports = {
    Conversation: mongoose.model("Conversation", ConversationSchema),
    Message: mongoose.model("Message", MessageSchema),
};

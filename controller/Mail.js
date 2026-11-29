const express = require('express');
const Mail = express.Router();
const config = require('../config');
const { sendMail } = require('../services/mailer');

Mail.post("/loginmail", (req, res) => {
    const { name, email } = req.body;
    if (!email) return res.status(400).json({ error: "email is required" });
    sendMail(email, "Successfully logged in to your account", name || "there", [
        `At ${config.brandName}, we are committed to giving you the tools and support you need. You can now add your property or browse the latest verified listings.`,
    ]);
    res.json({ message: "Login email queued" });
});

Mail.post("/signupmail", (req, res) => {
    const { name, email } = req.body;
    if (!email) return res.status(400).json({ error: "email is required" });
    sendMail(email, "Welcome", name || "there", [
        `Welcome to ${config.brandName}! We are thrilled to have you as a member of our community.`,
        `Thank you for choosing ${config.brandName}. We look forward to helping you find your dream home.`,
    ]);
    res.json({ message: "Signup email queued" });
});

module.exports = Mail;

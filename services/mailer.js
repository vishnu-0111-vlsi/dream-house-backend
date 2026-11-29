const nodemailer = require("nodemailer");
const config = require("../config");

const transporter =
    config.mail.user && config.mail.pass
        ? nodemailer.createTransport({ service: "gmail", auth: { user: config.mail.user, pass: config.mail.pass } })
        : nodemailer.createTransport({ jsonTransport: true });

const escapeHtml = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function layout(name, paragraphs) {
    return `<div style="font-family:Georgia,serif;max-width:560px;margin:auto;border:1px solid #c9a227;padding:24px">
<h2 style="color:#0b2545;margin-top:0">${escapeHtml(config.brandName)}</h2>
<p>Hello ${escapeHtml(name)},</p>
${paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
<p style="color:#8a6d1d">Best regards,<br>${escapeHtml(config.brandName)}</p></div>`;
}

// Never throws: email is a notification, not part of any transaction's success.
async function sendMail(to, subject, name, paragraphs) {
    if (process.env.NODE_ENV === "test") return;
    try {
        const info = await transporter.sendMail({
            from: config.mail.from,
            to,
            subject: `${config.brandName}: ${subject}`,
            html: layout(name, paragraphs),
        });
        if (!config.mail.user) console.log(`[mail:not-sent] to=${to} subject="${subject}"`, info.messageId || "");
    } catch (err) {
        console.warn("Email failed:", err.message);
    }
}

module.exports = { sendMail, transporter, layout };

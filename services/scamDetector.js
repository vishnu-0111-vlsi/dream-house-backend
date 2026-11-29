// Rules are based on the scripts reported in Indian rental and property fraud cases:
// token before visit, "army officer / transferred" owners, couriered keys, QR/PIN "refunds",
// urgency pressure, and moving the conversation off-platform.
const RULES = [
    {
        id: "payment_before_visit",
        severity: "high",
        patterns: [
            /\b(send|pay|transfer|deposit|bhejo|bhej\s*do|gpay|phonepe|paytm)\b.{0,40}\b(token|advance|booking|deposit|amount)\b/i,
            /\b(token|advance|booking\s*amount)\b.{0,40}\b(first|before|today|now|block|hold|reserve|confirm|bhejo)\b/i,
        ],
        unless: /\bafter\b.{0,25}\b(visit|visiting|seeing|agreement|signing|inspection)\b/i,
        warning: "Never pay a token or advance before you have visited the property. On this platform, payment only unlocks after a verified visit.",
    },
    {
        id: "cannot_show_property",
        severity: "high",
        patterns: [
            /\b(can'?t|cannot|can not|unable to|not able to|won'?t be able to)\b.{0,30}\b(show|visit|meet|come)\b/i,
            /\bno (need|need to) (to )?visit\b/i,
        ],
        warning: "The other person says the property can't be visited. Genuine owners let you see the property before any payment.",
    },
    {
        id: "transfer_or_abroad_story",
        severity: "medium",
        patterns: [
            /\b(army|military|defen[cs]e|crpf|cisf|bsf|nsg|navy|air\s*force|jawan)\b/i,
            /\b(transferred|posted|out of station|abroad|outside india|in dubai|in usa)\b/i,
        ],
        warning: "\"I'm in the army / transferred / abroad\" is a very common fake-owner script. Insist on a visit or a live video walk-through.",
    },
    {
        id: "courier_keys",
        severity: "high",
        patterns: [/\bcourier\b.{0,30}\b(key|keys|agreement|documents?)\b/i, /\b(key|keys)\b.{0,30}\bcourier\b/i],
        warning: "Couriering keys after payment is a known scam pattern. Collect keys in person after signing the agreement.",
    },
    {
        id: "pin_or_qr_to_receive",
        severity: "high",
        patterns: [
            /\b(scan|enter|share|send)\b.{0,30}\b(qr|upi pin|pin|otp)\b/i,
            /\b(receive|get|refund)\b.{0,30}\b(scan|qr|pin)\b/i,
        ],
        warning: "You never need to scan a QR code, enter a UPI PIN, or share an OTP to receive money.",
    },
    {
        id: "urgency_pressure",
        severity: "medium",
        patterns: [
            /\b(many|lot of|lots of|several|\d+)\s+(other\s+)?(people|persons|buyers|tenants|parties)\b.{0,30}\b(interested|waiting|coming|asking)\b/i,
            /\b(decide|confirm|pay)\s+(today|now|immediately|fast|quickly)\b/i,
            /\bfirst come first\b/i,
        ],
        warning: "Pressure to decide quickly is a common tactic to stop you from checking. Take your time.",
    },
    {
        id: "move_off_platform",
        severity: "medium",
        patterns: [/\b(whatsapp|telegram|signal)\b/i, /\b(call|message|text|ping)\s+me\s+(on|at)\b/i],
        warning: "Keep the conversation on this platform. Chats here are monitored for scams and kept as evidence.",
    },
    {
        id: "asks_sensitive_info",
        severity: "medium",
        patterns: [/\b(aadhaa?r|aadhar|pan\s*card|cvv|card number|net\s*banking|bank password)\b/i],
        warning: "Don't share Aadhaar, PAN, card or banking details in chat. Verification happens through the platform.",
    },
];

const CONTACT_PATTERNS = [
    { kind: "email", re: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
    { kind: "upi_id", re: /\b[A-Z0-9._-]{2,}@[A-Z]{2,}\b/gi },
    { kind: "phone", re: /(?:\+?91[\s-]?)?\b[6-9](?:[\s-]?\d){9}\b/g },
];

function analyzeMessage(text) {
    const flags = [];
    for (const rule of RULES) {
        if (rule.patterns.some((p) => p.test(text)) && !(rule.unless && rule.unless.test(text))) {
            flags.push({ rule: rule.id, severity: rule.severity, warning: rule.warning });
        }
    }
    return flags;
}

// Contact details are masked so deals stay where scam detection and evidence apply.
function redactContacts(text) {
    let output = text;
    const redactions = [];
    for (const { kind, re } of CONTACT_PATTERNS) {
        output = output.replace(re, () => {
            redactions.push(kind);
            return `[${kind} hidden]`;
        });
    }
    return { text: output, redactions };
}

module.exports = { analyzeMessage, redactContacts, RULES };

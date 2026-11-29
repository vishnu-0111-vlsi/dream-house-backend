const STOPWORDS = new Set([
    "the", "and", "of", "no", "near", "opp", "opposite", "road", "rd", "street", "st", "flat", "house",
    "plot", "floor", "block", "india", "dist", "district", "mandal", "post", "po", "pin", "nagar",
]);

const normalize = (s) =>
    String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

const tokens = (s) => normalize(s).split(" ").filter(Boolean);

function levenshtein(a, b) {
    if (a === b) return 0;
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let diag = prev[0];
        prev[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const tmp = prev[j];
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            diag = tmp;
        }
    }
    return prev[b.length];
}

const similarity = (a, b) => {
    if (!a && !b) return 1;
    return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
};

function bestTokenScore(needle, haystack) {
    let best = 0;
    for (const t of haystack) {
        // A single letter is an initial: "D." in a deed should match "Dinesh".
        const score = needle.length === 1 || t.length === 1 ? (needle[0] === t[0] ? 0.9 : 0) : similarity(needle, t);
        if (score > best) best = score;
        if (best === 1) break;
    }
    return best;
}

// Fraction of the expected words that appear (fuzzily) in the text, from 0 to 1.
function matchScore(expected, text, { skipStopwords = false } = {}) {
    let wanted = tokens(expected);
    if (skipStopwords) wanted = wanted.filter((t) => !STOPWORDS.has(t) && !/^\d{1,3}$/.test(t));
    if (!wanted.length) return 0;
    const hay = tokens(text);
    if (!hay.length) return 0;
    const total = wanted.reduce((sum, w) => sum + bestTokenScore(w, hay), 0);
    return Math.round((total / wanted.length) * 100) / 100;
}

const nameMatchScore = (expectedName, text) => matchScore(expectedName, text);
const addressMatchScore = (expectedAddress, text) => matchScore(expectedAddress, text, { skipStopwords: true });

// "123/4A", "123 / 4 a" and "123-4A" all normalize to "1234A".
const normalizeRegistration = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || undefined;

const containsRegistration = (registration, text) => {
    const reg = normalizeRegistration(registration);
    if (!reg) return false;
    return String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "").includes(reg);
};

// Used for exact-duplicate detection; keeps flat/door numbers so two flats in one building differ.
const addressFingerprint = ({ address, locality, city, category }) =>
    [category, normalize(address), normalize(locality), normalize(city)].join("|");

module.exports = {
    normalize,
    tokens,
    similarity,
    nameMatchScore,
    addressMatchScore,
    normalizeRegistration,
    containsRegistration,
    addressFingerprint,
};

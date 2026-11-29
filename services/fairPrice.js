const Property = require("../model/Property");

const MIN_COMPARABLES = 5;
const BELOW_MARKET = 0.8;
const ABOVE_MARKET = 1.2;
const CASE_INSENSITIVE = { locale: "en", strength: 2 };

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function findComparables(property, scope) {
    const query = {
        _id: { $ne: property._id },
        listingType: property.listingType,
        category: property.category,
        city: property.city,
        status: { $in: ["active", "reserved", "closed"] },
    };
    if (scope === "locality") query.locality = property.locality;
    return Property.find(query).select("price areaSqft").collation(CASE_INSENSITIVE).lean();
}

// Compares price per sq ft when area is known (so a big flat isn't "overpriced" for being big),
// otherwise total price. Falls back from locality to city when the locality has too few listings.
async function fairPriceCheck(property) {
    for (const scope of ["locality", "city"]) {
        const comparables = await findComparables(property, scope);
        const usePerSqft = property.areaSqft > 0 && comparables.filter((c) => c.areaSqft > 0).length >= MIN_COMPARABLES;
        const values = usePerSqft
            ? comparables.filter((c) => c.areaSqft > 0).map((c) => c.price / c.areaSqft)
            : comparables.map((c) => c.price);
        if (values.length < MIN_COMPARABLES) continue;

        const marketMedian = median(values);
        const value = usePerSqft ? property.price / property.areaSqft : property.price;
        const ratio = Math.round((value / marketMedian) * 100) / 100;
        let label = "fair";
        if (ratio < BELOW_MARKET) label = "below_market";
        else if (ratio > ABOVE_MARKET) label = "above_market";
        return {
            label,
            ratio,
            basis: usePerSqft ? "price_per_sqft" : "total_price",
            marketMedian: Math.round(marketMedian),
            sampleSize: values.length,
            scope,
            message: describe(label, ratio, scope),
        };
    }
    return { label: "insufficient_data", ratio: null, sampleSize: 0, message: "Not enough similar listings nearby to judge the price." };
}

function describe(label, ratio, scope) {
    const pct = Math.round(Math.abs(1 - ratio) * 100);
    const where = scope === "locality" ? "in this locality" : "in this city";
    if (label === "below_market") return `${pct}% below similar listings ${where}. Could be a good deal, or a scam; verify before paying.`;
    if (label === "above_market") return `${pct}% above similar listings ${where}.`;
    return `Within the typical price range ${where}.`;
}

module.exports = { fairPriceCheck, median, MIN_COMPARABLES };

const { lookupLandRecord, lookupLayoutApproval } = require("./registry");
const { nameMatchScore, normalizeRegistration } = require("./textMatch");

const NATIONAL_PORTALS = [
    { key: "cersai", label: "Search CERSAI for bank mortgages on the property", url: "https://www.cersai.org.in" },
    { key: "ecourts", label: "Search eCourts for pending cases on the owner or property", url: "https://services.ecourts.gov.in" },
];

const STATE_PORTALS = {
    telangana: [
        { key: "land_record", label: "Check the owner on Bhu Bharati land records", url: "https://bhubharati.telangana.gov.in" },
        { key: "layout_approval", label: "Check the layout approval (LP) number on HMDA / DTCP", url: "https://www.hmda.gov.in" },
        { key: "encumbrance", label: "Get the Encumbrance Certificate from IGRS Telangana", url: "https://registration.telangana.gov.in" },
    ],
    "andhra pradesh": [
        { key: "land_record", label: "Check the owner on Mee Bhoomi land records", url: "https://meebhoomi.ap.gov.in" },
        { key: "layout_approval", label: "Check the layout approval on DTCP Andhra Pradesh", url: "https://dtcp.ap.gov.in" },
        { key: "encumbrance", label: "Get the Encumbrance Certificate from IGRS AP", url: "https://registration.ap.gov.in" },
    ],
    karnataka: [
        { key: "land_record", label: "Check the RTC on Bhoomi land records", url: "https://landrecords.karnataka.gov.in" },
        { key: "encumbrance", label: "Get the Encumbrance Certificate from Kaveri Online", url: "https://kaverionline.karnataka.gov.in" },
    ],
    maharashtra: [
        { key: "land_record", label: "Check the 7/12 extract on Mahabhumi", url: "https://mahabhumi.gov.in" },
        { key: "encumbrance", label: "Search registered documents on IGR Maharashtra", url: "https://igrmaharashtra.gov.in" },
    ],
    "madhya pradesh": [{ key: "land_record", label: "Check land records on MP Bhulekh", url: "https://mpbhulekh.gov.in" }],
    "tamil nadu": [
        { key: "land_record", label: "Check Patta / Chitta on TN e-services", url: "https://eservices.tn.gov.in" },
        { key: "encumbrance", label: "Get the Encumbrance Certificate from TNREGINET", url: "https://tnreginet.gov.in" },
    ],
};

const AREA_SHORTFALL_LIMIT = 0.05;

function checkTitleChain(chain, ownerName) {
    const issues = [];
    if (!chain.length) return { complete: false, issues: ["No ownership history provided"] };
    const sorted = [...chain].sort((a, b) => new Date(a.date) - new Date(b.date));
    for (let i = 1; i < sorted.length; i++) {
        if (nameMatchScore(sorted[i].fromName, sorted[i - 1].toName) < 0.8) {
            issues.push(`Gap in ownership: ${sorted[i - 1].toName} received it, but ${sorted[i].fromName} sold it next`);
        }
    }
    const last = sorted[sorted.length - 1];
    if (nameMatchScore(ownerName, last.toName) < 0.8) {
        issues.push(`Latest recorded owner (${last.toName}) does not match the seller (${ownerName})`);
    }
    const years = (new Date(last.date) - new Date(sorted[0].date)) / (365.25 * 24 * 3600 * 1000);
    if (years < 13) issues.push(`History covers only ${Math.floor(years)} years; lawyers usually check 13 to 30 years`);
    return { complete: issues.length === 0, issues, coveredYears: Math.floor(years) };
}

async function buildPlotReport(property, owner) {
    const plot = property.plot || {};
    const flags = [];
    const sellerName = owner.kyc?.nameOnId || owner.name;

    const record = await lookupLandRecord(plot.state, plot.surveyNumber);
    let landRecord = { found: false };
    if (record) {
        const ownerMatch = nameMatchScore(sellerName, record.ownerName);
        const activeCharges = record.encumbrances.filter((e) => e.active);
        landRecord = {
            found: true,
            recordedOwner: record.ownerName,
            ownerMatchScore: ownerMatch,
            landUse: record.landUse,
            recordedAreaSqft: record.areaSqft,
            activeEncumbrances: activeCharges,
            litigationPending: record.litigationPending,
        };
        if (ownerMatch < 0.8) flags.push({ severity: "high", message: `Land record owner is "${record.ownerName}", not the seller` });
        if (activeCharges.length) flags.push({ severity: "high", message: `Active charge on the land: ${activeCharges.map((c) => `${c.kind} (${c.holder})`).join(", ")}` });
        if (record.litigationPending) flags.push({ severity: "high", message: "Litigation is pending on this survey number" });
        if (record.landUse === "agricultural") flags.push({ severity: "medium", message: "Land is classified agricultural; check for a conversion order" });
    } else if (plot.surveyNumber) {
        flags.push({ severity: "medium", message: "Survey number not found in the land record registry" });
    }

    let layout = { provided: Boolean(plot.layoutApprovalNumber) };
    if (plot.layoutApprovalNumber) {
        const approval = await lookupLayoutApproval(plot.layoutApprovalNumber);
        const wanted = normalizeRegistration(plot.surveyNumber);
        const coversPlot = approval ? approval.surveyNumbers.some((s) => normalizeRegistration(s) === wanted) : false;
        layout = { provided: true, found: Boolean(approval), authority: approval?.authority, layoutName: approval?.layoutName, coversThisSurveyNumber: coversPlot };
        if (!approval) flags.push({ severity: "high", message: "Layout approval number not found; treat the layout as unapproved" });
        else if (!coversPlot) flags.push({ severity: "high", message: "Layout approval is real but does not cover this survey number" });
    } else {
        flags.push({ severity: "medium", message: "No layout approval number provided" });
    }

    let area = { declaredSqft: plot.declaredAreaSqft, mappedSqft: plot.computedAreaSqft };
    if (plot.declaredAreaSqft && plot.computedAreaSqft) {
        const shortfall = (plot.declaredAreaSqft - plot.computedAreaSqft) / plot.declaredAreaSqft;
        area.shortfallPercent = Math.round(shortfall * 1000) / 10;
        if (shortfall > AREA_SHORTFALL_LIMIT) flags.push({ severity: "medium", message: `Mapped boundary is ${area.shortfallPercent}% smaller than the declared area` });
    }

    const titleChain = checkTitleChain(plot.titleChain || [], sellerName);
    titleChain.issues.forEach((m) => flags.push({ severity: "medium", message: m }));

    const portals = [...(STATE_PORTALS[String(plot.state || "").toLowerCase()] || []), ...NATIONAL_PORTALS];
    const checklist = portals.map((p) => ({ ...p, sellerProvided: Boolean(plot.checklist?.get?.(p.key)) }));

    return { landRecord, layout, area, titleChain, checklist, flags };
}

module.exports = { buildPlotReport, checkTitleChain, STATE_PORTALS };

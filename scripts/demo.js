// End-to-end walkthrough of every trust feature, for the final review.
// Start the server first (npm run local, or npm start after npm run seed -- --reset), then: npm run demo
// Set PAUSE=1 to wait for Enter between steps while presenting.
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { propertyPhoto, editedCopy, ownershipDocument, rectanglePlot } = require("./lib/demoAssets");

const BASE = process.env.BASE_URL || "http://localhost:4000";
const OUT = path.join(__dirname, "..", "demo-output");
const PAUSE = process.env.PAUSE === "1";
const PASSWORD = "Demo@1234";
const SITE = { lat: 17.4501, lng: 78.3921 };
const runId = Date.now().toString().slice(-6);
const photoSeed = Number(runId) * 10;

const c = { bold: "\x1b[1m", dim: "\x1b[2m", green: "\x1b[32m", red: "\x1b[31m", yellow: "\x1b[33m", cyan: "\x1b[36m", reset: "\x1b[0m" };
let stepNo = 0;
let failures = 0;

async function step(title) {
    if (PAUSE && stepNo > 0) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        await new Promise((r) => rl.question(`${c.dim}  [Enter] next step${c.reset}`, () => r(rl.close())));
    }
    stepNo += 1;
    console.log(`\n${c.bold}${c.cyan}${stepNo}. ${title}${c.reset}`);
}
const ok = (msg) => console.log(`  ${c.green}✔${c.reset} ${msg}`);
const blocked = (msg) => console.log(`  ${c.red}✖ blocked:${c.reset} ${msg}`);
const info = (msg) => console.log(`  ${c.dim}${msg}${c.reset}`);
const warn = (msg) => console.log(`  ${c.yellow}⚠ ${msg}${c.reset}`);

async function api(method, url, { token, json, form, raw } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let body;
    if (json) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(json);
    } else if (form) body = form;
    const res = await fetch(BASE + url, { method, headers, body });
    if (raw) return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()) };
    const text = await res.text();
    let data;
    try {
        data = JSON.parse(text);
    } catch (e) {
        data = text;
    }
    return { status: res.status, body: data };
}

function expect(res, status, what) {
    if (res.status === 429 && status !== 429) {
        console.log(`\n${c.red}The server is rate-limiting logins (too many failed attempts). Restart it (Ctrl+C, then npm run local) and run the demo again.${c.reset}`);
        process.exit(1);
    }
    if (res.status !== status) {
        failures += 1;
        console.log(`  ${c.red}UNEXPECTED: ${what} returned ${res.status} (expected ${status})${c.reset}`, JSON.stringify(res.body));
    }
    return res.body;
}

async function login(email, password = PASSWORD) {
    return expect(await api("POST", "/api/auth/login", { json: { email, password } }), 200, `login ${email}`).token;
}

function listingForm(fields, photos, documents = [], documentTypes = []) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    photos.forEach((buf, i) => form.append("photos", new Blob([buf], { type: "image/jpeg" }), `photo${i}.jpg`));
    documents.forEach((buf, i) => form.append("documents", new Blob([buf], { type: "image/png" }), `document${i}.png`));
    if (documentTypes.length) form.append("documentTypes", JSON.stringify(documentTypes));
    return form;
}

async function main() {
    fs.mkdirSync(OUT, { recursive: true });
    const health = await api("GET", "/api/health").catch(() => null);
    if (!health || health.status !== 200) {
        console.error(`Server not reachable at ${BASE}. Start it with: npm run local`);
        process.exit(1);
    }
    console.log(`${c.bold}Dream House trust & safety demo${c.reset} ${c.dim}(${BASE})${c.reset}`);

    // ------------------------------------------------------------------ onboarding
    await step("A new owner signs up and proves who she is");
    const meeraEmail = `meera.${runId}@dreamhouse.demo`;
    let r = expect(await api("POST", "/api/auth/register", {
        json: { name: "Meera Reddy", email: meeraEmail, phone: `98${runId}11`.slice(0, 10), password: PASSWORD, role: "seller" },
    }), 201, "register Meera");
    const meera = r.token;
    ok(`Registered Meera Reddy; phone OTP sent (demo shows it: ${r.demoOtp})`);
    expect(await api("POST", "/api/auth/phone/verify", { token: meera, json: { otp: r.demoOtp } }), 200, "verify phone");
    ok("Phone verified with OTP");
    r = expect(await api("POST", "/api/auth/kyc", { token: meera, json: { idType: "pan", idNumber: "ABCDE1234F", nameOnId: "MEERA REDDY" } }), 200, "kyc");
    ok(`Identity verified (PAN ending ${r.user.kyc.idLast4}); name match ${r.nameMatchScore}`);
    r = await api("POST", "/api/auth/bank", { token: meera, json: { accountNumber: "30200033334444", ifsc: "SBIN0004567" } });
    expect(r, 422, "bank mismatch");
    blocked(`Bank account belongs to "${r.body.details.bankHolderName}", not Meera, so it can't receive payments`);
    r = expect(await api("POST", "/api/auth/bank", { token: meera, json: { accountNumber: "50100012345678", ifsc: "HDFC0001234" } }), 200, "bank ok");
    ok(`Bank account verified by simulated penny drop: holder "${r.user.bankAccount.holderName}" matches her ID`);

    // ------------------------------------------------------------------ listing + documents + OCR
    await step("She lists her flat with a sale deed; the deed is encrypted and read with OCR");
    const meeraPhotos = [await propertyPhoto(photoSeed + 1, "Lake View Residency - living room"), await propertyPhoto(photoSeed + 2, "Lake View Residency - bedroom"), await propertyPhoto(photoSeed + 3, "Lake View Residency - balcony")];
    const deed = await ownershipDocument({
        ownerName: "Meera Reddy",
        address: "Flat 302, Lake View Residency, Madhapur, Hyderabad",
        registrationNumber: `TS/HYD/${runId}/2021`,
    });
    fs.writeFileSync(path.join(OUT, "meera-sale-deed.png"), deed);
    const meeraFields = {
        listingType: "rent", category: "flat", title: "Lake View Residency 2BHK", address: `Flat 302, Lake View Residency ${runId}`,
        city: "Hyderabad", locality: "Madhapur", lat: SITE.lat, lng: SITE.lng, price: 32000, areaSqft: 1180, bhk: 2,
        furnishing: "semi", amenities: ["lift", "gym", "parking"], vastuCompliant: true, registrationNumber: `TS/HYD/${runId}/2021`,
    };
    r = expect(await api("POST", "/api/properties", { token: meera, form: listingForm(meeraFields, meeraPhotos, [deed], ["sale_deed"]) }), 201, "create listing");
    const meeraListing = r.property.id;
    ok(`Listed "${r.property.title}" (status ${r.property.status}, verification ${r.verification.status})`);
    info(`OCR on the deed: owner-name match ${r.verification.nameMatchScore ?? "n/a"}, address match ${r.verification.addressMatchScore ?? "n/a"}`);
    info(`Fair price: ${r.risk.fairPrice.message}`);
    info(`Risk score ${r.risk.score} (${r.risk.level}); reasons: ${r.risk.reasons.join("; ") || "none"}`);

    await step("Duplicate protection: the same flat can't be listed twice");
    r = await api("POST", "/api/properties", { token: meera, form: listingForm(meeraFields, [await propertyPhoto(photoSeed + 4, "new angle")]) });
    expect(r, 409, "duplicate same owner");
    blocked(r.body.details.matches.map((m) => m.reason).join("; "));

    // ------------------------------------------------------------------ scammer
    await step("A scammer copies her photos, edits them, and posts them cheaper elsewhere");
    r = expect(await api("POST", "/api/auth/register", {
        json: { name: "Captain Arjun Singh", email: `arjun.${runId}@scam.demo`, phone: `97${runId}22`.slice(0, 10), password: PASSWORD, role: "seller" },
    }), 201, "register scammer");
    const scammer = r.token;
    const scammerPhone = r.user.phone;
    const stolen = [await editedCopy(meeraPhotos[0]), await editedCopy(meeraPhotos[1])];
    const scamFields = { ...meeraFields, title: "Urgent! Fully furnished 2BHK, owner transferred", address: "Flat 5, Hill Top Towers", price: 12000, registrationNumber: "" };
    r = await api("POST", "/api/properties", { token: scammer, form: listingForm(scamFields, stolen) });
    expect(r, 409, "edited photos blocked");
    blocked(r.body.details.matches.map((m) => m.reason).join("; "));
    info("SHA-256 changed after editing, but the perceptual hash (dHash) still matched.");

    await step("He tries again with one stolen photo: it goes live, but flagged and high-risk");
    r = expect(await api("POST", "/api/properties", { token: scammer, form: listingForm(scamFields, [stolen[0], await propertyPhoto(photoSeed + 5, "random flat")]) }), 201, "weak duplicate");
    const scamListing = r.property.id;
    warn(`Flagged for review: ${r.warnings.join("; ")}`);
    info(`Fair price: ${r.risk.fairPrice.message}`);
    warn(`Risk score ${r.risk.score} (${r.risk.level.toUpperCase()}): ${r.risk.reasons.join("; ")}`);

    // ------------------------------------------------------------------ admin verification
    await step("Admin reviews Meera's documents (encrypted at rest, watermarked, access logged)");
    const admin = await login("admin@dreamhouse.demo", "Admin@1234");
    r = expect(await api("GET", "/api/admin/verifications", { token: admin }), 200, "pending list");
    const pending = r.items.find((i) => i.id === meeraListing);
    const doc = pending.documents[0];
    info(`Pending: "${pending.title}" by ${pending.owner.name}; OCR name ${doc.ocr.nameMatchScore ?? "n/a"}, address ${doc.ocr.addressMatchScore ?? "n/a"}, reg. no. found: ${doc.ocr.surveyNumberFound ?? "n/a"}`);
    const file = await api("GET", `/api/admin/properties/${meeraListing}/documents/${doc.id}`, { token: admin, raw: true });
    fs.writeFileSync(path.join(OUT, "admin-view-watermarked-deed.png"), file.buffer);
    ok("Admin opened the deed; saved demo-output/admin-view-watermarked-deed.png (watermarked copy)");
    const buyerTry = await api("GET", `/api/admin/properties/${meeraListing}/documents/${doc.id}`, { token: await login("anita@dreamhouse.demo") });
    blocked(`A buyer trying to open the same document gets HTTP ${buyerTry.status}`);
    r = expect(await api("POST", `/api/admin/properties/${meeraListing}/verify`, { token: admin, json: { decision: "verified" } }), 200, "verify");
    ok(`Ownership verified. Risk now ${r.risk.score} (${r.risk.level})`);

    // ------------------------------------------------------------------ buyer search
    await step("A buyer searches: verified badges, fair price and trust score on every listing");
    const anita = await login("anita@dreamhouse.demo");
    r = expect(await api("GET", "/api/properties?city=Hyderabad&locality=Madhapur&listingType=rent&sort=trust&limit=50"), 200, "search");
    for (const id of [meeraListing, scamListing]) {
        const item = r.items.find((i) => i.id === id);
        info(`${item.title.padEnd(48)} INR ${String(item.price).padStart(6)}  risk ${String(item.risk.score).padStart(3)} ${item.risk.level.padEnd(6)} badges: ${item.badges.join(", ") || "none"}`);
    }
    r = expect(await api("GET", `/api/properties/${scamListing}`), 200, "detail");
    warn(`Scam listing detail: trust score ${r.risk.trustScore}/100; ${r.fairPrice.message}`);

    // ------------------------------------------------------------------ chat scam detection
    await step("Chat: the scammer uses the classic 'army officer' script");
    r = expect(await api("POST", "/api/chat/conversations", { token: anita, json: { propertyId: scamListing } }), 201, "convo");
    const convo = r.conversation._id;
    expect(await api("POST", `/api/chat/conversations/${convo}/messages`, { token: anita, json: { text: "Hi, is the flat available? Can I visit on Saturday?" } }), 201, "msg");
    r = expect(await api("POST", `/api/chat/conversations/${convo}/messages`, {
        token: scammer,
        json: { text: "Yes available. I am in army, just transferred to Jammu so I can't show it. Many people are interested, send 10000 token today to block it and I will courier the keys. WhatsApp me on 9876543210" },
    }), 201, "scam msg");
    info(`Stored message: "${r.message.text}"`);
    warn(r.notice);
    r = expect(await api("GET", `/api/chat/conversations/${convo}/messages`, { token: anita }), 200, "read");
    const last = r.items[r.items.length - 1];
    console.log(`  What Anita sees under that message:`);
    last.warnings.forEach((w) => warn(w));
    r = expect(await api("GET", `/api/properties/${scamListing}/risk`), 200, "risk");
    warn(`Scam listing risk is now ${r.score} (${r.level})`);

    // ------------------------------------------------------------------ no visit, no pay
    await step("No visit, no pay: tokens are blocked until a verified visit");
    r = await api("POST", "/api/payments/token", { token: anita, json: { propertyId: scamListing, amount: 10000 } });
    blocked(r.body.error);
    r = await api("POST", "/api/payments/token", { token: anita, json: { propertyId: meeraListing, amount: 10000 } });
    blocked(r.body.error);

    await step("Anita books a visit; both must check in at the property and exchange a code");
    r = expect(await api("POST", "/api/visits", { token: anita, json: { propertyId: meeraListing, scheduledAt: new Date(Date.now() + 3600e3).toISOString() } }), 201, "visit");
    const visit = r.visit._id;
    expect(await api("POST", `/api/visits/${visit}/confirm`, { token: meera }), 200, "confirm");
    ok("Meera confirmed the visit");
    r = await api("POST", `/api/visits/${visit}/check-in`, { token: anita, json: { lat: 17.385, lng: 78.4867 } });
    blocked(`Check-in from home: ${r.body.error}`);
    r = expect(await api("POST", `/api/visits/${visit}/check-in`, { token: anita, json: { lat: SITE.lat + 0.0003, lng: SITE.lng } }), 200, "buyer check-in");
    ok(`Anita checked in ${r.distanceMeters} m from the flat`);
    r = expect(await api("POST", `/api/visits/${visit}/check-in`, { token: meera, json: { lat: SITE.lat, lng: SITE.lng + 0.0002 } }), 200, "owner check-in");
    ok(`Meera checked in; her app shows visit code ${r.visitCode}`);
    const code = r.visitCode;
    r = await api("POST", `/api/visits/${visit}/complete`, { token: anita, json: { code: "000000" } });
    blocked(`Wrong code: ${r.body.error}`);
    r = expect(await api("POST", `/api/visits/${visit}/complete`, { token: anita, json: { code } }), 200, "complete");
    ok(r.message);

    // ------------------------------------------------------------------ escrow + agreement
    await step("Token goes into (simulated) escrow; the listing locks so it can't be let twice");
    r = expect(await api("POST", "/api/payments/token", { token: anita, json: { propertyId: meeraListing, amount: 10000 } }), 201, "token");
    const payment = r.payment._id;
    ok(`INR 10,000 held in escrow, ref ${r.payment.simulatedRef}; payee "${r.payment.payee.holderName}" XXXX${r.payment.payee.accountLast4} (name match ${r.payment.payee.nameMatchScore})`);
    const rahul = await login("rahul@dreamhouse.demo");
    r = await api("POST", "/api/payments/token", { token: rahul, json: { propertyId: meeraListing, amount: 15000 } });
    blocked(`Second buyer: ${r.body.error}`);

    await step("Both sign the agreement; only then is the token released to the verified owner");
    r = await api("POST", `/api/payments/${payment}/sign`, { token: anita, json: { fullName: "Someone Else" } });
    blocked(`Wrong signature: ${r.body.error}`);
    r = expect(await api("POST", `/api/payments/${payment}/sign`, { token: anita, json: { fullName: "Anita Desai" } }), 200, "buyer sign");
    ok(`Anita signed; escrow status ${r.payment.status}`);
    r = expect(await api("POST", `/api/payments/${payment}/sign`, { token: meera, json: { fullName: "Meera Reddy" } }), 200, "owner sign");
    ok(`Meera signed; escrow status ${r.payment.status.toUpperCase()}`);
    const pdf = await api("GET", `/api/payments/${payment}/agreement.pdf`, { token: anita, raw: true });
    fs.writeFileSync(path.join(OUT, "token-agreement.pdf"), pdf.buffer);
    ok("Agreement saved to demo-output/token-agreement.pdf");

    // ------------------------------------------------------------------ report + blacklist
    await step("Anita reports the scam listing; admin confirms and blacklists the scammer");
    r = expect(await api("POST", "/api/reports", { token: anita, json: { propertyId: scamListing, reason: "asked_payment_before_visit", details: "Asked for token before visit, said he is in the army" } }), 201, "report");
    ok(`Report filed; listing risk ${r.risk.score} (${r.risk.level})`);
    r = expect(await api("POST", `/api/admin/reports/${r.report._id}/resolve`, { token: admin, json: { decision: "confirmed", blockListing: true, blacklistOwner: true } }), 200, "resolve");
    ok(`Listing blocked; ${r.blacklistEntries} blacklist entries added (phone, email, photo hashes)`);
    r = await api("POST", "/api/auth/register", { json: { name: "New Name", email: `fresh.${runId}@scam.demo`, phone: scammerPhone, password: PASSWORD, role: "seller" } });
    blocked(`Scammer re-registers with the same phone: ${r.body.error}`);
    r = await api("POST", "/api/auth/login", { json: { email: `arjun.${runId}@scam.demo`, password: PASSWORD } });
    blocked(`Scammer logs in: ${r.body.error}`);

    // ------------------------------------------------------------------ duplicate cleanup
    await step("Admin cleans up duplicates that existed before these checks");
    r = expect(await api("GET", "/api/admin/duplicates", { token: admin }), 200, "scan");
    for (const g of r.groups) {
        info(`Group: ${g.listings.map((l) => `"${l.title}" (${l.status})`).join(" + ")}; reasons: ${g.reasons.join(", ")}`);
    }
    const group = r.groups.find((g) => g.listings.every((l) => l.status !== "blocked"));
    if (group) {
        r = expect(await api("POST", "/api/admin/duplicates/resolve", { token: admin, json: { keepId: group.keep, removeIds: group.remove } }), 200, "resolve dupes");
        ok(`Kept the oldest listing, removed ${r.removed} newer copy`);
    }

    // ------------------------------------------------------------------ plots
    await step("Plot verification pack: a clean plot vs a risky one");
    r = expect(await api("GET", "/api/properties?category=plot"), 200, "plots");
    for (const plot of r.items) {
        const report = expect(await api("GET", `/api/properties/${plot.id}/plot-report`), 200, "plot report");
        console.log(`  ${c.bold}${plot.title}${c.reset} (risk ${plot.risk.score}, ${plot.risk.level})`);
        info(`Land record owner: ${report.landRecord.recordedOwner} (match ${report.landRecord.ownerMatchScore}); layout found: ${report.layout.found}, covers plot: ${report.layout.coversThisSurveyNumber}`);
        info(`Area declared ${report.area.declaredSqft} sq ft, mapped ${report.area.mappedSqft} sq ft; title history ${report.titleChain.coveredYears} years`);
        if (report.flags.length) report.flags.forEach((f) => (f.severity === "high" ? warn : info)(`${f.severity}: ${f.message}`));
        else ok("All plot checks passed");
        info(`Checklist: ${report.checklist.map((i) => `${i.label} -> ${i.url}`).slice(0, 2).join(" | ")} ...`);
    }

    await step("A seller maps his plot boundary on site");
    const kiran = await login("kiran@dreamhouse.demo");
    const kiranPlot = r.items.find((p) => p.title.startsWith("Cheap"));
    const ring = rectanglePlot(kiranPlot.location.lat, kiranPlot.location.lng, 40, 60);
    r = expect(await api("POST", `/api/properties/${kiranPlot.id}/plot/boundary`, { token: kiran, json: { coordinates: ring, currentLocation: kiranPlot.location } }), 200, "boundary");
    ok(`Mapped area ${r.computedAreaSqft} sq ft vs declared ${r.declaredAreaSqft}; submitted on site: ${r.submittedOnSite}`);

    // ------------------------------------------------------------------ admin overview
    await step("Admin dashboard and audit trail");
    r = expect(await api("GET", "/api/admin/stats", { token: admin }), 200, "stats");
    Object.entries(r).forEach(([k, v]) => info(`${k.padEnd(22)} ${v}`));
    r = expect(await api("GET", "/api/admin/audit-logs", { token: admin }), 200, "audit");
    r.items.slice(0, 5).forEach((l) => info(`${new Date(l.createdAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST  ${l.actor.name}: ${l.action}`));

    console.log(failures ? `\n${c.red}${failures} unexpected result(s)${c.reset}` : `\n${c.green}${c.bold}Demo complete.${c.reset} Files in demo-output/`);
    process.exitCode = failures ? 1 : 0;
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});

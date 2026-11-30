// The end-to-end trust & safety scenario, shared by the terminal demo (npm run demo) and the
// website's Live Feature Test page (/api/demo/run). Every API call is checked against the status
// it should return, so the walkthrough doubles as an acceptance test.
const { propertyPhoto, editedCopy, ownershipDocument, rectanglePlot } = require("./demoAssets");

const PASSWORD = "Demo@1234";
const SITE = { lat: 17.4501, lng: 78.3921 };

class RateLimitedError extends Error {}

// reporter: { step(title), ok(msg), blocked(msg), warn(msg), info(msg), heading(msg), check(result), artifact(name, buffer, mime, label) }
async function runScenario({ baseUrl, reporter, beforeStep }) {
    const runId = Date.now().toString().slice(-6);
    const photoSeed = Number(runId) * 10;
    const results = { checks: 0, failures: 0 };

    async function api(method, url, { token, json, form, raw } = {}) {
        const headers = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        let body;
        if (json) {
            headers["Content-Type"] = "application/json";
            body = JSON.stringify(json);
        } else if (form) body = form;
        const res = await fetch(baseUrl + url, { method, headers, body });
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
        if (res.status === 429 && status !== 429) throw new RateLimitedError("The server is rate-limiting logins (too many failed attempts)");
        const pass = res.status === status;
        results.checks += 1;
        if (!pass) results.failures += 1;
        reporter.check({ pass, what, expected: status, status: res.status, body: pass ? undefined : res.body });
        return res.body || {};
    }

    let stepNo = 0;
    async function step(title) {
        if (beforeStep && stepNo > 0) await beforeStep();
        stepNo += 1;
        reporter.step(title, stepNo);
    }
    const { ok, blocked, info, warn, heading } = reporter;
    const reasons = (r) => (r.body?.details?.matches || []).map((m) => m.reason).join("; ") || r.body?.error;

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

    // ------------------------------------------------------------------ onboarding
    await step("A new owner signs up and proves who she is");
    let r = expect(await api("POST", "/api/auth/register", {
        json: { name: "Meera Reddy", email: `meera.${runId}@dreamhouse.demo`, phone: `98${runId}11`.slice(0, 10), password: PASSWORD, role: "seller" },
    }), 201, "register Meera");
    const meera = r.token;
    ok(`Registered Meera Reddy; phone OTP sent (demo shows it: ${r.demoOtp})`);
    expect(await api("POST", "/api/auth/phone/verify", { token: meera, json: { otp: r.demoOtp } }), 200, "verify phone");
    ok("Phone verified with OTP");
    r = expect(await api("POST", "/api/auth/kyc", { token: meera, json: { idType: "pan", idNumber: "ABCDE1234F", nameOnId: "MEERA REDDY" } }), 200, "identity check (KYC)");
    ok(`Identity verified (PAN ending ${r.user?.kyc?.idLast4}); name match ${r.nameMatchScore}`);
    r = await api("POST", "/api/auth/bank", { token: meera, json: { accountNumber: "30200033334444", ifsc: "SBIN0004567" } });
    expect(r, 422, "someone else's bank account is refused");
    blocked(`Bank account belongs to "${r.body?.details?.bankHolderName}", not Meera, so it can't receive payments`);
    r = expect(await api("POST", "/api/auth/bank", { token: meera, json: { accountNumber: "50100012345678", ifsc: "HDFC0001234" } }), 200, "her own bank account is accepted");
    ok(`Bank account verified by simulated penny drop: holder "${r.user?.bankAccount?.holderName}" matches her ID`);

    // ------------------------------------------------------------------ listing + documents + OCR
    await step("She lists her flat with a sale deed; the deed is encrypted and read with OCR");
    const meeraPhotos = [
        await propertyPhoto(photoSeed + 1, "Lake View Residency - living room"),
        await propertyPhoto(photoSeed + 2, "Lake View Residency - bedroom"),
        await propertyPhoto(photoSeed + 3, "Lake View Residency - balcony"),
    ];
    const deed = await ownershipDocument({
        ownerName: "Meera Reddy",
        address: "Flat 302, Lake View Residency, Madhapur, Hyderabad",
        registrationNumber: `TS/HYD/${runId}/2021`,
    });
    reporter.artifact("meera-sale-deed.png", deed, "image/png", "Sale deed Meera uploaded");
    const meeraFields = {
        listingType: "rent", category: "flat", title: "Lake View Residency 2BHK", address: `Flat 302, Lake View Residency ${runId}`,
        city: "Hyderabad", locality: "Madhapur", lat: SITE.lat, lng: SITE.lng, price: 32000, areaSqft: 1180, bhk: 2,
        furnishing: "semi", amenities: ["lift", "gym", "parking"], vastuCompliant: true, registrationNumber: `TS/HYD/${runId}/2021`,
    };
    r = expect(await api("POST", "/api/properties", { token: meera, form: listingForm(meeraFields, meeraPhotos, [deed], ["sale_deed"]) }), 201, "create listing with deed");
    const meeraListing = r.property?.id;
    ok(`Listed "${r.property?.title}" (status ${r.property?.status}, verification ${r.verification?.status})`);
    info(`OCR on the deed: owner-name match ${r.verification?.nameMatchScore ?? "n/a"}, address match ${r.verification?.addressMatchScore ?? "n/a"}`);
    info(`Fair price: ${r.risk?.fairPrice?.message}`);
    info(`Risk score ${r.risk?.score} (${r.risk?.level}); reasons: ${r.risk?.reasons?.join("; ") || "none"}`);

    await step("Duplicate protection: the same flat can't be listed twice");
    r = await api("POST", "/api/properties", { token: meera, form: listingForm(meeraFields, [await propertyPhoto(photoSeed + 4, "new angle")]) });
    expect(r, 409, "second listing of the same flat is blocked");
    blocked(reasons(r));

    // ------------------------------------------------------------------ scammer
    await step("A scammer copies her photos, edits them, and posts them cheaper elsewhere");
    r = expect(await api("POST", "/api/auth/register", {
        json: { name: "Captain Arjun Singh", email: `arjun.${runId}@scam.demo`, phone: `97${runId}22`.slice(0, 10), password: PASSWORD, role: "seller" },
    }), 201, "register scammer");
    const scammer = r.token;
    const scammerPhone = r.user?.phone;
    const stolen = [await editedCopy(meeraPhotos[0]), await editedCopy(meeraPhotos[1])];
    const scamFields = { ...meeraFields, title: "Urgent! Fully furnished 2BHK, owner transferred", address: "Flat 5, Hill Top Towers", price: 12000, registrationNumber: "" };
    r = await api("POST", "/api/properties", { token: scammer, form: listingForm(scamFields, stolen) });
    expect(r, 409, "edited copies of her photos are blocked");
    blocked(reasons(r));
    info("SHA-256 changed after editing, but the perceptual hash (dHash) still matched.");

    await step("He tries again with one stolen photo: it goes live, but flagged and high-risk");
    r = expect(await api("POST", "/api/properties", { token: scammer, form: listingForm(scamFields, [stolen[0], await propertyPhoto(photoSeed + 5, "random flat")]) }), 201, "listing with one similar photo goes live");
    const scamListing = r.property?.id;
    warn(`Flagged for review: ${r.warnings?.join("; ")}`);
    info(`Fair price: ${r.risk?.fairPrice?.message}`);
    warn(`Risk score ${r.risk?.score} (${String(r.risk?.level).toUpperCase()}): ${r.risk?.reasons?.join("; ")}`);
    results.checks += 1;
    const isHigh = r.risk?.level === "high";
    if (!isHigh) results.failures += 1;
    reporter.check({ pass: isHigh, what: "scam listing is rated high risk", expected: "high", status: r.risk?.level });

    // ------------------------------------------------------------------ admin verification
    await step("Admin reviews Meera's documents (encrypted at rest, watermarked, access logged)");
    const admin = await login("admin@dreamhouse.demo", "Admin@1234");
    r = expect(await api("GET", "/api/admin/verifications", { token: admin }), 200, "pending review list");
    const pending = (r.items || []).find((i) => i.id === meeraListing);
    const doc = pending?.documents?.[0];
    info(`Pending: "${pending?.title}" by ${pending?.owner?.name}; OCR name ${doc?.ocr?.nameMatchScore ?? "n/a"}, address ${doc?.ocr?.addressMatchScore ?? "n/a"}, reg. no. found: ${doc?.ocr?.surveyNumberFound ?? "n/a"}`);
    const file = await api("GET", `/api/admin/properties/${meeraListing}/documents/${doc?.id}`, { token: admin, raw: true });
    expect(file, 200, "admin can open the encrypted deed");
    reporter.artifact("admin-view-watermarked-deed.png", file.buffer, "image/png", "What the admin sees (watermarked)");
    ok("Admin opened the deed; it is shown with a watermark and the view is logged");
    const buyerTry = await api("GET", `/api/admin/properties/${meeraListing}/documents/${doc?.id}`, { token: await login("anita@dreamhouse.demo") });
    expect(buyerTry, 403, "a buyer can't open the deed");
    blocked(`A buyer trying to open the same document gets HTTP ${buyerTry.status}`);
    r = expect(await api("POST", `/api/admin/properties/${meeraListing}/verify`, { token: admin, json: { decision: "verified" } }), 200, "admin verifies ownership");
    ok(`Ownership verified. Risk now ${r.risk?.score} (${r.risk?.level})`);

    // ------------------------------------------------------------------ buyer search
    await step("A buyer searches: verified badges, fair price and trust score on every listing");
    const anita = await login("anita@dreamhouse.demo");
    r = expect(await api("GET", "/api/properties?city=Hyderabad&locality=Madhapur&listingType=rent&sort=trust&limit=50"), 200, "search");
    for (const id of [meeraListing, scamListing]) {
        const item = (r.items || []).find((i) => i.id === id);
        if (item) info(`${item.title}: INR ${item.price}, risk ${item.risk.score} (${item.risk.level}), badges: ${item.badges.join(", ") || "none"}`);
    }
    r = expect(await api("GET", `/api/properties/${scamListing}`), 200, "scam listing detail");
    warn(`Scam listing detail: trust score ${r.risk?.trustScore}/100; ${r.fairPrice?.message}`);

    // ------------------------------------------------------------------ chat scam detection
    await step("Chat: the scammer uses the classic 'army officer' script");
    r = expect(await api("POST", "/api/chat/conversations", { token: anita, json: { propertyId: scamListing } }), 201, "start conversation");
    const convo = r.conversation?._id;
    expect(await api("POST", `/api/chat/conversations/${convo}/messages`, { token: anita, json: { text: "Hi, is the flat available? Can I visit on Saturday?" } }), 201, "buyer message");
    r = expect(await api("POST", `/api/chat/conversations/${convo}/messages`, {
        token: scammer,
        json: { text: "Yes available. I am in army, just transferred to Jammu so I can't show it. Many people are interested, send 10000 token today to block it and I will courier the keys. WhatsApp me on 9876543210" },
    }), 201, "scam message is accepted but flagged");
    info(`Stored message: "${r.message?.text}"`);
    warn(r.notice);
    r = expect(await api("GET", `/api/chat/conversations/${convo}/messages`, { token: anita }), 200, "buyer reads messages");
    const last = (r.items || [])[(r.items || []).length - 1];
    heading("What Anita sees under that message:");
    (last?.warnings || []).forEach((w) => warn(w));
    r = expect(await api("GET", `/api/properties/${scamListing}/risk`), 200, "recompute risk");
    warn(`Scam listing risk is now ${r.score} (${r.level})`);

    // ------------------------------------------------------------------ no visit, no pay
    await step("No visit, no pay: tokens are blocked until a verified visit");
    r = await api("POST", "/api/payments/token", { token: anita, json: { propertyId: scamListing, amount: 10000 } });
    expect(r, 403, "token on the scam listing is refused");
    blocked(r.body?.error);
    r = await api("POST", "/api/payments/token", { token: anita, json: { propertyId: meeraListing, amount: 10000 } });
    expect(r, 403, "token before visiting Meera's flat is refused");
    blocked(r.body?.error);

    await step("Anita books a visit; both must check in at the property and exchange a code");
    r = expect(await api("POST", "/api/visits", { token: anita, json: { propertyId: meeraListing, scheduledAt: new Date(Date.now() + 3600e3).toISOString() } }), 201, "request visit");
    const visit = r.visit?._id;
    expect(await api("POST", `/api/visits/${visit}/confirm`, { token: meera }), 200, "owner confirms visit");
    ok("Meera confirmed the visit");
    r = await api("POST", `/api/visits/${visit}/check-in`, { token: anita, json: { lat: 17.385, lng: 78.4867 } });
    expect(r, 422, "check-in from 12 km away is refused");
    blocked(`Check-in from home: ${r.body?.error}`);
    r = expect(await api("POST", `/api/visits/${visit}/check-in`, { token: anita, json: { lat: SITE.lat + 0.0003, lng: SITE.lng } }), 200, "buyer checks in at the flat");
    ok(`Anita checked in ${r.distanceMeters} m from the flat`);
    r = expect(await api("POST", `/api/visits/${visit}/check-in`, { token: meera, json: { lat: SITE.lat, lng: SITE.lng + 0.0002 } }), 200, "owner checks in at the flat");
    ok(`Meera checked in; her app shows visit code ${r.visitCode}`);
    const code = r.visitCode;
    r = await api("POST", `/api/visits/${visit}/complete`, { token: anita, json: { code: "000000" } });
    expect(r, 400, "wrong visit code is refused");
    blocked(`Wrong code: ${r.body?.error}`);
    r = expect(await api("POST", `/api/visits/${visit}/complete`, { token: anita, json: { code } }), 200, "correct code completes the visit");
    ok(r.message);

    // ------------------------------------------------------------------ escrow + agreement
    await step("Token goes into (simulated) escrow; the listing locks so it can't be let twice");
    r = expect(await api("POST", "/api/payments/token", { token: anita, json: { propertyId: meeraListing, amount: 10000 } }), 201, "token held in escrow");
    const payment = r.payment?._id;
    ok(`INR 10,000 held in escrow, ref ${r.payment?.simulatedRef}; payee "${r.payment?.payee?.holderName}" XXXX${r.payment?.payee?.accountLast4} (name match ${r.payment?.payee?.nameMatchScore})`);
    const rahul = await login("rahul@dreamhouse.demo");
    r = await api("POST", "/api/payments/token", { token: rahul, json: { propertyId: meeraListing, amount: 15000 } });
    expect(r, 409, "second buyer's token is refused (listing reserved)");
    blocked(`Second buyer: ${r.body?.error}`);

    await step("Both sign the agreement; only then is the token released to the verified owner");
    r = await api("POST", `/api/payments/${payment}/sign`, { token: anita, json: { fullName: "Someone Else" } });
    expect(r, 400, "signing with the wrong name is refused");
    blocked(`Wrong signature: ${r.body?.error}`);
    r = expect(await api("POST", `/api/payments/${payment}/sign`, { token: anita, json: { fullName: "Anita Desai" } }), 200, "buyer signs");
    ok(`Anita signed; escrow status ${r.payment?.status}`);
    r = expect(await api("POST", `/api/payments/${payment}/sign`, { token: meera, json: { fullName: "Meera Reddy" } }), 200, "owner signs");
    ok(`Meera signed; escrow status ${String(r.payment?.status).toUpperCase()}`);
    const pdf = await api("GET", `/api/payments/${payment}/agreement.pdf`, { token: anita, raw: true });
    expect(pdf, 200, "agreement PDF is generated");
    reporter.artifact("token-agreement.pdf", pdf.buffer, "application/pdf", "Signed token agreement (PDF)");
    ok("Agreement PDF generated with both e-signatures");

    // ------------------------------------------------------------------ report + blacklist
    await step("Anita reports the scam listing; admin confirms and blacklists the scammer");
    r = expect(await api("POST", "/api/reports", { token: anita, json: { propertyId: scamListing, reason: "asked_payment_before_visit", details: "Asked for token before visit, said he is in the army" } }), 201, "report filed");
    ok(`Report filed; listing risk ${r.risk?.score} (${r.risk?.level})`);
    r = expect(await api("POST", `/api/admin/reports/${r.report?._id}/resolve`, { token: admin, json: { decision: "confirmed", blockListing: true, blacklistOwner: true } }), 200, "admin confirms fraud");
    ok(`Listing blocked; ${r.blacklistEntries} blacklist entries added (phone, email, photo hashes)`);
    r = await api("POST", "/api/auth/register", { json: { name: "New Name", email: `fresh.${runId}@scam.demo`, phone: scammerPhone, password: PASSWORD, role: "seller" } });
    expect(r, 403, "scammer can't re-register with the same phone");
    blocked(`Scammer re-registers with the same phone: ${r.body?.error}`);
    r = await api("POST", "/api/auth/login", { json: { email: `arjun.${runId}@scam.demo`, password: PASSWORD } });
    expect(r, 403, "scammer can't log in");
    blocked(`Scammer logs in: ${r.body?.error}`);

    // ------------------------------------------------------------------ duplicate cleanup
    await step("Admin cleans up duplicates that existed before these checks");
    r = expect(await api("GET", "/api/admin/duplicates", { token: admin }), 200, "duplicate scan");
    for (const g of r.groups || []) {
        info(`Group: ${g.listings.map((l) => `"${l.title}" (${l.status})`).join(" + ")}; reasons: ${g.reasons.join(", ")}`);
    }
    const group = (r.groups || []).find((g) => g.listings.every((l) => l.status !== "blocked"));
    if (group) {
        r = expect(await api("POST", "/api/admin/duplicates/resolve", { token: admin, json: { keepId: group.keep, removeIds: group.remove } }), 200, "remove duplicate copies");
        ok(`Kept the oldest listing, removed ${r.removed} newer copy`);
    } else {
        info("No unresolved duplicate groups left (already cleaned up in an earlier run).");
    }

    // ------------------------------------------------------------------ plots
    await step("Plot verification pack: a clean plot vs a risky one");
    r = expect(await api("GET", "/api/properties?category=plot"), 200, "list plots");
    const plots = r.items || [];
    for (const plot of plots) {
        const report = expect(await api("GET", `/api/properties/${plot.id}/plot-report`), 200, `plot report: ${plot.title}`);
        heading(`${plot.title} (risk ${plot.risk.score}, ${plot.risk.level})`);
        info(`Land record owner: ${report.landRecord?.recordedOwner} (match ${report.landRecord?.ownerMatchScore}); layout found: ${report.layout?.found}, covers plot: ${report.layout?.coversThisSurveyNumber}`);
        info(`Area declared ${report.area?.declaredSqft} sq ft, mapped ${report.area?.mappedSqft} sq ft; title history ${report.titleChain?.coveredYears} years`);
        if (report.flags?.length) report.flags.forEach((f) => (f.severity === "high" ? warn : info)(`${f.severity}: ${f.message}`));
        else ok("All plot checks passed");
    }

    await step("A seller maps his plot boundary on site");
    const kiran = await login("kiran@dreamhouse.demo");
    const kiranPlot = plots.find((p) => p.title.startsWith("Cheap"));
    if (kiranPlot) {
        const ring = rectanglePlot(kiranPlot.location.lat, kiranPlot.location.lng, 40, 60);
        r = expect(await api("POST", `/api/properties/${kiranPlot.id}/plot/boundary`, { token: kiran, json: { coordinates: ring, currentLocation: kiranPlot.location } }), 200, "boundary mapped on site");
        ok(`Mapped area ${r.computedAreaSqft} sq ft vs declared ${r.declaredAreaSqft}; submitted on site: ${r.submittedOnSite}`);
    }

    // ------------------------------------------------------------------ admin overview
    await step("Admin dashboard and audit trail");
    r = expect(await api("GET", "/api/admin/stats", { token: admin }), 200, "admin stats");
    Object.entries(r).forEach(([k, v]) => info(`${k}: ${v}`));
    r = expect(await api("GET", "/api/admin/audit-logs", { token: admin }), 200, "audit log");
    (r.items || []).slice(0, 5).forEach((l) => info(`${new Date(l.createdAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST  ${l.actor?.name}: ${l.action}`));

    return results;
}

module.exports = { runScenario, RateLimitedError };

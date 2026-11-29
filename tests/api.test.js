process.env.NODE_ENV = "test";
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { createApp } = require("../app");
const { seed } = require("../scripts/seed");
const SellerSchema = require("../model/SellerSchema");
const { AuditLog } = require("../model/Trust");
const { propertyPhoto, editedCopy, ownershipDocument } = require("../scripts/lib/demoAssets");

let mongo;
let app;
const SITE = { lat: 17.4501, lng: 78.3921 };
const PASSWORD = "Demo@1234";

beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    mongoose.set("strictQuery", true);
    await mongoose.connect(mongo.getUri("test"));
    const log = console.log;
    console.log = () => {};
    await seed({ reset: true });
    console.log = log;
    app = createApp();
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
});

const login = async (email, password = PASSWORD) => (await request(app).post("/api/auth/login").send({ email, password })).body.token;

async function verifiedSeller(name, phone, account) {
    const reg = await request(app).post("/api/auth/register").send({ name, email: `${phone}@t.demo`, phone, password: PASSWORD, role: "seller" });
    const token = reg.body.token;
    await request(app).post("/api/auth/kyc").set("Authorization", `Bearer ${token}`).send({ idType: "pan", idNumber: "ABCDE1234F", nameOnId: name });
    if (account) await request(app).post("/api/auth/bank").set("Authorization", `Bearer ${token}`).send(account);
    return token;
}

function postListing(token, fields, photos, docs = []) {
    const req = request(app).post("/api/properties").set("Authorization", `Bearer ${token}`);
    for (const [k, v] of Object.entries(fields)) req.field(k, String(v));
    photos.forEach((p, i) => req.attach("photos", p, { filename: `p${i}.jpg`, contentType: "image/jpeg" }));
    docs.forEach((d, i) => req.attach("documents", d, { filename: `d${i}.png`, contentType: "image/png" }));
    if (docs.length) req.field("documentTypes", JSON.stringify(docs.map(() => "sale_deed")));
    return req;
}

const flat = (overrides = {}) => ({
    listingType: "rent", category: "flat", title: "Test 2BHK", address: "Flat 1, Test Towers", city: "Hyderabad",
    locality: "Madhapur", lat: SITE.lat, lng: SITE.lng, price: 32000, areaSqft: 1150, bhk: 2, ...overrides,
});

describe("auth", () => {
    test("rejects weak input and wrong passwords", async () => {
        const bad = await request(app).post("/api/auth/register").send({ name: "X", email: "x@t.demo", phone: "123", password: "short" });
        expect(bad.status).toBe(400);
        expect((await request(app).post("/api/auth/login").send({ email: "anita@dreamhouse.demo", password: "nope" })).status).toBe(401);
    });

    test("bank account must belong to the verified person", async () => {
        const token = await verifiedSeller("Meera Reddy", "9811111111");
        const wrong = await request(app).post("/api/auth/bank").set("Authorization", `Bearer ${token}`).send({ accountNumber: "30200033334444", ifsc: "SBIN0004567" });
        expect(wrong.status).toBe(422);
        const right = await request(app).post("/api/auth/bank").set("Authorization", `Bearer ${token}`).send({ accountNumber: "50100012345678", ifsc: "HDFC0001234" });
        expect(right.status).toBe(200);
        expect(right.body.user.bankAccount.accountNumber).toBeUndefined();
    });
});

describe("listings, duplicates and the full safe-payment flow", () => {
    let owner;
    let listingId;
    let photos;

    beforeAll(async () => {
        owner = await verifiedSeller("Lakshmi Prasad", "9822222222");
        photos = [await propertyPhoto(8001, "a"), await propertyPhoto(8002, "b")];
        const deed = await ownershipDocument({ ownerName: "Lakshmi Prasad", address: "Flat 1, Test Towers, Madhapur", registrationNumber: "TS/1/2020" });
        const res = await postListing(owner, flat({ registrationNumber: "TS/1/2020" }), photos, [deed]);
        expect(res.status).toBe(201);
        listingId = res.body.property.id;
        expect(res.body.verification.status).toBe("pending");
        expect(res.body.risk.fairPrice.label).toBe("fair");
    });

    test("same address or registration by the same owner is blocked", async () => {
        const res = await postListing(owner, flat({ registrationNumber: "TS/1/2020" }), [await propertyPhoto(8099, "c")]);
        expect(res.status).toBe(409);
    });

    test("edited copies of two photos are blocked; one copy is flagged", async () => {
        const scammer = await verifiedSeller("Fake Person", "9833333333");
        const edited = await Promise.all(photos.map(editedCopy));
        const blocked = await postListing(scammer, flat({ address: "Elsewhere 9", price: 12000 }), edited);
        expect(blocked.status).toBe(409);
        const flagged = await postListing(scammer, flat({ address: "Elsewhere 10", price: 12000 }), [edited[0], await propertyPhoto(8100, "x")]);
        expect(flagged.status).toBe(201);
        expect(flagged.body.warnings.length).toBe(1);
        expect(flagged.body.risk.fairPrice.label).toBe("below_market");
    });

    test("documents are admin-only and every view is audited", async () => {
        const anita = await login("anita@dreamhouse.demo");
        const admin = await login("admin@dreamhouse.demo", "Admin@1234");
        const pending = await request(app).get("/api/admin/verifications").set("Authorization", `Bearer ${admin}`);
        const item = pending.body.items.find((i) => i.id === listingId);
        const url = `/api/admin/properties/${listingId}/documents/${item.documents[0].id}`;
        expect((await request(app).get(url).set("Authorization", `Bearer ${anita}`)).status).toBe(403);
        const ok = await request(app).get(url).set("Authorization", `Bearer ${admin}`);
        expect(ok.status).toBe(200);
        expect(ok.headers["content-type"]).toBe("image/png");
        expect(await AuditLog.countDocuments({ action: "viewed_document" })).toBe(1);
    });

    test("no visit, no pay; then visit, escrow, reservation lock and release", async () => {
        const anita = await login("anita@dreamhouse.demo");
        const rahul = await login("rahul@dreamhouse.demo");
        const admin = await login("admin@dreamhouse.demo", "Admin@1234");
        const auth = (t) => ["Authorization", `Bearer ${t}`];

        expect((await request(app).post("/api/payments/token").set(...auth(anita)).send({ propertyId: listingId, amount: 5000 })).status).toBe(403);

        const visit = (await request(app).post("/api/visits").set(...auth(anita)).send({ propertyId: listingId, scheduledAt: new Date().toISOString() })).body.visit._id;
        await request(app).post(`/api/visits/${visit}/confirm`).set(...auth(owner));
        expect((await request(app).post(`/api/visits/${visit}/check-in`).set(...auth(anita)).send({ lat: 17.385, lng: 78.4867 })).status).toBe(422);
        await request(app).post(`/api/visits/${visit}/check-in`).set(...auth(anita)).send(SITE);
        const ownerCheckIn = await request(app).post(`/api/visits/${visit}/check-in`).set(...auth(owner)).send(SITE);
        expect((await request(app).post(`/api/visits/${visit}/complete`).set(...auth(anita)).send({ code: "000000" })).status).toBe(400);
        expect((await request(app).post(`/api/visits/${visit}/complete`).set(...auth(anita)).send({ code: ownerCheckIn.body.visitCode })).status).toBe(200);

        // Visit done, but the listing isn't verified and the owner has no verified bank account yet.
        expect((await request(app).post("/api/payments/token").set(...auth(anita)).send({ propertyId: listingId, amount: 5000 })).status).toBe(409);
        await request(app).post(`/api/admin/properties/${listingId}/verify`).set(...auth(admin)).send({ decision: "verified" });
        expect((await request(app).post("/api/payments/token").set(...auth(anita)).send({ propertyId: listingId, amount: 5000 })).body.error).toMatch(/bank account/);

        const { MockBankAccount } = require("../model/MockRegistry");
        await MockBankAccount.create({ accountNumber: "11112222333344", ifsc: "HDFC0001234", holderName: "Lakshmi Prasad" });
        await request(app).post("/api/auth/bank").set(...auth(owner)).send({ accountNumber: "11112222333344", ifsc: "HDFC0001234" });

        const token = await request(app).post("/api/payments/token").set(...auth(anita)).send({ propertyId: listingId, amount: 5000 });
        expect(token.status).toBe(201);
        expect(token.body.payment.status).toBe("held");
        expect((await request(app).post("/api/payments/token").set(...auth(rahul)).send({ propertyId: listingId, amount: 5000 })).status).toBe(409);

        const id = token.body.payment._id;
        await request(app).post(`/api/payments/${id}/sign`).set(...auth(anita)).send({ fullName: "Anita Desai" });
        const released = await request(app).post(`/api/payments/${id}/sign`).set(...auth(owner)).send({ fullName: "Lakshmi Prasad" });
        expect(released.body.payment.status).toBe("released");
        const pdf = await request(app).get(`/api/payments/${id}/agreement.pdf`).set(...auth(anita));
        expect(pdf.headers["content-type"]).toBe("application/pdf");
    });
});

describe("chat, reports and blacklist", () => {
    test("scam script is flagged, contacts hidden, and confirmed fraud is blacklisted", async () => {
        const scammer = await verifiedSeller("Captain Fake", "9844444444");
        const listing = await postListing(scammer, flat({ address: "Scam Street 1", price: 15000 }), [await propertyPhoto(9001, "s")]);
        const propertyId = listing.body.property.id;
        const anita = await login("anita@dreamhouse.demo");
        const convo = (await request(app).post("/api/chat/conversations").set("Authorization", `Bearer ${anita}`).send({ propertyId })).body.conversation._id;
        const sent = await request(app)
            .post(`/api/chat/conversations/${convo}/messages`)
            .set("Authorization", `Bearer ${scammer}`)
            .send({ text: "I am in army, can't show it. Send token today. WhatsApp 9876543210" });
        expect(sent.body.message.text).toContain("[phone hidden]");
        const seen = await request(app).get(`/api/chat/conversations/${convo}/messages`).set("Authorization", `Bearer ${anita}`);
        expect(seen.body.items[0].warnings.length).toBeGreaterThan(2);

        const admin = await login("admin@dreamhouse.demo", "Admin@1234");
        const report = await request(app).post("/api/reports").set("Authorization", `Bearer ${anita}`).send({ propertyId, reason: "asked_payment_before_visit" });
        await request(app).post(`/api/admin/reports/${report.body.report._id}/resolve`).set("Authorization", `Bearer ${admin}`).send({ decision: "confirmed", blockListing: true, blacklistOwner: true });
        const again = await request(app).post("/api/auth/register").send({ name: "Other", email: "other@t.demo", phone: "9844444444", password: PASSWORD });
        expect(again.status).toBe(403);
        expect((await request(app).get(`/api/properties/${propertyId}`)).body.property.status).toBe("blocked");
    });

    test("admin finds and removes pre-existing duplicates", async () => {
        const admin = await login("admin@dreamhouse.demo", "Admin@1234");
        const scan = await request(app).get("/api/admin/duplicates").set("Authorization", `Bearer ${admin}`);
        const group = scan.body.groups.find((g) => g.listings[0].title === "Sunrise Apartments 2BHK");
        expect(group.reasons).toEqual(expect.arrayContaining(["same address", "identical photo"]));
        const res = await request(app).post("/api/admin/duplicates/resolve").set("Authorization", `Bearer ${admin}`).send({ keepId: group.keep, removeIds: group.remove });
        expect(res.body.removed).toBe(1);
    });
});

describe("plots", () => {
    test("risky plot is flagged against registry and layout approval", async () => {
        const plots = (await request(app).get("/api/properties?category=plot")).body.items;
        const bad = plots.find((p) => p.title.startsWith("Cheap"));
        const good = plots.find((p) => p.title.startsWith("HMDA"));
        const badReport = (await request(app).get(`/api/properties/${bad.id}/plot-report`)).body;
        expect(badReport.flags.filter((f) => f.severity === "high").length).toBe(3);
        expect(bad.risk.level).toBe("high");
        const goodReport = (await request(app).get(`/api/properties/${good.id}/plot-report`)).body;
        expect(goodReport.flags).toEqual([]);
    });
});

describe("legacy endpoints", () => {
    test("filter matches budget inside the property list", async () => {
        await SellerSchema.create({ name: "Old", email: "old@t.demo", property: [{ propertyType: "flat", location: "Guntur", budget: 5000, image: "x.jpg" }] });
        const hit = await request(app).post("/SellerRoute/filter").send({ location: "guntur", minbudget: 1000, maxbudget: 6000 });
        expect(hit.body.length).toBe(1);
        const miss = await request(app).post("/SellerRoute/filter").send({ location: "Guntur", minbudget: 6000 });
        expect(miss.body.length).toBe(0);
    });
});

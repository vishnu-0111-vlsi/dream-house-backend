// Seeds demo data for the final review. Only touches the new Dream House collections;
// the original logindetails / buyerdetails collections are left alone.
// Usage: npm run seed -- --reset
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const config = require("../config");
const User = require("../model/User");
const Property = require("../model/Property");
const Visit = require("../model/Visit");
const Payment = require("../model/Payment");
const { Conversation, Message } = require("../model/Chat");
const { Report, Blacklist, AuditLog } = require("../model/Trust");
const { MockLandRecord, MockLayoutApproval, MockBankAccount } = require("../model/MockRegistry");
const { hashPhotos, savePhotos } = require("../services/listing");
const { normalizeRegistration, addressFingerprint } = require("../services/textMatch");
const { refreshRisk } = require("../services/riskScore");
const { ringAreaSqft } = require("../services/geo");
const { realPhoto, rectanglePlot } = require("./lib/demoAssets");

const PASSWORD = "Demo@1234";
const DAY = 24 * 3600 * 1000;
const MODELS = [User, Property, Visit, Payment, Conversation, Message, Report, Blacklist, AuditLog, MockLandRecord, MockLayoutApproval, MockBankAccount];

const MADHAPUR = { lat: 17.4486, lng: 78.3908 };
const KOLLUR = { lat: 17.493, lng: 78.281 };

const FLAT_PHOTOS = [
    ["flat-01-living", "flat-01-bedroom"],
    ["flat-02-exterior", "flat-02-living"],
    ["flat-03-living", "flat-03-kitchen"],
    ["flat-04-exterior", "flat-04-living"],
    ["flat-05-living", "flat-05-bedroom"],
    ["flat-06-living", "flat-06-balcony"],
    ["flat-07-exterior", "flat-07-bedroom"],
    ["flat-08-living", "flat-08-kitchen"],
    ["flat-09-exterior", "flat-09-living"],
    ["flat-10-living", "flat-10-bathroom"],
];

async function photosFor(names) {
    const files = names.map((name) => ({ buffer: realPhoto(name), mimetype: "image/jpeg" }));
    return savePhotos(await hashPhotos(files));
}

async function makeUser(data, { kyc = true, bank } = {}) {
    const user = new User({ ...data, passwordHash: await bcrypt.hash(data.password || PASSWORD, 10), phoneVerified: true });
    if (kyc) user.kyc = { status: "verified", idType: "pan", idLast4: "123F", nameOnId: data.name, verifiedAt: new Date() };
    if (bank) {
        user.bankAccount = { accountNumber: bank.accountNumber, accountLast4: bank.accountNumber.slice(-4), ifsc: bank.ifsc, holderName: data.name, verified: true, verifiedAt: new Date() };
    }
    return user.save();
}

async function makeProperty(owner, data, photoNames) {
    const p = new Property({
        owner: owner._id,
        listingType: "rent",
        category: "flat",
        city: "Hyderabad",
        locality: "Madhapur",
        furnishing: "semi",
        amenities: ["lift", "parking", "power backup"],
        verification: { status: "verified", reviewedAt: new Date() },
        ...data,
    });
    p.geo = { type: "Point", coordinates: [data.lng, data.lat] };
    p.normalizedRegistration = normalizeRegistration(p.registrationNumber);
    p.fingerprint = addressFingerprint(p);
    p.photos = await photosFor(photoNames);
    return p.save();
}

async function seed({ reset = false } = {}) {
    const existing = await User.countDocuments();
    if (existing && !reset) {
        console.log("Demo data already exists. Run `npm run seed -- --reset` to wipe the Dream House collections and reseed.");
        return;
    }
    for (const m of MODELS) await m.deleteMany({});
    await Promise.all(MODELS.map((m) => m.syncIndexes()));

    await MockBankAccount.insertMany([
        { accountNumber: "50100012345678", ifsc: "HDFC0001234", holderName: "Meera Reddy" },
        { accountNumber: "50100087654321", ifsc: "HDFC0001234", holderName: "Ravi Kumar" },
        { accountNumber: "30200011112222", ifsc: "SBIN0004567", holderName: "Suresh Babu" },
        { accountNumber: "30200055556666", ifsc: "SBIN0004567", holderName: "Kiran Goud" },
        { accountNumber: "30200033334444", ifsc: "SBIN0004567", holderName: "Vikram Rao" },
        { accountNumber: "12345678901234", ifsc: "ICIC0000999", holderName: "Raju Mule" },
    ]);
    await MockLandRecord.insertMany([
        { state: "Telangana", surveyNumber: "123/4A", ownerName: "Suresh Babu", areaSqft: 1200, landUse: "residential" },
        {
            state: "Telangana",
            surveyNumber: "77/2",
            ownerName: "Lakshmi Devi",
            areaSqft: 2400,
            landUse: "residential",
            encumbrances: [{ holder: "State Bank of India", kind: "mortgage", active: true }],
        },
        { state: "Telangana", surveyNumber: "88/1", ownerName: "Green Meadows Developers", areaSqft: 87000, landUse: "residential" },
    ]);
    await MockLayoutApproval.insertMany([
        { authority: "HMDA", approvalNumber: "45/LO/Plg/HMDA/2025", layoutName: "Green Meadows, Kollur", surveyNumbers: ["123/4A", "123/4B"], state: "Telangana" },
        { authority: "HMDA", approvalNumber: "12/LO/Plg/HMDA/2024", layoutName: "Sunshine Enclave", surveyNumbers: ["88/1"], state: "Telangana" },
    ]);

    await makeUser({ name: "Sudhakar Yadav", email: "admin@dreamhouse.demo", phone: "6281606400", role: "admin", password: "Admin@1234" });
    const ravi = await makeUser({ name: "Ravi Kumar", email: "ravi@dreamhouse.demo", phone: "9000000002", role: "seller" }, { bank: { accountNumber: "50100087654321", ifsc: "HDFC0001234" } });
    const listers = [];
    for (const [i, name] of ["Priya Sharma", "Arjun Mehta", "Sneha Iyer", "Farhan Ali"].entries()) {
        listers.push(await makeUser({ name, email: `${name.split(" ")[0].toLowerCase()}@dreamhouse.demo`, phone: `90000001${i}0`, role: "seller" }));
    }
    const suresh = await makeUser({ name: "Suresh Babu", email: "suresh@dreamhouse.demo", phone: "9000000003", role: "seller" }, { bank: { accountNumber: "30200011112222", ifsc: "SBIN0004567" } });
    const kiran = await makeUser({ name: "Kiran Goud", email: "kiran@dreamhouse.demo", phone: "9000000004", role: "seller" }, { bank: { accountNumber: "30200055556666", ifsc: "SBIN0004567" } });
    await makeUser({ name: "Anita Desai", email: "anita@dreamhouse.demo", phone: "9000000005", role: "buyer" });
    await makeUser({ name: "Rahul Verma", email: "rahul@dreamhouse.demo", phone: "9000000006", role: "buyer" });

    // Comparable 2BHK rentals in Madhapur give the fair price checker a market to compare against.
    const rents = [28000, 30000, 31000, 32000, 33000, 34000, 35000, 36000, 30500, 33500];
    const owners = [ravi, ...listers];
    for (const [i, rent] of rents.entries()) {
        await makeProperty(owners[i % owners.length], {
            title: `2BHK in ${["Ayyappa Society", "Kavuri Hills", "Image Gardens", "Silicon Valley Colony", "Sri Sai Nagar"][i % 5]}`,
            address: `Flat ${101 + i * 10}, Block ${String.fromCharCode(65 + i)}, Madhapur Main Road`,
            price: rent,
            areaSqft: 1100 + (i % 4) * 60,
            bhk: 2,
            lat: MADHAPUR.lat + (i - 5) * 0.0015,
            lng: MADHAPUR.lng + ((i % 3) - 1) * 0.0015,
            vastuCompliant: i % 2 === 0,
        }, FLAT_PHOTOS[i]);
    }

    // Two listings entered before duplicate checks existed: same address, identical photos.
    const legacyPhotos = await photosFor(["sunrise-living", "sunrise-exterior"]);
    for (const owner of [listers[0], listers[1]]) {
        const p = new Property({
            owner: owner._id,
            listingType: "rent",
            category: "flat",
            title: "Sunrise Apartments 2BHK",
            address: "Flat 402, Sunrise Apartments, Road No 36",
            city: "Hyderabad",
            locality: "Jubilee Hills",
            geo: { type: "Point", coordinates: [78.4076, 17.4306] },
            price: 38000,
            areaSqft: 1250,
            bhk: 2,
            photos: legacyPhotos,
        });
        p.fingerprint = addressFingerprint(p);
        await p.save();
    }

    const goodRing = rectanglePlot(KOLLUR.lat, KOLLUR.lng, 30, 40);
    await makeProperty(suresh, {
        listingType: "sale",
        category: "plot",
        title: "HMDA-approved 30x40 plot in Green Meadows",
        address: "Plot 17, Green Meadows Layout",
        locality: "Kollur",
        price: 4200000,
        areaSqft: 1200,
        lat: KOLLUR.lat,
        lng: KOLLUR.lng,
        registrationNumber: "123/4A",
        plot: {
            state: "Telangana",
            surveyNumber: "123/4A",
            layoutApprovalNumber: "45/LO/Plg/HMDA/2025",
            approvingAuthority: "HMDA",
            declaredAreaSqft: 1200,
            boundary: { type: "Polygon", coordinates: [goodRing] },
            computedAreaSqft: ringAreaSqft(goodRing),
            boundarySubmittedOnSite: true,
            titleChain: [
                { fromName: "Venkat Rao", toName: "Ramesh Gupta", deedNumber: "1450/1998", date: new Date("1998-03-12") },
                { fromName: "Ramesh Gupta", toName: "Anil Kumar", deedNumber: "2210/2010", date: new Date("2010-07-01") },
                { fromName: "Anil Kumar", toName: "Suresh Babu", deedNumber: "3302/2019", date: new Date("2019-11-20") },
            ],
            checklist: { land_record: true, layout_approval: true, encumbrance: true },
        },
    }, ["plot-good-layout", "plot-good-site"]);

    const badRing = rectanglePlot(KOLLUR.lat + 0.004, KOLLUR.lng + 0.003, 30, 60);
    await makeProperty(kiran, {
        listingType: "sale",
        category: "plot",
        title: "Cheap 2400 sq ft plot near ORR",
        address: "Plot 9, Sunshine Enclave Extension",
        locality: "Kollur",
        price: 3000000,
        areaSqft: 2400,
        lat: KOLLUR.lat + 0.004,
        lng: KOLLUR.lng + 0.003,
        registrationNumber: "77/2",
        verification: { status: "unsubmitted" },
        plot: {
            state: "Telangana",
            surveyNumber: "77/2",
            layoutApprovalNumber: "12/LO/Plg/HMDA/2024",
            approvingAuthority: "HMDA",
            declaredAreaSqft: 2400,
            boundary: { type: "Polygon", coordinates: [badRing] },
            computedAreaSqft: ringAreaSqft(badRing),
            boundarySubmittedOnSite: false,
            titleChain: [
                { fromName: "Lakshmi Devi", toName: "Mohan Reddy", deedNumber: "880/2016", date: new Date("2016-02-10") },
                { fromName: "Srinivas", toName: "Kiran Goud", deedNumber: "1290/2022", date: new Date("2022-05-18") },
            ],
        },
    }, ["plot-risky-land", "plot-risky-fence"]);

    // Seeded accounts are "established" so the new-account signal only applies to accounts made during the demo.
    await User.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 90 * DAY) } });

    for (const p of await Property.find()) await refreshRisk(p);

    console.log("Seeded Dream House demo data.");
    console.log(`  Admin:   admin@dreamhouse.demo / Admin@1234`);
    console.log(`  Others:  ravi@, suresh@, kiran@, anita@, rahul@ (all @dreamhouse.demo) / ${PASSWORD}`);
    console.log(`  Listings: ${await Property.countDocuments()} (incl. 2 pre-existing duplicates and 2 plots)`);
}

module.exports = { seed };

if (require.main === module) {
    mongoose.set("strictQuery", true);
    mongoose
        .connect(config.mongoUri)
        .then(() => seed({ reset: process.argv.includes("--reset") }))
        .catch((err) => {
            console.error(err);
            process.exitCode = 1;
        })
        .finally(() => mongoose.disconnect());
}

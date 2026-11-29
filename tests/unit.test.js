const { nameMatchScore, addressMatchScore, normalizeRegistration, containsRegistration } = require("../services/textMatch");
const { analyzeMessage, redactContacts } = require("../services/scamDetector");
const { distanceMeters, ringAreaSqft, validateRing } = require("../services/geo");
const { dHash, hammingDistance, NEAR_DUPLICATE_DISTANCE } = require("../services/imageHash");
const { median } = require("../services/fairPrice");
const { checkTitleChain } = require("../services/plotCheck");
const { propertyPhoto, editedCopy, rectanglePlot } = require("../scripts/lib/demoAssets");

describe("name and address matching", () => {
    test("tolerates case, order, initials and small OCR errors", () => {
        expect(nameMatchScore("Meera Reddy", "MEERA REDDY")).toBe(1);
        expect(nameMatchScore("Dinesh Dhulipalla", "D. Dhulipalla")).toBeGreaterThanOrEqual(0.9);
        expect(nameMatchScore("Ravi Kumar", "Owner: Ravl Kumar")).toBeGreaterThanOrEqual(0.8);
        expect(nameMatchScore("Meera Reddy", "Vikram Rao")).toBeLessThan(0.5);
    });

    test("address matching ignores filler words", () => {
        expect(addressMatchScore("Flat 302, Lake View Residency, Madhapur", "Property: Lake View Residency Madhapur Hyderabad")).toBe(1);
    });

    test("registration numbers normalize across formats", () => {
        expect(normalizeRegistration("123 / 4a")).toBe(normalizeRegistration("123-4A"));
        expect(containsRegistration("TS/HYD/1/2021", "Registration No: TS / HYD / 1 / 2021")).toBe(true);
    });
});

describe("scam detector", () => {
    test("flags the army-officer token script", () => {
        const rules = analyzeMessage("I am in army, transferred, can't show the flat. Send 10000 token today, I will courier the keys").map((f) => f.rule);
        expect(rules).toEqual(expect.arrayContaining(["payment_before_visit", "cannot_show_property", "transfer_or_abroad_story", "courier_keys"]));
    });

    test("flags QR / PIN refund tricks", () => {
        expect(analyzeMessage("Scan this QR to receive your refund").map((f) => f.rule)).toContain("pin_or_qr_to_receive");
    });

    test("does not flag normal messages or paying after a visit", () => {
        expect(analyzeMessage("Is the flat available? Can I visit on Saturday?")).toEqual([]);
        expect(analyzeMessage("I will pay the deposit after the visit and agreement")).toEqual([]);
    });

    test("hides phone numbers, emails and UPI IDs", () => {
        const { text, redactions } = redactContacts("Call 98765 43210 or mail me@x.com, pay ravi@okaxis");
        expect(text).not.toMatch(/98765|me@x\.com|ravi@okaxis/);
        expect(redactions.sort()).toEqual(["email", "phone", "upi_id"]);
    });
});

describe("geo", () => {
    test("distance and plot area", () => {
        expect(Math.round(distanceMeters(17.4486, 78.3908, 17.4486, 78.3908))).toBe(0);
        expect(distanceMeters(17.4486, 78.3908, 17.385, 78.4867)).toBeGreaterThan(10000);
        const area = ringAreaSqft(rectanglePlot(17.49, 78.28, 30, 40));
        expect(Math.abs(area - 1200)).toBeLessThan(15);
    });

    test("rejects open or malformed boundaries", () => {
        expect(validateRing([[0, 0], [1, 0], [1, 1]])).toMatch(/at least 3 corners/);
        expect(validateRing([[0, 0], [1, 0], [1, 1], [0, 1]])).toMatch(/closed/);
    });
});

describe("perceptual image hash", () => {
    test("edited copies stay close, different photos stay far", async () => {
        const original = await propertyPhoto(42, "room");
        const near = hammingDistance(await dHash(original), await dHash(await editedCopy(original)));
        const far = hammingDistance(await dHash(original), await dHash(await propertyPhoto(4242, "other room")));
        expect(near).toBeLessThanOrEqual(NEAR_DUPLICATE_DISTANCE);
        expect(far).toBeGreaterThan(NEAR_DUPLICATE_DISTANCE);
    });
});

describe("fair price and title chain helpers", () => {
    test("median", () => {
        expect(median([5, 1, 3])).toBe(3);
        expect(median([4, 1, 3, 2])).toBe(2.5);
    });

    test("title chain gaps and short history", () => {
        const good = checkTitleChain(
            [
                { fromName: "A Rao", toName: "B Gupta", date: "1998-01-01" },
                { fromName: "B Gupta", toName: "Suresh Babu", date: "2019-01-01" },
            ],
            "Suresh Babu"
        );
        expect(good.complete).toBe(true);
        const bad = checkTitleChain(
            [
                { fromName: "A Rao", toName: "B Gupta", date: "2018-01-01" },
                { fromName: "Someone", toName: "C Das", date: "2022-01-01" },
            ],
            "Kiran Goud"
        );
        expect(bad.issues.join(" ")).toMatch(/Gap in ownership/);
        expect(bad.issues.join(" ")).toMatch(/does not match the seller/);
        expect(bad.issues.join(" ")).toMatch(/only 4 years/);
    });
});

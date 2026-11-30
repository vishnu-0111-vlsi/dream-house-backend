process.env.NODE_ENV = "test";
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { createApp } = require("../app");
const { seed } = require("../scripts/seed");

let mongo;
let app;

beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    mongoose.set("strictQuery", true);
    await mongoose.connect(mongo.getUri("scenario"));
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

describe("live feature test (website /demo page)", () => {
    test("the 17-step scam-prevention scenario passes every check", async () => {
        const res = await request(app).post("/api/demo/run");
        expect(res.status).toBe(200);
        const failed = res.body.events.filter((e) => e.type === "check" && !e.pass);
        expect(failed).toEqual([]);
        expect(res.body.error).toBeUndefined();
        expect(res.body.events.filter((e) => e.type === "step")).toHaveLength(17);
        expect(res.body.checks).toBeGreaterThan(40);

        const pdf = await request(app).get("/api/demo/artifacts/token-agreement.pdf");
        expect(pdf.status).toBe(200);
        expect(pdf.headers["content-type"]).toBe("application/pdf");
    });
});

// Runs the API against a throwaway in-memory MongoDB, seeded with demo data.
// Nothing to install and nothing touches a real database; data is lost when you stop it.
// Usage: npm run local
const fs = require("fs");
const path = require("path");
const { MongoMemoryServer } = require("mongodb-memory-server");
const config = require("../config");
const { start } = require("../index");
const { seed } = require("./seed");

(async () => {
    const mongo = await MongoMemoryServer.create();
    await start({ mongoUri: mongo.getUri("dreamhouse"), beforeListen: () => seed({ reset: true }) });
    console.log("In-memory demo database ready. In another terminal run: npm run demo");
    if (fs.existsSync(path.join(__dirname, "..", "frontend", "build", "index.html"))) {
        console.log(`Website: open http://localhost:${config.port} in your browser`);
    } else {
        console.log("Website: run `npm run frontend` in another terminal (or `npm run frontend:build` once to serve it from this server)");
    }
    const stop = async () => {
        await mongo.stop();
        process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
})().catch((err) => {
    console.error(err.code === "EADDRINUSE" ? err.message : err);
    process.exit(1);
});

const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const config = require("./config");
const { notFound, errorHandler } = require("./middleware/errors");

const SellerRoute = require("./controller/SellerRouter");
const BuyerRoute = require("./controller/BuyerRouter");
const Mail = require("./controller/Mail");

function createApp() {
    const app = express();
    app.use(cors());
    app.use(express.json({ limit: "1mb" }));
    app.use(express.urlencoded({ extended: true }));

    app.use("/uploads", express.static(config.paths.uploads));

    app.get("/api/health", (req, res) => res.json({ status: "ok", brand: config.brandName, demoMode: config.demoMode }));
    app.use("/api/auth", require("./routes/auth"));
    app.use("/api/properties", require("./routes/properties").router);
    app.use("/api/visits", require("./routes/visits"));
    app.use("/api/payments", require("./routes/payments"));
    app.use("/api/chat", require("./routes/chat"));
    app.use("/api/reports", require("./routes/reports"));
    app.use("/api/admin", require("./routes/admin"));
    if (config.demoMode) app.use("/api/demo", require("./routes/demo"));

    // Original endpoints, kept so the existing frontend keeps working.
    app.use("/SellerRoute", SellerRoute);
    app.use("/BuyerRoute", BuyerRoute);
    app.use("/Mail", Mail);

    // Serve the React app when it has been built (npm run frontend:build), so one server runs everything.
    const frontendBuild = path.join(__dirname, "frontend", "build");
    if (fs.existsSync(path.join(frontendBuild, "index.html"))) {
        app.use(express.static(frontendBuild));
        app.get(/^\/(?!api\/|uploads\/|SellerRoute|BuyerRoute|Mail).*/, (req, res) => res.sendFile(path.join(frontendBuild, "index.html")));
    }

    app.use(notFound);
    app.use(errorHandler);
    return app;
}

module.exports = { createApp };

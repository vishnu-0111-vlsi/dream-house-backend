// Demo-mode only: lets the website run the end-to-end scenario and the automated test suite,
// so both can be shown live in a browser during the review.
const path = require("path");
const { spawn } = require("child_process");
const express = require("express");
const { asyncHandler, HttpError } = require("../middleware/errors");
const { runScenario, RateLimitedError } = require("../scripts/lib/scenario");

const router = express.Router();
const ROOT = path.join(__dirname, "..");
let busy = false;
let artifacts = new Map();

function exclusive(fn) {
    return async (req, res) => {
        if (busy) throw new HttpError(409, "A test run is already in progress; wait for it to finish");
        busy = true;
        try {
            await fn(req, res);
        } finally {
            busy = false;
        }
    };
}

router.post(
    "/run",
    asyncHandler(
        exclusive(async (req, res) => {
            const events = [];
            const nextArtifacts = new Map();
            const push = (type) => (text) => events.push({ type, text });
            const reporter = {
                step: (title, n) => events.push({ type: "step", n, text: title }),
                ok: push("ok"),
                blocked: push("blocked"),
                info: push("info"),
                warn: push("warn"),
                heading: push("heading"),
                check: (c) => events.push({ type: "check", ...c }),
                artifact: (name, buffer, mime, label) => {
                    nextArtifacts.set(name, { buffer, mime });
                    events.push({ type: "artifact", name, mime, label, url: `/api/demo/artifacts/${name}?t=${Date.now()}` });
                },
            };
            const started = Date.now();
            let result = { checks: 0, failures: 0 };
            let error;
            try {
                result = await runScenario({ baseUrl: `http://127.0.0.1:${req.socket.localPort}`, reporter });
            } catch (err) {
                error = err instanceof RateLimitedError ? `${err.message}. Restart the server and try again.` : err.message;
                result.failures += 1;
            }
            artifacts = nextArtifacts;
            res.json({ ...result, error, durationMs: Date.now() - started, events });
        })
    )
);

router.get("/artifacts/:name", (req, res) => {
    const file = artifacts.get(req.params.name);
    if (!file) return res.status(404).json({ error: "Run the feature test first" });
    res.setHeader("Content-Type", file.mime);
    res.setHeader("Cache-Control", "no-store");
    res.send(file.buffer);
});

function runJest() {
    return new Promise((resolve, reject) => {
        let jestBin;
        try {
            jestBin = require.resolve("jest/bin/jest", { paths: [ROOT] });
        } catch (e) {
            return reject(new HttpError(501, "Jest is not installed. Run `npm install` in the project folder first."));
        }
        const child = spawn(process.execPath, [jestBin, "--runInBand", "--json", "--silent"], {
            cwd: ROOT,
            env: { ...process.env, NODE_ENV: "test", FORCE_COLOR: "0" },
        });
        let out = "";
        let err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("error", reject);
        child.on("close", () => {
            try {
                resolve(JSON.parse(out.slice(out.indexOf("{"))));
            } catch (e) {
                reject(new HttpError(500, `Could not read test results: ${err.split("\n").slice(-5).join(" ")}`));
            }
        });
    });
}

router.post(
    "/tests",
    asyncHandler(
        exclusive(async (req, res) => {
            const started = Date.now();
            const report = await runJest();
            const suites = report.testResults.map((s) => ({
                file: path.relative(ROOT, s.name).replace(/\\/g, "/"),
                status: s.status,
                message: s.status === "failed" && !s.assertionResults.length ? s.message : undefined,
                tests: s.assertionResults.map((t) => ({
                    group: t.ancestorTitles.join(" › "),
                    title: t.title,
                    status: t.status,
                    durationMs: t.duration,
                    failure: t.failureMessages?.length ? t.failureMessages.join("\n").slice(0, 1500) : undefined,
                })),
            }));
            res.json({
                passed: report.numPassedTests,
                failed: report.numFailedTests,
                total: report.numTotalTests,
                durationMs: Date.now() - started,
                suites,
            });
        })
    )
);

module.exports = router;

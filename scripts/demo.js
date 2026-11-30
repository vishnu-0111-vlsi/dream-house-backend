// End-to-end walkthrough of every trust feature, for the final review.
// Start the server first (npm run local, or npm start after npm run seed -- --reset), then: npm run demo
// Set PAUSE=1 to wait for Enter between steps while presenting.
// The same scenario runs in the browser at /demo (Live Feature Test page).
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { runScenario, RateLimitedError } = require("./lib/scenario");

const BASE = process.env.BASE_URL || "http://localhost:4000";
const OUT = path.join(__dirname, "..", "demo-output");
const PAUSE = process.env.PAUSE === "1";

const c = { bold: "\x1b[1m", dim: "\x1b[2m", green: "\x1b[32m", red: "\x1b[31m", yellow: "\x1b[33m", cyan: "\x1b[36m", reset: "\x1b[0m" };

const reporter = {
    step: (title, n) => console.log(`\n${c.bold}${c.cyan}${n}. ${title}${c.reset}`),
    ok: (msg) => console.log(`  ${c.green}✔${c.reset} ${msg}`),
    blocked: (msg) => console.log(`  ${c.red}✖ blocked:${c.reset} ${msg}`),
    info: (msg) => console.log(`  ${c.dim}${msg}${c.reset}`),
    warn: (msg) => console.log(`  ${c.yellow}⚠ ${msg}${c.reset}`),
    heading: (msg) => console.log(`  ${c.bold}${msg}${c.reset}`),
    check: ({ pass, what, expected, status, body }) => {
        if (!pass) console.log(`  ${c.red}UNEXPECTED: ${what} returned ${status} (expected ${expected})${c.reset}`, JSON.stringify(body ?? ""));
    },
    artifact: (name, buffer) => {
        fs.writeFileSync(path.join(OUT, name), buffer);
        console.log(`  ${c.dim}saved demo-output/${name}${c.reset}`);
    },
};

async function waitForEnter() {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    await new Promise((r) => rl.question(`${c.dim}  [Enter] next step${c.reset}`, () => r(rl.close())));
}

async function main() {
    fs.mkdirSync(OUT, { recursive: true });
    const health = await fetch(`${BASE}/api/health`).catch(() => null);
    if (!health || health.status !== 200) {
        console.error(`Server not reachable at ${BASE}. Start it with: npm run local`);
        process.exit(1);
    }
    console.log(`${c.bold}Dream House trust & safety demo${c.reset} ${c.dim}(${BASE})${c.reset}`);

    const { checks, failures } = await runScenario({ baseUrl: BASE, reporter, beforeStep: PAUSE ? waitForEnter : undefined });

    console.log(
        failures
            ? `\n${c.red}${failures} of ${checks} checks failed${c.reset}`
            : `\n${c.green}${c.bold}Demo complete.${c.reset} ${checks}/${checks} checks passed. Files in demo-output/`
    );
    process.exitCode = failures ? 1 : 0;
}

main().catch((err) => {
    if (err instanceof RateLimitedError) {
        console.log(`\n${c.red}${err.message}. Restart it (Ctrl+C, then npm run local) and run the demo again.${c.reset}`);
    } else {
        console.error(err);
    }
    process.exit(1);
});

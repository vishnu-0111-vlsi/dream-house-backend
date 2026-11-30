import { useEffect, useRef, useState } from "react";
import { api, errorMessage, photoUrl } from "../api";

const SPEEDS = {
    presentation: { label: "Presentation (one step every 3 s)", delay: 3000 },
    fast: { label: "Fast (show everything at once)", delay: 0 },
    manual: { label: "Manual (click Next step)", delay: null },
};

function groupBySteps(events) {
    const steps = [];
    for (const e of events) {
        if (e.type === "step") steps.push({ n: e.n, title: e.text, lines: [], checks: [], artifacts: [] });
        else if (!steps.length) continue;
        else if (e.type === "check") steps[steps.length - 1].checks.push(e);
        else if (e.type === "artifact") steps[steps.length - 1].artifacts.push(e);
        else steps[steps.length - 1].lines.push(e);
    }
    return steps;
}

function Line({ line }) {
    switch (line.type) {
        case "ok":
            return <div className="text-success">✔ {line.text}</div>;
        case "blocked":
            return (
                <div>
                    <span className="badge bg-danger me-1">Blocked</span>
                    {line.text}
                </div>
            );
        case "warn":
            return <div style={{ color: "#8a5a00" }}>⚠ {line.text}</div>;
        case "heading":
            return <div className="fw-bold mt-2">{line.text}</div>;
        default:
            return <div className="text-muted small">{line.text}</div>;
    }
}

function StepCard({ step, isNew }) {
    const failed = step.checks.filter((c) => !c.pass);
    return (
        <div className={`dh-panel mb-3 ${isNew ? "dh-step-new" : ""}`} style={{ borderLeft: `5px solid ${failed.length ? "#dc3545" : "#1f9d55"}` }}>
            <div className="d-flex justify-content-between align-items-start gap-2">
                <h5 className="mb-2">
                    {step.n}. {step.title}
                </h5>
                <span className={`badge ${failed.length ? "bg-danger" : "bg-success"}`}>
                    {failed.length ? `${failed.length} failed` : `${step.checks.length}/${step.checks.length} checks passed`}
                </span>
            </div>
            {step.lines.map((l, i) => (
                <Line key={i} line={l} />
            ))}
            {step.artifacts.length > 0 && (
                <div className="d-flex gap-3 flex-wrap mt-2">
                    {step.artifacts.map((a) => (
                        <a key={a.name} href={photoUrl(a.url)} target="_blank" rel="noreferrer" className="text-decoration-none">
                            {a.mime.startsWith("image/") ? (
                                <img src={photoUrl(a.url)} alt={a.label} style={{ height: 120, border: "1px solid #ddd", borderRadius: 6 }} />
                            ) : (
                                <span className="btn btn-outline-dark btn-sm">📄 Open PDF</span>
                            )}
                            <div className="small text-muted">{a.label}</div>
                        </a>
                    ))}
                </div>
            )}
            <details className="mt-2 small">
                <summary className="text-muted">What was checked</summary>
                <ul className="mb-0 list-unstyled">
                    {step.checks.map((c, i) => (
                        <li key={i} className={c.pass ? "text-success" : "text-danger"}>
                            {c.pass ? "✓" : "✗"} {c.what} <span className="text-muted">(expected {c.expected}, got {c.status})</span>
                            {!c.pass && c.body && <pre className="small text-danger mb-0">{JSON.stringify(c.body)}</pre>}
                        </li>
                    ))}
                </ul>
            </details>
        </div>
    );
}

function ScenarioTest() {
    const [speed, setSpeed] = useState("presentation");
    const [result, setResult] = useState(null);
    const [shown, setShown] = useState(0);
    const [running, setRunning] = useState(false);
    const [error, setError] = useState("");
    const bottomRef = useRef(null);

    const steps = result ? groupBySteps(result.events) : [];
    const done = result && shown >= steps.length;

    useEffect(() => {
        if (!result || done || SPEEDS[speed].delay == null) return;
        const t = setTimeout(() => setShown((s) => s + 1), SPEEDS[speed].delay);
        return () => clearTimeout(t);
    }, [result, shown, done, speed]);

    useEffect(() => {
        if (shown > 0 && bottomRef.current) bottomRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }, [shown]);

    const run = async () => {
        setRunning(true);
        setError("");
        setResult(null);
        setShown(0);
        try {
            const res = await api.post("/demo/run");
            setResult(res.data);
            setShown(SPEEDS[speed].delay === 0 ? Infinity : 1);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setRunning(false);
        }
    };

    const visible = steps.slice(0, shown);
    const checksSoFar = visible.reduce((n, s) => n + s.checks.length, 0);
    const failedSoFar = visible.reduce((n, s) => n + s.checks.filter((c) => !c.pass).length, 0);

    return (
        <div>
            <p className="text-muted">
                Runs the full scam-prevention story against the live server: a genuine owner and a scammer sign up, list, chat, and try to take money. Every step is checked
                automatically (expected result vs actual), so this is both a walkthrough and a test. It creates new demo users each time, so you can run it again and again.
            </p>
            <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
                <button className="btn btn-danger btn-lg" onClick={run} disabled={running}>
                    {running ? "Running all checks..." : result ? "▶ Run again" : "▶ Run feature test"}
                </button>
                <select className="form-select" style={{ maxWidth: 300 }} value={speed} onChange={(e) => setSpeed(e.target.value)}>
                    {Object.entries(SPEEDS).map(([k, v]) => (
                        <option key={k} value={k}>
                            {v.label}
                        </option>
                    ))}
                </select>
                {result && !done && (
                    <>
                        <button className="btn btn-outline-danger" onClick={() => setShown((s) => s + 1)}>
                            Next step →
                        </button>
                        <button className="btn btn-link" onClick={() => setShown(Infinity)}>
                            Show all
                        </button>
                    </>
                )}
            </div>
            {running && <div className="alert alert-info">Running... (the first run can take up to a minute while OCR loads)</div>}
            {error && <div className="alert alert-danger">{error}</div>}
            {result?.error && <div className="alert alert-danger">The run stopped early: {result.error}</div>}

            {result && (
                <div className="dh-panel mb-3 sticky-top" style={{ top: 0, zIndex: 5 }}>
                    <div className="d-flex justify-content-between flex-wrap gap-2 mb-1">
                        <strong>
                            Step {Math.min(shown, steps.length)} of {steps.length}
                        </strong>
                        <span>
                            {done ? (
                                result.failures ? (
                                    <span className="badge bg-danger fs-6">{result.failures} of {result.checks} checks failed</span>
                                ) : (
                                    <span className="badge bg-success fs-6">
                                        All {result.checks} checks passed in {(result.durationMs / 1000).toFixed(1)} s
                                    </span>
                                )
                            ) : (
                                <span className="text-muted">
                                    {checksSoFar - failedSoFar}/{checksSoFar} checks passed so far
                                </span>
                            )}
                        </span>
                    </div>
                    <div className="progress" style={{ height: 8 }}>
                        <div className={`progress-bar ${failedSoFar ? "bg-danger" : "bg-success"}`} style={{ width: `${(Math.min(shown, steps.length) / steps.length) * 100}%` }} />
                    </div>
                </div>
            )}

            {visible.map((s, i) => (
                <StepCard key={s.n} step={s} isNew={i === visible.length - 1 && !done} />
            ))}
            <div ref={bottomRef} />
        </div>
    );
}

function UnitTests() {
    const [result, setResult] = useState(null);
    const [running, setRunning] = useState(false);
    const [error, setError] = useState("");

    const run = async () => {
        setRunning(true);
        setError("");
        try {
            const res = await api.post("/demo/tests");
            setResult(res.data);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setRunning(false);
        }
    };

    return (
        <div>
            <p className="text-muted">
                Runs the project's automated test suite (<code>npm test</code>, Jest): unit tests for the matching, image hashing, geo and scam-detection logic, and API
                tests for the whole flow against a separate in-memory database.
            </p>
            <button className="btn btn-danger btn-lg mb-3" onClick={run} disabled={running}>
                {running ? "Running tests..." : result ? "▶ Run again" : "▶ Run automated tests"}
            </button>
            {error && <div className="alert alert-danger">{error}</div>}
            {result && (
                <>
                    <div className={`alert ${result.failed ? "alert-danger" : "alert-success"}`}>
                        <strong>
                            {result.passed} of {result.total} tests passed
                        </strong>{" "}
                        in {(result.durationMs / 1000).toFixed(1)} s{result.failed ? `, ${result.failed} failed` : ""}
                    </div>
                    {result.suites.map((s) => (
                        <div key={s.file} className="dh-panel mb-3">
                            <h6>
                                {s.file} <span className={`badge ${s.status === "passed" ? "bg-success" : "bg-danger"}`}>{s.status}</span>
                            </h6>
                            {s.message && <pre className="small text-danger">{s.message}</pre>}
                            <table className="table table-sm small mb-0">
                                <tbody>
                                    {s.tests.map((t, i) => (
                                        <tr key={i}>
                                            <td style={{ width: 24 }} className={t.status === "passed" ? "text-success" : "text-danger"}>
                                                {t.status === "passed" ? "✓" : "✗"}
                                            </td>
                                            <td className="text-muted">{t.group}</td>
                                            <td>
                                                {t.title}
                                                {t.failure && <pre className="small text-danger mb-0">{t.failure}</pre>}
                                            </td>
                                            <td className="text-end text-muted">{t.durationMs != null ? `${t.durationMs} ms` : ""}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
                </>
            )}
        </div>
    );
}

export function FeatureTest() {
    const [tab, setTab] = useState("scenario");
    return (
        <div className="dh-page py-4">
            <div className="container" style={{ maxWidth: 1000 }}>
                <h2>Live Feature Test</h2>
                <ul className="nav nav-tabs mb-3">
                    <li className="nav-item">
                        <button className={`nav-link ${tab === "scenario" ? "active" : "text-danger"}`} onClick={() => setTab("scenario")}>
                            Scam-prevention walkthrough (17 steps)
                        </button>
                    </li>
                    <li className="nav-item">
                        <button className={`nav-link ${tab === "unit" ? "active" : "text-danger"}`} onClick={() => setTab("unit")}>
                            Automated test suite
                        </button>
                    </li>
                </ul>
                <div style={{ display: tab === "scenario" ? "block" : "none" }}>
                    <ScenarioTest />
                </div>
                <div style={{ display: tab === "unit" ? "block" : "none" }}>
                    <UnitTests />
                </div>
            </div>
        </div>
    );
}

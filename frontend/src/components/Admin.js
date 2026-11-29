import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage, formatDate, openProtectedFile, protectedObjectUrl } from "../api";
import { RiskPill, StatusBadge } from "./Trust";

const pct = (n) => (n == null ? "-" : `${Math.round(n * 100)}%`);

function useLoad(path) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const load = () =>
        api.get(path)
            .then((r) => {
                setData(r.data);
                setError("");
            })
            .catch((e) => setError(errorMessage(e)));
    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [path]);
    return { data, error, load };
}

function Stats({ refreshKey }) {
    const { data, load } = useLoad("/admin/stats");
    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshKey]);
    if (!data) return null;
    const cards = [
        ["Active listings", data.listings],
        ["Pending verifications", data.pendingVerifications],
        ["High-risk listings", data.highRisk],
        ["Flagged duplicates", data.flaggedDuplicates],
        ["Open reports", data.openReports],
        ["Tokens in escrow", data.heldTokens],
        ["Blacklist entries", data.blacklisted],
        ["Scam messages", data.flaggedMessages],
    ];
    return (
        <div className="row g-2 mb-3">
            {cards.map(([label, n]) => (
                <div className="col-6 col-md-3" key={label}>
                    <div className="dh-stat">
                        <div className="num">{n}</div>
                        <div className="small text-muted">{label}</div>
                    </div>
                </div>
            ))}
        </div>
    );
}

function Verifications({ onChange }) {
    const { data, error, load } = useLoad("/admin/verifications?status=pending");
    const [preview, setPreview] = useState(null);
    const [reasons, setReasons] = useState({});
    const [notice, setNotice] = useState(null);

    const view = async (p, d) => {
        try {
            if (d.mimeType === "application/pdf") return openProtectedFile(`/admin/properties/${p.id}/documents/${d.id}`);
            setPreview({ title: `${p.title} - ${d.docType}`, url: await protectedObjectUrl(`/admin/properties/${p.id}/documents/${d.id}`) });
        } catch (err) {
            setNotice({ ok: false, text: errorMessage(err) });
        }
    };

    const decide = async (p, decision) => {
        try {
            const res = await api.post(`/admin/properties/${p.id}/verify`, { decision, reason: reasons[p.id] });
            setNotice({ ok: true, text: `"${p.title}" ${decision}. Risk now ${res.data.risk.score} (${res.data.risk.level}).` });
            load();
            onChange();
        } catch (err) {
            setNotice({ ok: false, text: errorMessage(err) });
        }
    };

    return (
        <div>
            {error && <div className="alert alert-danger">{error}</div>}
            {notice && <div className={`alert alert-${notice.ok ? "success" : "danger"}`}>{notice.text}</div>}
            {data && !data.items.length && <p className="text-muted">No documents waiting for review.</p>}
            {data?.items.map((p) => (
                <div key={p.id} className="dh-panel mb-3">
                    <div className="d-flex justify-content-between">
                        <div>
                            <h6 className="mb-0"><Link to={`/properties/${p.id}`}>{p.title}</Link></h6>
                            <div className="small text-muted">{p.address} · reg. no. {p.registrationNumber || "-"}</div>
                            <div className="small">Owner: {p.owner.name} (name on ID: {p.owner.nameOnId || "-"}, KYC {p.owner.kyc || "none"})</div>
                        </div>
                        <RiskPill risk={p.risk} />
                    </div>
                    <table className="table table-sm small mt-2 mb-2">
                        <thead>
                            <tr><th>Document</th><th>OCR</th><th>Name match</th><th>Address match</th><th>Reg. no. found</th><th></th></tr>
                        </thead>
                        <tbody>
                            {p.documents.map((d) => (
                                <tr key={d.id}>
                                    <td>{d.docType}</td>
                                    <td>{d.ocr.status}</td>
                                    <td>{pct(d.ocr.nameMatchScore)}</td>
                                    <td>{pct(d.ocr.addressMatchScore)}</td>
                                    <td>{d.ocr.surveyNumberFound == null ? "-" : d.ocr.surveyNumberFound ? "yes" : "no"}</td>
                                    <td>
                                        {d.purged ? <span className="text-muted">deleted</span> : <button className="btn btn-link btn-sm p-0" onClick={() => view(p, d)}>View (watermarked, logged)</button>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <div className="d-flex gap-2 flex-wrap">
                        <button className="btn btn-success btn-sm" onClick={() => decide(p, "verified")}>Verify ownership</button>
                        <input className="form-control form-control-sm" style={{ maxWidth: 300 }} placeholder="Reason (needed to reject)" value={reasons[p.id] || ""} onChange={(e) => setReasons({ ...reasons, [p.id]: e.target.value })} />
                        <button className="btn btn-outline-danger btn-sm" onClick={() => decide(p, "rejected")}>Reject</button>
                    </div>
                </div>
            ))}
            {preview && (
                <div className="modal d-block" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setPreview(null)}>
                    <div className="modal-dialog modal-xl" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-content">
                            <div className="modal-header">
                                <h6 className="modal-title">{preview.title}</h6>
                                <button className="btn-close" onClick={() => setPreview(null)} />
                            </div>
                            <div className="modal-body text-center">
                                <img src={preview.url} alt="document" style={{ maxWidth: "100%", maxHeight: "75vh" }} />
                                <div className="small text-muted mt-2">This view was added to the audit log.</div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function Reports({ onChange }) {
    const { data, error, load } = useLoad("/admin/reports?status=open");
    const [opts, setOpts] = useState({});
    const [notice, setNotice] = useState(null);

    const resolve = async (r, decision) => {
        const o = opts[r._id] || { blockListing: true, blacklistOwner: true };
        try {
            const res = await api.post(`/admin/reports/${r._id}/resolve`, { decision, ...o });
            setNotice({
                ok: true,
                text: `Report ${decision}.${res.data.blacklistEntries ? ` ${res.data.blacklistEntries} blacklist entries added.` : ""}${res.data.refundedTokens ? ` ${res.data.refundedTokens} token(s) refunded.` : ""}`,
            });
            load();
            onChange();
        } catch (err) {
            setNotice({ ok: false, text: errorMessage(err) });
        }
    };

    return (
        <div>
            {error && <div className="alert alert-danger">{error}</div>}
            {notice && <div className={`alert alert-${notice.ok ? "success" : "danger"}`}>{notice.text}</div>}
            {data && !data.items.length && <p className="text-muted">No open reports.</p>}
            {data?.items.map((r) => {
                const o = opts[r._id] || { blockListing: true, blacklistOwner: true };
                const setO = (k) => (e) => setOpts({ ...opts, [r._id]: { ...o, [k]: e.target.checked } });
                return (
                    <div key={r._id} className="dh-panel mb-3">
                        <h6 className="mb-0">{r.reason.replace(/_/g, " ")} · <Link to={`/properties/${r.property?._id}`}>{r.property?.title}</Link> <StatusBadge status={r.property?.status} /></h6>
                        <div className="small text-muted">
                            by {r.reporter?.name} against {r.reportedUser?.name} ({r.reportedUser?.email}) · {formatDate(r.createdAt)}
                        </div>
                        {r.details && <p className="small mb-1">"{r.details}"</p>}
                        <div className="d-flex gap-3 flex-wrap align-items-center mt-2">
                            <div className="form-check">
                                <input className="form-check-input" type="checkbox" id={`b${r._id}`} checked={o.blockListing} onChange={setO("blockListing")} />
                                <label className="form-check-label small" htmlFor={`b${r._id}`}>Block listing</label>
                            </div>
                            <div className="form-check">
                                <input className="form-check-input" type="checkbox" id={`k${r._id}`} checked={o.blacklistOwner} onChange={setO("blacklistOwner")} />
                                <label className="form-check-label small" htmlFor={`k${r._id}`}>Blacklist owner (phone, email, bank, photos)</label>
                            </div>
                            <button className="btn btn-danger btn-sm" onClick={() => resolve(r, "confirmed")}>Confirm fraud</button>
                            <button className="btn btn-outline-secondary btn-sm" onClick={() => resolve(r, "dismissed")}>Dismiss</button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function Duplicates({ onChange }) {
    const { data, error, load } = useLoad("/admin/duplicates");
    const [notice, setNotice] = useState(null);

    const resolve = async (g) => {
        try {
            const res = await api.post("/admin/duplicates/resolve", { keepId: g.keep, removeIds: g.remove });
            setNotice({ ok: true, text: `Kept the oldest listing and removed ${res.data.removed}.` });
            load();
            onChange();
        } catch (err) {
            setNotice({ ok: false, text: errorMessage(err) });
        }
    };

    const clear = async (id) => {
        try {
            await api.post(`/admin/duplicates/${id}/clear`);
            load();
            onChange();
        } catch (err) {
            setNotice({ ok: false, text: errorMessage(err) });
        }
    };

    return (
        <div>
            {error && <div className="alert alert-danger">{error}</div>}
            {notice && <div className={`alert alert-${notice.ok ? "success" : "danger"}`}>{notice.text}</div>}
            <h6>Duplicate groups found by scanning all listings</h6>
            {data && !data.groups.length && <p className="text-muted small">No duplicate groups.</p>}
            {data?.groups.map((g, i) => (
                <div key={i} className="dh-panel mb-2">
                    <div className="small mb-1">Reasons: {g.reasons.join("; ")}</div>
                    <ul className="small mb-2">
                        {g.listings.map((l) => (
                            <li key={l.id}>
                                <Link to={`/properties/${l.id}`}>{l.title}</Link> <StatusBadge status={l.status} /> listed {formatDate(l.createdAt)} {String(l.id) === String(g.keep) && <strong>(oldest, keep)</strong>}
                            </li>
                        ))}
                    </ul>
                    <button className="btn btn-danger btn-sm" onClick={() => resolve(g)}>Keep oldest, remove others</button>
                </div>
            ))}
            <h6 className="mt-3">Flagged when listed (weak matches)</h6>
            {data && !data.flaggedOnCreate.length && <p className="text-muted small">None.</p>}
            {data?.flaggedOnCreate.map((p) => (
                <div key={p._id} className="dh-panel mb-2 small d-flex justify-content-between align-items-center">
                    <div>
                        <Link to={`/properties/${p._id}`}>{p.title}</Link>: {p.duplicateReview.reasons.join("; ")}
                    </div>
                    <button className="btn btn-outline-secondary btn-sm" onClick={() => clear(p._id)}>Not a duplicate</button>
                </div>
            ))}
        </div>
    );
}

function FlaggedMessages() {
    const { data, error } = useLoad("/admin/flagged-messages");
    return (
        <div>
            {error && <div className="alert alert-danger">{error}</div>}
            {data && !data.items.length && <p className="text-muted">No flagged messages.</p>}
            {data?.items.map((m) => (
                <div key={m._id} className="dh-panel mb-2 small">
                    <div className="mb-1">
                        <strong>{m.sender?.name}</strong> ({m.sender?.email}, {m.sender?.role}, red flags: {m.sender?.redFlagCount}) · {formatDate(m.createdAt)}
                    </div>
                    <div className="mb-1">"{m.text}"</div>
                    {m.flags.map((f) => (
                        <span key={f.rule} className={`badge me-1 ${f.severity === "high" ? "bg-danger" : f.severity === "medium" ? "bg-warning text-dark" : "bg-secondary"}`}>
                            {f.rule.replace(/_/g, " ")}
                        </span>
                    ))}
                </div>
            ))}
        </div>
    );
}

function BlacklistTab() {
    const { data, error, load } = useLoad("/admin/blacklist");
    const [entry, setEntry] = useState({ kind: "phone", value: "", reason: "" });
    const [notice, setNotice] = useState(null);
    const add = async (e) => {
        e.preventDefault();
        try {
            await api.post("/admin/blacklist", entry);
            setEntry({ ...entry, value: "", reason: "" });
            setNotice(null);
            load();
        } catch (err) {
            setNotice(errorMessage(err));
        }
    };
    return (
        <div>
            {error && <div className="alert alert-danger">{error}</div>}
            {notice && <div className="alert alert-danger">{notice}</div>}
            <form onSubmit={add} className="d-flex gap-2 mb-3 flex-wrap">
                <select className="form-select form-select-sm" style={{ maxWidth: 150 }} value={entry.kind} onChange={(e) => setEntry({ ...entry, kind: e.target.value })}>
                    <option value="phone">Phone</option>
                    <option value="email">Email</option>
                    <option value="bank_account">Bank account</option>
                    <option value="photo_hash">Photo hash</option>
                </select>
                <input className="form-control form-control-sm" style={{ maxWidth: 220 }} placeholder="Value" required value={entry.value} onChange={(e) => setEntry({ ...entry, value: e.target.value })} />
                <input className="form-control form-control-sm" style={{ maxWidth: 260 }} placeholder="Reason" value={entry.reason} onChange={(e) => setEntry({ ...entry, reason: e.target.value })} />
                <button className="btn btn-danger btn-sm">Add</button>
            </form>
            <table className="table table-sm small">
                <thead><tr><th>Kind</th><th>Value</th><th>Reason</th><th>Added</th></tr></thead>
                <tbody>
                    {data?.items.map((b) => (
                        <tr key={b._id}>
                            <td>{b.kind}</td>
                            <td className="text-break">{b.value}</td>
                            <td>{b.reason}</td>
                            <td>{formatDate(b.createdAt)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function AuditLog() {
    const { data, error } = useLoad("/admin/audit-logs");
    return (
        <div>
            {error && <div className="alert alert-danger">{error}</div>}
            <table className="table table-sm small">
                <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th></tr></thead>
                <tbody>
                    {data?.items.map((a) => (
                        <tr key={a._id}>
                            <td>{formatDate(a.createdAt)}</td>
                            <td>{a.actor?.name}</td>
                            <td>{a.action.replace(/_/g, " ")}</td>
                            <td>{a.targetType} {String(a.targetId).slice(-6)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

const TABS = [
    ["verifications", "Document reviews", Verifications],
    ["reports", "Reports", Reports],
    ["duplicates", "Duplicates", Duplicates],
    ["messages", "Scam messages", FlaggedMessages],
    ["blacklist", "Blacklist", BlacklistTab],
    ["audit", "Audit log", AuditLog],
];

export function Admin() {
    const [tab, setTab] = useState("verifications");
    const [refreshKey, setRefreshKey] = useState(0);
    const Current = TABS.find((t) => t[0] === tab)[2];
    return (
        <div className="dh-page py-4">
            <div className="container">
                <h2>Admin dashboard</h2>
                <Stats refreshKey={refreshKey} />
                <ul className="nav nav-tabs mb-3">
                    {TABS.map(([key, label]) => (
                        <li className="nav-item" key={key}>
                            <button className={`nav-link ${tab === key ? "active" : "text-danger"}`} onClick={() => setTab(key)}>
                                {label}
                            </button>
                        </li>
                    ))}
                </ul>
                <Current key={tab} onChange={() => setRefreshKey((k) => k + 1)} />
            </div>
        </div>
    );
}

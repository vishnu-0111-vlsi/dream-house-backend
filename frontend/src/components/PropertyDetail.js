import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errorMessage, formatDate, formatINR, photoUrl } from "../api";
import { useAuth } from "../auth";
import { Badges, FairPrice, RiskMeter, StatusBadge } from "./Trust";

const REPORT_REASONS = [
    ["fake_listing", "Fake listing"],
    ["asked_payment_before_visit", "Asked for payment before a visit"],
    ["not_owner", "Not the real owner"],
    ["duplicate", "Duplicate listing"],
    ["wrong_details", "Wrong details"],
    ["other", "Other"],
];

function PlotReport({ propertyId }) {
    const [report, setReport] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
        api.get(`/properties/${propertyId}/plot-report`).then((r) => setReport(r.data)).catch((e) => setError(errorMessage(e)));
    }, [propertyId]);
    if (error) return <div className="alert alert-danger">{error}</div>;
    if (!report) return <p className="text-muted">Loading plot report...</p>;
    const { landRecord, layout, area, titleChain, flags, checklist } = report;
    return (
        <div className="dh-panel mt-3">
            <h5>Plot verification pack</h5>
            <div className="row small g-3">
                <div className="col-md-6">
                    <strong>Land record</strong>
                    {landRecord.found ? (
                        <ul className="mb-0">
                            <li>Recorded owner: {landRecord.recordedOwner} (match {Math.round(landRecord.ownerMatchScore * 100)}%)</li>
                            <li>Land use: {landRecord.landUse}</li>
                            <li>Active charges: {landRecord.activeEncumbrances.length ? landRecord.activeEncumbrances.map((e) => `${e.kind} (${e.holder})`).join(", ") : "none"}</li>
                        </ul>
                    ) : (
                        <p className="mb-0">Survey number not found.</p>
                    )}
                </div>
                <div className="col-md-6">
                    <strong>Layout approval</strong>
                    <ul className="mb-0">
                        <li>Provided: {layout.provided ? "yes" : "no"}</li>
                        {layout.provided && <li>Found: {layout.found ? `${layout.authority}, ${layout.layoutName}` : "no"}</li>}
                        {layout.found && <li>Covers this survey number: {layout.coversThisSurveyNumber ? "yes" : "no"}</li>}
                    </ul>
                </div>
                <div className="col-md-6">
                    <strong>Area</strong>
                    <p className="mb-0">
                        Declared {area.declaredSqft ?? "-"} sq ft, mapped {area.mappedSqft ?? "-"} sq ft
                    </p>
                </div>
                <div className="col-md-6">
                    <strong>Title history</strong>
                    <p className="mb-0">{titleChain.coveredYears != null ? `${titleChain.coveredYears} years covered` : "-"}</p>
                </div>
            </div>
            <div className="mt-3">
                {flags.length ? (
                    flags.map((f, i) => (
                        <div key={i} className={`alert alert-${f.severity === "high" ? "danger" : "warning"} py-1 mb-1 small`}>
                            <strong>{f.severity}:</strong> {f.message}
                        </div>
                    ))
                ) : (
                    <div className="alert alert-success py-1 small mb-1">All plot checks passed</div>
                )}
            </div>
            <div className="mt-2 small">
                <strong>Check it yourself on official portals:</strong>
                <ul className="mb-0">
                    {checklist.map((c) => (
                        <li key={c.key + c.url}>
                            <a href={c.url} target="_blank" rel="noreferrer">{c.label}</a> {c.sellerProvided && <span className="badge bg-success">seller provided</span>}
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

export function PropertyDetail() {
    const { id } = useParams();
    const { user } = useAuth();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [photo, setPhoto] = useState(0);
    const [visitAt, setVisitAt] = useState("");
    const [report, setReport] = useState({ reason: "fake_listing", details: "" });
    const [notice, setNotice] = useState(null);

    const load = () =>
        api.get(`/properties/${id}`).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));

    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    if (error) return <div className="container py-5"><div className="alert alert-danger">{error}</div></div>;
    if (!data) return <div className="container py-5 text-muted">Loading...</div>;

    const { property: p, fairPrice, risk } = data;
    const isOwner = user && p.owner && String(user.id) === String(p.owner.id);
    const canAct = user && !isOwner && user.role !== "admin";

    const act = async (fn) => {
        setNotice(null);
        try {
            await fn();
        } catch (err) {
            setNotice({ ok: false, text: errorMessage(err) });
        }
    };

    const startChat = () =>
        act(async () => {
            const res = await api.post("/chat/conversations", { propertyId: p.id });
            navigate(`/chat/${res.data.conversation._id}`);
        });

    const bookVisit = (e) => {
        e.preventDefault();
        act(async () => {
            await api.post("/visits", { propertyId: p.id, scheduledAt: new Date(visitAt).toISOString() });
            setNotice({ ok: true, text: "Visit requested. The owner confirms it, then you both check in at the property.", link: "/visits" });
        });
    };

    const fileReport = (e) => {
        e.preventDefault();
        act(async () => {
            const res = await api.post("/reports", { propertyId: p.id, ...report });
            setNotice({ ok: true, text: `Report filed. The listing's risk is now ${res.data.risk.score} (${res.data.risk.level}). Our team will review it.` });
            load();
        });
    };

    return (
        <div className="dh-page py-4">
            <div className="container">
                <Link to="/properties" className="small">← Back to search</Link>
                <div className="row g-4 mt-1">
                    <div className="col-lg-7">
                        {p.photos.length ? <img className="dh-photo-main" src={photoUrl(p.photos[photo])} alt={p.title} /> : <div className="dh-photo-main" />}
                        <div className="d-flex gap-2 mt-2">
                            {p.photos.map((ph, i) => (
                                <img key={ph} src={photoUrl(ph)} alt="" className={`dh-photo-thumb ${i === photo ? "active" : ""}`} onClick={() => setPhoto(i)} />
                            ))}
                        </div>
                        <div className="dh-panel mt-3">
                            <h3 className="mb-1">{p.title}</h3>
                            <div className="text-muted mb-2">
                                {p.address}, {p.locality}, {p.city}
                            </div>
                            <h4>
                                {formatINR(p.price)}
                                {p.listingType === "rent" && <small className="text-muted"> / month</small>} <StatusBadge status={p.status} />
                            </h4>
                            <div className="mb-2">
                                <Badges badges={p.badges} />
                            </div>
                            <p className="mb-2">{p.description}</p>
                            <div className="small text-muted">
                                {p.category} {p.bhk ? `· ${p.bhk} BHK` : ""} {p.areaSqft ? `· ${p.areaSqft} sq ft` : ""} {p.furnishing ? `· ${p.furnishing} furnished` : ""}
                                {p.vastuCompliant ? " · Vastu compliant" : ""}
                                {p.amenities?.length ? ` · ${p.amenities.join(", ")}` : ""}
                            </div>
                        </div>
                        {p.category === "plot" && <PlotReport propertyId={p.id} />}
                    </div>

                    <div className="col-lg-5">
                        <div className="dh-panel mb-3">
                            <RiskMeter risk={risk} />
                            {risk.reasons?.length > 0 && (
                                <ul className="small text-danger mt-2 mb-1">
                                    {risk.reasons.map((r) => <li key={r}>{r}</li>)}
                                </ul>
                            )}
                            {risk.positives?.length > 0 && (
                                <ul className="small text-success mb-0">
                                    {risk.positives.map((r) => <li key={r}>{r}</li>)}
                                </ul>
                            )}
                        </div>
                        <div className="mb-3">
                            <FairPrice fairPrice={fairPrice} />
                        </div>
                        {p.owner && (
                            <div className="dh-panel mb-3">
                                <h6>Owner</h6>
                                <div>{p.owner.name}</div>
                                <div className="small">
                                    {p.owner.identityVerified ? "✔ ID verified" : "✖ ID not verified"} · {p.owner.bankVerified ? "✔ Bank verified" : "✖ Bank not verified"}
                                </div>
                                <div className="small text-muted">Member since {formatDate(p.owner.memberSince)}</div>
                                <div className="small text-muted mt-1">Contact details are hidden. Talk through in-app chat, which warns you about scam scripts.</div>
                            </div>
                        )}

                        {notice && (
                            <div className={`alert alert-${notice.ok ? "success" : "danger"}`}>
                                {notice.text} {notice.link && <Link to={notice.link}>Go to visits</Link>}
                            </div>
                        )}

                        {!user && (
                            <div className="dh-panel">
                                <Link to="/buyerlogin" state={{ from: `/properties/${p.id}` }}>Log in</Link> to chat with the owner, book a visit or report this listing.
                            </div>
                        )}
                        {isOwner && <div className="alert alert-info">This is your listing.</div>}

                        {canAct && (
                            <>
                                <div className="dh-panel mb-3">
                                    <button className="btn btn-danger w-100 mb-3" onClick={startChat}>
                                        💬 Chat with owner
                                    </button>
                                    <form onSubmit={bookVisit}>
                                        <label className="form-label">Book a visit</label>
                                        <div className="input-group">
                                            <input type="datetime-local" className="form-control" required value={visitAt} onChange={(e) => setVisitAt(e.target.value)} />
                                            <button className="btn btn-outline-danger" disabled={p.status !== "active"}>Request visit</button>
                                        </div>
                                        <div className="small text-muted mt-1">No visit, no pay: tokens unlock only after a verified in-person visit.</div>
                                    </form>
                                </div>
                                <details className="dh-panel">
                                    <summary className="text-danger">Report this listing</summary>
                                    <form onSubmit={fileReport} className="mt-2">
                                        <select className="form-select mb-2" value={report.reason} onChange={(e) => setReport({ ...report, reason: e.target.value })}>
                                            {REPORT_REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                        </select>
                                        <textarea className="form-control mb-2" rows={2} placeholder="What happened?" value={report.details} onChange={(e) => setReport({ ...report, details: e.target.value })} />
                                        <button className="btn btn-outline-danger btn-sm">Submit report</button>
                                    </form>
                                </details>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

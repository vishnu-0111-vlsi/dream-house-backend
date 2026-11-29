import "./Trust.css";

const BADGE_LABELS = {
    verified_owner: { label: "Verified Owner", icon: "✔", cls: "bg-success" },
    identity_verified: { label: "ID Verified", icon: "🪪", cls: "bg-primary" },
    bank_verified: { label: "Bank Verified", icon: "🏦", cls: "bg-info text-dark" },
    signature: { label: "Signature", icon: "★", cls: "bg-warning text-dark" },
};

export function Badges({ badges = [] }) {
    if (!badges.length) return <span className="badge bg-secondary">No verification yet</span>;
    return (
        <span className="d-inline-flex flex-wrap gap-1">
            {badges.map((b) => {
                const info = BADGE_LABELS[b] || { label: b, icon: "", cls: "bg-secondary" };
                return (
                    <span key={b} className={`badge ${info.cls}`}>
                        {info.icon} {info.label}
                    </span>
                );
            })}
        </span>
    );
}

const LEVEL_CLASS = { low: "risk-low", medium: "risk-medium", high: "risk-high" };

export function RiskPill({ risk }) {
    if (!risk) return null;
    return (
        <span className={`risk-pill ${LEVEL_CLASS[risk.level] || ""}`} title={(risk.reasons || []).join("\n")}>
            Trust {100 - risk.score}/100 · {risk.level} risk
        </span>
    );
}

export function RiskMeter({ risk }) {
    if (!risk) return null;
    const trust = 100 - risk.score;
    return (
        <div>
            <div className="d-flex justify-content-between mb-1">
                <strong>Trust score</strong>
                <span className={`risk-pill ${LEVEL_CLASS[risk.level]}`}>
                    {trust}/100 · {risk.level} risk
                </span>
            </div>
            <div className="progress" style={{ height: 10 }}>
                <div className={`progress-bar ${LEVEL_CLASS[risk.level]}-bar`} style={{ width: `${trust}%` }} />
            </div>
        </div>
    );
}

const FAIR_CLASS = { below_market: "warning", above_market: "secondary", fair: "success", insufficient_data: "light" };

export function FairPrice({ fairPrice }) {
    if (!fairPrice) return null;
    return (
        <div className={`alert alert-${FAIR_CLASS[fairPrice.label] || "light"} mb-0`}>
            <strong>Fair price check: </strong>
            {fairPrice.message}
            {fairPrice.marketMedian ? (
                <div className="small mt-1">
                    Typical {fairPrice.basis === "price_per_sqft" ? "price per sq ft" : "price"} nearby: ₹
                    {fairPrice.marketMedian.toLocaleString("en-IN")} (from {fairPrice.sampleSize} listings)
                </div>
            ) : null}
        </div>
    );
}

export function StatusBadge({ status }) {
    const cls =
        {
            verified: "bg-success",
            pending: "bg-warning text-dark",
            rejected: "bg-danger",
            unsubmitted: "bg-secondary",
            active: "bg-success",
            reserved: "bg-warning text-dark",
            closed: "bg-dark",
            blocked: "bg-danger",
            requested: "bg-warning text-dark",
            confirmed: "bg-primary",
            completed: "bg-success",
            cancelled: "bg-secondary",
            held: "bg-warning text-dark",
            released: "bg-success",
            refunded: "bg-secondary",
            open: "bg-warning text-dark",
            dismissed: "bg-secondary",
        }[status] || "bg-secondary";
    return <span className={`badge ${cls}`}>{status}</span>;
}

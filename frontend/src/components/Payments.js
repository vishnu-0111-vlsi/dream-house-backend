import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage, formatDate, formatINR, openProtectedFile } from "../api";
import { useAuth } from "../auth";
import { StatusBadge } from "./Trust";

function PaymentCard({ payment, me, onChange }) {
    const role = String(payment.buyer) === String(me.id) ? "buyer" : "owner";
    const [name, setName] = useState("");
    const [notice, setNotice] = useState(null);
    const agreement = payment.agreement || {};
    const iSigned = Boolean(agreement[`${role}SignedAt`]);

    const act = async (fn) => {
        setNotice(null);
        try {
            const text = await fn();
            if (text) setNotice({ ok: true, text });
            onChange();
        } catch (err) {
            setNotice({ ok: false, text: errorMessage(err) });
        }
    };

    const sign = (e) => {
        e.preventDefault();
        act(async () => {
            const res = await api.post(`/payments/${payment._id}/sign`, { fullName: name });
            return res.data.payment.status === "released" ? "Both signed. Token released to the owner's verified account." : "Signed. Waiting for the other party.";
        });
    };

    const cancel = () => {
        if (!window.confirm("Cancel and refund the token?")) return;
        act(async () => {
            await api.post(`/payments/${payment._id}/cancel`, { reason: `Cancelled by ${role}` });
            return "Token refunded.";
        });
    };

    const pdf = () =>
        act(async () => {
            await openProtectedFile(`/payments/${payment._id}/agreement.pdf`);
        });

    return (
        <div className="dh-panel mb-3">
            <div className="d-flex justify-content-between flex-wrap gap-2">
                <div>
                    <h6 className="mb-0">
                        <Link to={`/properties/${payment.property?._id}`}>{payment.property?.title}</Link>
                    </h6>
                    <div className="small text-muted">
                        {payment.kind} of {formatINR(payment.amount)} · ref {payment.simulatedRef} · {formatDate(payment.createdAt)} · you are the {role}
                    </div>
                </div>
                <div><StatusBadge status={payment.status} /></div>
            </div>
            <div className="small mt-2">
                Payee: "{payment.payee?.holderName}" XXXX{payment.payee?.accountLast4} (name match {Math.round((payment.payee?.nameMatchScore || 0) * 100)}%)
            </div>
            <div className="small">
                Buyer signature: {agreement.buyerSignedAt ? `✔ "${agreement.buyerSignature}" at ${formatDate(agreement.buyerSignedAt)}` : "pending"} · Owner signature:{" "}
                {agreement.ownerSignedAt ? `✔ "${agreement.ownerSignature}" at ${formatDate(agreement.ownerSignedAt)}` : "pending"}
            </div>
            <details className="small mt-1">
                <summary>History</summary>
                <ul className="mb-0">
                    {payment.history?.map((h, i) => (
                        <li key={i}>
                            {formatDate(h.at)}: {h.note}
                        </li>
                    ))}
                </ul>
            </details>

            {notice && <div className={`alert alert-${notice.ok ? "success" : "danger"} py-2 mt-2 mb-0`}>{notice.text}</div>}

            <div className="d-flex flex-wrap gap-2 mt-2 align-items-center">
                {payment.status === "held" && !iSigned && (
                    <form onSubmit={sign} className="input-group input-group-sm" style={{ maxWidth: 420 }}>
                        <input className="form-control" placeholder={`Type your full name (${me.name}) to sign`} value={name} onChange={(e) => setName(e.target.value)} />
                        <button className="btn btn-danger">E-sign agreement</button>
                    </form>
                )}
                {payment.status === "held" && <button className="btn btn-outline-secondary btn-sm" onClick={cancel}>Cancel & refund</button>}
                <button className="btn btn-outline-dark btn-sm" onClick={pdf}>📄 Agreement PDF</button>
            </div>
        </div>
    );
}

export function Payments() {
    const { user } = useAuth();
    const [items, setItems] = useState([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

    const load = () =>
        api.get("/payments")
            .then((r) => setItems(r.data.items))
            .catch((e) => setError(errorMessage(e)))
            .finally(() => setLoading(false));

    useEffect(() => {
        load();
        const t = setInterval(load, 5000);
        return () => clearInterval(t);
    }, []);

    return (
        <div className="dh-page py-4">
            <div className="container" style={{ maxWidth: 900 }}>
                <h2>Tokens & escrow</h2>
                <p className="text-muted small">
                    Tokens are held by the platform (simulated escrow) and the listing is locked so it can't be given to two people. The money is released to the owner's
                    verified bank account only after both of you e-sign the agreement. Until then either side can cancel for a full refund.
                </p>
                {error && <div className="alert alert-danger">{error}</div>}
                {loading && <p className="text-muted">Loading...</p>}
                {!loading && !items.length && <p>No tokens yet. Tokens unlock after a verified visit.</p>}
                {items.map((p) => (
                    <PaymentCard key={p._id} payment={p} me={user} onChange={load} />
                ))}
            </div>
        </div>
    );
}

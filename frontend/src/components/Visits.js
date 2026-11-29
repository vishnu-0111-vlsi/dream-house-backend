import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, errorMessage, formatDate } from "../api";
import { useAuth } from "../auth";
import { StatusBadge } from "./Trust";

// About 30 m north-east of the property, inside the check-in radius.
const nearby = ({ lat, lng }) => ({ lat: lat + 0.0002, lng: lng + 0.0002 });

function VisitCard({ visit, me, onChange }) {
    const navigate = useNavigate();
    const role = String(visit.buyer) === String(me.id) ? "buyer" : "owner";
    const [notice, setNotice] = useState(null);
    const [visitCode, setVisitCode] = useState(() => sessionStorage.getItem(`visitCode:${visit._id}`));
    const [code, setCode] = useState("");
    const [amount, setAmount] = useState(10000);
    const propertyId = visit.property?._id;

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

    const checkIn = (where) =>
        act(async () => {
            let coords;
            if (where === "gps") {
                coords = await new Promise((resolve, reject) => {
                    if (!navigator.geolocation) return reject(new Error("This browser has no location support"));
                    navigator.geolocation.getCurrentPosition(
                        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
                        () => reject(new Error("Could not read your location")),
                        { enableHighAccuracy: true, timeout: 15000 }
                    );
                });
            } else {
                const res = await api.get(`/properties/${propertyId}`);
                coords = nearby(res.data.property.location);
            }
            const res = await api.post(`/visits/${visit._id}/check-in`, coords);
            if (res.data.visitCode) {
                sessionStorage.setItem(`visitCode:${visit._id}`, res.data.visitCode);
                setVisitCode(res.data.visitCode);
            }
            return `Checked in ${res.data.distanceMeters} m from the property.`;
        });

    const post = (action, text) =>
        act(async () => {
            await api.post(`/visits/${visit._id}/${action}`);
            return text;
        });
    const confirm = () => post("confirm", "Visit confirmed.");
    const cancel = () => post("cancel", "Visit cancelled.");
    const complete = (e) => {
        e.preventDefault();
        act(async () => (await api.post(`/visits/${visit._id}/complete`, { code })).data.message);
    };
    const payToken = (e) => {
        e.preventDefault();
        act(async () => {
            await api.post("/payments/token", { propertyId, amount: Number(amount) });
            navigate("/payments");
        });
    };

    const bothIn = visit.buyerCheckIn?.at && visit.ownerCheckIn?.at;

    return (
        <div className="dh-panel mb-3">
            <div className="d-flex justify-content-between flex-wrap gap-2">
                <div>
                    <h6 className="mb-0">
                        <Link to={`/properties/${propertyId}`}>{visit.property?.title}</Link>
                    </h6>
                    <div className="small text-muted">
                        {visit.property?.address}, {visit.property?.city} · {formatDate(visit.scheduledAt)} · you are the {role === "buyer" ? "visitor" : "owner"}
                    </div>
                </div>
                <div><StatusBadge status={visit.status} /></div>
            </div>

            <div className="small mt-2">
                Visitor check-in: {visit.buyerCheckIn?.at ? `✔ ${visit.buyerCheckIn.distanceMeters} m away at ${formatDate(visit.buyerCheckIn.at)}` : "not yet"} · Owner check-in:{" "}
                {visit.ownerCheckIn?.at ? `✔ ${visit.ownerCheckIn.distanceMeters} m away` : "not yet"}
            </div>

            {notice && <div className={`alert alert-${notice.ok ? "success" : "danger"} py-2 mt-2 mb-0`}>{notice.text}</div>}

            <div className="mt-2 d-flex flex-wrap gap-2 align-items-center">
                {role === "owner" && visit.status === "requested" && <button className="btn btn-danger btn-sm" onClick={confirm}>Confirm visit</button>}
                {["requested", "confirmed"].includes(visit.status) && <button className="btn btn-outline-secondary btn-sm" onClick={cancel}>Cancel</button>}
                {visit.status === "confirmed" && (
                    <>
                        <button className="btn btn-outline-danger btn-sm" onClick={() => checkIn("gps")}>📍 Check in with my GPS</button>
                        <button className="btn btn-outline-dark btn-sm" onClick={() => checkIn("demo")} title="For the demo: sends a location about 30 m from the property">
                            Demo: I'm at the property
                        </button>
                    </>
                )}
            </div>

            {role === "owner" && visit.status === "confirmed" && visitCode && (
                <div className="alert alert-info mt-2 mb-0">
                    Show this code to the visitor in person: <div className="dh-code">{visitCode}</div>
                </div>
            )}

            {role === "buyer" && visit.status === "confirmed" && (
                <form onSubmit={complete} className="mt-2">
                    <div className="input-group input-group-sm" style={{ maxWidth: 380 }}>
                        <input className="form-control" placeholder="Code from the owner's phone" value={code} onChange={(e) => setCode(e.target.value)} disabled={!bothIn} />
                        <button className="btn btn-danger" disabled={!bothIn}>Confirm visit happened</button>
                    </div>
                    {!bothIn && <div className="small text-muted">You can enter the code once you've both checked in.</div>}
                </form>
            )}

            {role === "buyer" && visit.status === "completed" && visit.property?.status === "active" && (
                <form onSubmit={payToken} className="mt-2">
                    <div className="input-group input-group-sm" style={{ maxWidth: 380 }}>
                        <span className="input-group-text">₹</span>
                        <input type="number" min="1" className="form-control" value={amount} onChange={(e) => setAmount(e.target.value)} />
                        <button className="btn btn-success">Pay token into escrow</button>
                    </div>
                    <div className="small text-muted">Held by the platform (simulated) until you both sign the agreement.</div>
                </form>
            )}
        </div>
    );
}

export function Visits() {
    const { user } = useAuth();
    const [items, setItems] = useState([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

    const load = () =>
        api.get("/visits")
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
                <h2>Visits</h2>
                <p className="text-muted small">
                    No visit, no pay: the owner confirms, both of you check in at the property (GPS within 300 m), and the visitor enters the one-time code shown on the
                    owner's phone. Only then can a token be paid.
                </p>
                {error && <div className="alert alert-danger">{error}</div>}
                {loading && <p className="text-muted">Loading...</p>}
                {!loading && !items.length && (
                    <p>
                        No visits yet. <Link to="/properties">Find a property</Link> and request a visit.
                    </p>
                )}
                {items.map((v) => (
                    <VisitCard key={v._id} visit={v} me={user} onChange={load} />
                ))}
            </div>
        </div>
    );
}

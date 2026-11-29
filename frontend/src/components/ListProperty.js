import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage, formatINR, photoUrl } from "../api";
import { Badges, RiskPill, StatusBadge } from "./Trust";

function UploadDocuments({ propertyId, onDone }) {
    const [files, setFiles] = useState([]);
    const [docType, setDocType] = useState("sale_deed");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const submit = async (e) => {
        e.preventDefault();
        if (!files.length) return;
        const fd = new FormData();
        files.forEach((f) => fd.append("documents", f));
        fd.append("documentTypes", JSON.stringify(files.map(() => docType)));
        setBusy(true);
        setError("");
        try {
            await api.post(`/properties/${propertyId}/documents`, fd);
            onDone();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={submit} className="mt-2">
            <div className="input-group input-group-sm">
                <select className="form-select" style={{ maxWidth: 130 }} value={docType} onChange={(e) => setDocType(e.target.value)}>
                    <option value="sale_deed">Sale deed</option>
                    <option value="tax_receipt">Tax receipt</option>
                    <option value="electricity_bill">Electricity bill</option>
                    <option value="encumbrance_certificate">EC</option>
                    <option value="other">Other</option>
                </select>
                <input type="file" className="form-control" multiple accept=".png,.jpg,.jpeg,.webp,.pdf" onChange={(e) => setFiles([...e.target.files])} />
                <button className="btn btn-outline-danger" disabled={busy}>{busy ? "..." : "Upload"}</button>
            </div>
            {error && <div className="text-danger small mt-1">{error}</div>}
        </form>
    );
}

export function ListProperty() {
    const [arr, setArr] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const getList = () =>
        api.get("/properties/mine")
            .then((res) => setArr(res.data.items))
            .catch((err) => setError(errorMessage(err)))
            .finally(() => setLoading(false));

    useEffect(() => {
        getList();
    }, []);

    const handleClick = async (propertyId) => {
        if (!window.confirm("Remove this listing?")) return;
        try {
            await api.delete(`/properties/${propertyId}`);
            getList();
        } catch (err) {
            alert(errorMessage(err));
        }
    };

    return (
        <div className="container py-4">
            <h6 className="mb-3">YOUR LISTINGS</h6>
            {error && <div className="alert alert-danger">{error}</div>}
            {loading && <p className="text-muted">Loading...</p>}
            {!loading && !arr.length && <p>No listings yet. <Link to="/selllogin/add-property">Add your first property</Link>.</p>}
            <div className="row g-3">
                {arr.map((value) => (
                    <div className="col-md-6 col-lg-4" key={value.id}>
                        <div className="dh-card h-100">
                            {value.photos[0] && <img className="dh-card-img" src={photoUrl(value.photos[0])} alt={value.title} />}
                            <div className="p-3">
                                <h6><Link to={`/properties/${value.id}`}>{value.title}</Link></h6>
                                <div className="small text-muted mb-1">{value.locality}, {value.city}</div>
                                <div className="mb-2"><b>{formatINR(value.price)}</b> <StatusBadge status={value.status} /> <RiskPill risk={value.risk} /></div>
                                <div className="small mb-1">Documents: <StatusBadge status={value.verification?.status} /></div>
                                {value.verification?.status === "rejected" && (
                                    <div className="small text-danger">Rejected: {value.verification.rejectionReason}</div>
                                )}
                                {value.verification?.status === "pending" && value.verification.nameMatchScore != null && (
                                    <div className="small text-muted">OCR: name match {Math.round(value.verification.nameMatchScore * 100)}%, address match {Math.round((value.verification.addressMatchScore || 0) * 100)}%</div>
                                )}
                                {value.duplicateReview?.flagged && (
                                    <div className="small text-danger">⚠ Under duplicate review: {value.duplicateReview.reasons.join("; ")}</div>
                                )}
                                <div className="my-2"><Badges badges={value.badges} /></div>
                                {["unsubmitted", "rejected"].includes(value.verification?.status) && (
                                    <UploadDocuments propertyId={value.id} onDone={getList} />
                                )}
                                <button onClick={() => handleClick(value.id)} className="btn btn-outline-secondary btn-sm mt-2" disabled={value.status === "reserved"}>Delete</button>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

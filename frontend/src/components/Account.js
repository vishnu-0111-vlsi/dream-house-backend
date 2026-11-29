import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, errorMessage } from "../api";
import { homeFor, useAuth } from "../auth";

function Step({ done, title, children }) {
    return (
        <div className="dh-panel mb-3">
            <h5 className="d-flex align-items-center gap-2">
                <span className={`badge rounded-pill ${done ? "bg-success" : "bg-secondary"}`}>{done ? "✔" : "…"}</span>
                {title}
            </h5>
            {children}
        </div>
    );
}

export function Account() {
    const { user, setUser } = useAuth();
    const location = useLocation();
    const [demoOtp, setDemoOtp] = useState(location.state?.demoOtp);
    const [otp, setOtp] = useState("");
    const [kyc, setKyc] = useState({ idType: "pan", idNumber: "", nameOnId: user?.name || "" });
    const [bank, setBank] = useState({ accountNumber: "", ifsc: "" });
    const [msg, setMsg] = useState({});

    const run = async (key, fn) => {
        setMsg((m) => ({ ...m, [key]: null }));
        try {
            const text = await fn();
            setMsg((m) => ({ ...m, [key]: { ok: true, text } }));
        } catch (err) {
            setMsg((m) => ({ ...m, [key]: { ok: false, text: errorMessage(err) } }));
        }
    };

    const Feedback = ({ k }) =>
        msg[k] ? <div className={`alert alert-${msg[k].ok ? "success" : "danger"} mt-2 mb-0 py-2`}>{msg[k].text}</div> : null;

    const verifyPhone = (e) => {
        e.preventDefault();
        run("phone", async () => {
            const res = await api.post("/auth/phone/verify", { otp });
            setUser(res.data.user);
            return "Phone verified";
        });
    };

    const resendOtp = () =>
        run("phone", async () => {
            const res = await api.post("/auth/phone/resend-otp");
            setDemoOtp(res.data.demoOtp);
            return "OTP sent";
        });

    const submitKyc = (e) => {
        e.preventDefault();
        run("kyc", async () => {
            const res = await api.post("/auth/kyc", kyc);
            setUser(res.data.user);
            return `Identity verified (name match ${Math.round(res.data.nameMatchScore * 100)}%)`;
        });
    };

    const submitBank = (e) => {
        e.preventDefault();
        run("bank", async () => {
            const res = await api.post("/auth/bank", bank);
            setUser(res.data.user);
            return `Bank account verified: holder "${res.data.user.bankAccount.holderName}" matches your ID`;
        });
    };

    const kycDone = user.kyc?.status === "verified";
    const bankDone = user.bankAccount?.verified;
    const allDone = user.phoneVerified && kycDone && (user.role !== "seller" || bankDone);

    return (
        <div className="dh-page py-4">
            <div className="container" style={{ maxWidth: 760 }}>
                <h2>Your account</h2>
                <p className="text-muted">
                    {user.name} · {user.email} · {user.role}
                </p>
                {location.state?.justRegistered && (
                    <div className="alert alert-info">Welcome! Verify yourself below. Verified users get trust badges, and sellers need a verified bank account to receive tokens.</div>
                )}
                {allDone && (
                    <div className="alert alert-success">
                        You're fully verified. <Link to={homeFor(user)}>Continue</Link>
                    </div>
                )}

                <Step done={user.phoneVerified} title="1. Verify your phone">
                    {user.phoneVerified ? (
                        <p className="mb-0">Phone {user.phone} is verified.</p>
                    ) : (
                        <form onSubmit={verifyPhone} className="row g-2 align-items-end">
                            <div className="col-sm-5">
                                <label className="form-label">OTP sent to {user.phone}</label>
                                <input className="form-control" value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="6-digit OTP" />
                            </div>
                            <div className="col-auto">
                                <button className="btn btn-danger">Verify</button>
                            </div>
                            <div className="col-auto">
                                <button type="button" className="btn btn-outline-secondary" onClick={resendOtp}>
                                    Resend OTP
                                </button>
                            </div>
                            {demoOtp && <div className="col-12 small text-muted">Demo mode: your OTP is <code>{demoOtp}</code> (a real deployment sends it by SMS).</div>}
                        </form>
                    )}
                    <Feedback k="phone" />
                </Step>

                <Step done={kycDone} title="2. Verify your identity (simulated KYC)">
                    {kycDone ? (
                        <p className="mb-0">
                            {user.kyc.idType.toUpperCase()} ending {user.kyc.idLast4}, name on ID "{user.kyc.nameOnId}".
                        </p>
                    ) : (
                        <form onSubmit={submitKyc} className="row g-2">
                            <div className="col-sm-3">
                                <select className="form-select" value={kyc.idType} onChange={(e) => setKyc({ ...kyc, idType: e.target.value })}>
                                    <option value="pan">PAN</option>
                                    <option value="aadhaar">Aadhaar</option>
                                </select>
                            </div>
                            <div className="col-sm-4">
                                <input className="form-control" placeholder={kyc.idType === "pan" ? "PAN, e.g. ABCDE1234F" : "12-digit Aadhaar number"} value={kyc.idNumber} onChange={(e) => setKyc({ ...kyc, idNumber: e.target.value })} />
                            </div>
                            <div className="col-sm-5">
                                <input className="form-control" placeholder="Name exactly as on ID" value={kyc.nameOnId} onChange={(e) => setKyc({ ...kyc, nameOnId: e.target.value })} />
                            </div>
                            <div className="col-12">
                                <button className="btn btn-danger">Verify identity</button>
                                <span className="small text-muted ms-2">The name on the ID must match your account name.</span>
                            </div>
                        </form>
                    )}
                    <Feedback k="kyc" />
                </Step>

                <Step done={bankDone} title={`3. Verify your bank account${user.role === "seller" ? " (needed to receive tokens)" : " (optional for buyers)"}`}>
                    {bankDone ? (
                        <p className="mb-0">
                            Account XXXX{user.bankAccount.accountLast4} ({user.bankAccount.ifsc}), holder "{user.bankAccount.holderName}".
                        </p>
                    ) : (
                        <form onSubmit={submitBank} className="row g-2">
                            <div className="col-sm-5">
                                <input className="form-control" placeholder="Account number" value={bank.accountNumber} onChange={(e) => setBank({ ...bank, accountNumber: e.target.value })} />
                            </div>
                            <div className="col-sm-4">
                                <input className="form-control" placeholder="IFSC" value={bank.ifsc} onChange={(e) => setBank({ ...bank, ifsc: e.target.value })} />
                            </div>
                            <div className="col-sm-3">
                                <button className="btn btn-danger w-100" disabled={!kycDone}>
                                    Penny drop
                                </button>
                            </div>
                            <div className="col-12 small text-muted">
                                Simulated bank: the account holder name must match your verified ID. Demo accounts: <code>50100012345678</code> / <code>HDFC0001234</code> (Meera Reddy),{" "}
                                <code>30200033334444</code> / <code>SBIN0004567</code> (Vikram Rao).
                            </div>
                        </form>
                    )}
                    <Feedback k="bank" />
                </Step>
            </div>
        </div>
    );
}

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import "./Signup.css";

export function Signup() {
    const [formData, setForm] = useState({ name: "", password: "", email: "", phone: "", role: "buyer" });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const { signIn } = useAuth();
    const navigate = useNavigate();

    const handleChange = (event) => {
        const { name, value } = event.target;
        setForm((prevState) => ({ ...prevState, [name]: value }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setBusy(true);
        try {
            const res = await api.post("/auth/register", formData);
            signIn(res.data.token, res.data.user);
            navigate("/account", { state: { demoOtp: res.data.demoOtp, justRegistered: true } });
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="container-fluid p-5 auth-hero">
            <div className="row">
                <div className="col-sm-6 bg-white">
                    <img style={{ height: "70vh", width: "100%", objectFit: "contain" }} src="https://img.freepik.com/free-vector/beautiful-home_24877-50819.jpg" alt="home"></img>
                </div>
                <div className="col-sm-6 bg-white pt-5">
                    <h2 className="text-center">Welcome to Dream House</h2>
                    <p className="text-center text-muted">Every account is verified by phone, ID and bank before money can change hands.</p>
                    <form style={{ width: "60%", margin: "auto" }} onSubmit={handleSubmit}>
                        {error && <div className="alert alert-danger">{error}</div>}
                        <div className="mb-3 mt-3">
                            <label className="form-label">I want to:</label>
                            <div className="btn-group w-100" role="group">
                                <input type="radio" className="btn-check" name="role" id="role-buyer" value="buyer" checked={formData.role === "buyer"} onChange={handleChange} />
                                <label className="btn btn-outline-danger" htmlFor="role-buyer">Buy / Rent</label>
                                <input type="radio" className="btn-check" name="role" id="role-seller" value="seller" checked={formData.role === "seller"} onChange={handleChange} />
                                <label className="btn btn-outline-danger" htmlFor="role-seller">Sell / Let out</label>
                            </div>
                        </div>
                        <div className="mb-3 mt-3">
                            <label htmlFor="name" className="form-label">Full Name (as on your ID):</label>
                            <input type="text" className="form-control" id="name" placeholder="Enter Your Full Name" name="name" required onChange={handleChange} />
                        </div>
                        <div className="mb-3 mt-3">
                            <label htmlFor="email" className="form-label">Email:</label>
                            <input type="email" className="form-control" id="email" placeholder="Enter email" name="email" required onChange={handleChange} />
                        </div>
                        <div className="mb-3 mt-3">
                            <label htmlFor="pwd" className="form-label">Password (min 8 characters):</label>
                            <input type="password" className="form-control" id="pwd" placeholder="Create Your Password" name="password" minLength={8} required onChange={handleChange} />
                        </div>
                        <div className="mb-3 mt-3">
                            <label htmlFor="mobile" className="form-label">Mobile No:</label>
                            <input type="text" className="form-control" id="mobile" placeholder="10-digit mobile number" name="phone" required onChange={handleChange} />
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Creating account..." : "Submit Details"}</button>
                    </form>
                </div>
            </div>
        </div>
    );
}

import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import { homeFor, useAuth } from "../auth";

const DEFAULT_IMAGE = "https://img.freepik.com/free-photo/blue-house-with-blue-roof-sky-background_1340-25953.jpg?size=626&ext=jpg&ga=GA1.1.1880011253.1699056000&semt=ais";

export function LoginForm({ portal = "seller", image = DEFAULT_IMAGE }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  if (user) return <Navigate to={homeFor(user)} replace />;

  const handleClick = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await api.post("/auth/login", { email, password });
      signIn(res.data.token, res.data.user);
      navigate(location.state?.from || homeFor(res.data.user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const fill = (demoEmail, demoPassword) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
  };

  return (
    <div className="container-fluid pt-5 mt-5 auth-hero">
      <div className="row">
        <div className="col-sm-6 bg-white">
          <img style={{ height: "60vh", width: "95%", paddingLeft: "9%", objectFit: "cover" }} src={image} alt="Logo"></img>
        </div>
        <div className="col-sm-6 bg-white">
          <div className="container m-3">
            <form style={{ width: "75%", margin: "auto", paddingTop: "2%" }} onSubmit={handleClick}>
              <h2 className="text-center">Welcome to {portal === "seller" ? "Seller" : "Buyer"} Portal</h2>
              <br></br>
              <p>
                {portal === "seller"
                  ? "Login to list your property, upload ownership documents and manage visits and tokens."
                  : "Login to search verified listings, book visits and pay tokens safely through escrow."}
              </p>
              {error && <div className="alert alert-danger">{error}</div>}

              <div className="mb-3 mt-3">
                <label htmlFor="email" className="form-label">Email:</label>
                <input type="email" className="form-control" id="email" placeholder="Enter email" name="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
              <div className="mb-3">
                <label htmlFor="pwd" className="form-label">Password:</label>
                <input type="password" className="form-control" id="pwd" placeholder="Enter password" name="pswd" required value={password} onChange={(event) => setPassword(event.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Logging in..." : "Login"}</button>
              <br></br>
              <br></br>
              <p>New to Website? <Link to="/signup">Sign up</Link></p>
              <div className="small text-muted border rounded p-2">
                Demo accounts (password <code>Demo@1234</code>):{" "}
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => fill("anita@dreamhouse.demo", "Demo@1234")}>anita (buyer)</button>,{" "}
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => fill("ravi@dreamhouse.demo", "Demo@1234")}>ravi (seller)</button>,{" "}
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => fill("admin@dreamhouse.demo", "Admin@1234")}>admin</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LoginForm;

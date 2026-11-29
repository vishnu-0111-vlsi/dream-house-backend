import React from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth";

export function Dashboard() {
  const { user } = useAuth();
  const missing = [
    !user.phoneVerified && "phone",
    user.kyc?.status !== "verified" && "identity (KYC)",
    !user.bankAccount?.verified && "bank account",
  ].filter(Boolean);

  const tab = ({ isActive }) => `nav-link text-light ${isActive ? "fw-bold text-decoration-underline" : ""}`;

  return (
    <div className="dh-page">
      <nav className="navbar bg-dark">
        <h4 className="text-light m-2">Hello {user.name}</h4>
        <div className="nav">
          <NavLink to="/selllogin/dashboard" end className={tab}>OVERVIEW</NavLink>
          <NavLink to="/selllogin/add-property" className={tab}>ADD PROPERTY</NavLink>
          <NavLink to="/selllogin/list-property" className={tab}>YOUR SELLING PROPERTIES</NavLink>
          <NavLink to="/visits" className={tab}>VISITS</NavLink>
          <NavLink to="/payments" className={tab}>TOKENS</NavLink>
        </div>
      </nav>
      {missing.length > 0 && (
        <div className="alert alert-warning m-3 mb-0">
          Verify your {missing.join(", ")} to get trust badges and receive tokens. <Link to="/account">Verify now</Link>
        </div>
      )}
      <Outlet />
    </div>
  );
}

export function DashboardHome() {
  return (
    <div className="container py-4">
      <div className="row g-3">
        {[
          ["1. List with proof", "Upload photos and your sale deed or tax receipt. Documents are encrypted and read with OCR to match your name and address.", "/selllogin/add-property", "Add property"],
          ["2. Get verified", "An admin reviews your documents. Verified listings get the Verified Owner badge and rank higher.", "/selllogin/list-property", "See status"],
          ["3. Meet buyers safely", "Confirm visit requests and check in at the property. Your app shows a one-time code for the visitor.", "/visits", "Visits"],
          ["4. Get paid via escrow", "Tokens are held by the platform and released to your verified bank account once you both sign.", "/payments", "Tokens"],
        ].map(([title, text, to, cta]) => (
          <div className="col-md-6 col-lg-3" key={title}>
            <div className="dh-panel h-100 d-flex flex-column">
              <h5>{title}</h5>
              <p className="small flex-grow-1">{text}</p>
              <Link to={to} className="btn btn-outline-danger btn-sm">{cta}</Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import { Link } from "react-router-dom";

const FEATURES = [
  ["🪪", "Verified owners", "Phone, ID and bank checks for every seller, plus ownership documents reviewed before the Verified badge."],
  ["🖼️", "Stolen-photo detection", "Photos are fingerprinted, so copied or edited pictures from another listing are caught."],
  ["📊", "Trust score on every listing", "One score combining ownership, duplicates, fair price, scam reports and account age."],
  ["💬", "Scam-safe chat", "Warns you about classic scripts like \"I'm in the army, pay a token first\" and hides contact details."],
  ["📍", "No visit, no pay", "Tokens unlock only after a GPS-verified visit, confirmed with a one-time code."],
  ["🔒", "Escrow + e-agreement", "Your token is held until both sides sign, then released to the owner's verified account."],
];

function TrustFeatures() {
  return (
    <div className="container py-4">
      <h1 className="text-center mb-1">Why Dream House is different</h1>
      <p className="text-center text-muted mb-4">Built to stop the fake-owner, duplicate-listing and advance-payment scams common on property sites.</p>
      <div className="row g-3">
        {FEATURES.map(([icon, title, text]) => (
          <div className="col-md-6 col-lg-4" key={title}>
            <div className="dh-panel h-100">
              <div style={{ fontSize: "2rem" }}>{icon}</div>
              <h5>{title}</h5>
              <p className="small mb-0">{text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="text-center mt-4">
        <Link to="/properties?verifiedOnly=true" className="btn btn-danger btn-lg me-2">Browse verified homes</Link>
        <Link to="/signup" className="btn btn-outline-danger btn-lg me-2">List your property</Link>
        <Link to="/demo" className="btn btn-dark btn-lg">▶ Watch the live feature test</Link>
      </div>
    </div>
  );
}

export default TrustFeatures;

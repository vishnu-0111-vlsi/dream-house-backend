import { ADMIN, FOUNDED_YEAR } from "../siteInfo";

export function AdminContact() {
    return (
        <div className="container my-4">
            <div className="dh-panel text-center py-4">
                <h2>About Dream House</h2>
                <p className="text-muted mb-3">Founded in {FOUNDED_YEAR} to make renting and buying property safe from fake owners and advance-payment scams.</p>
                <h5 className="mb-1">Founder &amp; admin: {ADMIN.name}</h5>
                <p className="mb-3">Phone: {ADMIN.phone}</p>
                <a className="btn btn-danger btn-lg" href={ADMIN.tel}>
                    📞 Call {ADMIN.phone}
                </a>
            </div>
        </div>
    );
}

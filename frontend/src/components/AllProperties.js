import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage, formatINR, photoUrl } from '../api';
import { Badges, RiskPill } from './Trust';
import "./AllProperties.css";

export function PropertyCard({ property }) {
    const high = property.risk?.level === 'high';
    return (
        <Link to={`/properties/${property.id}`} className="text-decoration-none text-dark">
            <div className={`dh-card h-100 ${high ? 'dh-card-high-risk' : ''}`}>
                {property.photos?.[0] ? (
                    <img className="dh-card-img" src={photoUrl(property.photos[0])} alt={property.title} />
                ) : (
                    <div className="dh-card-img" />
                )}
                <div className="p-3">
                    <div className="d-flex justify-content-between align-items-start gap-2">
                        <h6 className="mb-1">{property.title}</h6>
                        <RiskPill risk={property.risk} />
                    </div>
                    <div className="text-muted small mb-2">
                        {property.locality}, {property.city} · {property.category}{property.bhk ? ` · ${property.bhk} BHK` : ''}
                        {property.areaSqft ? ` · ${property.areaSqft} sq ft` : ''}
                    </div>
                    <div className="fw-bold mb-2">
                        {formatINR(property.price)}
                        {property.listingType === 'rent' ? <span className="text-muted fw-normal"> / month</span> : null}
                        {property.status === 'reserved' && <span className="badge bg-warning text-dark ms-2">Reserved</span>}
                    </div>
                    <Badges badges={property.badges} />
                    {high && <div className="text-danger small mt-2">⚠ High scam risk: read the warnings before contacting.</div>}
                </div>
            </div>
        </Link>
    );
}

export function AllProperties({ query }) {
    const [data, setData] = useState({ items: [], total: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        api.get(`/properties?limit=60&${query}`)
            .then((res) => {
                if (cancelled) return;
                setData(res.data);
                setError('');
            })
            .catch((err) => !cancelled && setError(errorMessage(err)))
            .finally(() => !cancelled && setLoading(false));
        return () => { cancelled = true; };
    }, [query]);

    return (
        <div className="container py-4">
            {error && <div className="alert alert-danger">{error}</div>}
            <div className="d-flex justify-content-between mb-3">
                <h5 className="mb-0">{loading ? 'Searching...' : `${data.total} listings`}</h5>
                <span className="small text-muted">Every listing shows a trust score built from ownership checks, duplicates, price and scam signals.</span>
            </div>
            <div className="row g-3">
                {data.items.map((p) => (
                    <div className="col-sm-6 col-lg-4" key={p.id}>
                        <PropertyCard property={p} />
                    </div>
                ))}
            </div>
            {!loading && !data.items.length && !error && <p className="text-muted">No listings match these filters.</p>}
        </div>
    );
}

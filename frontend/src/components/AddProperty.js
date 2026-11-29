import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { RiskPill } from './Trust';

const DEFAULT_LOCATION = { lat: 17.4486, lng: 78.3908 };

const DOC_TYPES = [
    ['sale_deed', 'Sale deed'],
    ['tax_receipt', 'Property tax receipt'],
    ['electricity_bill', 'Electricity bill'],
    ['encumbrance_certificate', 'Encumbrance certificate'],
    ['rera_certificate', 'RERA certificate'],
    ['other', 'Other'],
];

const initialForm = {
    listingType: 'rent',
    category: 'flat',
    title: '',
    description: '',
    address: '',
    locality: '',
    city: 'Hyderabad',
    price: '',
    areaSqft: '',
    bhk: '',
    furnishing: '',
    registrationNumber: '',
    amenities: '',
    vastuCompliant: false,
    lat: DEFAULT_LOCATION.lat,
    lng: DEFAULT_LOCATION.lng,
    docType: 'sale_deed',
    plotState: 'Telangana',
    surveyNumber: '',
    layoutApprovalNumber: '',
    approvingAuthority: 'HMDA',
};

export function AddProperty() {
    const [form, setForm] = useState(initialForm);
    const [photos, setPhotos] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [formKey, setFormKey] = useState(0);

    const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
    const isPlot = form.category === 'plot';

    const useMyLocation = () => {
        if (!navigator.geolocation) return setError('This browser has no location support');
        navigator.geolocation.getCurrentPosition(
            (pos) => setForm((f) => ({ ...f, lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) })),
            () => setError('Could not read your location; enter it manually'),
        );
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError('');
        setResult(null);
        const fd = new FormData();
        for (const key of ['listingType', 'category', 'title', 'description', 'address', 'locality', 'city', 'price', 'areaSqft', 'furnishing', 'lat', 'lng']) {
            if (form[key] !== '') fd.append(key, form[key]);
        }
        if (!isPlot && form.bhk) fd.append('bhk', form.bhk);
        if (form.registrationNumber) fd.append('registrationNumber', form.registrationNumber);
        if (form.amenities) fd.append('amenities', JSON.stringify(form.amenities.split(',').map((s) => s.trim()).filter(Boolean)));
        fd.append('vastuCompliant', form.vastuCompliant);
        if (isPlot) {
            fd.append('plot', JSON.stringify({
                state: form.plotState,
                surveyNumber: form.surveyNumber,
                layoutApprovalNumber: form.layoutApprovalNumber || undefined,
                approvingAuthority: form.approvingAuthority || undefined,
                declaredAreaSqft: form.areaSqft ? Number(form.areaSqft) : undefined,
            }));
        }
        photos.forEach((f) => fd.append('photos', f));
        documents.forEach((f) => fd.append('documents', f));
        if (documents.length) fd.append('documentTypes', JSON.stringify(documents.map(() => form.docType)));

        setBusy(true);
        try {
            const res = await api.post('/properties', fd);
            setResult(res.data);
            setForm(initialForm);
            setPhotos([]);
            setDocuments([]);
            setFormKey((k) => k + 1);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="container py-4" style={{ maxWidth: 820 }}>
            <h2 className="text-center">Property Details Form</h2>
            <p className="text-center text-muted small">Photos are checked against every other listing for copies (even edited ones). Documents are encrypted and only shown to reviewers with a watermark.</p>

            {result && (
                <div className="alert alert-success">
                    <strong>Listed "{result.property.title}".</strong> Verification: {result.verification.status}. <RiskPill risk={result.risk} />
                    {result.warnings?.length > 0 && (
                        <div className="text-danger mt-1">⚠ Flagged for review: {result.warnings.join('; ')}</div>
                    )}
                    <div className="mt-1"><Link to={`/properties/${result.property.id}`}>View listing</Link> · <Link to="/selllogin/list-property">Your listings</Link></div>
                </div>
            )}
            {error && <div className="alert alert-danger"><strong>Blocked:</strong> {error}</div>}

            <form key={formKey} className="dh-panel" onSubmit={handleSubmit}>
                <div className="row g-3">
                    <div className="col-md-4">
                        <label className="form-label">Listing for</label>
                        <select className="form-select" value={form.listingType} onChange={set('listingType')}>
                            <option value="rent">Rent</option>
                            <option value="sale">Sale</option>
                        </select>
                    </div>
                    <div className="col-md-4">
                        <label className="form-label">Property Type</label>
                        <select className="form-select" value={form.category} onChange={set('category')}>
                            <option value="flat">Flat</option>
                            <option value="house">House</option>
                            <option value="villa">Villa</option>
                            <option value="plot">Plot</option>
                            <option value="pg">PG</option>
                        </select>
                    </div>
                    {!isPlot && (
                        <div className="col-md-4">
                            <label className="form-label">BHK</label>
                            <input type="number" min="1" className="form-control" value={form.bhk} onChange={set('bhk')} />
                        </div>
                    )}
                    <div className="col-12">
                        <label className="form-label">Title</label>
                        <input className="form-control" required placeholder="e.g. Lake View Residency 2BHK" value={form.title} onChange={set('title')} />
                    </div>
                    <div className="col-12">
                        <label className="form-label">Description</label>
                        <textarea className="form-control" rows={2} value={form.description} onChange={set('description')} />
                    </div>
                    <div className="col-md-6">
                        <label className="form-label">Address (flat / house number, building, road)</label>
                        <input className="form-control" required value={form.address} onChange={set('address')} />
                    </div>
                    <div className="col-md-3">
                        <label className="form-label">Locality</label>
                        <input className="form-control" required placeholder="e.g. Madhapur" value={form.locality} onChange={set('locality')} />
                    </div>
                    <div className="col-md-3">
                        <label className="form-label">City</label>
                        <input className="form-control" required value={form.city} onChange={set('city')} />
                    </div>
                    <div className="col-md-4">
                        <label className="form-label">{form.listingType === 'rent' ? 'Monthly rent (₹)' : 'Selling price (₹)'}</label>
                        <input type="number" min="0" className="form-control" required value={form.price} onChange={set('price')} />
                    </div>
                    <div className="col-md-4">
                        <label className="form-label">Area (sq ft)</label>
                        <input type="number" min="0" className="form-control" value={form.areaSqft} onChange={set('areaSqft')} />
                    </div>
                    {!isPlot && (
                        <div className="col-md-4">
                            <label className="form-label">Furnishing</label>
                            <select className="form-select" value={form.furnishing} onChange={set('furnishing')}>
                                <option value="">-</option>
                                <option value="unfurnished">Unfurnished</option>
                                <option value="semi">Semi furnished</option>
                                <option value="full">Fully furnished</option>
                            </select>
                        </div>
                    )}
                    <div className="col-md-8">
                        <label className="form-label">Amenities (comma separated)</label>
                        <input className="form-control" placeholder="e.g. lift, parking, power backup" value={form.amenities} onChange={set('amenities')} />
                    </div>
                    <div className="col-md-4 d-flex align-items-end">
                        <div className="form-check">
                            <input className="form-check-input" type="checkbox" id="vastu" checked={form.vastuCompliant} onChange={set('vastuCompliant')} />
                            <label className="form-check-label" htmlFor="vastu">Vastu compliant</label>
                        </div>
                    </div>
                    <div className="col-md-4">
                        <label className="form-label">Latitude</label>
                        <input className="form-control" required value={form.lat} onChange={set('lat')} />
                    </div>
                    <div className="col-md-4">
                        <label className="form-label">Longitude</label>
                        <input className="form-control" required value={form.lng} onChange={set('lng')} />
                    </div>
                    <div className="col-md-4 d-flex align-items-end">
                        <button type="button" className="btn btn-outline-secondary w-100" onClick={useMyLocation}>📍 Use my location</button>
                    </div>

                    {isPlot ? (
                        <>
                            <div className="col-12"><h6 className="mt-2 mb-0">Plot details (checked against land records)</h6></div>
                            <div className="col-md-3">
                                <label className="form-label">State</label>
                                <input className="form-control" value={form.plotState} onChange={set('plotState')} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">Survey number</label>
                                <input className="form-control" required placeholder="e.g. 123/4A" value={form.surveyNumber} onChange={set('surveyNumber')} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Layout approval (LP) number</label>
                                <input className="form-control" value={form.layoutApprovalNumber} onChange={set('layoutApprovalNumber')} />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label">Authority</label>
                                <input className="form-control" value={form.approvingAuthority} onChange={set('approvingAuthority')} />
                            </div>
                        </>
                    ) : (
                        <div className="col-md-6">
                            <label className="form-label">Registration / document number (from your deed)</label>
                            <input className="form-control" value={form.registrationNumber} onChange={set('registrationNumber')} />
                        </div>
                    )}

                    <div className="col-12">
                        <label className="form-label">Property photos (.png, .jpg, .jpeg, .webp), up to 10</label>
                        <input type="file" className="form-control" multiple required accept=".png,.jpg,.jpeg,.webp" onChange={(e) => setPhotos([...e.target.files])} />
                    </div>
                    <div className="col-md-8">
                        <label className="form-label">Ownership documents (image or PDF), optional but needed for the Verified badge</label>
                        <input type="file" className="form-control" multiple accept=".png,.jpg,.jpeg,.webp,.pdf" onChange={(e) => setDocuments([...e.target.files])} />
                    </div>
                    <div className="col-md-4">
                        <label className="form-label">Document type</label>
                        <select className="form-select" value={form.docType} onChange={set('docType')}>
                            {DOC_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                    </div>
                </div>
                <button type="submit" className="btn btn-primary mt-3" disabled={busy}>{busy ? 'Checking and uploading (OCR can take a few seconds)...' : 'Submit'}</button>
            </form>
        </div>
    );
}

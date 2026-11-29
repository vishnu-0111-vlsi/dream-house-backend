import React from 'react';
import Select from 'react-select';
import { useSearchParams } from 'react-router-dom';
import { AllProperties } from './AllProperties';

const cityOptions = [
  { value: '', label: 'Any city' },
  { value: 'Hyderabad', label: 'Hyderabad' },
  { value: 'Chennai', label: 'Chennai' },
  { value: 'Mumbai', label: 'Mumbai' },
  { value: 'Bangalore', label: 'Bangalore' },
  { value: 'Delhi', label: 'Delhi' },
];

const budgetOptions = [
  ['', 'Any budget'],
  ['0-20000', 'Up to ₹20k'],
  ['20000-35000', '₹20k - ₹35k'],
  ['35000-100000', '₹35k - ₹1L'],
  ['100000-5000000', '₹1L - ₹50L'],
  ['5000000-', 'Above ₹50L'],
];

const Filter = () => {
  const [params, setParams] = useSearchParams();

  const update = (key, value) => {
    const next = new URLSearchParams(params);
    if (value === '' || value === false || value == null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const budget = params.get('minPrice') || params.get('maxPrice') ? `${params.get('minPrice') || 0}-${params.get('maxPrice') || ''}` : '';
  const setBudget = (value) => {
    const next = new URLSearchParams(params);
    const [min, max] = value ? value.split('-') : [];
    min && min !== '0' ? next.set('minPrice', min) : next.delete('minPrice');
    max ? next.set('maxPrice', max) : next.delete('maxPrice');
    setParams(next, { replace: true });
  };

  const city = params.get('city') || '';

  return (
    <div className="dh-page">
      <nav className="navbar navbar-light bg-danger px-3 py-2">
        <div className="d-flex flex-wrap gap-2 align-items-center w-100">
          <div style={{ width: 200 }}>
            <Select
              options={cityOptions}
              isSearchable={true}
              placeholder="Search for a City..."
              value={cityOptions.find((o) => o.value === city) || { value: city, label: city }}
              onChange={(o) => update('city', o.value)}
            />
          </div>
          <input className="form-control" style={{ width: 160 }} placeholder="Locality (e.g. Madhapur)" defaultValue={params.get('locality') || ''}
            onBlur={(e) => update('locality', e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && update('locality', e.target.value.trim())} />
          <select className="form-select" style={{ width: 120 }} value={params.get('listingType') || ''} onChange={(e) => update('listingType', e.target.value)}>
            <option value="">Rent or buy</option>
            <option value="rent">Rent</option>
            <option value="sale">Buy</option>
          </select>
          <select className="form-select" style={{ width: 140 }} value={params.get('category') || ''} onChange={(e) => update('category', e.target.value)}>
            <option value="">Property Type</option>
            <option value="flat">Flat</option>
            <option value="house">House</option>
            <option value="villa">Villa</option>
            <option value="plot">Plot</option>
            <option value="pg">PG</option>
          </select>
          <select className="form-select" style={{ width: 100 }} value={params.get('bhk') || ''} onChange={(e) => update('bhk', e.target.value)}>
            <option value="">BHK</option>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} BHK</option>)}
          </select>
          <select className="form-select" style={{ width: 150 }} value={budget} onChange={(e) => setBudget(e.target.value)}>
            {budgetOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className="form-select" style={{ width: 170 }} value={params.get('sort') || ''} onChange={(e) => update('sort', e.target.value)}>
            <option value="">Newest first</option>
            <option value="trust">Most trusted first</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
          <div className="form-check form-switch text-light ms-2">
            <input className="form-check-input" type="checkbox" id="verifiedOnly" checked={params.get('verifiedOnly') === 'true'} onChange={(e) => update('verifiedOnly', e.target.checked && 'true')} />
            <label className="form-check-label" htmlFor="verifiedOnly">Verified owners only</label>
          </div>
          <div className="form-check form-switch text-light">
            <input className="form-check-input" type="checkbox" id="hideHighRisk" checked={params.get('hideHighRisk') === 'true'} onChange={(e) => update('hideHighRisk', e.target.checked && 'true')} />
            <label className="form-check-label" htmlFor="hideHighRisk">Hide high-risk</label>
          </div>
        </div>
      </nav>
      <AllProperties query={params.toString()} />
    </div>
  );
};

export default Filter;

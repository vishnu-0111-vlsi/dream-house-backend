# Dream House

A real estate website (Express API + React frontend) for renting, buying and selling flats, houses and plots, built around one idea: **every listing has to earn the buyer's trust**. It targets the scams that are common on Indian property sites: token-before-visit fraud, fake "army officer" owners, cloned listings with stolen photos, caretakers renting out flats that aren't theirs, double-letting, and plot fraud.

Payments, bank checks, identity checks and land records are **simulated** so the full flow can be demonstrated without a licensed payment gateway or government API access. Each simulation sits behind a small service module so a real integration can replace it later.

## Quick start (demo mode, nothing to install except Node)

Requires Node.js 20.9 or newer.

```bash
npm install
npm run local      # starts an in-memory MongoDB, seeds demo data, runs the API on port 4000
```

In a second terminal:

```bash
npm run demo       # narrated walkthrough of every feature (PAUSE=1 npm run demo to step through)
```

The demo writes the generated sale deed, the admin's watermarked view of it, and the signed token agreement PDF to `demo-output/`.

## Public link (free hosting on Render)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/vishnu-0111-vlsi/dream-house-backend)

`render.yaml` builds the website and runs the same in-memory demo as `npm run local` on Render's free plan,
at an address like `https://dream-house.onrender.com`. Demo data is re-created on every restart, and the free
plan sleeps after about 15 minutes without visitors, so the first visit after that takes about a minute.

## Manual test

[MANUAL-TEST.md](MANUAL-TEST.md) walks through the website by hand with two new profiles (a genuine owner
and a scammer), real photo and deed uploads, chat, visit, escrow and blacklisting. `npm run demo:files`
creates the sample photos and deed to upload.

## Website (React frontend)

The frontend in `frontend/` is the original House Hunter React app, extended with pages for every trust feature. Build it once and the backend serves it:

```bash
npm run frontend:install   # once
npm run frontend:build     # once, and again after changing frontend code
npm run local              # then open http://localhost:4000
```

For frontend development with hot reload, run `npm run local` and `npm run frontend` (opens http://localhost:3000, which forwards API calls to port 4000).

| Page | What it shows |
|---|---|
| Home | Original landing page plus a "Why Dream House is different" section |
| Buy / Rent (`/properties`) | Search with trust score, verification badges, "verified only" and "hide high-risk" filters, sort by trust |
| Listing detail | Photos, trust score with reasons, fair price check, owner verification, plot verification pack, chat, book visit, report |
| Account (`/account`) | Phone OTP, simulated KYC and bank penny drop |
| Sell (`/selllogin`) | Add a listing with photos and ownership documents (duplicate checks run on upload), see verification status, upload documents |
| Visits | Owner confirms, both check in by GPS (or the "Demo: I'm at the property" button), owner sees a one-time code, visitor enters it, then pays a token |
| Payments | Escrow status, e-sign by typing your name, cancel and refund, agreement PDF |
| Chat | Scam-script warnings and hidden phone numbers / emails / UPI IDs |
| Admin | Stats, document review with watermarked viewer, reports with block and blacklist, duplicate cleanup, flagged messages, blacklist, audit log |
| Live Test (`/demo`) | Runs the 17-step scam-prevention scenario against the live server with a pass/fail check on every step (presentation, manual or fast speed), shows the generated deed and agreement PDF, and runs the Jest test suite in the browser. Only available when `DEMO_MODE` is on. |

To show the buyer and seller sides on one laptop, use a normal window for one account and a private/incognito window for the other.

Demo accounts (password `Demo@1234` unless noted):

| Account | Role | Notes |
|---|---|---|
| `admin@dreamhouse.demo` / `Admin@1234` | admin | Reviews documents, reports, duplicates |
| `ravi@dreamhouse.demo` | seller | Verified identity and bank account |
| `suresh@dreamhouse.demo` | seller | Owns a clean, HMDA-approved plot |
| `kiran@dreamhouse.demo` | seller | Owns a risky plot (wrong owner, mortgage, unapproved layout) |
| `anita@dreamhouse.demo`, `rahul@dreamhouse.demo` | buyer | |

## Running against a real MongoDB

```bash
cp .env.example .env    # then fill in MONGO_URI, JWT_SECRET, DOC_ENCRYPTION_KEY, MAIL_USER, MAIL_PASS
npm run seed -- --reset # optional: wipes only the Dream House collections and loads demo data
npm start               # or: npm run dev (auto-restart with nodemon)
```

Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Without `MAIL_USER`/`MAIL_PASS`, emails are logged instead of sent. Keep `DEMO_MODE=true` for the review so phone OTPs are returned in API responses.

## Features and the scams they stop

| Feature | What it does | Scam it stops |
|---|---|---|
| **No visit, no pay** | A token can only be paid after a verified visit: both parties check in by GPS within 300 m of the property, and the buyer enters a one-time code shown on the owner's phone. | Token-before-visit, "army officer / abroad" owners, couriered keys |
| **Simulated escrow and agreement** | The token is held by the platform, released to the owner only after both sign (typed-name e-signature), and refunded if either cancels or the listing is blocked. A PDF agreement is generated. | Owners or fakes disappearing with the token |
| **Reservation lock** | Once a token is held the listing is reserved atomically; no second token can be taken. | One flat let to several tenants, double sale |
| **Name match: documents, identity, bank** | ID format and name are checked (simulated KYC); the bank's registered holder name (simulated penny drop) must match the verified identity; OCR reads the owner's name, address and registration number from uploaded deeds. Payments only go to that account. | Caretakers or tenants posing as owners, mule accounts |
| **Private ownership documents** | Documents are encrypted with AES-256-GCM, never served publicly, viewable only by admins as a watermarked copy, and every view is written to an audit log. Optional deletion after verification. | Leaks of sensitive documents |
| **Duplicate detection** | Blocks a new listing that reuses a registration/survey number, an ownership document, an identical photo, the same address (same owner), or two or more edited copies of another listing's photos (perceptual dHash). Single similar photos or same address by another account are flagged for review. Admin scan finds and removes duplicates that existed before. | Cloned listings, reposts, stolen and edited photos |
| **Fair price checker** | Compares price per sq ft with the median of similar listings in the locality (falls back to the city), labelled below market / fair / above market. | "Too good to be true" bait listings |
| **Scam-script detector in chat** | In-app chat hides phone numbers, emails and UPI IDs, and flags messages matching known scripts (payment before visit, can't show the property, army/transfer story, courier keys, scan QR / enter PIN to receive, urgency, move to WhatsApp, asking for Aadhaar/PAN). The other person sees a specific warning. | Scripted social engineering of tenants and owners |
| **Listing risk score** | Combines below-market price, duplicate flags, missing or rejected documents, OCR name mismatch, new account, unverified identity or bank, chat red flags, user reports, blacklist hits and failed plot checks into a 0-100 score with reasons. High-risk listings can't receive payments. | All of the above, made visible to buyers |
| **Reports and blacklist** | Users report listings; when an admin confirms fraud, the listing is blocked, held tokens refunded, and the owner's phone, email, bank account and photo hashes are blacklisted so they can't come back. | Repeat offenders |
| **Plot verification pack** | Survey number, layout approval (LP) number, land record and encumbrance fields; checks against a mock land registry (owner, mortgages, litigation, land use) and mock layout approvals (does the approval actually cover this survey number?); ownership history gap detection; boundary drawn on a map with area compared to the declared area; state-specific links to official portals (Bhu Bharati, Mee Bhoomi, Bhoomi, Mahabhumi, MP Bhulekh, HMDA/DTCP, CERSAI, eCourts). | Double sale, hidden mortgages, unapproved layouts, short plots |

## What is simulated

| Real-world service | Simulation | Where to plug in the real one |
|---|---|---|
| Payment gateway and escrow | `held` / `released` / `refunded` states with a fake reference | `services/escrow.js`, `routes/payments.js` |
| Bank account verification (penny drop) | `mock_bank_accounts` collection | `services/registry.js` → `verifyBankAccount` |
| Identity verification (KYC / DigiLocker) | ID format check and name match | `routes/auth.js` → `/kyc` |
| Land records and layout approvals | `mock_land_records`, `mock_layout_approvals` | `services/registry.js` |
| SMS OTP | OTP returned in the response when `DEMO_MODE=true` | `routes/auth.js` → `issuePhoneOtp` |
| Aadhaar eSign | Typed full name, matched to the account | `routes/payments.js` → `/sign` |

OCR is real (Tesseract via `tesseract.js`). The first OCR run downloads English language data (about 10 MB) into `storage/ocr-cache`, so run the demo once with internet before the review.

## API reference

All new endpoints are under `/api`. Send `Authorization: Bearer <token>` for authenticated routes. Errors are `{ "error": "...", "details": ... }`.

**Auth** (`/api/auth`)

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/register` | `name, email, phone, password, role (buyer/seller)` | Returns `token`, `user`, and `demoOtp` in demo mode |
| POST | `/login` | `email, password` | |
| GET | `/me` | | |
| POST | `/phone/verify` | `otp` | `/phone/resend-otp` to get a new one |
| POST | `/kyc` | `idType (aadhaar/pan), idNumber, nameOnId` | Only the last 4 digits are stored |
| POST | `/bank` | `accountNumber, ifsc` | Holder name must match the verified identity |

**Properties** (`/api/properties`)

| Method | Path | Notes |
|---|---|---|
| GET | `/` | Query: `listingType, category, city, locality, minPrice, maxPrice, bhk, verifiedOnly, hideHighRisk, vastu, lat, lng, radiusKm, sort (price_asc/price_desc/trust), page, limit` |
| GET | `/mine` | Seller's own listings with verification and duplicate status |
| GET | `/:id` | Listing, `fairPrice` and `risk` (with reasons and `trustScore`) |
| GET | `/:id/fair-price`, `/:id/risk` | |
| POST | `/` | Seller only, `multipart/form-data`: listing fields, `photos` (1-10 images), optional `documents` (images or PDF) with `documentTypes` (JSON array: `sale_deed, tax_receipt, electricity_bill, encumbrance_certificate, rera_certificate, other`), optional `plot` (JSON). Returns 409 with `details.matches` for duplicates |
| POST | `/:id/documents` | Add more ownership documents |
| PUT | `/:id/plot` | Update plot details, title chain and checklist |
| POST | `/:id/plot/boundary` | `coordinates` (closed `[lng, lat]` ring), optional `currentLocation {lat, lng}` |
| GET | `/:id/plot-report` | Registry, layout, area, title chain checks and portal checklist |
| DELETE | `/:id` | Owner removes a listing |

**Visits** (`/api/visits`): `POST /` (`propertyId, scheduledAt`), `GET /`, `POST /:id/confirm` (owner), `POST /:id/cancel`, `POST /:id/check-in` (`lat, lng`; the owner's response includes `visitCode`), `POST /:id/complete` (buyer, `code`).

**Payments** (`/api/payments`): `POST /token` (`propertyId, amount`), `GET /`, `GET /:id`, `POST /:id/sign` (`fullName`), `POST /:id/cancel` (`reason`), `GET /:id/agreement.pdf`.

**Chat** (`/api/chat`): `POST /conversations` (`propertyId`), `GET /conversations`, `GET /conversations/:id/messages` (each message has `warnings` for the reader), `POST /conversations/:id/messages` (`text`).

**Reports** (`/api/reports`): `POST /` (`propertyId, reason, details`), `GET /mine`.

**Admin** (`/api/admin`, admin only): `GET /stats`, `GET /verifications?status=pending`, `GET /properties/:id/documents/:docId` (watermarked file, audited), `GET /properties/:id/documents/:docId/ocr`, `POST /properties/:id/verify` (`decision: verified/rejected, reason`), `GET /duplicates`, `POST /duplicates/resolve` (`keepId, removeIds`), `POST /duplicates/:id/clear`, `GET /reports`, `POST /reports/:id/resolve` (`decision, blockListing, blacklistOwner`), `GET/POST /blacklist`, `GET /flagged-messages`, `GET /audit-logs`.

**Real-time events**: connect with Socket.IO using `io(URL, { auth: { token } })`. Events: `chat:message`, `visit:requested`, `visit:confirmed`, `visit:check-in`, `visit:completed`, `payment:held`, `payment:signed`.

Photos are served from `/uploads/<file>`; the API returns them as relative URLs.

### Original endpoints

`/SellerRoute`, `/BuyerRoute` and `/Mail` still work for older clients; the frontend in `frontend/` now uses `/api`. Bugs fixed: the budget filter now matches inside each seller's property list, requests no longer hang on database errors, adding a property without an image returns 400, and the mail endpoints respond. These endpoints still store plain-text passwords and allow password changes without login, so move the frontend to `/api` before going live.

## Project structure

```
app.js, index.js, config.js   Express app, server + Socket.IO, configuration
model/                        Mongoose models (User, Property, Visit, Payment, Chat, Trust, MockRegistry, legacy schemas)
routes/                       API routes (auth, properties, visits, payments, chat, reports, admin)
services/                     Business logic: duplicates, fairPrice, riskScore, scamDetector, plotCheck,
                              textMatch, imageHash, ocr, security (encryption, OTP), escrow, registry, geo, mailer
middleware/                   Auth (JWT, roles), uploads, error handling
controller/                   Original endpoints
scripts/                      seed, local (in-memory server), demo walkthrough
frontend/                     React app (Create React App + Bootstrap)
tests/                        Unit and API tests (npm test)
```

## Tests

```bash
npm test
```

The same checks can be run from the website's Live Test page. `npm test` runs unit tests for the matching, hashing, geo and scam-detection logic, and API tests covering duplicates, document access control, the visit → escrow → release flow, reservation locking, chat flags, blacklisting, plot checks and the legacy filter, plus the full 17-step scenario used by `npm run demo` and the Live Test page, against an in-memory MongoDB.

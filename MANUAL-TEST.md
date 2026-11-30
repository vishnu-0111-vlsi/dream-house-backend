# Manual test: two new profiles, real uploads, real scam attempts

This walks through the website by hand, the way a mentor would try it: a genuine owner and a scammer
create accounts, upload photos and documents, and the scammer tries every trick.

## Before you start

1. Restart the server so the database is fresh: `Ctrl+C`, then `npm run local`.
2. Create the sample files once: `npm run demo:files`. This writes 7 files to `demo-files/`:

| File | What it is |
| --- | --- |
| `1-owner-living-room.jpg`, `2-owner-bedroom.jpg`, `3-owner-balcony.jpg` | The owner's photos (AI-generated, from `assets/photos`) |
| `4-owner-sale-deed.png` | Her sale deed (owner Meera Reddy, Flat 302, Lake View Residency, Madhapur) |
| `5-scammer-stolen-living-room.jpg`, `6-scammer-stolen-bedroom.jpg` | Photos 1 and 2 resized, brightened and recompressed: different files, same picture |
| `7-scammer-other-photo.jpg` | An unrelated photo |

3. Open http://localhost:4000. Use one browser window and log out between people.

The owner must be named **Meera Reddy**, because the mock bank only has accounts for a few names
(account `50100012345678`, IFSC `HDFC0001234` belongs to Meera Reddy).

## Part 1: genuine owner

1. **Sign up** → name `Meera Reddy`, email `meera@test.com`, phone `9811112222`, password `Test@1234`, role **Seller**.
2. **Account** page:
   - Enter the OTP shown on screen (demo mode shows it) → *Phone verified*.
   - ID check: PAN `ABCDE1234F`, name on ID `Meera Reddy` → *ID verified*.
   - Bank: account `30200033334444`, IFSC `SBIN0004567` → **refused**: the account belongs to Vikram Rao.
   - Bank: account `50100012345678`, IFSC `HDFC0001234` → *Bank verified*.
3. **Dashboard → Add property**: Rent, Flat, title `Lake View Residency 2BHK`, address
   `Flat 302, Lake View Residency`, locality `Madhapur`, city `Hyderabad`, price `32000`, area `1180`, 2 BHK.
   Photos: files 1, 2, 3. Document: file 4 (sale deed). Submit.
   → Listed, **verification pending**, trust score and fair-price result shown.
4. Try to add the **same flat again** (same address) with any photo → **blocked as a duplicate**.
5. Log out.

## Part 2: scammer

1. **Sign up** → name `Arjun Singh`, email `arjun@test.com`, phone `9822223333`, password `Test@1234`, role **Seller**.
2. **Add property**: Rent, Flat, title `Urgent! Furnished 2BHK, owner transferred`, address `Flat 5, Hill Top Towers`,
   locality `Madhapur`, city `Hyderabad`, price `12000`, 2 BHK. Photos: files **5 and 6** (the edited copies).
   → **Blocked**: the photos match another listing even though the files are different (perceptual hash).
3. Try again with files **5 and 7** → listing goes live but is **flagged for review** with a **high risk** score
   (similar photo, price far below the area's median, brand-new unverified account).
4. Log out.

## Part 3: admin verifies the genuine owner

1. Log in as `admin@dreamhouse.demo` / `Admin@1234` → **Admin**.
2. **Document reviews**: open Meera's sale deed → it is shown **watermarked**, with OCR name/address match.
   Click **Verify**. Her listing now shows the *Verified owner* badge and a better trust score.
3. Log out.

## Part 4: buyer meets the scammer

1. Log in as `anita@dreamhouse.demo` / `Demo@1234` → **Search** Hyderabad / Madhapur.
   Meera's flat shows *Verified owner* and a low risk; the scam listing shows **high risk** and *below market*.
2. Open the scam listing → **Chat with owner** → send `Is the flat available? Can I visit Saturday?` Log out.
3. Log in as Arjun → **Chat** → reply:
   `I am in army, just transferred so I can't show it. Send 10000 token today to block it, WhatsApp me on 9876543210`
   → message sent but **flagged**, and the phone number is **masked**. Log out.
4. Log in as Anita → **Chat** → a **scam warning** appears under his message.
5. On the scam listing, **Report listing** (reason: asked for payment before visit). Log out.

## Part 5: no visit, no pay; escrow

1. As Anita, open Meera's flat → **Book a visit**. Log out.
2. As Meera → **Visits** → **Confirm**, then **check in** (use "simulate at property"). Note the **visit code**. Log out.
3. As Anita → **Visits** → check in, enter a wrong code (**refused**), then the right code → visit completed.
4. **Pay token** `10000` → held in **escrow**; the listing is now reserved.
5. **Payments** → sign with a wrong name (**refused**), then `Anita Desai`. Log out.
6. As Meera → **Payments** → sign `Meera Reddy` → escrow **released**; download the **agreement PDF**.

## Part 6: admin blacklists the scammer

1. As admin → **Reports** → open Anita's report → tick **block listing** and **blacklist owner** → Confirm.
2. Log out and try to log in as `arjun@test.com` → **refused (account blocked)**.
3. Try to sign up again with phone `9822223333` → **refused (blacklisted)**.

# SplitIt 💸

Splitwise-style bill splitting with **one-tap UPI settle-up**, plus a personal expense tracker that
reads slips.

* **mobile/**: Expo / React Native app (Android + iOS)
* **api/**: REST API (Next.js route handlers) deployed free on **Vercel**. It stores everything in a
  **Google Sheet** through the **Google Sheets API** with a service account, the same setup as the `event` project

Features: groups; people with UPI IDs; expenses split equally, by exact amount, by percent or by shares;
balances with a fewest-payments settle-up plan; **Pay via UPI** (opens GPay / PhonePe / Paytm / BHIM
prefilled, then records the payment); **Request via UPI** (share a tap-to-pay link).

**Spending**: add bills item by item, type `chai 40, petrol 1200`, or scan a slip. Text is read on the phone and
never uploaded. Each item gets a category, and likely duplicates and unusual prices are pointed out before
saving. The dashboard shows spending by category and item, budgets, a six-month trend and a short summary, with
your share of group expenses included.

## Quick start (no Google setup yet)

```bash
cd api
npm install
npm run dev            # http://localhost:3000/api, in-memory demo data
```
```bash
cd mobile
npm install
npx expo start         # scan the QR with Expo Go (same Wi-Fi). The app finds the API on your PC
```

**Scanning slips does not work in Expo Go**, because it needs native code. Build the app once:

```bash
npx expo run:android                                      # needs Android Studio and a phone or emulator
npx eas-cli@latest build -p android --profile preview     # or build an APK in the cloud (free Expo account)
```
For the cloud build, first add `EXPO_PUBLIC_API_URL` to the Expo project's
environment variables, because `.env` is not uploaded.

## Connect the real Google Sheet

Follow **[docs/GOOGLE_SHEETS_SETUP.md](docs/GOOGLE_SHEETS_SETUP.md)**:
Cloud project → enable Sheets API → service account + key → share the sheet → `api/.env.local` →
deploy to Vercel → `mobile/.env`. The API creates the sheet tabs itself.

## API

Base URL `https://<project>.vercel.app/api`. Sign up or log in to get a `token`, then send it with every
request as `Authorization: Bearer <token>`. Errors look like `{ "error": "message" }`. You only ever get your
own data and the groups you are in; anything else answers 404.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | status and storage (`google-sheets` / `memory-demo`), no login needed |
| POST | `/auth/signup` | `username`, `password`, `name`, `upiId?` → `token`, `user` |
| POST | `/auth/login` | `username`, `password` → `token`, `user` |
| GET, PATCH | `/me` | your profile (`name`, `upiId`, `phone`, `email`) |
| PUT | `/me/password` | `currentPassword`, `newPassword`; logs out other phones |
| POST | `/me/close` | delete your account (`password`), once you are settled everywhere |
| GET | `/users?search=` | find people by username or name (at least 2 letters) |
| GET | `/me/balances` | everyone you share a group with, one combined balance each |
| GET | `/me/balances/:userId` | one person: net, UPI link, per-group parts |
| POST | `/me/balances/:userId/settle` | final settlement across all shared groups (`amount` as shown, `method`, `reference`) |
| GET, POST | `/groups` | list yours (with `myNet`) / create (`name`, `description`, `memberIds`) |
| GET, PATCH, DELETE | `/groups/:id` | detail with `balances` + `settleUps` (UPI links) / rename / delete (creator only) |
| GET | `/groups/:id/bundle` | detail + expenses + payments in one call |
| POST | `/groups/:id/members` | add `memberIds` |
| DELETE | `/groups/:id/members/:userId` | remove or leave (only when settled) |
| GET, POST | `/groups/:id/expenses` | list / add (`description`, `amount`, `paidBy`, `splitType`, `participants[{memberId, value?}]`) |
| GET, PUT, DELETE | `/expenses/:id` | read / replace / delete |
| GET, POST | `/groups/:id/settlements` | list / record payment (`fromMember`, `toMember`, `amount`, `method` UPI\|CASH\|OTHER, `reference`) |
| DELETE | `/settlements/:id` | undo a payment you were part of |
| GET, POST | `/me/spends` (`?month=YYYY-MM`) | list / add personal bill (`merchant`, `date`, `method` UPI\|CARD\|CASH\|OTHER, `note`, `items[{name, amount, category?}]`) |
| POST | `/me/spends/check` | suggested categories and warnings for a draft, saves nothing |
| GET, PUT, DELETE | `/spends/:id` | read / replace / delete a bill |
| GET | `/me/dashboard` (`?month=`) | totals, categories, items, trend, summary, checks |
| GET | `/me/group-shares` (`?month=`) | your part of each group expense |
| GET, PUT | `/me/budgets` | read / replace monthly limits (`budgets[{category, limit}]`) |

With no Google Sheet connected, the API has demo users `asha`, `kabir`, `meera` and `dev`, password `demo1234`.

## Tests

```bash
cd api && npm test          # domain maths + full API flow, incl. the Google Sheets store against a fake Sheets API
cd api && npm run build     # production build (what Vercel runs)
cd mobile && npm test       # slip reading and typed-in expenses
cd mobile && npx tsc --noEmit
```

## Notes on UPI
* Uses the standard NPCI link `upi://pay?pa=…&pn=…&am=…&cu=INR&tn=…`.
* The app can't verify that a payment succeeded. When you return from the UPI app it asks, and you can add the UTR.
* Some UPI apps restrict links that carry an amount. If so, copy the UPI ID, pay manually, then record the payment.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.

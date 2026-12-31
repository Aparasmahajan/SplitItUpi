# Architecture

```
mobile/ (Expo) ── HTTPS + login token ──> api/ (Next.js on Vercel) ──> Google Sheet
   └─ slip photo → text → draft bill, all on the phone
```

## API

| Path | What it does |
|---|---|
| `src/routes.ts` | Every endpoint in one table, the login check, error responses |
| `src/input.ts` | Validation and the messages people see |
| `src/auth.ts` | Passwords, login tokens, limits on guessing |
| `src/services/` | Accounts, groups, settling up, spending: load rows, apply rules, save |
| `src/domain/` | Rules with no I/O: splitting, balances, categories, checks, dashboard |
| `src/store/` | `Store` interface with an in-memory and a Google Sheets version |

- **Money** is whole paise in all arithmetic. Rupees appear only in JSON and in the sheet.
- **Balances are never stored.** They are worked out from expenses and payments each time.
- **Settle-up** finds the fewest payments exactly for up to 14 people with a balance, and close to it above that.
- **Deleted rows stay in the sheet** with a date in `deletedAt`. Removing a row would shift the ones
  below it, and a request running at the same time could then overwrite the wrong record. Clear the
  cell to restore a row.
- **Columns are found by header name.** You can reorder them or add your own.
- Values are written as plain text and numbers, so a name like `=IMPORTXML(…)` never runs as a formula.
- Two people editing the same record at the same moment: the last save wins.

## Spending

A bill (`Spend`) has a shop, a date and one or more items, each with its own category. The bill total is
always the sum of its items. The dashboard adds a person's share of each group expense. Payments between
people are not spending, so they are left out.

There is no cloud AI. These are rules, in `src/domain/`:

- **Category** (`categorise.ts`): what this person chose for the item before, then a keyword list, then the
  shop. Add words to `KEYWORDS` to teach it more.
- **Checks** (`checks.ts`): the same bill saved twice, a bill also entered in a group, a price at least three
  times the usual one (needs three earlier purchases), a date in the future.
- **Summary** (`dashboard.ts`): budgets, the biggest change since last month, the likely month-end total, and
  repeat purchases. A part month is compared with the same days of the month before.

## Slips

`mobile/src/slip/slipImage.ts` runs Google ML Kit on the phone, with the model built into the app, so it works
offline and the photo is never uploaded. ML Kit returns lines with positions. `parseSlip.ts` then:

1. levels a tilted photo and joins lines at the same height into rows, so an item meets its price;
2. finds the shop, date, total and payment method;
3. reads items, dropping quantity and rate columns;
4. adds tax or discount only if that makes the bill match its printed total.

If the items still don't match the total, the app shows the difference before saving. Slip photos are kept on
the phone that took them and don't sync.

## Accounts

- **Passwords** are stored as salted scrypt hashes in the `Users` tab. Tokens are signed with `AUTH_SECRET` and last
  90 days; the phone keeps its token in encrypted storage.
- **Every query starts from the logged-in user.** Personal bills and budgets are filtered by `memberId`, and a
  group is only opened for its members. Other people's records answer "not found".
- **Visible to others:** any logged-in user can find your username and name. People in your groups also see your
  UPI ID. Phone and email are only shown to you.
- **Settling with one person** adds up what the settle-up plans of your shared groups say between the two of you,
  then records one payment per group, so each group's history stays right.
- One request reads all tabs once. Google allows about 60 reads a minute per service account, so this suits
  friends and small groups, not thousands of people. For more, write another `Store` for a real database.

## Limits

- Anyone who can open the Google Sheet can read everyone's data. Share it only with the service account.
- There is no "forgot password" email. Run `node api/scripts/hash-password.mjs` and paste the hash into the
  person's `passwordHash` cell.
- Anyone can add you to a group by username. You can leave a group while your balance in it is zero.
- Limits on wrong passwords are counted per server instance, so they slow guessing down but are not exact.
- A sheet has no transactions: two people settling the same balance at the same instant could both be recorded.
  Undo the extra payment in the group.

# Architecture

```
mobile/ (Expo) ── HTTPS + x-app-key ──> api/ (Next.js on Vercel) ──> Google Sheet
   └─ slip photo → text → draft bill, all on the phone
```

## API

| Path | What it does |
|---|---|
| `src/routes.ts` | Every endpoint in one table, the app key check, error responses |
| `src/input.ts` | Validation and the messages people see |
| `src/services/` | People, groups, spending: load rows, apply rules, save |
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

## Security limits

- There is no login. Everyone with the app key can read and change everything, **including other people's
  personal expenses**, and "Who are you?" is a choice, not a check.
- The app key is inside the installed app, so someone determined can extract it.

That suits a household or a group of friends. Add real sign-in before giving the app to strangers.

# Connect a Google Sheet and deploy

Until this is done the API runs on in-memory demo data, which resets whenever it restarts.

## 1. Google Cloud

1. Open <https://console.cloud.google.com> and create a project.
2. **APIs & Services → Library**: enable **Google Sheets API**.
3. **IAM & Admin → Service Accounts**: create a service account. It needs no roles.
4. Open it, then **Keys → Add key → JSON**. Keep the downloaded file out of this repo.

## 2. The sheet

1. Create an empty Google Sheet.
2. **Share** it with the service account's email (`…@….iam.gserviceaccount.com`) as **Editor**.
3. Copy the ID from the URL, between `/d/` and `/edit`.

You don't need to add tabs or headers. The API creates `Users`, `Groups`, `GroupMembers`,
`Expenses`, `Settlements`, `Spends` and `Budgets` on its first request.

## 3. Run it locally

```bash
cd api
cp .env.example .env.local
openssl rand -hex 32        # use the output as AUTH_SECRET
```

Fill in `.env.local`. `GOOGLE_PRIVATE_KEY` is the `private_key` value from the JSON file, in double
quotes, with its `\n` left as they are. Then:

```bash
npm run dev
curl localhost:3000/api/health    # "storage":"google-sheets"
```

The sheet starts empty. People create their own accounts in the app.

## 4. Deploy to Vercel

1. Import the repo in Vercel and set **Root Directory** to `api`.
2. Add the four variables from `.env.local` under **Settings → Environment Variables**.
3. Deploy, then open `https://<project>.vercel.app/api/health`.

## 5. Point the app at it

```bash
cd mobile
cp .env.example .env        # set EXPO_PUBLIC_API_URL
```

The address is built into the app, so rebuild it after changing it. It is not a secret.

## Problems

| Message | Fix |
|---|---|
| Google sign-in failed | `GOOGLE_PRIVATE_KEY` lost its quotes or its `\n` |
| The API can't open the Google Sheet | Share the sheet with the service account as Editor |
| Google Sheet not found | `GOOGLE_SHEETS_ID` is wrong |
| Set AUTH_SECRET on the server | It is required once a real sheet is connected, at least 32 characters |
| Google Sheets is busy | Google's per-minute limit was reached. Wait a minute |

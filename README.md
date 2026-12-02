# GrantCompass

NGO grant discovery, organization readiness profiles, and an AI proposal & MEAL application workspace.

- **Frontend:** React 19 + Vite + Tailwind (served by the API server in production)
- **API:** Express (`server.ts`), Gemini AI with multi-provider fallback
- **Database:** PostgreSQL via Drizzle ORM
- **Auth:** Firebase Authentication (Google sign-in), verified server-side

## Run locally

**Prerequisites:** Node.js 20+ (or Bun), PostgreSQL 14+.

1. Install dependencies: `bun install` (or `npm install`)
2. Create a database, e.g. `createdb grantcompass`
3. Copy `.env.example` to `.env` and set the `SQL_*` values and `GEMINI_API_KEY`
4. Apply the schema and seed the grant catalog: `bun run db:migrate`
5. Start the app: `bun run dev` → http://localhost:3000

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `SQL_HOST` | yes | Postgres host (or a `/cloudsql/<instance>` socket path on Cloud SQL) |
| `SQL_PORT` | no | Postgres port, defaults to 5432 |
| `SQL_USER` | yes | Postgres user |
| `SQL_PASSWORD` | yes | Postgres password |
| `SQL_DB_NAME` | yes | Postgres database name |
| `SQL_SSL` | no | `true` for managed Postgres that requires TLS |
| `GEMINI_API_KEY` | for AI | Gemini key; the proposal writer, advisor chat, internet search and document extraction fail without it |
| `GEMINI_MODEL` / `GEMINI_FAST_MODEL` | no | Defaults to `gemini-2.5-flash` / `gemini-2.5-flash-lite` |
| `PORT` | no | Listen port, defaults to 3000 (Cloud Run injects 8080) |
| `APP_URL` | no | Public URL shown in the settings/status view |
| `RUN_MIGRATIONS` | no | Set to `false` to skip the boot-time schema/seed step |

Optional AI and research providers (`GROQ_API_KEY`, `OPENAI_API_KEY`, `COHERE_API_KEY`, `TAVILY_API_KEY`, `FIRECRAWL_API_KEY`, `CANDID_API_KEY`, ...) act as fallbacks and enrich grant research. See `.env.example`.

## Database setup

`db/schema.sql` mirrors the Drizzle models in `src/db/schema.ts` and is written with `CREATE TABLE IF NOT EXISTS`, so it is safe to re-run.

`scripts/migrate.ts` (`bun run db:migrate`) applies the schema and then seeds the grant catalog (372 funders/opportunities) through the app's own idempotent seeder. The container entrypoint runs it automatically before the server starts, so a fresh deploy boots with a working catalog. Per-user workspace data (profile, pipeline, applications) is created lazily on first sign-in.

## Deploy

The production image builds the frontend with Vite and runs the Express server with Node.

### Render (blueprint)

1. Push this repository to GitHub.
2. In the Render dashboard: **New → Blueprint**, select the repo. `render.yaml` creates the web service only — it does not create a database of its own. The Blueprint points the service at the existing Supabase database, so Render prompts for four connection values: `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD` and `SQL_DB_NAME`. Copy them from Supabase → **Project Settings → Database** (or from `.env`). `SQL_SSL` is already set to `true` in the blueprint because Supabase rejects non-TLS connections, so there is nothing to enter for it, and the port defaults to 5432. Because the service uses the same database as local development, the accounts, profiles, applications and pipeline entries already saved there carry over unchanged.
3. After the first deploy, add `GEMINI_API_KEY` in the service's **Environment** tab and redeploy.
4. In **Firebase Console → Authentication → Settings → Authorized domains**, add the Render hostname (e.g. `grantcompass.onrender.com`), otherwise Google sign-in fails with `auth/unauthorized-domain`.

### Cloud Run

```bash
PROJECT=your-project
REGION=europe-west2

gcloud builds submit --tag gcr.io/$PROJECT/grantcompass

gcloud run deploy grantcompass \
  --image gcr.io/$PROJECT/grantcompass \
  --region $REGION \
  --allow-unauthenticated \
  --add-cloudsql-instances $PROJECT:$REGION:grantcompass-db \
  --set-env-vars SQL_HOST=/cloudsql/$PROJECT:$REGION:grantcompass-db,SQL_USER=grantcompass,SQL_DB_NAME=grantcompass \
  --set-secrets SQL_PASSWORD=db-password:latest,GEMINI_API_KEY=gemini-key:latest
```

Create the Cloud SQL Postgres instance and the two secrets (`db-password`, `gemini-key`) first. The container applies the schema and seeds the catalog on boot. Add the Cloud Run service hostname to Firebase's authorized domains.

### Docker anywhere

```bash
docker build -t grantcompass .
docker run -p 3000:3000 \
  -e SQL_HOST=host -e SQL_USER=user -e SQL_PASSWORD=pass -e SQL_DB_NAME=grantcompass \
  -e SQL_SSL=true -e GEMINI_API_KEY=... \
  grantcompass
```

The image respects `PORT`, so it fits Heroku/Fly/Railway-style hosts too. `RUN_MIGRATIONS=false` disables the boot-time migration when your platform runs migrations separately.

### Notes for any host

- **Sign-in:** the deployed hostname must be listed in Firebase authorized domains. The Firebase project is referenced by `firebase-applet-config.json`.
- **AI:** `GEMINI_API_KEY` is read from the environment; never bake it into the image or a committed file.
- **Storage:** all application data lives in Postgres. There are no local file writes in production.

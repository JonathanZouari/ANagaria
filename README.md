# הנגריה: AI Wardrobe Sales & Design Platform

Implementation of `wardrobe_ai_prd.md` + `design-specs.md`.

```
backend/   FastAPI · SQLAlchemy (SQLite locally, Supabase Postgres via DATABASE_URL) · Claude agent · tests
supabase/  Postgres schema: migrations and database tests (Supabase CLI)
frontend/  HTML/CSS/JS · Three.js (CDN import map) · nginx Dockerfile for Railway
```

## Run locally

```bash
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # macOS/Linux: .venv/bin/pip
.venv/Scripts/python -m app.set_admin_password                # once: choose the carpenter's password privately
.venv/Scripts/python -m uvicorn app.main:app --port 8000

cd ../frontend
python -m http.server 5173          # open http://localhost:5173 (use "localhost", not 127.0.0.1: the sandbox payment redirects there)
```

**Admin password.** `python -m app.set_admin_password` asks for it in your own terminal and never shows, logs or accepts it any other way.
Run it again to replace a forgotten password. For a hosted database, run it with that `DATABASE_URL`.
`ADMIN_EMAIL` + `ADMIN_PASSWORD` still create an admin, but are meant for automated tests only.
Changing a password signs out all other devices.

Noa (the AI agent) needs Claude credentials on the backend: `ant auth login`, or set `ANTHROPIC_API_KEY`.
Without them, the designer works manually and Noa reports that she is unavailable.

Tests: `cd backend && .venv/Scripts/python -m pytest -q` (domain rules, pricing, permissions, order/revision/payment flow, agent gateway with a fake Claude).

## Database (Supabase CLI)

The Postgres schema is defined only in `supabase/migrations`. The backend never creates tables on Postgres; it refuses to start
if the migrations were not applied. SQLite is still available for quick local work, without the database constraints.

```bash
supabase start                      # with Docker. Without it (macOS/Apple silicon, Linux), experimental:
                                    #   export SUPABASE_EXPERIMENTAL_STACK_ENABLED=1
                                    #   supabase start --runtime native --preparation on-demand --exclude auth,realtime,functions,studio,mail,analytics,pooler
supabase db reset                   # DELETES the local data, then applies every migration
supabase test db                    # database guarantees (supabase/tests)
supabase migration new <name>       # every schema change is a new file; never edit one that was applied elsewhere
supabase stop
```

Run the backend on it with `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
Backend tests against it, on a freshly reset database: `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@127.0.0.1:54322/postgres python -m pytest -q`.

Hosted project: `supabase link`, check with `supabase db push --remote --dry-run`, then `supabase db push --remote`.
To run the backend against it from this machine: `python -m app.cloud setup` (once, in a terminal; asks for the database password and the
secret key without showing them, and saves them in the git-ignored `backend/.env.cloud`), then `python -m app.cloud run --port 8000`.
Tables are closed to the Supabase Data API (no grants, RLS without policies); only the backend connects, with the database password.

## Order PDFs (Supabase Storage)

On a paid order the carpenter downloads a production PDF (`documents.py`). The first request creates it and saves it as
`orders/<order>/spec-v<version>.pdf` in the private bucket `order-documents`; later requests return that saved file, and it is never overwritten.
The backend needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (local values: `supabase status`). The secret key must never reach the frontend.
The bucket is declared in `supabase/config.jsonc`; on a hosted project create it with `supabase seed buckets --remote`.
Without these variables everything else works, and the PDF button explains that storage is not configured.

## How it fits together

- **One state, one write path.** Manual edits, the text/voice agent and the carpenter all change a design through
  `PATCH /api/v1/configurations/{id}` → `domain.apply_op()`, with optimistic version checks (409 on stale writes).
- **Server owns rules and prices.** Validation (`domain.validate`) and quotes (`pricing.calculate`) run on the server.
  A missing price rule makes the quote unavailable and blocks submission; it is never shown as 0.
- **Order integrity** (`workflow.py`). A payment link exists only when a professional review and a customer acceptance
  reference the same design version and quote. A revision supersedes old links. Webhooks are HMAC-verified,
  idempotent, and amount/version mismatches are recorded, never marked paid.
- **Agent** (`agent.py`). Claude (`claude-opus-5-5`, server-side refusal fallback) with a fixed tool list that only calls
  the same mutation path. Tool results, not the model, decide whether something changed. Rate limited per IP.
- **Voice** uses the browser's speech recognition/synthesis (he-IL) and the same agent endpoint.

## Railway (D21)

One project, two environments (`development` ← `dev` branch, `production` ← `main`), each with two services:

| Service | Root dir | Config | Required variables |
|---|---|---|---|
| backend | `backend` | `railway.json` (uvicorn, `/health`) | `APP_ENV=production`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`, `CORS_ORIGINS`, `PUBLIC_API_URL`, `FRONTEND_URL`, `ANTHROPIC_API_KEY` |
| frontend | `frontend` | `Dockerfile` (nginx) | `API_URL` (backend URL of the same environment) |

See `backend/.env.example`. Nothing has been deployed yet.

## Still open (PRD TBDs: placeholders are labeled in the UI, not silently decided)

- **T02/T03/T05:** prices, dimension rules, materials and catalog are *example* values (admin can edit them as versioned rules).
- **T06:** only a built-in **sandbox** payment provider exists; live payments are blocked in code.
- **T01:** voice uses browser speech APIs, not a realtime voice provider.
- **T09:** auth is email + password (scrypt, signed tokens); Supabase Auth not wired.
- **T10:** no email/SMS notifications; customers see revisions and payment links in the portal. A customer who forgot a password cannot reset it yet.
- **T15:** no reject/cancel/refund flow.
- **U04:** UI strings are Hebrew in place, not yet extracted for translation.
- **Not built:** image upload for catalog (Supabase Storage), mobile designer layout (U19).

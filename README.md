# הנגריה: AI Wardrobe Sales & Design Platform

Implementation of `wardrobe_ai_prd.md` + `design-specs.md`.

```
backend/   FastAPI · SQLAlchemy (SQLite locally, Supabase Postgres via DATABASE_URL) · Claude agent · tests
frontend/  HTML/CSS/JS · Three.js (CDN import map) · nginx Dockerfile for Railway
```

## Run locally

```bash
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # macOS/Linux: .venv/bin/pip
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=choose-one .venv/Scripts/python -m uvicorn app.main:app --port 8000

cd ../frontend
python -m http.server 5173          # open http://localhost:5173 (use "localhost", not 127.0.0.1: the sandbox payment redirects there)
```

Noa (the AI agent) needs Claude credentials on the backend: `ant auth login`, or set `ANTHROPIC_API_KEY`.
Without them, the designer works manually and Noa reports that she is unavailable.

Tests: `cd backend && .venv/Scripts/python -m pytest -q` (domain rules, pricing, permissions, order/revision/payment flow, agent gateway with a fake Claude).

Noa's behaviour evals: `cd backend && .venv/Scripts/python -m tests.evals` (calls the real Claude API, so every run costs money; see `backend/tests/evals/README.md`).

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
| backend | `backend` | `railway.json` (uvicorn, `/health`) | `APP_ENV=production`, `DATABASE_URL`, `SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `PUBLIC_API_URL`, `FRONTEND_URL`, `ANTHROPIC_API_KEY` |
| frontend | `frontend` | `Dockerfile` (nginx) | `API_URL` (backend URL of the same environment) |

See `backend/.env.example`. Nothing has been deployed yet.

## Synthetic data (Supabase)

Made-up data for demos, tests and analysis, in its own Postgres schema `synthetic` (never mixed with real data):
300 customers, 960 designs, about 115 orders over 12 months, with seasons, carpenter revisions and failed payments.
Designs change only through `domain.apply_op()` and every price comes from `pricing.calculate()`, so the rows are what
the app itself would store. Names are invented, emails are `@example.com`, phones `050-555-xxxx`, nobody can log in.

1. Run `backend/synthetic/schema.sql` once in Supabase (it drops and rebuilds schema `synthetic` only).
   It mirrors `app/db.py`, plus `users.city`, a foreign key from designs to materials, quotes tied to a design
   version, `ON DELETE RESTRICT`, and RLS on every table with no access for `anon`/`authenticated`.
2. Give the generator its own login: `python -m synthetic.make_writer` (from `backend/`; needs the Session pooler
   URL already in `SYNTHETIC_DATABASE_URL`), then run `backend/synthetic/writer_role.sql` with the verifier it prints.
   From then on `.env` holds only that limited login (schema `synthetic`), never the postgres password.
   The connection is encrypted; set `SYNTHETIC_DATABASE_CA` to Supabase's CA file to also verify the server.
3. Fill it: `python -m dotenv -f .env run -- python -m synthetic.generate` (same seed, same data; `--dry-run` only counts).
4. Lock it down per role: run `backend/synthetic/rls.sql` (again after every `schema.sql` rebuild), then
   `backend/synthetic/rls_check.sql`, which tries every role against the real rows and must answer `pass = true` 66 times.
   Roles `app_guest`, `app_customer`, `app_admin` and `app_system` (pricing, payments, webhook); the server says who is
   asking with `set local role` plus `app.user_id` / `app.guest_token`. Customers see only their own rows, never
   `password_hash` or `carpenter_note`; no app role deletes; history tables are append-only; quotes and payments are
   written only by `app_system`.

`tests/test_synthetic.py` checks every relationship, every price and every order state against the app's own rules;
`tests/test_synthetic_rls.py` checks that `rls.sql` covers all 15 tables and keeps the promises above.

## Still open (PRD TBDs: placeholders are labeled in the UI, not silently decided)

- **T02/T03/T05:** prices, dimension rules, materials and catalog are *example* values (admin can edit them as versioned rules).
- **T06:** only a built-in **sandbox** payment provider exists; live payments are blocked in code.
- **T01:** voice uses browser speech APIs, not a realtime voice provider.
- **T09:** auth is email + password (scrypt, signed tokens); Supabase Auth not wired.
- **T10:** no email/SMS notifications; customers see revisions and payment links in the portal.
- **T15:** no reject/cancel/refund flow.
- **U04:** UI strings are Hebrew in place, not yet extracted for translation.
- **Not built:** image upload for catalog (Supabase Storage), DB migrations (uses `create_all`), mobile designer layout (U19).

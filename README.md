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

The database access rules exist only in Postgres, so `tests/test_rls.py` is skipped unless you point the suite at a **local**
server. It creates throwaway databases and drops them at the end:

```bash
brew install postgresql@17 && brew services start postgresql@17      # macOS; any local Postgres 17 works
cd backend && TEST_POSTGRES_URL=postgresql://localhost:5432/postgres .venv/bin/python -m pytest -q
```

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

## Database schema and access

- **SQLite** (local): tables are created on startup, as before.
- **Postgres** (Supabase): the server never creates or changes tables. It refuses to start until the migrations are current.

```bash
cd backend                                   # with DATABASE_URL set to the target database
python -m app.migrate upgrade                # new or versioned database; Railway runs this before each deploy
python -m app.migrate adopt                  # once, for a database created before migrations existed; then run upgrade
alembic upgrade head --sql                   # print the SQL without connecting (add 0001:head for an adopted database)
alembic revision --autogenerate -m "..."     # after changing app/db.py; review the file before committing
```

Only the server talks to the database. Migration `0003` removes every privilege of the Supabase API roles (`anon`,
`authenticated`, `service_role`), including on tables created later, and turns RLS on everywhere. **Every new table needs
`alter table ... enable row level security` in its migration**; `tests/test_rls.py` fails without it. Quotes, design versions,
reviews, acceptances, payment events and the audit log are append-only: the database rejects updates and deletes, also from
the server. The server itself still connects as the table owner, which bypasses RLS; customer isolation inside the
server is enforced in code until stage 2 gives it a restricted role.

## Railway (D21)

One project, two environments (`development` ← `dev` branch, `production` ← `main`), each with two services:

| Service | Root dir | Config | Required variables |
|---|---|---|---|
| backend | `backend` | `railway.json` (uvicorn, `/health`) | `APP_ENV=production`, `DATABASE_URL`, `SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `PUBLIC_API_URL`, `FRONTEND_URL`, `ANTHROPIC_API_KEY` |
| frontend | `frontend` | `Dockerfile` (nginx) | `API_URL` (backend URL of the same environment) |

See `backend/.env.example`. Nothing has been deployed yet.

## Still open (PRD TBDs: placeholders are labeled in the UI, not silently decided)

- **T02/T03/T05:** prices, dimension rules, materials and catalog are *example* values (admin can edit them as versioned rules).
- **T06:** only a built-in **sandbox** payment provider exists; live payments are blocked in code.
- **T01:** voice uses browser speech APIs, not a realtime voice provider.
- **T09:** auth is email + password (scrypt, signed tokens); Supabase Auth not wired.
- **T10:** no email/SMS notifications; customers see revisions and payment links in the portal.
- **T15:** no reject/cancel/refund flow.
- **U04:** UI strings are Hebrew in place, not yet extracted for translation.
- **Not built:** image upload for catalog (Supabase Storage), mobile designer layout (U19).

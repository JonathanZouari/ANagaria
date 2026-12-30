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

## Supabase

Tables and the private `carpenter-pdfs` bucket are defined in `supabase/migrations/`. The backend is the only client:
every table has RLS on, with no policies, so the public API keys see nothing. Commands (CLI v3):

```bash
supabase link --project-ref PROJECT_REF
supabase db push --remote --dry-run    # then again without --dry-run
```

The migration creates the backend's limited role, `nagaria_app`, without a login. Enable it once with
`ALTER ROLE nagaria_app LOGIN PASSWORD '...'`, and connect through the session pooler as `nagaria_app.PROJECT_REF`, with `?sslmode=require`.

Put `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SECRET_KEY`, `ADMIN_EMAIL` and a random initial
`ADMIN_PASSWORD` in `backend/.env` (git-ignored) and start with `uvicorn app.main:app --env-file .env`. The carpenter
replaces the initial password under "האזור האישי". A change in `db.py` needs a new file from `supabase migration new`.

The carpenter's PDF (`GET /admin/orders/{id}/pdf`) is built once per approved version and then served from the bucket.

## Railway (D21)

One project, two environments (`development` ← `dev` branch, `production` ← `main`), each with two services:

| Service | Root dir | Config | Required variables |
|---|---|---|---|
| backend | `backend` | `railway.json` (uvicorn, `/health`) | `APP_ENV=production`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `PUBLIC_API_URL`, `FRONTEND_URL`, `ANTHROPIC_API_KEY` |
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

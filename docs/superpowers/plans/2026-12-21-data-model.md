# Data Model Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move order and payment guarantees into the database, record the missing history, and let the carpenter add handles and materials without code changes.

**Architecture:** Alembic replaces `create_all`, with a baseline that existing databases adopt. Every order status change goes through one conditional-update function that also writes `order_events`. Handles become rows in `components`; designs stay JSON and keep referring to them by code.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, SQLite (dev) / Postgres (prod), plain JS modules, Three.js, pytest, node:test, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-data-model-design.md`

## Status and change of tool (2026-12-21)

The user chose the **Supabase CLI** instead of Alembic. This section overrides every mention of Alembic, `migrate.py`, `backend/migrations` and SQLite constraints below.

**Done, the whole database layer:** `supabase/migrations` (six files: the schema parts of Tasks 1, 2, 3, 4 and 6, plus closed Data API access), `supabase/tests/data_model.test.sql`, the `seed.bootstrap()` guard, `TEST_DATABASE_URL`, and the CI job.

**Left, application code only:** the 409 responses and the pending-link race in Task 2; `transition()`, events and handoff in Task 3; filling the new columns in Task 4; Tasks 5 to 8. Each adds its new columns to `backend/app/db.py`, and the task that does so first must also decide how an existing SQLite `dev.db` gets them (recommended: move local development to Supabase).

Rulings:
- The current handles are inserted by the migration, not by `seed.py`, so the database is complete before the backend starts.
- `orders` also requires the current quote to belong to the same design and version. Stricter than the spec; it matches what `workflow.py` already does.
- The database constraints do not exist in SQLite. Tests of races and constraints run on Supabase only.

## Global Constraints

- Branch `feat/data-model`. No push and no merge without the user's approval.
- Every design change goes through `domain.apply_op()`. Prices are computed only in `pricing.py`; a missing rule makes the quote unavailable, never 0.
- Stored `configuration_versions` rows, and the version, lines and total of stored quotes, never change.
- Every migration works on SQLite and Postgres. Every new column is nullable or has a server default, so the previous release can still run against the new schema.
- Migrations never delete or repair data. On a violation they stop and list it.
- Do not create the stage 5 fields: VAT/agorot, measurement, delivery address, `expires_at`, refunds, retention dates.
- UI text is Hebrew, RTL, readable in dark mode. Values from the database pass through `esc()`.
- Before the first run of the new code, copy `backend/dev.db` to `backend/dev.backup-before-migrations.db` (git-ignored; confirm with `git status`).
- Commands: `cd backend && .venv/bin/python -m pytest -q` · `node --test frontend/tests/` · `cd e2e && npx playwright test`.

## Review Focus

1. A database created by today's `create_all`, holding real orders: it is adopted and keeps every row (Task 1, Task 4).
2. The carpenter revises an order at the moment its payment succeeds: exactly one wins, and the provider never gets a 500 (Task 3).
3. A saved design uses a handle the carpenter later deactivated: it still opens, shows its Hebrew name, prices and submits (Task 6).
4. A new material or handle has no price yet: the price form offers it, and leaving it blank does not save 0 (Task 7).
5. The customer changes name or phone after ordering: the order keeps the details given at submission (Task 4).

## File Structure

| File | Responsibility |
|---|---|
| `backend/app/migrate.py` (new) | Adopt or upgrade a database; nothing else |
| `backend/alembic.ini`, `backend/migrations/env.py`, `versions/0001..0005` (new) | Schema history |
| `backend/app/db.py` | Models, constraints, SQLite pragma |
| `backend/app/workflow.py` | `transition()`, handoff, payment races |
| `backend/app/services.py`, `pricing.py`, `domain.py`, `agent.py` | Component codes and names |
| `backend/app/routes/{admin,public}.py` | Handoff, components, images, options |
| `backend/tests/test_{migrations,integrity,order_history,components}.py` (new) | One per area |
| `frontend/js/{ui,account,admin,panel,describe,viewer3d,designer}.js` | Order history, handles by code |
| `e2e/order-history.spec.js`, `e2e/components.spec.js` (new) | Browser paths |

---

### Task 1: Alembic baseline and safe adoption

**Files:** Create `backend/alembic.ini`, `backend/migrations/env.py`, `backend/migrations/script.py.mako`, `backend/migrations/versions/0001_baseline.py`, `backend/app/migrate.py`, `backend/tests/test_migrations.py`. Modify `backend/app/seed.py:66`, `backend/requirements.txt` (`alembic>=1.13`), `backend/tests/conftest.py`, `.github/workflows/ci.yml`.

**Interfaces — Produces:**
- `migrate.upgrade(engine: Engine, revision: str = "head") -> None`
- `migrate.SchemaMismatch(RuntimeError)`
- `migrate.BASELINE_COLUMNS: dict[str, set[str]]`, the 15 current tables and their columns, written out literally so later model edits do not change it
- pytest fixture `fresh_engine`: an engine on an empty temporary database

- [ ] **Step 1: Write failing tests** in `test_migrations.py`
  - `test_empty_database_gets_all_tables`: after `upgrade(fresh_engine)`, `BASELINE_COLUMNS.keys()` is a subset of the table names and `alembic_version` exists.
  - `test_models_match_migrations`: `alembic.autogenerate.compare_metadata` on an upgraded database returns `[]`.
  - `test_existing_database_is_adopted`: run `upgrade(e, "0001")`, drop `alembic_version`, insert one user, run `upgrade(e)`. The user is still there.
  - `test_different_schema_is_refused`: same, but drop column `orders.carpenter_note`. `upgrade` raises `SchemaMismatch` whose text contains `orders.carpenter_note`, and `alembic_version` is not created.
  - `test_upgrade_twice_is_noop`.
- [ ] **Step 2:** Run `pytest tests/test_migrations.py -q`. Expected: import error for `app.migrate`.
- [ ] **Step 3: Implement.**
  - `0001_baseline` creates exactly today's schema, including indexes and unique constraints.
  - `upgrade()`: no known tables → run migrations; known tables without `alembic_version` → compare to `BASELINE_COLUMNS` (missing tables or columns are a mismatch, extra tables are ignored), stamp `0001`, continue.
  - `env.py` takes the connection from `config.attributes["connection"]`, uses `render_as_batch=True` and does not call `fileConfig`, which would silence the app's loggers.
  - **SQLite:** batch mode drops and recreates tables. Set `PRAGMA foreign_keys=OFF` before the migration transaction, run `PRAGMA foreign_key_check` after it and raise on any row, then turn the pragma back on.
  - **Postgres:** hold `pg_advisory_xact_lock(7201)` so two starting instances do not migrate together.
  - `seed.bootstrap()` calls `migrate.upgrade(engine)` in place of `create_all`.
- [ ] **Step 4:** `conftest.py` uses `TEST_DATABASE_URL` when set, otherwise the temporary SQLite file. On Postgres `fresh_engine` creates and drops its own database.
- [ ] **Step 5:** CI: the backend job becomes a matrix of `sqlite` and `postgres`, with a `postgres:17` service and `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/test`.
- [ ] **Step 6:** Run the full backend suite. Expected: all pass, including the existing 31.
- [ ] **Step 7:** Commit `feat: manage the schema with alembic migrations`.

### Task 2: Database constraints and race handling

**Files:** Create `versions/0002_integrity.py`, `tests/test_integrity.py`. Modify `app/db.py`, `app/workflow.py` (`submit`, `issue_payment_if_eligible`).

**Interfaces — Consumes:** `migrate.upgrade`, `fresh_engine`. **Produces:** the named constraints below; `workflow.STATUSES: tuple[str, ...]` = the four current statuses plus `HANDED_OFF`.

| Name | Definition |
|---|---|
| `uq_orders_config` | `orders(config_id)` |
| `fk_orders_submitted`, `fk_orders_current` | `(config_id, submitted_version)`, `(config_id, current_version)` → `configuration_versions(config_id, version)` |
| `fk_quotes_version` | `(config_id, config_version)` → the same |
| `uq_quotes_id_version` | `quotes(id, config_version)` |
| `fk_reviews_quote`, `fk_acceptances_quote`, `fk_payments_quote` | `(quote_id, config_version)` → `quotes(id, config_version)` |
| `uq_payments_pending` | partial unique index on `payments(order_id)` where `status='pending'` |
| `ck_users_role` | customer, admin |
| `ck_orders_status` | `STATUSES` |
| `ck_reviews_outcome` | approved, revised |
| `ck_payments_status` | pending, paid, failed, superseded |
| `ck_a11y_status` | open, handled |

- [ ] **Step 1: Write failing tests**
  - Parametrized `test_database_rejects`: a direct insert of each of these raises `IntegrityError`: second order for one config; order with version 999; quote with version 999; payment whose `config_version` differs from its quote's; second pending payment; order status `"LOST"`; user role `"root"`.
  - `test_superseded_and_failed_payments_do_not_block_a_new_link`.
  - `test_migration_reports_violations`: at `0001`, insert two orders for one config. `upgrade` raises, the message contains both order ids, and both rows remain.
  - `test_second_submit_returns_409`: reset `configurations.locked` to false directly after the first submit, submit again → 409, code `already_submitted`, one order in the table.
  - `test_link_race_returns_existing`: `issue_payment_if_eligible` meets an existing pending row inserted after its lookup (monkeypatch the lookup to miss once) → returns that row.
  - `test_parallel_submit_and_link` (skipped on SQLite): two threads with separate sessions → one order, one pending payment.
- [ ] **Step 2:** Run them. Expected: the inserts succeed, so the tests fail.
- [ ] **Step 3: Implement.** Enable `PRAGMA foreign_keys=ON` through an engine `connect` listener for SQLite. The migration queries for violations of every constraint before altering anything. In `submit`, catch `IntegrityError`, roll back, and return 409 only if an order for this config exists; otherwise re-raise. In `issue_payment_if_eligible`, insert inside `db.begin_nested()` and on conflict return the existing pending payment.
- [ ] **Step 4:** Full backend suite passes. Commit `feat: enforce order and payment integrity in the database`.

### Task 3: Order history and handoff

**Files:** Create `versions/0003_order_events.py`, `tests/test_order_history.py`. Modify `app/db.py`, `app/workflow.py`, `app/routes/admin.py`.

**Interfaces — Produces:**
- `OrderEvent(id, order_id, from_status, to_status, actor_id, config_version, created_at)`, table `order_events`
- `workflow.transition(db, order: Order, to_status: str, actor_id: int | None) -> bool`
- `workflow.handoff(db, admin: User, order: Order) -> Order`, `POST /admin/orders/{id}/handoff`
- admin `order_view` gains `"events": [{"from", "to", "actor", "version", "at"}]`, oldest first. `actor` is the user's name or `null`

- [ ] **Step 1: Write failing tests**
  - `test_full_path_events`: submit, revise, accept, pay, handoff → `to` values are exactly `SUBMITTED, REVISION_PENDING_CUSTOMER, PAYMENT_PENDING, PAID, HANDED_OFF`, and the first `from` is `null`.
  - `test_second_revision_is_recorded`: two revisions in a row give two `REVISION_PENDING_CUSTOMER` events with different versions.
  - `test_reissued_link_adds_no_event`: after a failed payment, a new link leaves the event count unchanged.
  - `test_handoff_only_when_paid`: from the other four statuses → 409 `bad_state`; a customer token → 403.
  - `test_transition_loses_race`: change the status in a second session first → returns `False`, no event is written.
  - `test_payment_event_when_order_moved_on`: `transition` is forced to return `False` inside `process_event` → result `mismatch`, payment not `paid`, webhook answers 200.
  - `test_backfill`: at `0002`, create an order with audit rows `order.submit`, `order.revise`, `payment.link`, `payment.event.paid` → four matching events. An order with no audit rows gets none.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** `transition` runs `UPDATE orders SET status, updated_at WHERE id AND status = <status in memory>`, returns `False` when no row matched, otherwise adds the event and refreshes the order. It does not commit. Flush pending changes to the order before calling it. Replace every direct `order.status =` assignment, and write the submit event with `from_status=None`. `approve`, `revise`, `accept` and `handoff` raise 409 `bad_state` on `False`. When a link is re-issued in `PAYMENT_PENDING`, do not call it.
- [ ] **Step 4:** Backfill reads versions from `meta.version`, or from `payments.config_version` through `meta.ref` or the `payment:{ref}` resource. It skips consecutive equal statuses except for revisions, and stores `NULL` for an actor that no longer exists.
- [ ] **Step 5:** Full backend suite passes. Commit `feat: record order history and add handoff`.

### Task 4: Snapshots on quotes, payments and orders

**Files:** Create `versions/0004_snapshots.py`. Modify `app/db.py`, `app/services.py`, `app/workflow.py`, `tests/test_order_history.py`, `tests/test_migrations.py`.

**Interfaces — Produces:** nullable columns `quotes.constraints_version`, `quotes.mode`, `quotes.is_example`, `payment_events.amount`, `payment_events.currency`, `payments.paid_at`, `configurations.created_at`, `orders.contact_name`, `orders.contact_phone`. Admin `order_view` gains `"payment_issues": [{"at", "expected", "expected_currency", "received", "received_currency"}]`.

- [ ] **Step 1: Write failing tests**
  - `test_quote_keeps_its_inputs`: a stored custom quote has the active constraints version, `mode="custom"`, `is_example=True`; an untouched catalog model gives `mode="fixed"`. Publishing new constraints does not change the stored row.
  - `test_wrong_amount_is_kept`: an event with amount 1 → order stays `PAYMENT_PENDING`, `payment_issues[0]["received"] == 1`, `expected` is the quote total.
  - `test_contact_is_a_snapshot`: change `users.name` and `users.phone` after submission → the admin view shows the old values. With `contact_name` null it shows the current user.
  - `test_legacy_upgrade_keeps_everything`: at `0001`, build orders in all four statuses with quotes, payments and events, upgrade to head → row counts, totals, versions and statuses are identical; `created_at` equals the time of version 1; `paid_at` comes from the event whose `result` is `paid`; the new quote fields are `NULL`.
- [ ] **Step 2:** Run them, expect FAIL. **Step 3:** Implement; `evaluate()` returns `constraints_version` inside `quote`.
- [ ] **Step 4:** Full backend suite passes. Commit `feat: keep quote inputs, received amounts and order contacts`.

### Task 5: Order history in the interface

**Files:** Modify `frontend/js/ui.js` (labels), `frontend/js/admin.js` (`orderDetail`), `frontend/js/account.js:12,56`, `e2e/orders-board.spec.js` if it counts columns. Create `e2e/order-history.spec.js`.

**Interfaces — Consumes:** `events`, `payment_issues`, `POST /admin/orders/{id}/handoff`.

Exact copy: `PAID` = "שולם", `HANDED_OFF` = "בייצור". Button: "נמסר לייצור". Section heading: "היסטוריית ההזמנה". System actor: "המערכת". Mismatch: "התקבל תשלום בסכום לא תואם: צפוי {expected}, התקבל {received}". Received null: "לא נשמר". Customer text for `PAID`: "התשלום התקבל. ההזמנה תועבר לייצור." For `HANDED_OFF`: "ההזמנה והמפרט הסופי עברו לייצור."

- [ ] **Step 1: Write a failing Playwright test:** seed an order through the API up to `PAID`; the admin opens it, sees "שולם" and the history list, and clicks "נמסר לייצור". The badge becomes "בייצור", the button is gone, and the history has one more row. The customer page shows the `HANDED_OFF` text. Axe reports no violations inside the history section.
- [ ] **Step 2:** Run `npx playwright test order-history`. Expected: FAIL.
- [ ] **Step 3: Implement.** History is an `<ol>` with `<time>`. In `orderDetail`, `HANDED_OFF` must not fall into the "תיקון נוסף" branch, and it keeps the print button. In `account.js`, `HANDED_OFF` shares stage 4 and the `done` badge with `PAID`.
- [ ] **Step 4:** All Playwright and node tests pass. Commit `feat: show order history and handoff`.

### Task 6: Components in the backend

**Files:** Create `versions/0005_catalog.py`, `tests/test_components.py`. Modify `app/db.py`, `app/seed.py`, `app/domain.py`, `app/pricing.py`, `app/services.py`, `app/agent.py`, `app/routes/admin.py`, `app/routes/public.py`, `tests/test_domain.py`.

**Interfaces — Produces:**
- `Component(code PK, kind, name, shape, image_path, active, sort)`, with checks `kind IN ('handle')` and `shape IN ('bar','knob','none')`
- Seed when the table is empty: `bar` "מוט שחור" shape bar · `knob` "כפתור פליז" shape knob · `push` "לחיצה" shape none
- `materials.finish` (server default `''`), `materials.image_path`, `catalog_models.images` (nullable JSON, `null` is returned as `[]`)
- `domain.apply_op(cfg, op, args, c, materials: set[str], handles: set[str])`; `Config.handle` is `str`, 1 to 40 characters
- `pricing.calculate(cfg, p, c, fixed=None, names: dict[str, dict[str, str]] | None = None)`, `names = {"materials": {code: name}, "handles": {code: name}}`, falling back to the code
- `services.names(db) -> dict`, including inactive rows
- `GET /catalog/options` gains `handles: [{code, name, shape, active, price}]` (inactive included, `price` null when missing) and `names`
- `GET /admin/components`, `PUT /admin/components/{code}`, with the same rules as materials
- `PricingIn.handle: dict[str, int]`
- Image paths match `^img/[A-Za-z0-9_./-]+$` and do not contain `..`

- [ ] **Step 1: Write failing tests**
  - `test_new_handle_needs_a_price`: add `brass_bar` "מוט פליז" → choosing it makes the quote unavailable with `missing == ["handle.brass_bar"]`; publishing a price makes it available, and the line contains "מוט פליז".
  - `test_new_material_name_in_quote`: the line contains the Hebrew name, not the code.
  - `test_inactive_handle`: a design already using it still reads, changes width, quotes and submits; choosing it on another design → 422 `invalid_change`.
  - `test_unknown_handle_rejected`: `apply_op` with `"gold"` raises `OpError`.
  - `test_rename_keeps_stored_quote`: renaming a handle leaves stored quote lines unchanged.
  - `test_agent_sees_new_handle`: `get_options` returns the new name, and `set_appearance` accepts the new code.
  - `test_component_admin_only`, `test_bad_image_path_rejected` (`../x`, `https://x/y.png`).
- [ ] **Step 2:** Run them, expect FAIL.
- [ ] **Step 3: Implement.** Remove `domain.HANDLES`, `pricing.LABELS` and `pricing.HANDLE_LABELS`. In the agent's `set_appearance` schema, drop the handle enum and say the code comes from `get_options`. Check the handle against the active codes only when it changes.
- [ ] **Step 4:** Full backend suite passes. Commit `feat: manage handles as components`.

### Task 7: Handles and names in the interface

**Files:** Modify `frontend/js/{ui,panel,describe,viewer3d,designer,admin,account}.js`, `frontend/tests/describe.test.mjs`. Create `e2e/components.spec.js`.

**Interfaces — Consumes:** `options.handles`, `options.names`, `/admin/components`. **Produces:** `catalogNames() -> {materials, handles}` replaces `materialNames()`; `specRows`, `describeDesign` and `describeChange` take that object in place of the materials map; the viewer receives `handleShapes: {code: shape}`.

- [ ] **Step 1: Write failing tests**
  - node: `describeDesign` and `describeChange` use `names.handles` ("ידיות: מוט פליז", "הידיות שונו ל: מוט פליז"), and an unknown code is shown as the code, never `undefined`.
  - Playwright: the admin adds handle `brass_bar` "מוט פליז" shape bar in the new tab "ידיות". The price form shows an empty field for it. Publishing with it blank does not add the key. After a price is set, a customer selects it in the designer and sees it in the summary and in the price lines. A name containing `<b>` is shown as text.
- [ ] **Step 2:** Run them, expect FAIL.
- [ ] **Step 3: Implement.**
  - The panel lists active handles, plus the design's current one if it is inactive. The viewer picks geometry by shape, and draws nothing for `none` or an unknown code.
  - The components tab follows `materials()` with a shape select: "מוט", "כפתור", "בלי ידית". Materials get inputs for finish and image path, components for image path, and the catalog one comma-separated images field.
  - The current price form can only edit keys that already exist. Before drawing it, add every material code to `material_pct` and every handle code to `handle` with `null`; draw `null` as an empty number input; `collect()` omits blank inputs in these two groups. Blank elsewhere stays an error.
- [ ] **Step 4:** All node and Playwright tests pass. Check the designer and the new tab in dark mode. Commit `feat: choose and manage handles from the catalog`.

### Task 8: Verification and docs

**Files:** Modify `README.md`, `TASKS.md` (task 16 done), `CLAUDE.md` (a schema change needs a migration).

- [ ] **Step 1:** Start the new code against a **copy** of `backend/dev.db`. Expected: 7 orders, 102 configurations and 149 versions remain, and the order screens open.
- [ ] **Step 2:** Run all three suites. The Postgres-only tests need CI or a local server; if neither ran, report that plainly.
- [ ] **Step 3:** Run the `security-review` skill and fix serious findings.
- [ ] **Step 4:** Commit `docs: describe migrations and the component catalog`. Do not push or merge.

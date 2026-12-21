-- Database guarantees from docs/superpowers/specs/2026-12-21-data-model-design.md. Run: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- ---------- structure ----------
select has_table(t) from unnest(array['users','materials','components','catalog_models','rule_sets','configurations',
  'configuration_versions','quotes','conversations','orders','professional_reviews','customer_acceptances','order_events',
  'payments','payment_events','audit_events','accessibility_requests']) t;
select is((select count(*)::int from pg_tables where schemaname = 'public'), 17, 'exactly 17 tables');
select has_column(split_part(c, '.', 1)::name, split_part(c, '.', 2)::name) from unnest(array['quotes.constraints_version',
  'quotes.mode','quotes.is_example','payment_events.amount','payment_events.currency','payments.paid_at',
  'configurations.created_at','orders.contact_name','orders.contact_phone','materials.finish','materials.image_path',
  'catalog_models.images']) c;
select results_eq('select code::text, name::text, shape::text from components order by sort',
  $$values ('bar','מוט שחור','bar'), ('knob','כפתור פליז','knob'), ('push','לחיצה','none')$$, 'the three current handles exist');

-- ---------- access: only the backend role may read or write ----------
select ok(relrowsecurity, relname || ': RLS is on')
  from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r';
select ok(not has_table_privilege(r, c.oid, 'select, insert, update, delete, truncate'), r || ' has no access to ' || c.relname)
  from pg_class c, unnest(array['anon','authenticated']) r where c.relnamespace = 'public'::regnamespace and c.relkind = 'r';
create table future_table (id int);
select ok(not has_table_privilege('anon', 'future_table', 'select'), 'tables added later are closed too');
drop table future_table;

-- ---------- fixtures ----------
insert into users (id, email, name, phone, password_hash, role, created_at) values
  (9001, 'c@example.com', 'לקוח', '', 'x', 'customer', now()), (9002, 'a@example.com', 'נגר', '', 'x', 'admin', now());
insert into configurations (id, owner_id, version, data, saved, locked, updated_at) values
  ('A', 9001, 2, '{}', true, true, now()), ('B', 9001, 1, '{}', true, false, now());
insert into configuration_versions (config_id, version, data, source, created_at) values
  ('A', 1, '{}', 'create', now()), ('A', 2, '{}', 'admin', now()), ('B', 1, '{}', 'create', now());
insert into quotes (id, config_id, config_version, pricing_version, lines, total, currency, created_at) values
  (9001, 'A', 1, 1, '[]', 100, 'ILS', now()), (9002, 'A', 2, 1, '[]', 200, 'ILS', now()), (9003, 'B', 1, 1, '[]', 300, 'ILS', now());
prepare new_order(text, int, int, int, text) as
  insert into orders (customer_id, config_id, submitted_version, current_version, current_quote_id, status, carpenter_note, created_at, updated_at)
  values (9001, $1, $2, $3, $4, $5, '', now(), now());
prepare pay(int, int, int, text, text) as
  insert into payments (order_id, quote_id, config_version, amount, currency, provider_ref, url, status, created_at)
  values ($1, $2, $3, 100, 'ILS', $4, '', $5, now());
insert into orders (id, customer_id, config_id, submitted_version, current_version, current_quote_id, status, carpenter_note, created_at, updated_at)
  values (9001, 9001, 'A', 1, 1, 9001, 'SUBMITTED', '', now(), now());

-- ---------- orders ----------
select throws_ok($$execute new_order('A', 1, 1, 9001, 'SUBMITTED')$$, '23505', null, 'one order per design');
select throws_ok($$execute new_order('B', 9, 1, 9003, 'SUBMITTED')$$, '23503', null, 'submitted version must exist');
select throws_ok($$execute new_order('B', 1, 9, 9003, 'SUBMITTED')$$, '23503', null, 'current version must exist');
select throws_ok($$execute new_order('B', 1, 1, 9003, 'LOST')$$, '23514', null, 'unknown status');
select throws_ok($$execute new_order('B', 1, 1, 9001, 'SUBMITTED')$$, '23503', null, 'the quote must belong to the same design and version');
select lives_ok($$execute new_order('B', 1, 1, 9003, 'HANDED_OFF')$$, 'handed off is a valid status');

-- ---------- quotes ----------
select throws_ok($$insert into quotes (config_id, config_version, pricing_version, lines, total, currency, created_at)
  values ('B', 9, 1, '[]', 1, 'ILS', now())$$, '23503', null, 'quote version must exist');
select throws_ok($$update quotes set mode = 'guess' where id = 9001$$, '23514', null, 'quote mode is fixed or custom');

-- ---------- reviews, acceptances, payments ----------
select throws_ok($$insert into professional_reviews (order_id, config_version, quote_id, reviewer_id, outcome, notes, created_at)
  values (9001, 2, 9001, 9002, 'approved', '', now())$$, '23503', null, 'review: version must match the quote');
select throws_ok($$insert into professional_reviews (order_id, config_version, quote_id, reviewer_id, outcome, notes, created_at)
  values (9001, 1, 9001, 9002, 'maybe', '', now())$$, '23514', null, 'review: unknown outcome');
select throws_ok($$insert into customer_acceptances (order_id, config_version, quote_id, user_id, created_at)
  values (9001, 2, 9001, 9001, now())$$, '23503', null, 'acceptance: version must match the quote');
select throws_ok($$execute pay(9001, 9001, 2, 'p0', 'pending')$$, '23503', null, 'payment: version must match the quote');
select throws_ok($$execute pay(9001, 9001, 1, 'p0', 'maybe')$$, '23514', null, 'payment: unknown status');
select lives_ok($$execute pay(9001, 9001, 1, 'p1', 'failed')$$, 'a failed payment');
select lives_ok($$execute pay(9001, 9001, 1, 'p2', 'superseded')$$, 'a superseded payment');
select lives_ok($$execute pay(9001, 9001, 1, 'p3', 'pending')$$, 'do not block a new link');
select throws_ok($$execute pay(9001, 9001, 1, 'p4', 'pending')$$, '23505', null, 'one open link per order');
select lives_ok($$insert into payment_events (event_id, provider_ref, status, result, created_at)
  values ('e1', 'unknown', 'payment.succeeded', 'unknown_payment', now())$$, 'an event for an unknown payment is still recorded');

-- ---------- other checks ----------
select throws_ok($$update users set role = 'root' where id = 9001$$, '23514', null, 'unknown role');
select throws_ok($$insert into accessibility_requests (name, contact, message, status, created_at)
  values ('a', 'b', 'c', 'lost', now())$$, '23514', null, 'unknown request status');
select throws_ok($$insert into components (code, kind, name, shape) values ('x', 'handle', 'x', 'star')$$, '23514', null, 'unknown shape');
select throws_ok($$insert into components (code, kind, name, shape) values ('x', 'door', 'x', 'bar')$$, '23514', null, 'unknown component kind');
select lives_ok($$insert into components (code, kind, name, shape) values ('x', 'handle', 'x', 'bar')$$, 'defaults fill the rest');
select throws_ok($$insert into order_events (order_id, to_status, config_version) values (9001, 'LOST', 1)$$, '23514', null, 'event: unknown status');
select throws_ok($$insert into order_events (order_id, to_status, config_version) values (999999, 'PAID', 1)$$, '23503', null, 'event: order must exist');
select lives_ok($$insert into order_events (order_id, to_status, config_version) values (9001, 'SUBMITTED', 1)$$, 'event: first event has no previous status');

select * from finish();
rollback;

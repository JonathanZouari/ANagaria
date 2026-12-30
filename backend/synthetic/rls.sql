-- Row level security for schema synthetic: who may read, add, change and delete what, table by table.
-- Decided in the RLS questionnaire (2026-12-30). Run after schema.sql and writer_role.sql; safe to re-run
-- (schema.sql drops the schema, and with it every policy here, so run this again after a rebuild).
--
-- Who the user is: the server says so at the start of every transaction, then takes the matching role:
--     begin;
--     set local role app_customer;                         -- app_guest | app_customer | app_admin | app_system
--     select set_config('app.user_id', '83', true),        -- users.id, empty for a guest
--            set_config('app.guest_token', 'guest-…', true);
-- The login role the server uses (app_backend, not made here: its password lives only in backend/.env) gets
-- membership in the four roles with SET and without INHERIT, so it can do nothing until it takes one of them.
--
-- Rules everywhere:
--   * the schema stays closed to anon/authenticated (not on the Data API); RLS is the second wall
--   * no app role deletes anything; only synthetic_writer (the generator) does, through synthetic_writer_all
--   * history is append-only: rule_sets, configuration_versions, quotes, payment_events, reviews, acceptances,
--     audit_events have no UPDATE for anybody
--   * prices never come from a customer: quotes and payments are written only by app_system (the server's
--     pricing and payment code), and schema.sql already refuses a total or amount of 0
--   * password_hash and orders.carpenter_note are withheld by column grants, not only by policies
--
-- What this does not cover: app.user_id and app.guest_token are plain settings that any session may set. These
-- rules stop bugs in the server's logic; a server open to SQL injection, or one that forgets `set local`,
-- can still pretend to be anybody. The server must set them from its own signed session, never from input.

-- 1. Roles (cluster-wide, so they survive a schema rebuild) ---------------------------------------------------
do $$
declare r text;
begin
  foreach r in array array['app_guest', 'app_customer', 'app_admin', 'app_system'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit', r);
    end if;
  end loop;
end $$;
comment on role app_guest    is 'Nagaria visitor without an account, known by app.guest_token. Schema synthetic.';
comment on role app_customer is 'Signed-in Nagaria customer, known by app.user_id. Schema synthetic.';
comment on role app_admin    is 'Nagaria carpenter / admin, known by app.user_id. Schema synthetic.';
comment on role app_system   is 'Nagaria server code that prices, takes payments and handles the payment webhook.';

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'app_backend') then
    grant app_guest, app_customer, app_admin, app_system to app_backend with inherit false, set true;
  end if;
end $$;

-- 2. Who is asking (security invoker, empty search_path, wrapped in (select …) in policies so they run once) -
create or replace function synthetic.app_uid() returns bigint
  language sql stable security invoker set search_path = ''
  as $$ select nullif(current_setting('app.user_id', true), '')::bigint $$;
create or replace function synthetic.app_guest() returns text
  language sql stable security invoker set search_path = ''
  as $$ select nullif(current_setting('app.guest_token', true), '') $$;

-- Login needs password_hash before anyone is known, and no role may select that column. This one function
-- returns it for one email. It is SECURITY DEFINER on purpose, lives in the closed schema, and only the
-- guest role may call it.
create or replace function synthetic.password_hash_for(p_email text) returns text
  language sql stable security definer set search_path = ''
  as $$ select u.password_hash from synthetic.users u where u.email = lower(p_email) $$;
revoke all on function synthetic.password_hash_for(text) from public, anon, authenticated;
grant execute on function synthetic.password_hash_for(text) to app_guest;
revoke all on function synthetic.app_uid(), synthetic.app_guest() from public, anon, authenticated;
grant execute on function synthetic.app_uid(), synthetic.app_guest()
  to app_guest, app_customer, app_admin, app_system;

-- 3. Table privileges (what a role may touch at all; the policies below then pick the rows) ------------------
grant usage on schema synthetic to app_guest, app_customer, app_admin, app_system;
revoke all on all tables in schema synthetic from app_guest, app_customer, app_admin, app_system;

-- users: never password_hash, except through password_hash_for(); customers change only name, phone, city
grant insert on synthetic.users to app_guest;
grant select (id, email, name, phone, role, city, created_at) on synthetic.users to app_customer, app_admin;
grant update (name, phone, city) on synthetic.users to app_customer;
grant update (name, phone, role, city) on synthetic.users to app_admin;

grant select on synthetic.materials, synthetic.catalog_models to app_guest, app_customer, app_admin;
grant insert, update on synthetic.materials, synthetic.catalog_models to app_admin;
grant select on synthetic.rule_sets to app_guest, app_customer, app_admin, app_system;
grant insert on synthetic.rule_sets to app_admin;

-- configurations: id and guest_token never change after insert; only a customer may set owner_id (taking over
-- the design they made as a guest)
grant select, insert on synthetic.configurations to app_guest, app_customer;
grant update (model_id, material_code, version, data, saved, locked, updated_at)
  on synthetic.configurations to app_guest;
grant update (owner_id, model_id, material_code, version, data, saved, locked, updated_at)
  on synthetic.configurations to app_customer;
grant select, update on synthetic.configurations to app_admin;
grant select on synthetic.configurations to app_system;
grant select, insert on synthetic.configuration_versions to app_guest, app_customer;
grant select on synthetic.configuration_versions to app_admin, app_system;
grant select, insert, update on synthetic.conversations to app_guest, app_customer;
grant select on synthetic.conversations to app_admin;

-- orders: customers never see carpenter_note
grant select (id, customer_id, config_id, submitted_version, current_version, current_quote_id, status,
              created_at, updated_at) on synthetic.orders to app_customer;
grant insert (id, customer_id, config_id, submitted_version, current_version, current_quote_id, status,
              created_at, updated_at) on synthetic.orders to app_customer;
grant select, update on synthetic.orders to app_admin, app_system;

grant select on synthetic.quotes to app_guest, app_customer, app_admin;
grant select, insert on synthetic.quotes to app_system;
grant select on synthetic.payments to app_customer, app_admin;
grant select, insert, update on synthetic.payments to app_system;
grant select on synthetic.payment_events to app_admin;
grant select, insert on synthetic.payment_events to app_system;
grant select on synthetic.professional_reviews to app_customer;
grant select, insert on synthetic.professional_reviews to app_admin;
grant select, insert on synthetic.customer_acceptances to app_customer;
grant select on synthetic.customer_acceptances to app_admin;
grant insert on synthetic.audit_events to app_guest, app_customer, app_system;
grant select, insert on synthetic.audit_events to app_admin;
grant insert on synthetic.accessibility_requests to app_guest, app_customer;
grant select, update on synthetic.accessibility_requests to app_admin;

-- 4. RLS on, forced, and every app policy dropped before it is made again ------------------------------------
do $$
declare t text; p text;
begin
  for t in select tablename from pg_tables where schemaname = 'synthetic' loop
    execute format('alter table synthetic.%I enable row level security', t);
    execute format('alter table synthetic.%I force row level security', t);
    for p in select policyname from pg_policies where schemaname = 'synthetic' and tablename = t
               and policyname <> 'synthetic_writer_all' loop
      execute format('drop policy %I on synthetic.%I', p, t);
    end loop;
  end loop;
end $$;

-- 5. Policies -------------------------------------------------------------------------------------------------
-- users
create policy users_guest_insert on synthetic.users for insert to app_guest
  with check (role = 'customer');
create policy users_customer_select on synthetic.users for select to app_customer
  using (id = (select synthetic.app_uid()));
create policy users_customer_update on synthetic.users for update to app_customer
  using (id = (select synthetic.app_uid()))
  with check (id = (select synthetic.app_uid()));
create policy users_admin_select on synthetic.users for select to app_admin using (true);
create policy users_admin_update on synthetic.users for update to app_admin using (true) with check (true);

-- materials, catalog_models: everyone reads what is active; the admin reads and edits everything
create policy materials_public_select on synthetic.materials for select to app_guest, app_customer
  using (active);
create policy materials_admin_select on synthetic.materials for select to app_admin using (true);
create policy materials_admin_insert on synthetic.materials for insert to app_admin with check (true);
create policy materials_admin_update on synthetic.materials for update to app_admin using (true) with check (true);
create policy catalog_models_public_select on synthetic.catalog_models for select to app_guest, app_customer
  using (active);
create policy catalog_models_admin_select on synthetic.catalog_models for select to app_admin using (true);
create policy catalog_models_admin_insert on synthetic.catalog_models for insert to app_admin with check (true);
create policy catalog_models_admin_update on synthetic.catalog_models for update to app_admin using (true) with check (true);

-- rule_sets: everyone reads (prices are worked out from them), the admin only adds a new version
create policy rule_sets_select on synthetic.rule_sets for select
  to app_guest, app_customer, app_admin, app_system using (true);
create policy rule_sets_admin_insert on synthetic.rule_sets for insert to app_admin
  with check (author_id = (select synthetic.app_uid()));

-- configurations: the owner, or the guest holding the token; a locked design (submitted) is the admin's only
create policy configurations_guest_select on synthetic.configurations for select to app_guest
  using (owner_id is null and guest_token = (select synthetic.app_guest()));
create policy configurations_guest_insert on synthetic.configurations for insert to app_guest
  with check (owner_id is null and guest_token = (select synthetic.app_guest()) and not locked);
create policy configurations_guest_update on synthetic.configurations for update to app_guest
  using (owner_id is null and guest_token = (select synthetic.app_guest()) and not locked)
  with check (owner_id is null and guest_token = (select synthetic.app_guest()));
create policy configurations_customer_select on synthetic.configurations for select to app_customer
  using (owner_id = (select synthetic.app_uid())
         or (owner_id is null and guest_token = (select synthetic.app_guest())));
create policy configurations_customer_insert on synthetic.configurations for insert to app_customer
  with check (owner_id = (select synthetic.app_uid()) and not locked);
-- also lets a customer who just signed in take over the design they made as a guest
create policy configurations_customer_update on synthetic.configurations for update to app_customer
  using ((owner_id = (select synthetic.app_uid())
          or (owner_id is null and guest_token = (select synthetic.app_guest())))
         and not locked)
  with check (owner_id = (select synthetic.app_uid()));
create policy configurations_admin_select on synthetic.configurations for select to app_admin using (true);
create policy configurations_admin_update on synthetic.configurations for update to app_admin
  using (true) with check (true);
create policy configurations_system_select on synthetic.configurations for select to app_system using (true);

-- configuration_versions: added and read through the design (append-only), in the writer's own name
create policy configuration_versions_owner_select on synthetic.configuration_versions for select
  to app_guest, app_customer
  using (exists (select 1 from synthetic.configurations c where c.id = config_id));
create policy configuration_versions_owner_insert on synthetic.configuration_versions for insert
  to app_guest, app_customer
  with check (author_id is not distinct from (select synthetic.app_uid()) and source <> 'admin'
              and exists (select 1 from synthetic.configurations c where c.id = config_id and not c.locked));
create policy configuration_versions_staff_select on synthetic.configuration_versions for select
  to app_admin, app_system using (true);

-- conversations (Noa): the design's owner; the admin only once the design became an order
create policy conversations_owner_select on synthetic.conversations for select to app_guest, app_customer
  using (exists (select 1 from synthetic.configurations c where c.id = config_id));
create policy conversations_owner_insert on synthetic.conversations for insert to app_guest, app_customer
  with check (exists (select 1 from synthetic.configurations c where c.id = config_id));
create policy conversations_owner_update on synthetic.conversations for update to app_guest, app_customer
  using (exists (select 1 from synthetic.configurations c where c.id = config_id))
  with check (exists (select 1 from synthetic.configurations c where c.id = config_id));
create policy conversations_admin_select on synthetic.conversations for select to app_admin
  using (exists (select 1 from synthetic.orders o where o.config_id = conversations.config_id));

-- orders: the customer places one and reads their own; status changes are the admin's and the server's.
-- An order is only for the customer's own design, already locked (the server locks it first, in the same
-- transaction), at the version and the quote of that very design: never someone else's cheaper quote.
create policy orders_customer_select on synthetic.orders for select to app_customer
  using (customer_id = (select synthetic.app_uid()));
create policy orders_customer_insert on synthetic.orders for insert to app_customer
  with check (customer_id = (select synthetic.app_uid()) and status = 'SUBMITTED'
              and current_version = submitted_version
              and exists (select 1 from synthetic.configurations c
                          where c.id = config_id and c.owner_id = (select synthetic.app_uid())
                            and c.locked and c.version = submitted_version)
              and exists (select 1 from synthetic.quotes q
                          where q.id = current_quote_id and q.config_id = orders.config_id
                            and q.config_version = submitted_version));
create policy orders_staff_select on synthetic.orders for select to app_admin, app_system using (true);
create policy orders_staff_update on synthetic.orders for update to app_admin, app_system
  using (true) with check (true);

-- quotes: read through the design; written only by the server's pricing code
create policy quotes_owner_select on synthetic.quotes for select to app_guest, app_customer
  using (exists (select 1 from synthetic.configurations c where c.id = config_id));
create policy quotes_staff_select on synthetic.quotes for select to app_admin, app_system using (true);
create policy quotes_system_insert on synthetic.quotes for insert to app_system with check (total > 0);

-- payments: the customer reads those of their orders; payment_events (raw webhook messages) only staff
create policy payments_customer_select on synthetic.payments for select to app_customer
  using (exists (select 1 from synthetic.orders o where o.id = order_id));
create policy payments_staff_select on synthetic.payments for select to app_admin, app_system using (true);
create policy payments_system_insert on synthetic.payments for insert to app_system with check (amount > 0);
create policy payments_system_update on synthetic.payments for update to app_system
  using (true) with check (amount > 0);
create policy payment_events_staff_select on synthetic.payment_events for select
  to app_admin, app_system using (true);
create policy payment_events_system_insert on synthetic.payment_events for insert to app_system
  with check (true);

-- professional_reviews: the admin adds; the customer reads the one on their order
create policy professional_reviews_customer_select on synthetic.professional_reviews for select to app_customer
  using (exists (select 1 from synthetic.orders o where o.id = order_id));
create policy professional_reviews_admin_select on synthetic.professional_reviews for select to app_admin
  using (true);
create policy professional_reviews_admin_insert on synthetic.professional_reviews for insert to app_admin
  with check (reviewer_id = (select synthetic.app_uid()));

-- customer_acceptances: the customer adds their own, for the order's current quote and version only;
-- nobody changes it afterwards
create policy customer_acceptances_customer_select on synthetic.customer_acceptances for select to app_customer
  using (user_id = (select synthetic.app_uid()));
create policy customer_acceptances_customer_insert on synthetic.customer_acceptances for insert to app_customer
  with check (user_id = (select synthetic.app_uid())
              and exists (select 1 from synthetic.orders o
                          where o.id = order_id and o.current_quote_id = quote_id
                            and o.current_version = config_version));
create policy customer_acceptances_admin_select on synthetic.customer_acceptances for select to app_admin
  using (true);

-- audit_events: everyone only adds, in their own name; the admin reads; nobody edits or deletes
create policy audit_events_guest_insert on synthetic.audit_events for insert to app_guest
  with check (actor_id is null);
create policy audit_events_user_insert on synthetic.audit_events for insert to app_customer, app_admin
  with check (actor_id = (select synthetic.app_uid()));
create policy audit_events_system_insert on synthetic.audit_events for insert to app_system with check (true);
create policy audit_events_admin_select on synthetic.audit_events for select to app_admin using (true);

-- accessibility_requests: anyone, account or not, sends one; the admin reads and handles them
create policy accessibility_requests_insert on synthetic.accessibility_requests for insert
  to app_guest, app_customer with check (status = 'open');
create policy accessibility_requests_admin_select on synthetic.accessibility_requests for select to app_admin
  using (true);
create policy accessibility_requests_admin_update on synthetic.accessibility_requests for update to app_admin
  using (true) with check (true);

-- 6. Indexes the policies lean on (the rest already exist in schema.sql) ------------------------------------
create index if not exists configurations_guest_token_idx on synthetic.configurations (guest_token)
  where owner_id is null;
create index if not exists customer_acceptances_user_id_idx on synthetic.customer_acceptances (user_id);

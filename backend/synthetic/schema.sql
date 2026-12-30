-- Synthetic data for demos, tests and analysis. Mirrors backend/app/db.py, in its own schema so it can
-- never mix with real data. Decided in the data-modelling questionnaire (2026-12-27):
--   * users.city (city only, no address)
--   * configurations.material_code is a foreign key to materials (the app keeps it only inside data)
--   * a quote belongs to one version of a design: (config_id, config_version) -> configuration_versions
--   * one order per design; one order, many payment attempts
--   * deleting a customer (or anything referenced) is refused: ON DELETE RESTRICT everywhere
--   * RLS on in every table, no policies, no grants to anon/authenticated: only the server reads it.
-- Re-running this file drops and rebuilds the schema (synthetic data only).

drop schema if exists synthetic cascade;
create schema synthetic;
comment on schema synthetic is 'Synthetic (made-up) data for Nagaria. Not real customers. Rebuilt by backend/synthetic.';
revoke all on schema synthetic from public, anon, authenticated;

create table synthetic.users (
  id            bigint primary key,
  email         text not null unique check (email like '%@example.com'),
  name          text not null,
  phone         text not null default '',
  password_hash text not null,
  role          text not null default 'customer' check (role in ('customer', 'admin')),
  city          text,
  created_at    timestamptz not null
);

create table synthetic.materials (
  code   text primary key,
  name   text not null,
  color  text not null,
  edge   text not null,
  active boolean not null default true,
  sort   integer not null default 0
);

create table synthetic.catalog_models (
  id          bigint primary key,
  category    text not null check (category in ('wardrobe', 'walkin')),
  title       text not null,
  description text not null default '',
  template    jsonb not null,
  fixed_price integer check (fixed_price > 0),
  active      boolean not null default true,
  sort        integer not null default 0
);

create table synthetic.rule_sets (
  id         bigint primary key,
  kind       text not null,
  version    integer not null,
  data       jsonb not null,
  author_id  bigint references synthetic.users (id) on delete restrict,
  created_at timestamptz not null,
  unique (kind, version)
);

create table synthetic.configurations (
  id            text primary key,
  owner_id      bigint references synthetic.users (id) on delete restrict,
  guest_token   text,
  model_id      bigint references synthetic.catalog_models (id) on delete restrict,
  material_code text not null references synthetic.materials (code) on delete restrict,
  version       integer not null check (version >= 1),
  data          jsonb not null,
  saved         boolean not null default false,
  locked        boolean not null default false,
  updated_at    timestamptz not null,
  check (owner_id is not null or guest_token is not null),
  check (not saved or owner_id is not null)
);

create table synthetic.configuration_versions (
  id         bigint primary key,
  config_id  text not null references synthetic.configurations (id) on delete restrict,
  version    integer not null,
  data       jsonb not null,
  author_id  bigint references synthetic.users (id) on delete restrict,
  source     text not null check (source in ('create', 'manual', 'agent', 'admin')),
  created_at timestamptz not null,
  unique (config_id, version)
);

create table synthetic.quotes (
  id              bigint primary key,
  config_id       text not null,
  config_version  integer not null,
  pricing_version integer not null,
  lines           jsonb not null,
  total           integer not null check (total > 0),
  currency        text not null,
  created_at      timestamptz not null,
  foreign key (config_id, config_version)
    references synthetic.configuration_versions (config_id, version) on delete restrict
);

create table synthetic.orders (
  id                bigint primary key,
  customer_id       bigint not null references synthetic.users (id) on delete restrict,
  config_id         text not null unique references synthetic.configurations (id) on delete restrict,
  submitted_version integer not null,
  current_version   integer not null,
  current_quote_id  bigint not null references synthetic.quotes (id) on delete restrict,
  status            text not null check (status in ('SUBMITTED', 'REVISION_PENDING_CUSTOMER', 'PAYMENT_PENDING', 'PAID')),
  carpenter_note    text not null default '',
  created_at        timestamptz not null,
  updated_at        timestamptz not null
);

create table synthetic.professional_reviews (
  id             bigint primary key,
  order_id       bigint not null references synthetic.orders (id) on delete restrict,
  config_version integer not null,
  quote_id       bigint not null references synthetic.quotes (id) on delete restrict,
  reviewer_id    bigint not null references synthetic.users (id) on delete restrict,
  outcome        text not null check (outcome in ('approved', 'revised')),
  notes          text not null default '',
  created_at     timestamptz not null
);

create table synthetic.customer_acceptances (
  id             bigint primary key,
  order_id       bigint not null references synthetic.orders (id) on delete restrict,
  config_version integer not null,
  quote_id       bigint not null references synthetic.quotes (id) on delete restrict,
  user_id        bigint not null references synthetic.users (id) on delete restrict,
  created_at     timestamptz not null
);

create table synthetic.payments (
  id             bigint primary key,
  order_id       bigint not null references synthetic.orders (id) on delete restrict,
  quote_id       bigint not null references synthetic.quotes (id) on delete restrict,
  config_version integer not null,
  amount         integer not null check (amount > 0),
  currency       text not null,
  provider_ref   text not null unique,
  url            text not null,
  status         text not null check (status in ('pending', 'paid', 'failed', 'superseded')),
  created_at     timestamptz not null
);

create table synthetic.payment_events (
  id           bigint primary key,
  event_id     text not null unique,
  provider_ref text not null references synthetic.payments (provider_ref) on delete restrict,
  status       text not null,
  result       text not null,
  created_at   timestamptz not null
);

create table synthetic.audit_events (
  id         bigint primary key,
  actor_id   bigint references synthetic.users (id) on delete restrict,
  action     text not null,
  resource   text not null,
  meta       jsonb not null default '{}',
  created_at timestamptz not null
);

create table synthetic.conversations (
  id         text primary key,
  config_id  text not null references synthetic.configurations (id) on delete restrict,
  messages   jsonb not null default '[]',
  updated_at timestamptz not null
);

create table synthetic.accessibility_requests (
  id         bigint primary key,
  name       text not null,
  email      text not null default '',
  phone      text not null default '',
  page       text not null default '',
  message    text not null,
  status     text not null default 'open' check (status in ('open', 'handled')),
  created_at timestamptz not null,
  due_at     timestamptz not null
);

-- Every foreign key gets an index (joins and the RESTRICT checks on delete).
create index on synthetic.rule_sets (author_id);
create index on synthetic.configurations (owner_id);
create index on synthetic.configurations (model_id);
create index on synthetic.configurations (material_code);
create index on synthetic.configuration_versions (author_id);
create index on synthetic.quotes (config_id, config_version);
create index on synthetic.orders (customer_id);
create index on synthetic.orders (current_quote_id);
create index on synthetic.orders (status);
create index on synthetic.professional_reviews (order_id);
create index on synthetic.professional_reviews (quote_id);
create index on synthetic.professional_reviews (reviewer_id);
create index on synthetic.customer_acceptances (order_id);
create index on synthetic.customer_acceptances (quote_id);
create index on synthetic.customer_acceptances (user_id);
create index on synthetic.payments (order_id);
create index on synthetic.payments (quote_id);
create index on synthetic.payment_events (provider_ref);
create index on synthetic.audit_events (actor_id);
create index on synthetic.conversations (config_id);

-- Locked: RLS on, no policies, no access for the API roles. The postgres role (the generator) bypasses RLS.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'synthetic' loop
    execute format('alter table synthetic.%I enable row level security', t);
    execute format('revoke all on synthetic.%I from public, anon, authenticated', t);
  end loop;
end $$;

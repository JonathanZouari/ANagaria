-- מודל הנתונים של הנגריה, לפי שאלון האפיון (8 החלטות).
-- השרת מתחבר עם הרשאות מלאות; RLS פעיל בלי policies, כך שה-anon key לא רואה כלום.

-- 7. צוות והרשאות: לקוח ומנהל בלבד
create table users (
  id            bigint generated always as identity primary key,
  email         text not null unique,
  name          text not null,
  phone         text not null default '',
  password_hash text not null,
  role          text not null default 'customer' check (role in ('customer', 'admin')),
  created_at    timestamptz not null default now()
);

-- 2. קטלוג: טבלת אפשרויות אחת עם סוג
create table options (
  id        bigint generated always as identity primary key,
  type      text not null check (type in ('material', 'door', 'handle', 'interior')),
  code      text not null,
  label     text not null,
  color     text,
  edge      text,
  image_url text,
  active    boolean not null default true,
  sort      int not null default 0,
  unique (type, code)
);

create table catalog_models (
  id                bigint generated always as identity primary key,
  category          text not null check (category in ('wardrobe', 'walkin')),
  title             text not null,
  description       text not null default '',
  template          jsonb not null,
  fixed_price_agorot bigint check (fixed_price_agorot >= 0),
  active            boolean not null default true,
  sort              int not null default 0
);

-- 3. תמחור: מחירון בטבלה (בגרסאות), הנוסחאות נשארות בקוד בשרת
create table price_lists (
  id         bigint generated always as identity primary key,
  version    int not null unique,
  vat_rate   numeric(5,4) not null check (vat_rate between 0 and 1),
  example    boolean not null default true, -- ערכי דוגמה עד שהנגר מאשר (T02)
  author_id  bigint references users(id),
  created_at timestamptz not null default now()
);

create table price_items (
  price_list_id bigint not null references price_lists(id) on delete cascade,
  key           text not null, -- למשל body_per_m2, door.hinged, handle.bar
  amount_agorot bigint not null check (amount_agorot >= 0),
  primary key (price_list_id, key)
);

-- חוקי מידות ותאימות נשארים JSON בגרסאות (T03)
create table rule_sets (
  id         bigint generated always as identity primary key,
  version    int not null unique,
  data       jsonb not null,
  author_id  bigint references users(id),
  created_at timestamptz not null default now()
);

create table configurations (
  id          text primary key,
  owner_id    bigint references users(id),
  guest_token text,
  model_id    bigint references catalog_models(id),
  version     int not null default 1,
  data        jsonb not null,
  saved       boolean not null default false,
  locked      boolean not null default false,
  updated_at  timestamptz not null default now()
);
create index on configurations (owner_id);
create index on configurations (model_id);

-- 5. גרסאות: נשמרות כל הגרסאות עד השליחה; אז נמחקות גרסאות הביניים (טריגר למטה)
create table configuration_versions (
  id         bigint generated always as identity primary key,
  config_id  text not null references configurations(id) on delete cascade,
  version    int not null,
  data       jsonb not null,
  author_id  bigint references users(id),
  source     text not null check (source in ('create', 'manual', 'agent', 'admin')),
  created_at timestamptz not null default now(),
  unique (config_id, version)
);
create index on configuration_versions (author_id);

-- 4. כסף: אגורות, לפני מע"מ, ושיעור המע"מ נשמר בהצעה
create table quotes (
  id              bigint generated always as identity primary key,
  config_id       text not null references configurations(id),
  config_version  int not null,
  price_list_id   bigint not null references price_lists(id),
  lines           jsonb not null,
  subtotal_agorot bigint not null check (subtotal_agorot >= 0),
  vat_rate        numeric(5,4) not null check (vat_rate between 0 and 1),
  vat_agorot      bigint not null check (vat_agorot >= 0),
  total_agorot    bigint generated always as (subtotal_agorot + vat_agorot) stored,
  currency        text not null default 'ILS' check (currency = 'ILS'),
  created_at      timestamptz not null default now()
);
create index on quotes (config_id);
create index on quotes (price_list_id);

-- 1. כתובת לכל הזמנה
create table orders (
  id                bigint generated always as identity primary key,
  customer_id       bigint not null references users(id),
  config_id         text not null references configurations(id),
  submitted_version int not null,
  current_version   int not null,
  current_quote_id  bigint not null references quotes(id),
  status            text not null check (status in ('SUBMITTED', 'REVISION_PENDING_CUSTOMER', 'PAYMENT_PENDING', 'PAID')),
  address_city      text not null,
  address_street    text not null,
  address_number    text not null,
  address_apartment text,
  address_floor     text,
  address_notes     text not null default '',
  carpenter_note    text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on orders (customer_id);
create index on orders (config_id);
create index on orders (current_quote_id);
create index on orders (status);

-- 6. סטטוס הזמנה: שדה סטטוס וטבלת היסטוריה (נמלאת בטריגר)
create table order_status_events (
  id          bigint generated always as identity primary key,
  order_id    bigint not null references orders(id) on delete cascade,
  from_status text,
  to_status   text not null,
  actor_id    bigint references users(id),
  reason      text not null default '',
  created_at  timestamptz not null default now()
);
create index on order_status_events (order_id, created_at);
create index on order_status_events (actor_id);

create table professional_reviews (
  id             bigint generated always as identity primary key,
  order_id       bigint not null references orders(id),
  config_version int not null,
  quote_id       bigint not null references quotes(id),
  reviewer_id    bigint not null references users(id),
  outcome        text not null check (outcome in ('approved', 'revised')),
  notes          text not null default '',
  created_at     timestamptz not null default now()
);
create index on professional_reviews (order_id);
create index on professional_reviews (quote_id);
create index on professional_reviews (reviewer_id);

create table customer_acceptances (
  id             bigint generated always as identity primary key,
  order_id       bigint not null references orders(id),
  config_version int not null,
  quote_id       bigint not null references quotes(id),
  user_id        bigint not null references users(id),
  created_at     timestamptz not null default now()
);
create index on customer_acceptances (order_id);
create index on customer_acceptances (quote_id);
create index on customer_acceptances (user_id);

create table payments (
  id             bigint generated always as identity primary key,
  order_id       bigint not null references orders(id),
  quote_id       bigint not null references quotes(id),
  config_version int not null,
  amount_agorot  bigint not null check (amount_agorot > 0),
  currency       text not null default 'ILS' check (currency = 'ILS'),
  provider_ref   text not null unique,
  url            text not null,
  status         text not null check (status in ('pending', 'paid', 'failed', 'superseded')),
  created_at     timestamptz not null default now()
);
create index on payments (order_id);
create index on payments (quote_id);

create table payment_events (
  id           bigint generated always as identity primary key,
  event_id     text not null unique,
  provider_ref text not null,
  status       text not null,
  result       text not null,
  created_at   timestamptz not null default now()
);

create table audit_events (
  id         bigint generated always as identity primary key,
  actor_id   bigint,
  action     text not null,
  resource   text not null,
  meta       jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- 8. שיחות: רק סיכום ורשימת השינויים שהסוכן ביצע, בלי תמלול
create table conversations (
  id         text primary key,
  config_id  text not null references configurations(id) on delete cascade,
  summary    text not null default '',
  ops        jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
create index on conversations (config_id);

-- טריגר להחלטה 5: כשהזמנה נשלחת, נשארת רק הגרסה שהוגשה. תיקוני הנגר נוספים אחריה ונשמרים.
create function prune_draft_versions() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.configuration_versions
   where config_id = new.config_id and version <> new.submitted_version;
  return new;
end $$;

create trigger orders_prune_versions after insert on orders
  for each row execute function prune_draft_versions();

-- טריגר להחלטה 6: כל שינוי סטטוס נרשם בהיסטוריה
create function log_order_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_status_events (order_id, from_status, to_status)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status);
  end if;
  return new;
end $$;

create trigger orders_log_status after insert or update of status on orders
  for each row execute function log_order_status();

-- RLS: כל הגישה דרך השרת בלבד
alter table users                  enable row level security;
alter table options                enable row level security;
alter table catalog_models         enable row level security;
alter table price_lists            enable row level security;
alter table price_items            enable row level security;
alter table rule_sets              enable row level security;
alter table configurations         enable row level security;
alter table configuration_versions enable row level security;
alter table quotes                 enable row level security;
alter table orders                 enable row level security;
alter table order_status_events    enable row level security;
alter table professional_reviews   enable row level security;
alter table customer_acceptances   enable row level security;
alter table payments               enable row level security;
alter table payment_events         enable row level security;
alter table audit_events           enable row level security;
alter table conversations          enable row level security;

-- הטריגרים רצים בשם בעל הטבלה; אין סיבה שמישהו יקרא להם ישירות
revoke execute on function prune_draft_versions(), log_order_status() from public, anon, authenticated;

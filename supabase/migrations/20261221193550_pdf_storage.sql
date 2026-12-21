-- כל קובץ PDF שהמערכת מייצרת נשמר ב-Storage, בדלי פרטי. רק השרת (service role) כותב וקורא.
-- אין policies על storage.objects, ולכן anon ו-authenticated לא יכולים לגשת. הורדה דרך signed URL מהשרת.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pdfs', 'pdfs', false, 10485760, array['application/pdf']);

-- איזה PDF שייך לאיזו הזמנה. path הוא הנתיב בדלי, למשל orders/12/spec-v3.pdf
create table documents (
  id          bigint generated always as identity primary key,
  order_id    bigint not null references orders(id) on delete cascade,
  kind        text not null check (kind in ('spec', 'cutlist', 'invoice')),
  path        text not null unique check (path like '%.pdf'),
  size_bytes  bigint not null check (size_bytes > 0),
  created_by  bigint references users(id),
  created_at  timestamptz not null default now()
);
create index on documents (order_id);
create index on documents (created_by);

alter table documents enable row level security;

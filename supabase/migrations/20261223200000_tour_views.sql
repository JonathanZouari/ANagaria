-- הדרכות מודרכות שמשתמש מחובר סיים או דילג עליהן (frontend/js/tours.js), כדי שלא יחזרו גם במכשיר אחר.
-- כמו שאר הטבלאות: השרת מתחבר עם הרשאות מלאות, ו-RLS פעיל בלי policies.

create table tour_views (
  id      bigint generated always as identity primary key,
  user_id bigint not null references users(id) on delete cascade,
  tour_id text not null check (tour_id ~ '^[a-z0-9-]{1,40}$'),
  seen_at timestamptz not null default now(),
  unique (user_id, tour_id)
);

alter table tour_views enable row level security;

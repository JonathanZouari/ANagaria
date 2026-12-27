-- The generator's own login: schema synthetic only, through RLS policies (no BYPASSRLS, no other schema).
-- VERIFIER is what `python -m synthetic.make_writer` prints (a salted hash, never the password).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'synthetic_writer') then
    create role synthetic_writer login noinherit;
  end if;
end $$;
alter role synthetic_writer password 'VERIFIER';
comment on role synthetic_writer is 'Writes made-up data into schema synthetic only (backend/synthetic). No access elsewhere.';
grant usage on schema synthetic to synthetic_writer;
grant select, insert, delete, truncate on all tables in schema synthetic to synthetic_writer;
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'synthetic' loop
    execute format('drop policy if exists synthetic_writer_all on synthetic.%I', t);
    execute format('create policy synthetic_writer_all on synthetic.%I for all to synthetic_writer using (true) with check (true)', t);
  end loop;
end $$;

"""close outside access and protect history (RLS, stage 1)

Only the server talks to the database. The Supabase API roles lose every privilege on our tables, now and for
tables created later, and RLS is on everywhere as a second lock. History tables become append-only.

RLS does not restrict the server yet: it connects as the table owner. That is stage 2.

Revision ID: 0003
Revises: 0002
"""
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

HISTORY = ("audit_events", "configuration_versions", "customer_acceptances", "payment_events",
           "professional_reviews", "quotes")

# Roles are looked up because plain Postgres (tests, CI) may not have the Supabase ones.
CLOSE_ACCESS = """
do $$
declare
    t record;
    r text;
begin
    for t in select c.relname from pg_class c
             where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
               and pg_get_userbyid(c.relowner) = current_user
    loop
        execute format('alter table public.%I enable row level security', t.relname);
    end loop;

    for r in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
    loop
        execute format('revoke all on all tables in schema public from %I', r);
        execute format('revoke all on all sequences in schema public from %I', r);
        execute format('alter default privileges in schema public revoke all on tables from %I', r);
        execute format('alter default privileges in schema public revoke all on sequences from %I', r);
        execute format('alter default privileges in schema public revoke all on functions from %I', r);
    end loop;
end
$$
"""

VERIFY = """
do $$
declare
    still_open text;
begin
    select string_agg(distinct c.relname, ', ') into still_open
    from pg_class c left join pg_roles r on r.rolname in ('anon', 'authenticated', 'service_role')
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and (not c.relrowsecurity
           or coalesce(has_table_privilege(r.oid, c.oid, 'select, insert, update, delete, truncate'), false));
    if still_open is not null then
        raise exception 'tables still open to outside access: %', still_open;
    end if;
end
$$
"""

FORBID = """
create function public.forbid_history_change() returns trigger
language plpgsql set search_path = '' as $$
begin
    raise exception 'table % is append-only: % is not allowed', tg_table_name, tg_op using errcode = 'P0001';
end
$$
"""


def upgrade() -> None:
    if op.get_context().dialect.name != "postgresql":
        return
    op.execute(CLOSE_ACCESS)
    op.execute(VERIFY)  # e.g. a grant to PUBLIC: stop and roll back instead of reporting success
    # Functions are executable by PUBLIC through a global default, which a per-schema revoke cannot remove.
    op.execute("alter default privileges revoke execute on functions from public")
    op.execute(FORBID)
    for table in HISTORY:
        op.execute(f"create trigger append_only before update or delete or truncate on public.{table} "
                   "for each statement execute function public.forbid_history_change()")


def downgrade() -> None:
    """Removes the history protection only. Outside access stays closed on purpose."""
    if op.get_context().dialect.name != "postgresql":
        return
    for table in HISTORY:
        op.execute(f"drop trigger append_only on public.{table}")
    op.execute("drop function public.forbid_history_change()")

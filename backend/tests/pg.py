"""Throwaway Postgres databases that start out like a Supabase project: API roles with full default grants."""
import atexit
import os
import secrets

from sqlalchemy import create_engine, make_url, text

SERVER = os.environ.get("TEST_POSTGRES_URL", "")  # e.g. postgresql://localhost:5432/postgres
API_ROLES = ("anon", "authenticated", "service_role")


def _run(url, *statements: str) -> None:
    engine = create_engine(url, isolation_level="AUTOCOMMIT")
    with engine.connect() as c:
        for s in statements:
            c.execute(text(s))
    engine.dispose()


def create_database() -> str:
    server = make_url(SERVER).set(drivername="postgresql+psycopg")
    # A query string or PGHOSTADDR can redirect the driver to another host, whatever the visible host says.
    if server.host not in ("localhost", "127.0.0.1") or server.query or os.environ.get("PGHOSTADDR"):
        raise RuntimeError("TEST_POSTGRES_URL must be a local server: tests never touch a shared database")
    name = f"nagaria_test_{secrets.token_hex(4)}"
    _run(server, f"create database {name}", *[
        f"do $$ begin if not exists (select from pg_roles where rolname = '{r}') then create role {r}; end if; end $$"
        for r in API_ROLES])
    atexit.register(_run, server, f"drop database if exists {name} with (force)")
    url = server.set(database=name)
    roles = ", ".join(API_ROLES)
    _run(url, f"grant usage on schema public to {roles}",
         *[f"alter default privileges in schema public grant all on {kind} to {roles}"
           for kind in ("tables", "sequences", "functions")])
    return url.render_as_string(hide_password=False)

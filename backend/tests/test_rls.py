"""Database access rules. They exist only in Postgres, so these tests need TEST_POSTGRES_URL (see README)."""
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import DBAPIError, ProgrammingError

from app import migrate, seed
from app.db import Base, engine

from . import pg

pytestmark = pytest.mark.skipif(not pg.SERVER, reason="needs TEST_POSTGRES_URL")

BACKEND = Path(__file__).resolve().parents[1]
TABLES = sorted([*Base.metadata.tables, "alembic_version"])
HISTORY = ["audit_events", "configuration_versions", "customer_acceptances", "payment_events",
           "professional_reviews", "quotes"]


@pytest.fixture
def empty_db():
    e = create_engine(pg.create_database())
    yield e
    e.dispose()


def as_role(connection, role):
    connection.execute(text(f"set local role {role}"))


def test_migrations_match_the_models():
    with engine.connect() as c:
        assert migrate.differences(c) == []


def test_every_table_is_known_and_has_rls():
    with engine.connect() as c:
        rows = c.execute(text("select relname, relrowsecurity from pg_class "
                              "where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')")).all()
    assert sorted(r[0] for r in rows) == TABLES
    assert [r[0] for r in rows if not r[1]] == []


@pytest.mark.parametrize("role", pg.API_ROLES)
@pytest.mark.parametrize("table", TABLES)
def test_outside_roles_cannot_touch_a_table(role, table):
    with engine.connect() as c:
        for privilege in ("select", "insert", "update", "delete", "truncate", "references", "trigger"):
            assert not c.execute(text("select has_table_privilege(:r, :t, :p)"),
                                 {"r": role, "t": f"public.{table}", "p": privilege}).scalar(), privilege
        as_role(c, role)
        with pytest.raises(ProgrammingError, match="permission denied"):
            c.execute(text(f"select 1 from public.{table}"))


@pytest.mark.parametrize("role", pg.API_ROLES)
def test_objects_created_later_start_closed(role):
    with engine.connect() as c:  # never committed
        c.execute(text("create table public.later (id serial primary key)"))
        c.execute(text("create function public.later_fn() returns int language sql as 'select 1'"))
        assert not c.execute(text("select has_table_privilege(:r, 'public.later', 'select, insert, update, delete')"),
                             {"r": role}).scalar()
        assert not c.execute(text("select has_sequence_privilege(:r, 'public.later_id_seq', 'usage, select, update')"),
                             {"r": role}).scalar()
        assert not c.execute(text("select has_function_privilege(:r, 'public.later_fn()', 'execute')"), {"r": role}).scalar()


@pytest.mark.parametrize("table", HISTORY)
@pytest.mark.parametrize("statement", ["update public.{t} set id = id", "delete from public.{t}",
                                       "truncate public.{t} cascade"])
def test_history_cannot_be_changed_even_by_the_server(table, statement):
    with engine.connect() as c, pytest.raises(DBAPIError, match="append-only"):
        c.execute(text(statement.format(t=table)))


def test_upgrade_can_run_again():
    migrate.manage("upgrade")
    migrate.manage("check")


def test_server_does_not_create_tables_in_postgres(empty_db, monkeypatch):
    monkeypatch.setattr(seed, "engine", empty_db)
    monkeypatch.setattr(migrate.manage, "__defaults__", (empty_db,))
    with pytest.raises(RuntimeError, match="not current"):
        seed.bootstrap()
    assert inspect(empty_db).get_table_names() == []


@pytest.mark.parametrize("has_accessibility", [False, True])
def test_old_database_is_adopted_then_locked(empty_db, has_accessibility):
    old = [t for name, t in Base.metadata.tables.items() if has_accessibility or name != "accessibility_requests"]
    Base.metadata.create_all(empty_db, tables=old)
    with pytest.raises(RuntimeError, match="Unversioned"):
        migrate.manage("upgrade", empty_db)
    migrate.manage("adopt", empty_db)
    migrate.manage("upgrade", empty_db)
    migrate.manage("check", empty_db)
    with empty_db.connect() as c:
        assert migrate.differences(c) == []
        open_tables = c.execute(text("select relname from pg_class where relnamespace = 'public'::regnamespace "
                                     "and relkind = 'r' and (not relrowsecurity "
                                     "or has_table_privilege('anon', oid, 'select'))")).all()
        assert open_tables == []


def test_lockdown_stops_if_a_table_stays_open(empty_db):
    cfg = Config(str(BACKEND / "alembic.ini"))
    with empty_db.connect() as c:  # never committed
        c.execute(text("create table public.shared_by_mistake (id int)"))
        c.execute(text("grant select on public.shared_by_mistake to public"))  # survives a revoke from the API roles
        cfg.attributes["connection"] = c
        with pytest.raises(DBAPIError, match="still open to outside access: shared_by_mistake"):
            command.upgrade(cfg, "head")


def test_database_with_unexpected_changes_is_not_adopted(empty_db):
    Base.metadata.create_all(empty_db)
    with empty_db.begin() as c:
        c.execute(text("alter table users add column unexpected text"))
    with pytest.raises(RuntimeError, match="differs"):
        migrate.manage("adopt", empty_db)
    assert "alembic_version" not in inspect(empty_db).get_table_names()

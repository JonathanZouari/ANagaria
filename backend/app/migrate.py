"""Schema management for Postgres: `python -m app.migrate upgrade | adopt | check`.

SQLite (local development and most tests) does not use migrations: seed.bootstrap creates its tables.
"""
import argparse
from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, inspect

from .db import Base, engine

BASELINE = "0001"
AFTER_BASELINE = {"accessibility_requests"}  # may be missing from a database that is about to be adopted


def differences(connection) -> list:
    """What separates the live schema from the models."""
    return compare_metadata(MigrationContext.configure(connection, opts={"compare_type": True}), Base.metadata)


def manage(action: str, target: Engine = engine) -> None:
    with target.begin() as connection:
        cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        cfg.attributes["connection"] = connection
        revision = MigrationContext.configure(connection).get_current_revision()
        unversioned = revision is None and bool(set(inspect(connection).get_table_names()) - {"alembic_version"})
        if action == "upgrade":
            if unversioned:
                raise RuntimeError("Unversioned database. Back it up, then run: python -m app.migrate adopt")
            command.upgrade(cfg, "head")
        elif action == "adopt":
            if not unversioned:
                raise RuntimeError("Adoption is only for a database that was created without migrations.")
            found = [d for d in differences(connection)
                     if not (d[0] == "add_table" and d[1].name in AFTER_BASELINE)]
            if found:
                raise RuntimeError(f"The database differs from the baseline: {found!r}")
            command.stamp(cfg, BASELINE)
        elif action == "check":
            if revision != ScriptDirectory.from_config(cfg).get_current_head():
                raise RuntimeError("Database migrations are not current. Run: python -m app.migrate upgrade")
        else:
            raise ValueError(action)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["upgrade", "adopt", "check"])
    chosen = parser.parse_args().action
    manage(chosen)
    print(f"{chosen}: ok")

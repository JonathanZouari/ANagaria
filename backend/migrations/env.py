"""Alembic environment. The database always comes from DATABASE_URL (app.settings), never from alembic.ini."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from alembic import context  # noqa: E402

from app.db import Base, engine  # noqa: E402


def run(**options) -> None:
    context.configure(target_metadata=Base.metadata, compare_type=True, **options)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():  # `alembic upgrade head --sql`: print the SQL for review, without connecting
    run(url=engine.url, literal_binds=True, dialect_opts={"paramstyle": "named"})  # named: no doubled % signs
elif (supplied := context.config.attributes.get("connection")) is not None:
    run(connection=supplied)
else:
    with engine.connect() as connection:
        run(connection=connection)

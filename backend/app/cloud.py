"""Run the backend against the hosted Supabase project.

  python -m app.cloud setup   ask for the two secrets, check them, save them, then choose the carpenter's password
  python -m app.cloud run     start the backend with the saved settings (extra arguments go to uvicorn)

The secrets are typed by their owner in a terminal, are never printed, and are saved only in backend/.env.cloud
(git-ignored, readable by this user only). Nothing loads that file by itself, so tests never reach the hosted project.
"""
import json
import os
import re
import secrets
import subprocess
import sys
from getpass import getpass
from pathlib import Path

import httpx
from dotenv import dotenv_values
from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError

ENV_FILE = Path(__file__).parents[1] / ".env.cloud"
LINK_FILE = Path(__file__).parents[2] / "supabase" / ".link.json"  # written by `supabase link`
BUCKET = "order-documents"


def database_url(pooler_url: str, password: str) -> str:
    url = make_url(pooler_url).set(password=password, query={"sslmode": "require"})
    return url.render_as_string(hide_password=False)


def check_database(url: str) -> str | None:
    """None when it works, otherwise what to tell the user. Never includes the driver's own text."""
    engine = create_engine(re.sub(r"^postgresql://", "postgresql+psycopg://", url), connect_args={"connect_timeout": 15})
    try:
        return None if inspect(engine).has_table("components") else "החיבור הצליח, אבל הטבלאות חסרות. צריך להריץ supabase db push --remote."
    except SQLAlchemyError as exc:
        return "סיסמת בסיס הנתונים שגויה." if "password authentication failed" in str(exc) else "אין חיבור לבסיס הנתונים. בדקו את הרשת ונסו שוב."
    finally:
        engine.dispose()


def check_storage(url: str, key: str) -> str | None:
    try:
        r = httpx.get(f"{url}/storage/v1/bucket/{BUCKET}", headers={"apikey": key, "Authorization": f"Bearer {key}"}, timeout=15)
    except (httpx.HTTPError, UnicodeError):
        return "אין חיבור ל-Supabase. בדקו את הרשת ונסו שוב."
    return None if r.is_success else "המפתח לא מתאים. צריך את המפתח הסודי (Secret key) של הפרויקט הזה."


def ask(prompt: str, check) -> str:
    while True:
        value = getpass(prompt).strip()
        problem = check(value) if value else "לא הוקלד ערך."
        if problem is None:
            print("  תקין.")
            return value
        print(f"  {problem}")


def save(values: dict[str, str]) -> None:
    fd = os.open(ENV_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        os.fchmod(f.fileno(), 0o600)
        f.writelines(f"{k}='{v}'\n" for k, v in values.items())


def setup() -> int:
    if not sys.stdin.isatty():
        print("הפקודה צריכה לרוץ בחלון טרמינל רגיל, כדי שרק אתם תקלידו את הסודות.", file=sys.stderr)
        return 1
    if not LINK_FILE.exists():
        print("הפרויקט לא מחובר. הריצו קודם: supabase link", file=sys.stderr)
        return 1
    link = json.loads(LINK_FILE.read_text())
    ref, pooler = link["active_branch"]["ref"], link["active_branch"]["pooler_url"]
    base = f"https://{ref}.supabase.co"
    print(f"הפרויקט: {link['project']['name']} ({ref})\nמה שתקלידו לא יוצג על המסך.\n")
    print(f"1. סיסמת בסיס הנתונים. שכחתם? Reset database password כאן:\n   https://supabase.com/dashboard/project/{ref}/database/settings")
    password = ask("   סיסמה: ", lambda v: check_database(database_url(pooler, v)))
    print(f"\n2. המפתח הסודי (Secret key, מתחיל ב-sb_secret_). להעתיק מכאן:\n   https://supabase.com/dashboard/project/{ref}/settings/api-keys")
    key = ask("   מפתח: ", lambda v: check_storage(base, v))
    old = dotenv_values(ENV_FILE) if ENV_FILE.exists() else {}
    save({"DATABASE_URL": database_url(pooler, password), "SUPABASE_URL": base, "SUPABASE_SECRET_KEY": key,
          "SECRET_KEY": old.get("SECRET_KEY") or secrets.token_hex(32),
          "PAYMENT_WEBHOOK_SECRET": old.get("PAYMENT_WEBHOOK_SECRET") or secrets.token_hex(32)})
    print("\nההגדרות נשמרו.\n\n3. החשבון של הנגר באתר (סיסמה חדשה שתבחרו, לא זו של Supabase):")
    return subprocess.run([sys.executable, "-m", "app.set_admin_password"], env=environment(), cwd=ENV_FILE.parent).returncode


def environment() -> dict[str, str]:
    return {**os.environ, **{k: v for k, v in dotenv_values(ENV_FILE, interpolate=False).items() if v}}


def main(args: list[str]) -> int:
    if args == ["setup"]:
        return setup()
    if args[:1] == ["run"]:
        if not ENV_FILE.exists():
            print("הריצו קודם: python -m app.cloud setup", file=sys.stderr)
            return 1
        os.execvpe(sys.executable, [sys.executable, "-m", "uvicorn", "app.main:app", *args[1:]], environment())
    print(__doc__)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (KeyboardInterrupt, EOFError):
        print("\nבוטל.")
        sys.exit(1)

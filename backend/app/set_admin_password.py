"""Create the carpenter's account, or replace its password: `python -m app.set_admin_password`.

The password is typed by its owner in their own terminal. It is not shown, logged, or accepted from
arguments, environment variables or a pipe, so nobody else (including an AI assistant) gets to see it.
"""
import sys
from getpass import getpass

from sqlalchemy import select

from . import seed
from .db import SessionLocal, User, audit, engine
from .security import MIN_PASSWORD, hash_password


def ask_password() -> str:
    while True:
        first = getpass("סיסמה חדשה (לא תוצג בזמן ההקלדה): ")
        if len(first) < MIN_PASSWORD:
            print(f"הסיסמה צריכה להיות באורך {MIN_PASSWORD} תווים לפחות. נסו שוב.")
        elif getpass("אותה סיסמה שוב: ") != first:
            print("הסיסמאות לא זהות. נסו שוב.")
        else:
            return first


def main() -> int:
    if not sys.stdin.isatty():
        print("הפקודה צריכה לרוץ בחלון טרמינל רגיל, כדי שרק אתם תקלידו את הסיסמה.", file=sys.stderr)
        return 1
    print(f"בסיס הנתונים: {engine.url.render_as_string(hide_password=True)}")
    seed.bootstrap()
    with SessionLocal() as db:
        current = db.scalars(select(User).where(User.role == "admin").order_by(User.id)).first()
        default = current.email if current else ""
        email = (input(f"אימייל לכניסה{f' [{default}]' if default else ''}: ").strip() or default).lower()
        if "@" not in email:
            print("אימייל לא תקין.", file=sys.stderr)
            return 1
        user = db.scalars(select(User).where(User.email == email)).first()
        if user and user.role != "admin":
            print("האימייל הזה שייך לחשבון לקוח. בחרו אימייל אחר לניהול.", file=sys.stderr)
            return 1
        password_hash = hash_password(ask_password())
        if user:
            user.password_hash = password_hash
        else:
            user = User(email=email, name="הנגר", phone="", password_hash=password_hash, role="admin")
            db.add(user)
        db.flush()
        audit(db, user.id, "auth.admin_password_set", f"user:{user.id}")
        db.commit()
    print("הסיסמה נשמרה. אפשר להיכנס לאתר.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (KeyboardInterrupt, EOFError):
        print("\nבוטל. לא נשמר שינוי.")
        sys.exit(1)

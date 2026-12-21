"""Password hashing, signed bearer tokens, auth dependencies and a small rate limiter."""
import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from . import settings
from .db import User, get_db


MIN_PASSWORD = 8


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
    except ValueError:
        return False
    candidate = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1)
    return hmac.compare_digest(candidate.hex(), digest)


def _sign(payload: str) -> str:
    mac = hmac.new(settings.SECRET_KEY.encode(), payload.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac).decode().rstrip("=")


def make_token(user: User) -> str:
    payload = f"{user.id}.{int(time.time()) + settings.TOKEN_TTL_SECONDS}"
    return f"{payload}.{_sign(f'{payload}.{user.password_hash}')}"


def token_user(db: Session, token: str) -> User | None:
    """The signature covers the password hash, so changing a password ends every earlier session."""
    try:
        uid, exp, sig = token.split(".")
        user = db.get(User, int(uid)) if int(exp) >= time.time() else None
    except ValueError:
        return None
    if user is None or not hmac.compare_digest(sig.encode(), _sign(f"{uid}.{exp}.{user.password_hash}").encode()):
        return None
    return user


def error(status: int, code: str, message: str, **extra) -> HTTPException:
    return HTTPException(status_code=status, detail={"code": code, "message": message, **extra})


def optional_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User | None:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    return token_user(db, authorization[7:])


def require_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise error(401, "auth_required", "נדרשת התחברות")
    return user


def require_admin(user: User = Depends(require_user)) -> User:
    if user.role != "admin":
        raise error(403, "forbidden", "אין הרשאה")
    return user


class RateLimiter:
    # shortcut: in-process memory, per instance; move to a shared store if the backend scales out
    def __init__(self, per_minute: int):
        self.per_minute = per_minute
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        q = self.hits[key]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= self.per_minute:
            raise error(429, "rate_limited", "יותר מדי בקשות. נסו שוב בעוד דקה.")
        q.append(now)


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    return forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")

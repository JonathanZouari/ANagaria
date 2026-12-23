"""Auth, catalog and option endpoints."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import services, settings
from ..db import AccessibilityRequest, CatalogModel, Material, User, audit, get_db, now
from ..rules import active_rules
from ..security import (MIN_PASSWORD, RateLimiter, client_ip, error, hash_password, make_token, require_user,
                        verify_password)

router = APIRouter()
login_limiter = RateLimiter(settings.LOGIN_RATE_PER_MINUTE)


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=20, pattern=r"^[0-9+\-\s()]+$")
    password: str = Field(min_length=MIN_PASSWORD, max_length=200)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class PasswordIn(BaseModel):
    current: str = Field(min_length=1, max_length=200)
    new: str = Field(min_length=MIN_PASSWORD, max_length=200)


def user_view(user: User) -> dict:
    return {"id": user.id, "name": user.name, "email": user.email, "phone": user.phone, "role": user.role}


@router.post("/auth/register")
def register(body: RegisterIn, db: Session = Depends(get_db)):
    user = User(name=body.name.strip(), email=body.email.lower(), phone=body.phone.strip(),
                password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise error(409, "email_taken", "כבר קיים חשבון עם האימייל הזה. נסו להתחבר.") from exc
    return {"token": make_token(user), "user": user_view(user)}


@router.post("/auth/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    login_limiter.check(f"ip:{client_ip(request)}")
    login_limiter.check(f"account:{body.email.lower()}")
    user = db.scalars(select(User).where(User.email == body.email.lower())).first()
    if user is None or not verify_password(body.password, user.password_hash):
        raise error(401, "bad_credentials", "האימייל או הסיסמה שגויים")
    return {"token": make_token(user), "user": user_view(user)}


@router.post("/auth/password")
def change_password(body: PasswordIn, user: User = Depends(require_user), db: Session = Depends(get_db)):
    """Ends every other session. The caller continues with the new token."""
    login_limiter.check(f"account:{user.email}")
    if not verify_password(body.current, user.password_hash):
        raise error(422, "wrong_password", "הסיסמה הנוכחית שגויה")
    user.password_hash = hash_password(body.new)
    audit(db, user.id, "auth.password_change", f"user:{user.id}")
    db.commit()
    return {"token": make_token(user), "user": user_view(user)}


@router.get("/auth/me")
def me(user: User = Depends(require_user)):
    return user_view(user)


def model_view(db: Session, m: CatalogModel) -> dict:
    ev = services.evaluate(db, {**m.template, "model_id": m.id})
    return {"id": m.id, "category": m.category, "title": m.title, "description": m.description,
            "template": m.template, "fixed_price": m.fixed_price, "active": m.active, "price": ev["quote"]}


@router.get("/catalog/models")
def catalog(db: Session = Depends(get_db)):
    models = db.scalars(select(CatalogModel).where(CatalogModel.active.is_(True)).order_by(CatalogModel.sort, CatalogModel.id))
    return [model_view(db, m) for m in models]


@router.get("/catalog/models/{model_id}")
def catalog_model(model_id: int, db: Session = Depends(get_db)):
    m = db.get(CatalogModel, model_id)
    if m is None or not m.active:
        raise error(404, "not_found", "הדגם לא נמצא")
    return model_view(db, m)


@router.get("/catalog/options")
def options(db: Session = Depends(get_db)):
    materials = db.scalars(select(Material).where(Material.active.is_(True)).order_by(Material.sort, Material.code))
    pricing = active_rules(db, "pricing").data
    return {
        "constraints": active_rules(db, "constraints").data,
        "materials": [{"code": m.code, "name": m.name, "color": m.color, "edge": m.edge,
                       "price_pct": pricing.get("material_pct", {}).get(m.code)} for m in materials],
        "currency": pricing.get("currency"),
        "example_prices": bool(pricing.get("example")),
    }


# ---------- accessibility requests (accessibility.html) ----------

a11y_limiter = RateLimiter(settings.A11Y_REQUEST_RATE_PER_MINUTE)
ANSWER_WITHIN = timedelta(days=60)  # the window to fix a reported accessibility problem


class AccessibilityRequestIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    contact: str = Field(min_length=5, max_length=200)
    page: str | None = Field(default=None, max_length=200)
    message: str = Field(min_length=5, max_length=2000)


def a11y_due(r: AccessibilityRequest) -> datetime:
    created = r.created_at if r.created_at.tzinfo else r.created_at.replace(tzinfo=timezone.utc)  # SQLite drops the zone
    return created + ANSWER_WITHIN


def a11y_request_view(r: AccessibilityRequest) -> dict:
    due = a11y_due(r)
    return {"id": r.id, "name": r.name, "contact": r.contact, "page": r.page, "message": r.message, "status": r.status,
            "created_at": r.created_at.isoformat(), "due_at": due.isoformat(), "overdue": r.status == "open" and due < now()}


@router.post("/accessibility/requests", status_code=201)
def create_accessibility_request(body: AccessibilityRequestIn, request: Request, db: Session = Depends(get_db)):
    a11y_limiter.check(f"a11y:{client_ip(request)}")
    row = AccessibilityRequest(name=body.name.strip(), contact=body.contact.strip(),
                               page=(body.page or "").strip() or None, message=body.message.strip())
    db.add(row)
    db.flush()
    audit(db, None, "a11y_request", f"a11y:{row.id}")
    db.commit()
    return {"id": row.id, "due_at": a11y_due(row).isoformat()}

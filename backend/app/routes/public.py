"""Auth, guided-tour, catalog and option endpoints."""
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import services
from ..db import CatalogModel, Material, TourView, User, get_db
from ..rules import active_rules
from ..security import error, hash_password, make_token, require_user, verify_password

router = APIRouter()


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=20, pattern=r"^[0-9+\-\s()]+$")
    password: str = Field(min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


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
    return {"token": make_token(user.id), "user": user_view(user)}


@router.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalars(select(User).where(User.email == body.email.lower())).first()
    if user is None or not verify_password(body.password, user.password_hash):
        raise error(401, "bad_credentials", "האימייל או הסיסמה שגויים")
    return {"token": make_token(user.id), "user": user_view(user)}


@router.get("/auth/me")
def me(user: User = Depends(require_user)):
    return user_view(user)


# Tour ids are not listed here, so a new tour needs no backend change; the format and a per-user cap bound what is stored.
TourId = Annotated[str, Field(pattern=r"^[a-z0-9-]{1,40}$")]
MAX_TOURS_PER_USER = 200


class ToursIn(BaseModel):
    ids: list[TourId] = Field(min_length=1, max_length=50)


def _seen(db: Session, user: User) -> set[str]:
    return set(db.scalars(select(TourView.tour_id).where(TourView.user_id == user.id)))


@router.get("/tours/seen")
def tours_seen(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return {"seen": sorted(_seen(db, user))}


@router.post("/tours/seen")
def mark_tours_seen(body: ToursIn, user: User = Depends(require_user), db: Session = Depends(get_db)):
    have = _seen(db, user)
    new = [t for t in dict.fromkeys(body.ids) if t not in have]
    if len(have) + len(new) > MAX_TOURS_PER_USER:
        raise error(422, "too_many_tours", "יותר מדי הדרכות שמורות לחשבון")
    db.add_all(TourView(user_id=user.id, tour_id=t) for t in new)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # another tab marked the same tour a moment ago: it is stored either way
    return {"seen": sorted(_seen(db, user))}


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

"""Accessibility requests: anyone can send one from the statement page; the carpenter handles them in admin."""
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import AccessibilityRequest, User, audit, get_db, now
from ..security import RateLimiter, client_ip, error, require_admin

router = APIRouter()
limiter = RateLimiter(5)
ANSWER_WITHIN = timedelta(days=60)  # the legal window to fix a reported accessibility breach


class RequestIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr | Literal[""] = ""
    phone: str = Field(default="", max_length=20, pattern=r"^[0-9+\-\s()]*$")
    page: str = Field(default="", max_length=300)
    message: str = Field(min_length=5, max_length=2000)

    @model_validator(mode="after")
    def needs_contact(self):
        if not self.email and not self.phone.strip():
            raise ValueError("נדרש אימייל או טלפון כדי שנוכל לחזור אליכם")
        return self


class StatusIn(BaseModel):
    status: Literal["open", "handled"]


def view(r: AccessibilityRequest) -> dict:
    return {"id": r.id, "name": r.name, "email": r.email, "phone": r.phone, "page": r.page, "message": r.message,
            "status": r.status, "created_at": r.created_at.isoformat(), "due_at": r.due_at.isoformat()}


@router.post("/accessibility/requests")
def create(body: RequestIn, request: Request, db: Session = Depends(get_db)):
    limiter.check(client_ip(request))
    created = now()
    r = AccessibilityRequest(name=body.name.strip(), email=str(body.email).lower(), phone=body.phone.strip(),
                             page=body.page.strip(), message=body.message.strip(), created_at=created,
                             due_at=created + ANSWER_WITHIN)
    db.add(r)
    db.commit()
    return {"id": r.id, "created_at": r.created_at.isoformat(), "due_at": r.due_at.isoformat()}


@router.get("/admin/accessibility")
def list_requests(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    q = select(AccessibilityRequest).order_by(AccessibilityRequest.status.desc(), AccessibilityRequest.due_at)
    return [view(r) for r in db.scalars(q)]


@router.patch("/admin/accessibility/{request_id}")
def set_status(request_id: int, body: StatusIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    r = db.get(AccessibilityRequest, request_id)
    if r is None:
        raise error(404, "not_found", "הפנייה לא נמצאה")
    r.status = body.status
    audit(db, admin.id, "accessibility_status", f"accessibility_request:{r.id}", status=body.status)
    db.commit()
    return view(r)

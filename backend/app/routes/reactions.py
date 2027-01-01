"""Friends vote (task 31): an emoji on a cell of a shared design. No accounts, no names, no free text."""
import hashlib
import hmac
from collections import Counter
from typing import Literal

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import services
from ..db import Configuration, Reaction, User, get_db
from ..security import RateLimiter, client_ip, error, optional_user, read_share_token

router = APIRouter()
MAX_PER_DESIGN = 200
per_client = RateLimiter(20)
per_design = RateLimiter(60)  # the client address can be forged behind a proxy, the design cannot


class ReactionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")  # nothing but these fields, so no free text slips in
    token: str = Field(min_length=1, max_length=256)
    voter: str = Field(pattern=r"^[A-Za-z0-9-]{16,64}$")  # random, made by the browser
    wall: int = Field(ge=0, le=2)
    cell: int = Field(ge=0, le=59)
    emoji: Literal["heart", "fire", "think"] | None  # None takes the reaction back


@router.post("/shared-designs/reactions")
def react(body: ReactionIn, request: Request, db: Session = Depends(get_db)):
    claims = read_share_token(body.token)
    if claims is None:
        raise error(404, "invalid_share", "קישור השיתוף אינו תקף או שפג תוקפו")
    config_id, version, _ = claims
    per_client.check(client_ip(request)[:64])  # only link holders get this far, so strangers add no keys
    per_design.check(config_id)
    walls = services.version_data(db, config_id, version)["walls"]
    if body.wall >= len(walls) or body.cell >= len(walls[body.wall]["cells"]):
        raise error(422, "no_such_cell", "אין תא כזה בעיצוב")
    voter = hashlib.sha256(f"{config_id}:{body.voter}".encode()).hexdigest()
    mine = (Reaction.config_id == config_id, Reaction.voter == voter, Reaction.wall == body.wall,
            Reaction.cell == body.cell)
    db.execute(delete(Reaction).where(*mine))  # one reaction per cell per browser
    if body.emoji:
        # per version: a stuffed link stops mattering once the design changes and is shared again
        total = db.scalar(select(func.count()).select_from(Reaction)
                          .where(Reaction.config_id == config_id, Reaction.version == version))
        if total >= MAX_PER_DESIGN:
            db.rollback()
            raise error(429, "full", "העיצוב הזה כבר קיבל את מספר התגובות המרבי")
        db.add(Reaction(config_id=config_id, version=version, wall=body.wall, cell=body.cell,
                        emoji=body.emoji, voter=voter))
    try:
        db.commit()
    except IntegrityError:  # the same browser twice at once; the other request won
        db.rollback()
        raise error(409, "conflict", "נסו שוב")
    return {"ok": True}


def _owned(db: Session, config_id: str, user: User | None, guest_token: str | None) -> Configuration:
    conf = db.get(Configuration, config_id)
    owner = conf is not None and (
        user is not None and conf.owner_id == user.id if conf.owner_id is not None else
        bool(guest_token) and hmac.compare_digest((conf.guest_token or "").encode(), (guest_token or "").encode()))
    if not owner:
        raise error(404, "not_found", "העיצוב לא נמצא")
    return conf


@router.get("/configurations/{config_id}/reactions")
def reactions(config_id: str, user: User | None = Depends(optional_user),
              x_guest_token: str | None = Header(default=None), db: Session = Depends(get_db)):
    """Counts per cell, for the owner only. `earlier` counts reactions given to an older version;
    `moved` means the cells were re-divided since, so the cell number no longer points at the same place."""
    conf = _owned(db, config_id, user, x_guest_token)
    rows = db.scalars(select(Reaction).where(Reaction.config_id == config_id)).all()
    shapes = {v: [len(w["cells"]) for w in services.version_data(db, config_id, v)["walls"]]
              for v in {r.version for r in rows} | ({conf.version} if rows else set())}
    keys = [((r.wall, r.cell, r.emoji, shapes[r.version] != shapes[conf.version]), r.version) for r in rows]
    total = Counter(key for key, _ in keys)
    earlier = Counter(key for key, version in keys if version < conf.version)
    return [{"wall": w, "cell": c, "emoji": e, "moved": moved, "count": n, "earlier": earlier[(w, c, e, moved)]}
            for (w, c, e, moved), n in sorted(total.items())]


@router.delete("/configurations/{config_id}/reactions")
def clear(config_id: str, user: User | None = Depends(optional_user),
          x_guest_token: str | None = Header(default=None), db: Session = Depends(get_db)):
    _owned(db, config_id, user, x_guest_token)
    db.execute(delete(Reaction).where(Reaction.config_id == config_id))
    db.commit()
    return {"ok": True}

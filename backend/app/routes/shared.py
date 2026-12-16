"""Read-only sharing of a design (task #10): create a link, and view a design through one."""
from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.orm import Session

from .. import services, settings
from ..db import User, get_db
from ..security import RateLimiter, client_ip, optional_user

router = APIRouter()
create_limiter = RateLimiter(10)
view_limiter = RateLimiter(settings.SHARE_RATE_PER_MINUTE)


@router.post("/configurations/{config_id}/share")
def create_share(config_id: str, request: Request, user: User | None = Depends(optional_user),
                 x_guest_token: str | None = Header(default=None), db: Session = Depends(get_db)):
    """Whoever may read the design may share it (owner, guest holding the draft's token, or the carpenter)."""
    conf = services.load_config(db, config_id, user, x_guest_token)  # read access only: a locked design can be shared
    create_limiter.check(f"{client_ip(request)}:{config_id}")
    token, expires = services.create_share_link(db, conf)
    return {"url": f"{settings.FRONTEND_URL}/shared.html?t={token}", "expires_at": expires.isoformat()}


@router.get("/shared/{token}")
def view_shared(token: str, request: Request, db: Session = Depends(get_db)):
    view_limiter.check(client_ip(request))
    return services.shared_view(db, token)

"""Designing together (task 29): invite routes and the live channel.

The socket only announces: a new version number, and which cell each participant selected.
Changes still go through PATCH /configurations/{id} (apply_op + expected_version).
"""
import asyncio
import json
import time

from fastapi import APIRouter, Depends, Header, Request, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from .. import services, settings, together
from ..db import Configuration, SessionLocal, User, get_db
from ..security import RateLimiter, client_ip, error, optional_user, read_token

router = APIRouter()
POLL_SECONDS = 0.5
MAX_MESSAGE = 1024
limiter = RateLimiter(30)  # invites per minute per client IP


def _owned(db: Session, config_id: str, user: User | None, guest_token: str | None) -> Configuration:
    conf = services.load_config(db, config_id, user, guest_token)
    if conf.owner_id is not None and (user is None or user.id != conf.owner_id):
        raise error(404, "not_found", "העיצוב לא נמצא")
    return conf


@router.post("/configurations/{config_id}/invite")
def invite(config_id: str, request: Request, user: User | None = Depends(optional_user),
           x_guest_token: str | None = Header(default=None), db: Session = Depends(get_db)):
    limiter.check(client_ip(request))
    conf = _owned(db, config_id, user, x_guest_token)
    if conf.locked:
        raise error(409, "locked", "העיצוב נשלח לבדיקת הנגר ולא ניתן לשנות אותו")
    room = together.open_room(conf.id)
    if room is None:
        raise error(429, "busy", "יש כרגע יותר מדי עיצובים משותפים. נסו שוב מאוחר יותר.")
    return {"token": room.token, "expires": int(room.expires)}


@router.post("/configurations/{config_id}/invite/close")
def close(config_id: str, user: User | None = Depends(optional_user),
          x_guest_token: str | None = Header(default=None), db: Session = Depends(get_db)):
    together.close_room(_owned(db, config_id, user, x_guest_token).id)
    return {"ok": True}


def _role(config_id: str, hello: dict) -> str | None:
    """'partner' with the open invite, 'owner' with the design's own credentials, otherwise None."""
    if together.invited(config_id, str(hello.get("invite") or "")):
        return "partner"
    with SessionLocal() as db:
        conf = db.get(Configuration, config_id)
        uid = read_token(str(hello.get("token") or ""))
        user = db.get(User, uid) if uid else None
        if conf and services.can_read(conf, user, str(hello.get("guest") or "")):
            return "owner"
    return None


def _state(config_id: str) -> tuple[int, bool]:
    with SessionLocal() as db:
        return db.execute(select(Configuration.version, Configuration.locked)
                          .where(Configuration.id == config_id)).one()


def _selection(raw: str) -> dict | None:
    """{"wall", "cell"} from a select message, or None to clear it. Anything else raises ValueError."""
    if len(raw) > MAX_MESSAGE:
        raise ValueError("too long")
    msg = json.loads(raw)
    if not isinstance(msg, dict) or msg.get("type") != "select":
        raise ValueError("unknown message")
    if msg.get("wall") is None:
        return None
    wall, cell = msg.get("wall"), msg.get("cell")
    if not all(type(v) is int and 0 <= v < 100 for v in (wall, cell)):
        raise ValueError("bad cell")
    return {"wall": wall, "cell": cell}


@router.websocket("/configurations/{config_id}/live")
async def live(ws: WebSocket, config_id: str):
    # CORS does not apply to WebSockets, so the browser's Origin is checked here.
    origin = ws.headers.get("origin")
    if origin and origin not in settings.CORS_ORIGINS:
        await ws.close(code=4403)
        return
    await ws.accept()
    receive = None
    peer_id = room = None
    try:
        # Credentials arrive in the first message, not in the URL, so they stay out of access logs.
        hello = json.loads((await asyncio.wait_for(ws.receive_text(), 5))[:MAX_MESSAGE])
        room = together.get_room(config_id)
        role = await run_in_threadpool(_role, config_id, hello) if room and isinstance(hello, dict) else None
        if not room or not role:
            await ws.close(code=4404)
            return
        peer_id = together.free_slot(room, role)
        if peer_id is None:
            await ws.close(code=4429)
            return
        room.peers[peer_id] = {"role": role, "selected": None}
        await ws.send_json({"type": "welcome", "id": peer_id, "role": role, "expires": int(room.expires)})
        sent_state, sent_peers, polled = None, None, 0.0
        receive = asyncio.create_task(ws.receive_text())
        while together.get_room(config_id) is room:
            done, _ = await asyncio.wait({receive}, timeout=POLL_SECONDS)
            if done:
                room.peers[peer_id]["selected"] = _selection(receive.result())
                receive = asyncio.create_task(ws.receive_text())
            if time.monotonic() - polled >= POLL_SECONDS:
                polled = time.monotonic()
                state = await run_in_threadpool(_state, config_id)
                if state != sent_state:
                    sent_state = state
                    await ws.send_json({"type": "version", "version": state[0], "locked": state[1]})
            peers = [{"id": k, **v} for k, v in room.peers.items() if k != peer_id]
            if peers != sent_peers:
                sent_peers = peers
                await ws.send_json({"type": "peers", "peers": peers})
        await ws.send_json({"type": "closed"})
        await ws.close(code=4404)
    except WebSocketDisconnect:
        pass
    except (ValueError, TypeError, KeyError, TimeoutError, asyncio.TimeoutError):  # bad input, binary frame
        await ws.close(code=4400)
    finally:
        if receive:
            receive.cancel()
        if room and peer_id is not None:
            room.peers.pop(peer_id, None)

"""Open invites for designing together (task 29), and who is connected to each one."""
import hmac
import secrets
import time
from dataclasses import dataclass, field

INVITE_TTL_SECONDS = 2 * 60 * 60
MAX_PEERS = 4  # partners are limited to one less, so the owner can always get back in
MAX_ROOMS = 100


@dataclass
class Room:
    token: str
    expires: float
    peers: dict[int, dict] = field(default_factory=dict)  # peer id -> {"role", "selected"}


# shortcut: in-process memory, so one server instance and invites end on restart; move to a shared store to scale out
_rooms: dict[str, Room] = {}


def open_room(config_id: str) -> Room | None:
    """A new invite replaces the previous one, so an old link stops working."""
    for key in [k for k, r in _rooms.items() if r.expires <= time.time()]:
        _rooms.pop(key, None)
    if config_id not in _rooms and len(_rooms) >= MAX_ROOMS:
        return None
    room = _rooms[config_id] = Room(secrets.token_urlsafe(24), time.time() + INVITE_TTL_SECONDS)
    return room


def close_room(config_id: str) -> None:
    _rooms.pop(config_id, None)


def get_room(config_id: str) -> Room | None:
    room = _rooms.get(config_id)
    return room if room and room.expires > time.time() else None


def free_slot(room: Room, role: str) -> int | None:
    """The lowest free participant number (it picks the wand colour), or None when this role has no room left."""
    limit = MAX_PEERS if role == "owner" else MAX_PEERS - 1
    if sum(p["role"] == role for p in room.peers.values()) >= limit:
        return None
    return next(i for i in range(MAX_PEERS * 2) if i not in room.peers)


def invited(config_id: str, token: str | None) -> bool:
    room = get_room(config_id)
    return bool(room and token) and hmac.compare_digest(room.token.encode(), (token or "").encode())

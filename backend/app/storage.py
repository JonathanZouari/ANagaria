"""Private document storage: the `order-documents` bucket in Supabase Storage, over its REST API."""
import logging

import httpx

from . import settings
from .security import error

log = logging.getLogger("storage")
BUCKET = "order-documents"  # declared in supabase/config.jsonc


def _request(method: str, path: str, **kwargs) -> httpx.Response:
    if not (settings.SUPABASE_URL and settings.SUPABASE_SECRET_KEY):
        raise error(503, "storage_unavailable", "שמירת מסמכים עוד לא הוגדרה בשרת")
    key = settings.SUPABASE_SECRET_KEY
    headers = {"apikey": key, "Authorization": f"Bearer {key}", **kwargs.pop("headers", {})}
    try:
        return httpx.request(method, f"{settings.SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}",
                             headers=headers, timeout=20, **kwargs)
    except httpx.HTTPError as exc:
        log.error("storage %s failed: %s", method, type(exc).__name__)
        raise error(502, "storage_failed", "לא הצלחנו להגיע לאחסון המסמכים. נסו שוב.") from exc


def _code(r: httpx.Response) -> str:
    """Storage wraps some errors in HTTP 400 and puts the real status in the body."""
    try:
        return str(r.json().get("statusCode") or r.status_code)
    except ValueError:
        return str(r.status_code)


def _fail(r: httpx.Response):
    log.error("storage answered %s: %s", r.status_code, r.text[:300])
    return error(502, "storage_failed", "שמירת המסמך נכשלה. נסו שוב.")


def get(path: str) -> bytes | None:
    r = _request("GET", path)
    if r.is_success:
        return r.content
    if _code(r) == "404" and "bucket" not in r.text.lower():
        return None
    raise _fail(r)


def put_new(path: str, content: bytes, content_type: str) -> bool:
    """Never overwrites. False when a file already exists at this path."""
    r = _request("POST", path, content=content, headers={"Content-Type": content_type, "x-upsert": "false"})
    if r.is_success:
        return True
    if _code(r) == "409":
        return False
    raise _fail(r)

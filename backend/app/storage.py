"""Private Supabase Storage bucket for the carpenter's PDFs. Off unless SUPABASE_URL and SUPABASE_SECRET_KEY are set."""
import logging

import httpx

from . import settings
from .security import error

log = logging.getLogger("storage")
BUCKET = "carpenter-pdfs"


def enabled() -> bool:
    return bool(settings.SUPABASE_URL and settings.SUPABASE_SECRET_KEY)


def _request(method: str, path: str, **kwargs) -> httpx.Response:
    headers = {"apikey": settings.SUPABASE_SECRET_KEY, **kwargs.pop("headers", {})}
    try:
        return httpx.request(method, f"{settings.SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}",
                             headers=headers, timeout=20, **kwargs)
    except httpx.HTTPError as exc:
        log.error("storage %s failed: %s", method, type(exc).__name__)
        raise _failed() from exc


def _failed():
    return error(502, "storage_failed", "לא הצלחנו להגיע לאחסון הקבצים. נסו שוב בעוד רגע.")


def load(path: str) -> bytes | None:
    r = _request("GET", path)
    if r.status_code == 200:
        return r.content
    # Storage reports a missing object as HTTP 400 with "statusCode": "404" in the body.
    if r.status_code == 404 or (r.status_code == 400 and '"404"' in r.text):
        return None
    log.error("storage GET returned %s", r.status_code)
    raise _failed()


def save(path: str, content: bytes) -> None:
    r = _request("POST", path, content=content, headers={"Content-Type": "application/pdf", "x-upsert": "true"})
    if r.status_code != 200:
        log.error("storage POST returned %s", r.status_code)
        raise _failed()

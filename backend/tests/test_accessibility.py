from datetime import datetime, timedelta, timezone

from app.db import AccessibilityRequest, SessionLocal
from app.routes import public

API = "/api/v1"
REQ = {"name": "דנה כהן", "contact": "dana@example.com", "page": "designer.html", "message": "קורא המסך לא מקריא את המחיר"}


def test_create_request_public(client):
    r = client.post(f"{API}/accessibility/requests", json=REQ)
    assert r.status_code == 201, r.text
    assert isinstance(r.json()["id"], int)
    left = datetime.fromisoformat(r.json()["due_at"]) - datetime.now(timezone.utc)
    assert timedelta(days=59, hours=23) < left <= timedelta(days=60)


def test_open_request_becomes_overdue_after_60_days(client, admin_headers):
    rid = client.post(f"{API}/accessibility/requests", json=REQ).json()["id"]

    def row():
        return next(x for x in client.get(f"{API}/admin/accessibility/requests", headers=admin_headers).json() if x["id"] == rid)

    assert row()["overdue"] is False
    with SessionLocal() as db:
        db.get(AccessibilityRequest, rid).created_at = datetime.now(timezone.utc) - timedelta(days=61)
        db.commit()
    assert row()["overdue"] is True
    client.patch(f"{API}/admin/accessibility/requests/{rid}", json={"status": "handled"}, headers=admin_headers)
    assert row()["overdue"] is False


def test_create_request_validation(client):
    r = client.post(f"{API}/accessibility/requests", json={**REQ, "message": "x"})
    assert r.status_code == 422
    assert r.json()["fields"][0]["field"] == "message"


def test_admin_lists_and_marks_handled(client, admin_headers):
    rid = client.post(f"{API}/accessibility/requests", json={**REQ, "message": "הכפתור לא נגיש במקלדת"}).json()["id"]
    rows = client.get(f"{API}/admin/accessibility/requests", headers=admin_headers).json()
    row = next(x for x in rows if x["id"] == rid)
    assert row["status"] == "open" and row["contact"] == REQ["contact"] and row["created_at"]
    assert rows[0]["id"] >= rows[-1]["id"]  # newest first
    r = client.patch(f"{API}/admin/accessibility/requests/{rid}", json={"status": "handled"}, headers=admin_headers)
    assert r.status_code == 200
    rows = client.get(f"{API}/admin/accessibility/requests", headers=admin_headers).json()
    assert next(x for x in rows if x["id"] == rid)["status"] == "handled"


def test_patch_rejects_unknown_status(client, admin_headers):
    rid = client.post(f"{API}/accessibility/requests", json=REQ).json()["id"]
    r = client.patch(f"{API}/admin/accessibility/requests/{rid}", json={"status": "deleted"}, headers=admin_headers)
    assert r.status_code == 422
    assert client.patch(f"{API}/admin/accessibility/requests/999999", json={"status": "handled"}, headers=admin_headers).status_code == 404


def test_customer_cannot_list(client, customer):
    assert client.get(f"{API}/admin/accessibility/requests", headers=customer).status_code == 403
    assert client.get(f"{API}/admin/accessibility/requests").status_code == 401


def test_create_request_rate_limited(client):
    limiter = public.a11y_limiter
    saved = limiter.per_minute
    limiter.per_minute, limiter.hits = 1, type(limiter.hits)(limiter.hits.default_factory)
    try:
        assert client.post(f"{API}/accessibility/requests", json=REQ).status_code == 201
        assert client.post(f"{API}/accessibility/requests", json=REQ).status_code == 429
    finally:
        limiter.per_minute, limiter.hits = saved, type(limiter.hits)(limiter.hits.default_factory)

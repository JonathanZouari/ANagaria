"""The carpenter's production PDF: who may get it, when, and that it is saved once and never overwritten."""
import os
import uuid

import httpx
import pytest
from sqlalchemy import select

from app import documents, settings, storage
from app.db import AuditEvent, SessionLocal

from .test_flow import API, new_design, pay


@pytest.fixture
def bucket(monkeypatch):
    files = {}

    def put_new(path, content, content_type):
        assert content_type == "application/pdf"
        return files.setdefault(path, content) is content

    monkeypatch.setattr(storage, "get", files.get)
    monkeypatch.setattr(storage, "put_new", put_new)
    return files


def order_for(client, customer, admin_headers, paid=True, **design):
    conf = new_design(client, customer, **design)
    order = client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer).json()
    if paid:
        order = client.post(f"{API}/admin/orders/{order['id']}/review", json={"notes": "קיר עקום, להשאיר 2 ס״מ"}, headers=admin_headers).json()
        assert pay(client, order).json()["result"] == "paid"
    return order


def test_pdf_is_created_once_and_saved(client, customer, admin_headers, bucket, monkeypatch):
    order = order_for(client, customer, admin_headers)
    url = f"{API}/admin/orders/{order['id']}/pdf"
    first = client.post(url, headers=admin_headers)
    assert first.status_code == 200 and first.headers["content-type"] == "application/pdf"
    assert first.content.startswith(b"%PDF")
    assert bucket == {f"orders/{order['id']}/spec-v1.pdf": first.content}
    monkeypatch.setattr(documents, "render", lambda *a: pytest.fail("must return the saved file"))
    assert client.post(url, headers=admin_headers).content == first.content
    with SessionLocal() as db:
        events = db.scalars(select(AuditEvent).where(AuditEvent.action == "order.pdf", AuditEvent.resource == f"order:{order['id']}")).all()
    assert len(events) == 1


def test_simultaneous_requests_return_the_saved_file(client, customer, admin_headers, bucket, monkeypatch):
    order = order_for(client, customer, admin_headers)
    answers = iter([None, b"%PDF saved by the other request"])
    monkeypatch.setattr(storage, "get", lambda path: next(answers))
    monkeypatch.setattr(storage, "put_new", lambda *a: False)
    r = client.post(f"{API}/admin/orders/{order['id']}/pdf", headers=admin_headers)
    assert r.content == b"%PDF saved by the other request"


def test_only_the_carpenter_and_only_when_paid(client, customer, admin_headers, bucket):
    order = order_for(client, customer, admin_headers, paid=False)
    url = f"{API}/admin/orders/{order['id']}/pdf"
    assert client.post(url, headers=customer).status_code == 403
    assert client.post(url).status_code == 401
    r = client.post(url, headers=admin_headers)
    assert (r.status_code, r.json()["code"]) == (409, "not_final")
    assert bucket == {}


def test_content_covers_every_wall_and_cell(client, customer, admin_headers, bucket):
    order = order_for(client, customer, admin_headers, category="walkin")
    view = client.get(f"{API}/admin/orders/{order['id']}", headers=admin_headers).json()
    parts = dict(documents.sections(view, {"oak": "אלון טבעי"}, "ref-1"))
    data = view["current"]["data"]
    assert len(parts["חלוקה פנימית, משמאל לימין בשרטוט"]) == sum(len(w["cells"]) for w in data["walls"])
    assert ("חומר", "אלון טבעי") in parts["מידות וחומרים"]
    assert parts["מחיר ותשלום"][-1] == ("אסמכתת תשלום", "ref-1")
    assert parts["הערת הנגר"] == [("הערה", "קיר עקום, להשאיר 2 ס״מ")]


def test_very_long_note_still_renders(client, customer, admin_headers, bucket):
    order = order_for(client, customer, admin_headers)
    view = client.get(f"{API}/admin/orders/{order['id']}", headers=admin_headers).json()
    view["carpenter_note"] = "הערה ארוכה מאוד עם emoji 🙂 ומידה 120.5 ס״מ. " * 45
    assert documents.render(view, {}, "").startswith(b"%PDF")


def test_storage_problems_are_reported(client, customer, admin_headers, monkeypatch):
    order = order_for(client, customer, admin_headers)
    url = f"{API}/admin/orders/{order['id']}/pdf"
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    assert client.post(url, headers=admin_headers).status_code == 503
    monkeypatch.setattr(settings, "SUPABASE_URL", "http://storage.test")
    monkeypatch.setattr(settings, "SUPABASE_SECRET_KEY", "top-secret")
    for reply in (httpx.Response(500, text="boom"), httpx.Response(400, json={"statusCode": "404", "error": "Bucket not found"})):
        monkeypatch.setattr(httpx, "request", lambda *a, **k: reply)
        r = client.post(url, headers=admin_headers)
        assert r.status_code == 502 and "top-secret" not in r.text

    def down(*a, **k):
        raise httpx.ConnectError("no route")
    monkeypatch.setattr(httpx, "request", down)
    assert client.post(url, headers=admin_headers).status_code == 502


@pytest.mark.skipif(not os.environ.get("SUPABASE_URL"), reason="needs a running Supabase Storage")
def test_real_storage_is_private_and_never_overwrites():
    path = f"tests/{uuid.uuid4().hex}.pdf"
    assert storage.get(path) is None
    assert storage.put_new(path, b"%PDF-1 first", "application/pdf") is True
    assert storage.put_new(path, b"%PDF-1 second", "application/pdf") is False
    assert storage.get(path) == b"%PDF-1 first"
    base = f"{settings.SUPABASE_URL}/storage/v1/object"
    assert not httpx.get(f"{base}/public/{storage.BUCKET}/{path}").is_success
    assert not httpx.get(f"{base}/{storage.BUCKET}/{path}").is_success

"""Migration stays in sync with the models, and the carpenter's PDF is private, built once and stored. No network."""
from pathlib import Path

import httpx
import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

from app import settings, storage
from app.db import Base

from .test_flow import API, new_design

SQL = " ".join("\n".join(p.read_text(encoding="utf-8") for p in sorted(
    (Path(__file__).parents[2] / "supabase" / "migrations").glob("*.sql"))).split())


@pytest.mark.parametrize("table", Base.metadata.sorted_tables, ids=lambda t: t.name)
def test_migration_matches_models_and_locks_the_table(table):
    for ddl in [CreateTable(table), *map(CreateIndex, table.indexes)]:
        assert " ".join(str(ddl.compile(dialect=postgresql.dialect())).split()) in SQL
    assert f"ALTER TABLE {table.name} ENABLE ROW LEVEL SECURITY;" in SQL


def test_new_tables_start_closed_to_the_public_api():
    for kind in ("TABLES", "SEQUENCES", "FUNCTIONS"):
        assert f"ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON {kind} FROM anon, authenticated;" in SQL


@pytest.fixture
def bucket(monkeypatch):
    """A fake Supabase Storage that keeps files in a dict."""
    files, state = {}, {"down": False}

    def request(method, url, headers, content=None, timeout=None):
        assert headers["apikey"] == "sb_secret_test"
        if state["down"]:
            raise httpx.ConnectError("down")
        if method == "POST":
            files[url] = content
            return httpx.Response(200, json={})
        return httpx.Response(200, content=files[url]) if url in files else httpx.Response(400, json={"statusCode": "404"})

    monkeypatch.setattr(settings, "SUPABASE_URL", "https://x.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_SECRET_KEY", "sb_secret_test")
    monkeypatch.setattr(storage.httpx, "request", request)
    return files, state


def submitted(client, customer):
    conf = new_design(client, customer)
    return client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer).json()


def test_pdf_only_for_carpenter_after_approval_and_stored_once(client, customer, admin_headers, bucket):
    files, state = bucket
    order = submitted(client, customer)
    url = f"{API}/admin/orders/{order['id']}/pdf"
    assert client.get(url, headers=admin_headers).status_code == 409
    client.post(f"{API}/admin/orders/{order['id']}/review", json={"notes": "מאושר"}, headers=admin_headers)
    assert client.get(url).status_code == 401
    assert client.get(url, headers=customer).status_code == 403
    assert not files

    first = client.get(url, headers=admin_headers)
    assert first.status_code == 200 and first.content.startswith(b"%PDF")
    assert list(files) == [f"https://x.supabase.co/storage/v1/object/carpenter-pdfs/{order['config_id']}/v1.pdf"]
    files[next(iter(files))] = b"%PDF stored copy"
    assert client.get(url, headers=admin_headers).content == b"%PDF stored copy"

    state["down"] = True
    failed = client.get(url, headers=admin_headers)
    assert failed.status_code == 502 and failed.json()["code"] == "storage_failed"


def test_pdf_works_without_supabase(client, customer, admin_headers):
    order = submitted(client, customer)
    client.post(f"{API}/admin/orders/{order['id']}/review", json={}, headers=admin_headers)
    assert client.get(f"{API}/admin/orders/{order['id']}/pdf", headers=admin_headers).content.startswith(b"%PDF")


def test_change_password(client):
    person = {"name": "דנה", "email": "pw@example.com", "phone": "050-0000000", "password": "initial-pass"}
    headers = {"Authorization": "Bearer " + client.post(f"{API}/auth/register", json=person).json()["token"]}
    new = {"current": "initial-pass", "new": "my-own-pass"}
    assert client.post(f"{API}/auth/password", json=new).status_code == 401
    assert client.post(f"{API}/auth/password", json={**new, "current": "wrong"}, headers=headers).status_code == 422
    assert client.post(f"{API}/auth/password", json=new, headers=headers).status_code == 200
    login = lambda p: client.post(f"{API}/auth/login", json={"email": person["email"], "password": p}).status_code  # noqa: E731
    assert (login("initial-pass"), login("my-own-pass")) == (401, 200)

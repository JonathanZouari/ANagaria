import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app import security, settings
from app.db import User
from app.routes import public

API = "/api/v1"


def request_from(forwarded: str) -> Request:
    return Request({"type": "http", "headers": [(b"x-forwarded-for", forwarded.encode())], "client": ("10.0.0.1", 1)})


def test_forged_forwarded_header_is_ignored(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", 0)
    assert security.client_ip(request_from("1.2.3.4")) == "10.0.0.1"
    # Behind one proxy only the entry that proxy appended counts.
    monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", 1)
    assert security.client_ip(request_from("1.2.3.4, 203.0.113.9")) == "203.0.113.9"


def test_a_second_header_line_cannot_override_the_proxy_entry(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", 1)
    headers = [(b"x-forwarded-for", b"6.6.6.6"), (b"x-forwarded-for", b"203.0.113.9")]
    assert security.client_ip(Request({"type": "http", "headers": headers})) == "203.0.113.9"


def test_new_accounts_share_the_ip_quota_for_ai_calls():
    limiter, request = security.RateLimiter(2), request_from("")
    security.limit_ai(limiter, request, User(id=1))
    security.limit_ai(limiter, request, User(id=2))
    with pytest.raises(HTTPException) as blocked:
        security.limit_ai(limiter, request, User(id=3))
    assert blocked.value.status_code == 429


def test_login_and_register_are_rate_limited(client, monkeypatch):
    monkeypatch.setattr(public, "limiter", security.RateLimiter(2))
    body = {"email": "nobody@example.com", "password": "wrong-password"}
    codes = [client.post(f"{API}/auth/login", json=body, headers={"X-Forwarded-For": f"9.9.9.{i}"}).status_code
             for i in range(3)]
    assert codes == [401, 401, 429]
    assert client.post(f"{API}/auth/register", json={**body, "name": "בדיקה", "phone": "050-0000000"}).status_code == 429


def test_sandbox_payment_is_blocked_outside_development(client, monkeypatch):
    monkeypatch.setattr(settings, "IS_DEV", False)
    assert client.get(f"{API}/payments/sandbox/sbx_any").status_code == 503
    done = client.post(f"{API}/payments/sandbox/sbx_any/complete", data={"outcome": "succeeded"})
    assert done.status_code == 503

"""Sign-in: private admin password setup, password change, session revocation and guessing limits."""
import logging

import pytest
from sqlalchemy import select, update

from app import seed, set_admin_password, settings
from app.db import SessionLocal, User
from app.routes import public
from app.security import verify_password

from .conftest import auth

EMAIL, SECRET = "carpenter@example.com", "a private phrase"


def answers(monkeypatch, *passwords, email=EMAIL, tty=True):
    values = iter(passwords)
    monkeypatch.setattr("builtins.input", lambda _="": email)
    monkeypatch.setattr(set_admin_password, "getpass", lambda _="": next(values))
    monkeypatch.setattr(set_admin_password.sys.stdin, "isatty", lambda: tty, raising=False)


def login(client, email, password):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def find(email):
    with SessionLocal() as db:
        return db.scalars(select(User).where(User.email == email)).first()


def test_admin_sets_a_private_password(client, monkeypatch, capsys, caplog):
    caplog.set_level(logging.DEBUG)
    answers(monkeypatch, SECRET, SECRET)
    assert set_admin_password.main() == 0
    out = capsys.readouterr()
    assert SECRET not in out.out + out.err + caplog.text
    r = login(client, EMAIL, SECRET)
    assert r.status_code == 200 and r.json()["user"]["role"] == "admin"


def test_running_again_replaces_password_and_ends_sessions(client, monkeypatch):
    answers(monkeypatch, SECRET, SECRET)
    set_admin_password.main()
    old = auth(login(client, EMAIL, SECRET).json()["token"])
    answers(monkeypatch, "another phrase", "another phrase")
    assert set_admin_password.main() == 0
    assert login(client, EMAIL, SECRET).status_code == 401
    assert client.get("/api/v1/auth/me", headers=old).status_code == 401


@pytest.mark.parametrize("typed", [("short",), ("long enough 1", "long enough 2")])
def test_bad_password_is_asked_again(client, monkeypatch, typed):
    answers(monkeypatch, *typed, SECRET, SECRET)
    assert set_admin_password.main() == 0
    assert verify_password(SECRET, find(EMAIL).password_hash)


def test_refuses_without_a_terminal(client, monkeypatch):
    answers(monkeypatch, SECRET, SECRET, email="piped@example.com", tty=False)
    assert set_admin_password.main() == 1
    assert find("piped@example.com") is None


def test_customer_account_is_not_promoted(client, customer, monkeypatch):
    email = client.get("/api/v1/auth/me", headers=customer).json()["email"]
    answers(monkeypatch, SECRET, SECRET, email=email)
    assert set_admin_password.main() == 1
    assert find(email).role == "customer"


def test_server_never_invents_an_admin_password(client, monkeypatch, caplog):
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "new@example.com")
    monkeypatch.setattr(settings, "ADMIN_PASSWORD", "")
    with SessionLocal() as db:
        db.execute(update(User).values(role="customer"))  # as on a new site, with no admin yet; rolled back below
        seed._ensure_admin(db)
        assert db.scalars(select(User).where(User.role == "admin")).first() is None
        db.rollback()
    assert "set_admin_password" in caplog.text


def test_change_password(client, customer):
    email = client.get("/api/v1/auth/me", headers=customer).json()["email"]
    url = "/api/v1/auth/password"
    r = client.post(url, json={"current": "wrong-pass", "new": "brand-new-pass"}, headers=customer)
    assert (r.status_code, r.json()["code"]) == (422, "wrong_password")  # not 401: the browser would sign the user out
    assert client.post(url, json={"current": "secret-pass", "new": "short"}, headers=customer).status_code == 422
    assert client.post(url, json={"current": "x", "new": "brand-new-pass"}).status_code == 401
    r = client.post(url, json={"current": "secret-pass", "new": "brand-new-pass"}, headers=customer)
    assert r.status_code == 200
    assert client.get("/api/v1/auth/me", headers=customer).status_code == 401  # other sessions end
    assert client.get("/api/v1/auth/me", headers=auth(r.json()["token"])).status_code == 200
    assert login(client, email, "secret-pass").status_code == 401
    assert login(client, email, "brand-new-pass").status_code == 200


def test_password_guessing_is_limited(client, customer, monkeypatch):
    email = client.get("/api/v1/auth/me", headers=customer).json()["email"]
    monkeypatch.setattr(public.login_limiter, "per_minute", 3)
    codes = [client.post("/api/v1/auth/login", json={"email": email, "password": "nope-nope"},
                         headers={"X-Forwarded-For": f"10.0.0.{i}"}).status_code for i in range(4)]
    assert codes == [401, 401, 401, 429]  # changing the address does not help


@pytest.mark.parametrize("token", ["x.y.z", "1.abc.sig", "1.99999999999.bad", ""])
def test_broken_tokens_are_rejected(client, token):
    assert client.get("/api/v1/auth/me", headers=auth(token)).status_code == 401

"""Read-only share links (task #10)."""
from datetime import timedelta

from sqlalchemy import select

from app import services
from app.db import ShareLink, SessionLocal, now
from app.routes import shared as shared_routes
from app.security import RateLimiter

API = "/api/v1"


def new_design(client, headers=None):
    r = client.post(f"{API}/configurations", json={"category": "wardrobe"}, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


def share(client, conf, headers):
    r = client.post(f"{API}/configurations/{conf['id']}/share", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def token_of(link: dict) -> str:
    return link["url"].split("t=", 1)[1]


def test_guest_holding_the_draft_can_share_and_the_link_shows_it(client):
    conf = new_design(client)
    link = share(client, conf, {"X-Guest-Token": conf["guest_token"]})
    assert link["url"].endswith(f"/shared.html?t={token_of(link)}") and link["expires_at"]
    r = client.get(f"{API}/shared/{token_of(link)}")  # anonymous: no auth header at all
    assert r.status_code == 200
    body = r.json()
    assert body["data"]["height"] == conf["data"]["height"]
    assert body["quote"]["available"] is True and body["quote"]["total"] > 0


def test_cannot_share_a_design_you_cannot_read(client, customer):
    conf = new_design(client)
    assert client.post(f"{API}/configurations/{conf['id']}/share").status_code == 404  # no token
    assert client.post(f"{API}/configurations/{conf['id']}/share", headers={"X-Guest-Token": "nope"}).status_code == 404
    mine = new_design(client, customer)
    other = client.post(f"{API}/auth/register", json={"name": "אחר", "email": "share-other@example.com",
                                                      "phone": "050-1111111", "password": "secret-pass"}).json()
    assert client.post(f"{API}/configurations/{mine['id']}/share",
                       headers={"Authorization": f"Bearer {other['token']}"}).status_code == 404


def test_shared_view_leaks_nothing_internal(client):
    conf = new_design(client)
    link = share(client, conf, {"X-Guest-Token": conf["guest_token"]})
    r = client.get(f"{API}/shared/{token_of(link)}")
    assert set(r.json()) == {"data", "expires_at", "updated_at", "quote"}
    assert set(r.json()["quote"]) == {"available", "currency", "total", "lines"}
    text = r.text
    assert conf["guest_token"] not in text and conf["id"] not in text
    assert "owner" not in text and "missing" not in text


def test_link_shows_the_latest_version_of_the_design(client):
    conf = new_design(client)
    g = {"X-Guest-Token": conf["guest_token"]}
    t = token_of(share(client, conf, g))
    before = client.get(f"{API}/shared/{t}").json()["data"]["height"]
    r = client.patch(f"{API}/configurations/{conf['id']}", headers=g,
                     json={"expected_version": conf["version"], "op": "set_dimensions", "args": {"height": before - 100}})
    assert r.status_code == 200
    assert client.get(f"{API}/shared/{t}").json()["data"]["height"] == before - 100


def test_expired_link_is_gone(client):
    conf = new_design(client)
    t = token_of(share(client, conf, {"X-Guest-Token": conf["guest_token"]}))
    with SessionLocal() as db:  # SQLite hands datetimes back without tzinfo: the check must still work
        link = db.scalars(select(ShareLink).where(ShareLink.token_hash == services._token_hash(t))).one()
        link.expires_at = now() - timedelta(seconds=1)
        db.commit()
    r = client.get(f"{API}/shared/{t}")
    assert r.status_code == 410 and r.json()["code"] == "link_expired"


def test_unknown_token_is_404(client):
    assert client.get(f"{API}/shared/does-not-exist").status_code == 404


def test_only_a_hash_is_stored(client):
    conf = new_design(client)
    t = token_of(share(client, conf, {"X-Guest-Token": conf["guest_token"]}))
    with SessionLocal() as db:
        hashes = set(db.scalars(select(ShareLink.token_hash)))
    assert t not in hashes and services._token_hash(t) in hashes


def test_share_token_is_read_only_and_not_a_guest_token(client):
    conf = new_design(client)
    t = token_of(share(client, conf, {"X-Guest-Token": conf["guest_token"]}))
    bad = {"X-Guest-Token": t}
    assert client.get(f"{API}/configurations/{conf['id']}", headers=bad).status_code == 404
    patch = client.patch(f"{API}/configurations/{conf['id']}", headers=bad,
                         json={"expected_version": conf["version"], "op": "set_dimensions", "args": {"height": 2000}})
    assert patch.status_code == 404
    assert client.post(f"{API}/configurations/{conf['id']}/share", headers=bad).status_code == 404  # cannot mint more links
    assert client.get(f"{API}/shared/{t}").json()["data"]["height"] == conf["data"]["height"]  # unchanged


def test_missing_price_rule_is_unavailable_never_zero(client, monkeypatch):
    conf = new_design(client)
    t = token_of(share(client, conf, {"X-Guest-Token": conf["guest_token"]}))
    monkeypatch.setattr(services.pricing, "calculate", lambda *a, **k: {
        "available": False, "currency": "ILS", "missing": ["body_per_m2"], "total": None, "lines": [{"label": "x", "amount": 5}]})
    q = client.get(f"{API}/shared/{t}").json()["quote"]
    assert q == {"available": False, "currency": "ILS", "total": None, "lines": []}


def test_viewing_is_rate_limited(client, monkeypatch):
    monkeypatch.setattr(shared_routes, "view_limiter", RateLimiter(2))
    codes = [client.get(f"{API}/shared/does-not-exist").status_code for _ in range(3)]
    assert codes == [404, 404, 429]

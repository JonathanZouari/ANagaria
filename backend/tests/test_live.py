"""Live call endpoint: the key stays on the server, only an editor of the design may call, OpenAI errors are friendly."""
import httpx
import pytest

from app import live, settings
from app.security import RateLimiter

API = "/api/v1"
OFFER = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\n"
ANSWER = "v=0\r\no=- 3 4 IN IP4 127.0.0.1\r\ns=answer\r\n"


class FakeResponse:
    def __init__(self, status, body):
        self.status_code, self._body = status, body

    def json(self):
        return self._body


@pytest.fixture
def openai(monkeypatch):
    calls = []
    reply = {"value": FakeResponse(201, {"session": {"id": "live_1"}, "transport": {"type": "webrtc", "sdp": ANSWER}})}

    def post(url, **kw):
        calls.append({"url": url, **kw})
        if isinstance(reply["value"], Exception):
            raise reply["value"]
        return reply["value"]

    monkeypatch.setattr(live.httpx, "post", post)
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-key-123")
    monkeypatch.setattr(live, "limiter", RateLimiter(100, window=3600))
    return calls, reply


def new_conf(client):
    return client.post(f"{API}/configurations", json={"category": "wardrobe"}).json()


def start(client, conf, **body):
    return client.post(f"{API}/live/session", json={"config_id": conf["id"], "sdp": OFFER, **body},
                       headers={"X-Guest-Token": conf["guest_token"]})


def test_session_is_created_with_the_server_key(client, openai):
    calls, _ = openai
    r = start(client, new_conf(client), address="feminine")
    assert r.status_code == 200 and r.json() == {"sdp": ANSWER, "max_seconds": settings.LIVE_MAX_MINUTES * 60}
    sent = calls[0]
    assert sent["url"] == "https://api.openai.com/v1/live/sessions"
    assert sent["headers"]["Authorization"] == "Bearer sk-test-key-123"
    session = sent["json"]["session"]
    assert session["model"] == "gpt-live-1.2" and session["audio"]["output"]["voice"] == "marin"
    assert session["delegation"] == {"type": "client"} and "store" not in session  # store defaults to false
    assert "feminine singular" in session["instructions"] and sent["json"]["transport"] == {"type": "webrtc", "sdp": OFFER}
    assert "sk-test" not in r.text


def test_only_someone_who_may_edit_the_design_can_call(client, openai):
    calls, _ = openai
    conf = new_conf(client)
    r = client.post(f"{API}/live/session", json={"config_id": conf["id"], "sdp": OFFER}, headers={"X-Guest-Token": "wrong"})
    assert r.status_code in (403, 404) and not calls


def test_bad_offer_is_refused(client, openai):
    calls, _ = openai
    conf = new_conf(client)
    for sdp in ("hello", "x" * 30_000):
        assert start(client, conf, sdp=sdp).status_code == 422
    assert start(client, conf, address="robot").status_code == 422
    assert not calls


def test_openai_errors_become_a_friendly_503(client, openai, caplog):
    _, reply = openai
    conf = new_conf(client)
    reply["value"] = FakeResponse(401, {"error": {"code": "invalid_api_key", "message": "Incorrect API key provided: sk-tes****-123"}})
    r = start(client, conf)
    assert r.status_code == 503 and r.json()["code"] == "live_unavailable" and "sk-" not in r.text
    assert "sk-tes" not in caplog.text and "invalid_api_key" in caplog.text
    reply["value"] = FakeResponse(429, {})
    assert start(client, conf).json()["code"] == "live_busy"
    reply["value"] = httpx.ConnectError("down")
    assert start(client, conf).status_code == 503
    reply["value"] = FakeResponse(201, {"transport": {}})
    assert start(client, conf).status_code == 503


def test_no_key_or_switched_off_means_unavailable(client, openai, monkeypatch):
    calls, _ = openai
    conf = new_conf(client)
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    assert start(client, conf).status_code == 503
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-x")
    monkeypatch.setattr(settings, "LIVE_ENABLED", False)
    assert start(client, conf).status_code == 503 and not calls


def test_sessions_per_hour_are_limited(client, openai, monkeypatch):
    monkeypatch.setattr(live, "limiter", RateLimiter(2, window=3600))
    conf = new_conf(client)
    assert [start(client, conf).status_code for _ in range(3)] == [200, 200, 429]

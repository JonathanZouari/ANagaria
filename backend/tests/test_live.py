"""Live call tests: the OpenAI session and its sideband are scripted fakes (no network, no cost)."""
import asyncio
import json
import time

import pytest

from app import live, settings
from app.db import Conversation, LiveCall, SessionLocal

API = "/api/v1"
SDP = "v=0 fake browser offer"


class FakeWS:
    """Plays events to the supervisor, records what it sends, and closes the session when asked to."""

    def __init__(self, events=()):
        self.q, self.sent, self.n = asyncio.Queue(), [], 0
        for e in events:
            self.push(e)

    def push(self, e):
        self.n += 1
        self.q.put_nowait({"event_id": f"e{self.n}", **e})

    async def recv(self):
        return json.dumps(await self.q.get())

    async def send(self, raw):
        msg = json.loads(raw)
        self.sent.append(msg)
        if msg["type"] == "session.close":
            self.push({"type": "session.closed", "reason": "close_requested"})

    async def close(self):
        pass

    def results(self):
        return [json.loads(m["item"]["output"]) for m in self.sent if m["type"] == "response.item.create"]


def said(who, text, start, end):
    return {"type": f"session.{'input' if who == 'me' else 'output'}_transcript.delta", "delta": text, "start_ms": start, "end_ms": end}


def tool(name, args=None, did="d1", done="response.completed"):
    return [{"type": "response.event", "delegation_id": did, "event": {"type": "response.output_item.done", "item": {
                "type": "function_call", "call_id": f"c-{name}", "name": name, "arguments": json.dumps(args or {})}}},
            {"type": "response.event", "delegation_id": did, "event": {"type": done}}]


CLOSED = {"type": "session.closed", "reason": "close_requested"}


@pytest.fixture
def conf(client):
    return client.post(f"{API}/configurations", json={"category": "wardrobe"}).json()


def headers(conf):
    return {"X-Guest-Token": conf["guest_token"]}


def view(client, conf):
    return client.get(f"{API}/configurations/{conf['id']}", headers=headers(conf)).json()


def supervise(conf, events, **state):
    call = live.Call(conf["id"], None, "none", conf["version"])
    for k, v in state.items():
        setattr(call, k, v)

    async def go():
        ws = FakeWS(events)
        await asyncio.wait_for(live.supervise(call, ws), 10)
        return ws
    return call, asyncio.run(go())


@pytest.fixture
def provider(monkeypatch):
    """Live calls switched on, with a fake provider. Returns the list of opened sidebands."""
    opened = []

    async def create(sdp, design):
        assert sdp == SDP and design["design"]["walls"]
        return {"session": {"id": "live_1"}, "transport": {"sdp": "answer"}}

    async def attach(_):
        opened.append(FakeWS())
        return opened[-1]
    monkeypatch.setattr(settings, "LIVE_ENABLED", True)
    monkeypatch.setattr(live, "create_session", create)
    monkeypatch.setattr(live, "attach", attach)
    live.CALLS.clear()
    with SessionLocal() as db:
        db.query(LiveCall).delete()
        db.commit()
    return opened


def start(client, conf, **extra):
    return client.post(f"{API}/agent/live", json={"config_id": conf["id"], "sdp": SDP, **extra}, headers=headers(conf))


def wait_end(client, conf, call_id):
    for _ in range(60):
        s = client.get(f"{API}/agent/live/{call_id}", headers=headers(conf)).json()
        if s["state"] == "ended":
            time.sleep(0.2)  # the transcript is saved right after
            return s
        time.sleep(0.1)
    raise AssertionError("call did not end")


# ---------- tools ----------

def test_confirmed_change_goes_through_the_shared_design(client, conf):
    call, ws = supervise(conf, [*tool("set_appearance", {"doors": "sliding", "customer_confirmed": True}), CLOSED])
    after = view(client, conf)
    assert after["data"]["doors"] == "sliding" and after["version"] == conf["version"] + 1 == call.version
    assert ws.results()[0]["ok"] and ws.results()[0]["quote"]["total"] == after["quote"]["total"]
    assert ws.sent[-1]["type"] == "response.create"


@pytest.mark.parametrize("flag", [{}, {"customer_confirmed": False}, {"customer_confirmed": "true"}])
def test_change_without_confirmation_is_refused(client, conf, flag):
    _, ws = supervise(conf, [*tool("set_dimensions", {"width_cm": 240, **flag}), CLOSED])
    assert "error" in ws.results()[0]
    assert view(client, conf)["version"] == conf["version"]


def test_interrupted_request_changes_nothing(client, conf):
    _, ws = supervise(conf, [*tool("set_appearance", {"doors": "none", "customer_confirmed": True}, done="response.cancelled"), CLOSED])
    assert ws.sent == [] and view(client, conf)["version"] == conf["version"]


def test_replayed_event_runs_once(client, conf):
    events = tool("set_appearance", {"doors": "none", "customer_confirmed": True})
    replay = [{**e, "event_id": f"same{i}"} for i, e in enumerate(events)]
    supervise(conf, [*replay, *replay, CLOSED])
    assert view(client, conf)["version"] == conf["version"] + 1


def test_bad_tool_input_is_an_error_not_a_crash(conf):
    call = live.Call(conf["id"], None, "none", 1)
    for name, raw in [("set_dimensions", "not json"), ("set_dimensions", "[]"), ("no_such_tool", "{}"),
                      ("set_dimensions", '{"width_cm": 99999, "customer_confirmed": true}')]:
        assert "error" in live.run_tool(call, name, raw), (name, raw)
    call.tool_calls = live.MAX_TOOL_CALLS
    assert "error" in live.run_tool(call, "get_design", "{}")


# ---------- limits ----------

def test_off_topic_warns_then_ends(conf):
    call = live.Call(conf["id"], None, "none", 1)
    call.hear("me", "מי תזכה באליפות?", 0, 900)
    assert "First time" in live.run_tool(call, "report_off_topic", "{}")["instruction"]
    live.run_tool(call, "report_off_topic", "{}")
    assert call.warnings == 1 and call.goodbye_at is None, "the same words reported twice count once"
    call.hear("me", "אז מתכון לעוגה", 5000, 6000)
    assert "Second time" in live.run_tool(call, "report_off_topic", "{}")["instruction"]
    assert call.end_reason() is None, "she gets to say goodbye"
    call.goodbye_at -= 10
    call.last_output = call.goodbye_at + 5
    assert call.end_reason() == "off_topic"


def test_goodbye_that_is_never_spoken_still_ends(conf):
    call = live.Call(conf["id"], None, "none", 1)
    call.goodbye_at = time.monotonic() - 16
    assert call.end_reason() == "off_topic"


@pytest.mark.parametrize("state, reason", [
    ({"t0": time.monotonic() - 10_000}, "time_limit"), ({"last_voice": time.monotonic() - 10_000}, "silence")])
def test_server_closes_the_session(conf, state, reason):
    call, ws = supervise(conf, [], **state)
    assert [m["type"] for m in ws.sent] == ["session.close"] and call.reason == reason


def test_wrap_up_notice_before_the_limit(conf, monkeypatch):
    monkeypatch.setattr(settings, "LIVE_MAX_SECONDS", 15)
    _, ws = supervise(conf, [said("noa", "שלום", 0, 100), CLOSED])
    assert [m["type"] for m in ws.sent] == ["session.instructions.append"]


# ---------- captions ----------

def test_overlapping_speech_keeps_two_captions(conf):
    call = live.Call(conf["id"], None, "none", 1)
    for who, t, a, b in [("me", "ומה הרו", 0, 900), ("noa", "אני", 800, 1000), ("me", "חב?", 900, 1200), ("noa", " רואה", 1000, 1300),
                         ("me", "תודה", 9000, 9500)]:
        call.hear(who, t, a, b)
    assert [(t["who"], t["text"]) for t in call.turns] == [("me", "ומה הרוחב?"), ("noa", "אני רואה"), ("me", "תודה")]


# ---------- routes ----------

def test_off_by_default(client, conf):
    assert client.get(f"{API}/agent/live").json()["enabled"] is False
    assert start(client, conf).status_code == 503


def test_call_ends_and_keeps_only_the_transcript(client, conf, provider):
    r = start(client, conf).json()
    assert r["sdp"] == "answer" and "live_1" not in json.dumps(r)
    ws = provider[0]
    client.portal.call(ws.push, said("me", "אני רוצה ארון", 0, 900))
    client.portal.call(ws.push, CLOSED)
    assert wait_end(client, conf, r["id"])["reason"] == "customer"
    with SessionLocal() as db:
        messages = db.get(Conversation, r["conversation_id"]).messages
        assert db.get(LiveCall, r["id"]).reason == "customer"
    assert [m["role"] for m in messages] == ["user", "assistant"] and "לקוח: אני רוצה ארון" in messages[0]["content"][0]["text"]


def test_only_the_owner_can_start_or_watch(client, conf, provider):
    other = client.post(f"{API}/configurations", json={"category": "wardrobe"}).json()
    r = client.post(f"{API}/agent/live", json={"config_id": conf["id"], "sdp": SDP}, headers=headers(other))
    assert r.status_code == 404 and provider == []
    call_id = start(client, conf).json()["id"]
    assert client.get(f"{API}/agent/live/{call_id}", headers=headers(other)).status_code == 404
    assert start(client, conf).json()["code"] == "live_active"
    client.portal.call(provider[0].push, CLOSED)
    wait_end(client, conf, call_id)


def test_daily_quota(client, conf, provider, monkeypatch):
    monkeypatch.setattr(settings, "LIVE_DAILY_CALLS", 0)
    assert start(client, conf).json()["code"] == "live_quota" and provider == []


def test_failed_start_is_hebrew_and_free(client, conf, provider, monkeypatch):
    async def refuse(*_):
        raise ConnectionError("session refused")
    monkeypatch.setattr(live, "create_session", refuse)
    r = start(client, conf)
    assert r.status_code == 503 and "כתבו לנועה" in r.json()["message"]
    with SessionLocal() as db:
        assert db.query(LiveCall).count() == 0
    assert live.CALLS == {}

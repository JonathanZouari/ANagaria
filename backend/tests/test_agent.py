"""Agent gateway tests with a scripted fake Claude client (no network)."""
from types import SimpleNamespace as NS

from app import agent

API = "/api/v1"


def tool_use(name, args, id_="t1"):
    block = NS(type="tool_use", id=id_, name=name, input=args)
    block.model_dump = lambda **_: {"type": "tool_use", "id": id_, "name": name, "input": args}
    return block


def text(t):
    block = NS(type="text", text=t)
    block.model_dump = lambda **_: {"type": "text", "text": t}
    return block


class FakeClient:
    def __init__(self, script):
        self.script, self.calls = list(script), []
        self.beta = NS(messages=NS(create=self.create))

    def create(self, **kw):
        self.calls.append({**kw, "messages": list(kw["messages"])})
        stop, content = self.script.pop(0)
        return NS(stop_reason=stop, content=content)


def run(client, monkeypatch, script, conf, message="שלום"):
    fake = FakeClient(script)
    monkeypatch.setattr(agent, "_client", fake)
    r = client.post(f"{API}/agent/chat", json={"config_id": conf["id"], "message": message},
                    headers={"X-Guest-Token": conf["guest_token"]})
    return r, fake


def new_conf(client):
    return client.post(f"{API}/configurations", json={"category": "wardrobe"}).json()


def test_tool_changes_shared_state(client, monkeypatch):
    conf = new_conf(client)
    r, fake = run(client, monkeypatch, [
        ("tool_use", [tool_use("set_appearance", {"material": "walnut"})]),
        ("end_turn", [text("החלפתי לאגוז.")]),
    ], conf)
    body = r.json()
    assert r.status_code == 200 and body["changed"] and body["config"]["data"]["material"] == "walnut"
    assert body["config"]["version"] == 2
    tool_result = fake.calls[1]["messages"][-1]["content"][0]
    assert tool_result["type"] == "tool_result" and not tool_result["is_error"]


def test_failed_tool_reported_as_error_and_state_unchanged(client, monkeypatch):
    conf = new_conf(client)
    r, fake = run(client, monkeypatch, [
        ("tool_use", [tool_use("set_appearance", {"material": "gold"})]),
        ("end_turn", [text("זה לא זמין.")]),
    ], conf)
    assert r.json()["changed"] is False and r.json()["config"]["version"] == 1
    assert fake.calls[1]["messages"][-1]["content"][0]["is_error"] is True


def test_agent_cannot_touch_locked_design(client, monkeypatch, customer):
    conf = client.post(f"{API}/configurations", json={"category": "wardrobe"}, headers=customer).json()
    client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer)
    fake = FakeClient([("tool_use", [tool_use("set_dimensions", {"height_cm": 250})]), ("end_turn", [text("לא ניתן")])])
    monkeypatch.setattr(agent, "_client", fake)
    r = client.post(f"{API}/agent/chat", json={"config_id": conf["id"], "message": "גובה 250"}, headers=customer)
    assert r.json()["changed"] is False
    assert fake.calls[1]["messages"][-1]["content"][0]["is_error"] is True


def test_refusal_is_not_stored(client, monkeypatch):
    conf = new_conf(client)
    r, _ = run(client, monkeypatch, [("refusal", [])], conf)
    assert r.status_code == 200 and r.json()["changed"] is False


def test_point_at_cells_shows_cells_without_changing_the_design(client, monkeypatch):
    conf = new_conf(client)
    r, fake = run(client, monkeypatch, [
        ("tool_use", [tool_use("point_at_cells", {"cells": [{"cell": 2}, {"cell": 1, "wall": 1}]})]),
        ("end_turn", [text("בתא 2 חולצות, ובתא 1 מגירות.")]),
    ], conf)
    body = r.json()
    assert body["point"] == [{"wall": 0, "cell": 1}, {"wall": 0, "cell": 0}]
    assert body["changed"] is False and body["config"]["version"] == 1
    assert not fake.calls[1]["messages"][-1]["content"][0]["is_error"]


def test_point_at_missing_cell_is_a_clear_error(client, monkeypatch):
    conf = new_conf(client)
    r, fake = run(client, monkeypatch, [
        ("tool_use", [tool_use("point_at_cells", {"cells": [{"cell": 1}, {"cell": 40}]})]),
        ("end_turn", [text("אין תא כזה.")]),
    ], conf)
    result = fake.calls[1]["messages"][-1]["content"][0]
    assert result["is_error"] is True and "אין תא 40" in result["content"]
    assert r.json()["point"] == []  # all or nothing: the valid cell is not shown either

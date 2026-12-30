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


def test_customer_and_carpenter_never_share_a_conversation(client, monkeypatch, customer, admin_headers):
    conf = client.post(f"{API}/configurations", json={"category": "wardrobe"}, headers=customer).json()
    fake = FakeClient([("end_turn", [text("תשובה")])] * 5)
    monkeypatch.setattr(agent, "_client", fake)

    def chat(headers, message, conversation_id=None):
        r = client.post(f"{API}/agent/chat", headers=headers, json={
            "config_id": conf["id"], "message": message, "conversation_id": conversation_id})
        assert r.status_code == 200, r.text
        return r.json()["conversation_id"], str(fake.calls[-1]["messages"])

    mine, _ = chat(customer, "סוד של הלקוח")
    staff, seen = chat(admin_headers, "שאלה של הנגר", mine)
    assert staff != mine and "סוד של הלקוח" not in seen
    again, seen = chat(admin_headers, "המשך", staff)
    assert again == staff and "שאלה של הנגר" in seen
    other, seen = chat(customer, "ניסיון", staff)
    assert other not in (staff, mine) and "שאלה של הנגר" not in seen
    again, seen = chat(customer, "המשך", mine)
    assert again == mine and "סוד של הלקוח" in seen

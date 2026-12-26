"""Agent gateway tests with a scripted fake OpenAI Responses client (no network)."""
import json
from types import SimpleNamespace as NS

from app import agent

API = "/api/v1"


def tool_use(name, args, id_="t1"):
    """A function_call output item, as the Responses API returns it."""
    item = NS(type="function_call", call_id=id_, name=name, arguments=json.dumps(args, ensure_ascii=False))
    item.model_dump = lambda **_: {"type": "function_call", "call_id": id_, "name": name, "arguments": json.dumps(args, ensure_ascii=False)}
    return item


def text(t):
    item = NS(type="message", role="assistant", content=[NS(type="output_text", text=t)])
    item.model_dump = lambda **_: {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": t}]}
    return item


def refusal():
    item = NS(type="message", role="assistant", content=[NS(type="refusal", refusal="no")])
    item.model_dump = lambda **_: {"type": "message", "role": "assistant", "content": [{"type": "refusal", "refusal": "no"}]}
    return item


class FakeClient:
    """Script entries are (label, output items); the label only documents the step."""

    def __init__(self, script):
        self.script, self.calls = list(script), []
        self.responses = NS(create=self.create)

    def create(self, **kw):
        self.calls.append({**kw, "messages": list(kw["input"])})
        _, output = self.script.pop(0)
        return NS(output=output)


def tool_result(fake, call=1) -> dict:
    """The tool result sent back to the model on a given call (the last input item)."""
    item = fake.calls[call]["messages"][-1]
    assert item["type"] == "function_call_output"
    return json.loads(item["output"])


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
    assert "error" not in tool_result(fake) and tool_result(fake)["ok"] is True


def test_failed_tool_reported_as_error_and_state_unchanged(client, monkeypatch):
    conf = new_conf(client)
    r, fake = run(client, monkeypatch, [
        ("tool_use", [tool_use("set_appearance", {"material": "gold"})]),
        ("end_turn", [text("זה לא זמין.")]),
    ], conf)
    assert r.json()["changed"] is False and r.json()["config"]["version"] == 1
    assert "error" in tool_result(fake)


def test_agent_cannot_touch_locked_design(client, monkeypatch, customer):
    conf = client.post(f"{API}/configurations", json={"category": "wardrobe"}, headers=customer).json()
    client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer)
    fake = FakeClient([("tool_use", [tool_use("set_dimensions", {"height_cm": 250})]), ("end_turn", [text("לא ניתן")])])
    monkeypatch.setattr(agent, "_client", fake)
    r = client.post(f"{API}/agent/chat", json={"config_id": conf["id"], "message": "גובה 250"}, headers=customer)
    assert r.json()["changed"] is False
    assert "error" in tool_result(fake)


def test_refusal_is_not_stored(client, monkeypatch):
    conf = new_conf(client)
    r, _ = run(client, monkeypatch, [("refusal", [refusal()])], conf)
    assert r.status_code == 200 and r.json()["changed"] is False and r.json()["reply"] == agent.REFUSED


# ---------- Task 6: photos of the wall ----------
import base64

from app.db import Conversation, SessionLocal
from app.security import RateLimiter

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"0" * 200).decode()


def photo_chat(client, conf, script, monkeypatch, **body):
    fake = FakeClient(script)
    monkeypatch.setattr(agent, "_client", fake)
    r = client.post(f"{API}/agent/chat", json={"config_id": conf["id"], **body}, headers={"X-Guest-Token": conf["guest_token"]})
    return r, fake


def test_photo_reaches_the_model_but_is_never_stored(client, monkeypatch):
    conf = new_conf(client)
    r, fake = photo_chat(client, conf, [("end_turn", [text("רואה גומחה. מה גובה התקרה?")])], monkeypatch,
                         images=[{"media_type": "image/jpeg", "data": JPEG}])
    assert r.status_code == 200
    sent = fake.calls[0]["messages"][-1]["content"]
    assert sent[0]["type"] == "input_image" and sent[0]["image_url"] == f"data:image/jpeg;base64,{JPEG}"
    with SessionLocal() as db:
        stored = db.get(Conversation, r.json()["conversation_id"]).messages
    assert JPEG not in str(stored) and agent.IMAGE_GONE in str(stored)


def test_proposal_changes_nothing_and_is_returned(client, monkeypatch):
    conf = new_conf(client)
    r, fake = photo_chat(client, conf, [
        ("tool_use", [tool_use("propose_dimensions", {"width_min_cm": 230, "width_max_cm": 250, "height_min_cm": 245,
                                                      "height_max_cm": 255, "depth_cm": 60, "obstacles": ["שקע חשמל בצד ימין"]})]),
        ("end_turn", [text("אלה הערכות מהתמונה. אשרו או תקנו.")]),
    ], monkeypatch, message="גובה התקרה 260")
    body = r.json()
    assert body["changed"] is False and body["config"]["version"] == 1
    p = body["proposal"]
    assert p["width"]["min"] == 230 and p["width"]["value"] == 240 and p["height"]["value"] == 250
    assert p["depth"] == {"value": 60, "seen": False, "allowed": p["depth"]["allowed"]} and p["obstacles"] == ["שקע חשמל בצד ימין"]


def test_proposal_outside_what_can_be_built_is_an_error(client, monkeypatch):
    conf = new_conf(client)
    r, fake = photo_chat(client, conf, [
        ("tool_use", [tool_use("propose_dimensions", {"width_min_cm": 2000, "width_max_cm": 2100, "height_min_cm": 240, "height_max_cm": 250})]),
        ("end_turn", [text("משהו לא מסתדר")]),
    ], monkeypatch, message="x")
    assert r.json()["proposal"] is None and "error" in tool_result(fake)


def test_style_choices_only_from_catalog(client, monkeypatch):
    conf = new_conf(client)
    good = {"options": [{"label": "אגוז", "material": "walnut"}, {"label": "בלי ידיות", "handle": "push"}]}
    r, _ = photo_chat(client, conf, [("tool_use", [tool_use("offer_choices", good)]), ("end_turn", [text("שתי הצעות")])],
                      monkeypatch, message="אישרתי")
    assert r.json()["choices"][0] == {"label": "אגוז", "appearance": {"material": "walnut"}} and r.json()["changed"] is False
    bad = {"options": [{"label": "זהב", "material": "gold"}, {"label": "כסף", "material": "silver"}]}
    r, fake = photo_chat(client, conf, [("tool_use", [tool_use("offer_choices", bad)]), ("end_turn", [text("לא")])],
                         monkeypatch, message="עוד")
    assert r.json()["choices"] is None and "error" in tool_result(fake)


def test_bad_photos_are_refused(client):
    conf = new_conf(client)
    h = {"X-Guest-Token": conf["guest_token"]}
    cases = [
        {"images": [{"media_type": "image/jpeg", "data": base64.b64encode(b"<svg/>").decode()}]},  # not a JPEG
        {"images": [{"media_type": "image/gif", "data": JPEG}]},
        {"images": [{"media_type": "image/jpeg", "data": "not base64!"}]},
        {"images": [{"media_type": "image/jpeg", "data": JPEG}] * 4},
        {"message": "   "},
    ]
    for extra in cases:
        assert client.post(f"{API}/agent/chat", json={"config_id": conf["id"], **extra}, headers=h).status_code == 422, extra


def test_photo_limit_per_hour(client, monkeypatch):
    monkeypatch.setattr(agent, "image_limiter", RateLimiter(2, window=3600))
    conf = new_conf(client)
    one = [{"media_type": "image/jpeg", "data": JPEG}]
    r, _ = photo_chat(client, conf, [("end_turn", [text("א")])], monkeypatch, images=one * 2)
    assert r.status_code == 200
    r, _ = photo_chat(client, conf, [("end_turn", [text("ב")])], monkeypatch, images=one)
    assert r.status_code == 429


def test_address_preference_reaches_the_model(client, monkeypatch):
    conf = new_conf(client)
    r, fake = photo_chat(client, conf, [("end_turn", [text("שלום")])], monkeypatch, message="היי", address="feminine")
    assert '"address": "feminine"' in fake.calls[0]["messages"][-1]["content"][-1]["text"]


def test_absurd_numbers_from_the_model_are_a_tool_error(client, monkeypatch):
    conf = new_conf(client)
    r, fake = photo_chat(client, conf, [
        ("tool_use", [tool_use("propose_dimensions", {"width_min_cm": 1e400, "width_max_cm": 1e400, "height_min_cm": 240, "height_max_cm": 250})]),
        ("end_turn", [text("טעות")]),
    ], monkeypatch, message="x")
    assert r.status_code == 200 and "error" in tool_result(fake)


def test_photo_notes_outlive_the_photo(client, monkeypatch):
    """The photo is deleted, but Noa's own notes about it stay in the conversation for the next message."""
    conf = new_conf(client)
    notes = "גומחה: רוחב כ-1.3 מהגובה, החלק העליון בכ-0.95 מגובה התקרה. שקע מימין למטה."
    r, _ = photo_chat(client, conf, [("tool_use", [tool_use("note_photo", {"notes": notes})]),
                                     ("end_turn", [text("מה גובה התקרה?")])], monkeypatch,
                      images=[{"media_type": "image/jpeg", "data": JPEG}])
    assert r.status_code == 200 and r.json()["changed"] is False
    with SessionLocal() as db:
        stored = str(db.get(Conversation, r.json()["conversation_id"]).messages)
    assert notes in stored and JPEG not in stored
    r2, fake = photo_chat(client, conf, [("end_turn", [text("הנה הערכה")])], monkeypatch,
                          message="260", conversation_id=r.json()["conversation_id"])
    assert notes in str(fake.calls[0]["messages"]) and JPEG not in str(fake.calls[0]["messages"])


# ---------- OpenAI port ----------


def test_bad_json_arguments_are_a_tool_error(client, monkeypatch):
    conf = new_conf(client)
    bad = tool_use("set_appearance", {})
    bad.arguments = "{not json"
    r, fake = run(client, monkeypatch, [("tool_use", [bad]), ("end_turn", [text("טעות")])], conf)
    assert r.status_code == 200 and r.json()["changed"] is False and "error" in tool_result(fake)


def test_request_is_stateless_with_instructions_and_tools(client, monkeypatch):
    conf = new_conf(client)
    r, fake = run(client, monkeypatch, [("end_turn", [text("שלום")])], conf)
    kw = fake.calls[0]
    assert kw["store"] is False and kw["instructions"] == agent.SYSTEM and kw["model"] == agent.settings.AI_MODEL
    assert {t["name"] for t in kw["tools"]} >= {"set_dimensions", "propose_dimensions", "offer_choices"}
    assert all(t["type"] == "function" and "parameters" in t for t in kw["tools"])


def test_history_is_replayed_on_the_next_message(client, monkeypatch):
    conf = new_conf(client)
    r, _ = run(client, monkeypatch, [("tool_use", [tool_use("set_appearance", {"material": "walnut"})]),
                                     ("end_turn", [text("החלפתי.")])], conf)
    fake = FakeClient([("end_turn", [text("בטח")])])
    monkeypatch.setattr(agent, "_client", fake)
    client.post(f"{API}/agent/chat", json={"config_id": conf["id"], "message": "ועכשיו?", "conversation_id": r.json()["conversation_id"]},
                headers={"X-Guest-Token": conf["guest_token"]})
    types = [m.get("type", m.get("role")) for m in fake.calls[0]["messages"]]
    assert types == ["user", "function_call", "function_call_output", "message", "user"]


def test_old_claude_conversation_starts_fresh(client, monkeypatch):
    conf = new_conf(client)
    with SessionLocal() as db:
        db.add(Conversation(id="old-claude", config_id=conf["id"],
                            messages=[{"role": "user", "content": [{"type": "text", "text": "היי"}]}]))
        db.commit()
    fake = FakeClient([("end_turn", [text("שלום")])])
    monkeypatch.setattr(agent, "_client", fake)
    r = client.post(f"{API}/agent/chat", json={"config_id": conf["id"], "message": "שוב", "conversation_id": "old-claude"},
                    headers={"X-Guest-Token": conf["guest_token"]})
    assert r.status_code == 200 and r.json()["conversation_id"] != "old-claude" and len(fake.calls[0]["messages"]) == 1


def test_missing_key_is_a_friendly_503(client, monkeypatch):
    monkeypatch.setattr(agent, "_client", None)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    conf = new_conf(client)
    r = client.post(f"{API}/agent/chat", json={"config_id": conf["id"], "message": "שלום"}, headers={"X-Guest-Token": conf["guest_token"]})
    assert r.status_code == 503 and r.json()["code"] == "agent_unavailable"

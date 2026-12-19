from sqlalchemy import func, select

from app.db import ConfigurationVersion, SessionLocal

API = "/api/v1"
OPTIONS = [
    {"label": "דלתות הזזה", "op": "set_appearance", "args": {"doors": "sliding"}},
    {"label": "ללא דלתות", "op": "set_appearance", "args": {"doors": "none"}},
]


def draft(client):
    conf = client.post(f"{API}/configurations", json={"category": "wardrobe"}).json()
    return conf, {"X-Guest-Token": conf["guest_token"]}


def test_preview_does_not_write_and_choice_uses_normal_change(client):
    conf, headers = draft(client)
    path = f"{API}/configurations/{conf['id']}"
    result = client.post(path + "/compare", json={"alternatives": OPTIONS}, headers=headers)
    assert result.status_code == 200
    preview = result.json()
    assert [o["data"]["doors"] for o in preview["options"]] == ["sliding", "none"]
    assert all(o["quote"]["available"] for o in preview["options"])
    assert client.get(path, headers=headers).json()["version"] == 1
    with SessionLocal() as db:
        count = db.scalar(select(func.count()).select_from(ConfigurationVersion)
                          .where(ConfigurationVersion.config_id == conf["id"]))
        assert count == 1
    choice = preview["options"][0]
    saved = client.patch(path, headers=headers, json={
        "expected_version": preview["version"], "expected_pricing_version": choice["quote"]["pricing_version"],
        "op": choice["op"], "args": choice["args"],
    })
    assert saved.status_code == 200
    assert saved.json()["data"]["doors"] == "sliding"
    assert saved.json()["version"] == 2
    assert client.patch(path, headers=headers, json={
        "expected_version": 1, "op": choice["op"], "args": choice["args"],
    }).status_code == 409


def test_compare_requires_access_and_rejects_invalid_changes(client):
    conf, headers = draft(client)
    path = f"{API}/configurations/{conf['id']}/compare"
    assert client.post(path, json={"alternatives": OPTIONS}).status_code == 404
    invalid = [OPTIONS[0], {"label": "חומר", "op": "set_appearance", "args": {"material": "unknown"}}]
    assert client.post(path, headers=headers, json={"alternatives": invalid}).status_code == 422
    assert client.get(f"{API}/configurations/{conf['id']}", headers=headers).json()["version"] == 1


def test_stale_price_is_rejected(client):
    conf, headers = draft(client)
    response = client.patch(f"{API}/configurations/{conf['id']}", headers=headers, json={
        "expected_version": 1, "expected_pricing_version": 999999,
        "op": "set_appearance", "args": {"doors": "sliding"},
    })
    assert response.status_code == 409


def test_agent_returns_preview_without_mutation(client, monkeypatch):
    from tests.test_agent import run, tool_use, text
    conf, _ = draft(client)
    response, _ = run(client, monkeypatch, [
        ("tool_use", [tool_use("compare_designs", {"alternatives": OPTIONS})]),
        ("end_turn", [text("החלופות מוכנות לבחירה.")]),
    ], conf, "הראי דלתות הזזה ובלי דלתות")
    body = response.json()
    assert response.status_code == 200
    assert body["changed"] is False and body["config"]["version"] == 1
    assert len(body["comparison"]["options"]) == 2

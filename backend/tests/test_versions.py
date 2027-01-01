from app.routes import configs

API = "/api/v1"


def design(client, headers=None):
    conf = client.post(API + "/configurations", json={"category": "wardrobe"}, headers=headers or {}).json()
    return API + "/configurations/" + conf["id"], headers or {"X-Guest-Token": conf["guest_token"]}


def edit(client, path, owner, version, doors):
    r = client.patch(path, headers=owner, json={"expected_version": version, "op": "set_appearance", "args": {"doors": doors}})
    assert r.status_code == 200


def test_history_is_ordered_and_reading_it_changes_nothing(client):
    path, owner = design(client)
    edit(client, path, owner, 1, "sliding")
    edit(client, path, owner, 2, "hinged")
    history = client.get(path + "/versions", headers=owner).json()
    assert [v["version"] for v in history] == [1, 2, 3]
    assert [v["data"]["doors"] for v in history] == ["hinged", "sliding", "hinged"]
    assert history[0]["source"] == "create" and history[0]["created_at"].endswith("+00:00")
    assert set(history[0]) == {"version", "data", "source", "created_at"}  # no author ids
    assert client.get(path, headers=owner).json()["version"] == 3
    assert len(client.get(path + "/versions", headers=owner).json()) == 3


def test_only_a_reader_of_the_design_sees_its_history(client, customer, admin_headers):
    path, owner = design(client, customer)
    assert client.get(path + "/versions", headers=owner).status_code == 200
    assert client.get(path + "/versions", headers=admin_headers).status_code == 200
    assert client.get(path + "/versions").status_code == 404
    share = client.post(path + "/share", headers=owner).json()["token"]
    for headers in ({"X-Guest-Token": share}, {"Authorization": "Bearer " + share}):
        assert client.get(path + "/versions", headers=headers).status_code == 404
    other, _ = design(client)
    assert client.get(other + "/versions", headers=owner).status_code == 404


def test_long_history_keeps_the_first_drawing(client, monkeypatch):
    monkeypatch.setattr(configs, "MAX_VERSIONS", 3)
    path, owner = design(client)
    for version, doors in enumerate(["sliding", "hinged", "sliding", "hinged"], start=1):
        edit(client, path, owner, version, doors)
    assert [v["version"] for v in client.get(path + "/versions", headers=owner).json()] == [1, 4, 5]

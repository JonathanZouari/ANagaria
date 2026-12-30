API = "/api/v1"


def _design(client, headers=None):
    conf = client.post(API + "/configurations", json={"category": "wardrobe"}, headers=headers or {}).json()
    return conf, API + "/configurations/" + conf["id"]


def _change(client, path, headers, version, op, args):
    r = client.patch(path, headers=headers, json={"expected_version": version, "op": op, "args": args})
    assert r.status_code == 200
    return r.json()


def test_history_lists_every_version_and_changes_nothing(client):
    conf, path = _design(client)
    guest = {"X-Guest-Token": conf["guest_token"]}
    _change(client, path, guest, 1, "set_dimensions", {"width": 2000, "wall": 0})
    latest = _change(client, path, guest, 2, "set_appearance", {"doors": "sliding"})
    rows = client.get(path + "/history", headers=guest)
    assert rows.status_code == 200
    rows = rows.json()
    assert [r["version"] for r in rows] == [1, 2, 3]
    assert [r["source"] for r in rows] == ["create", "manual", "manual"]
    assert rows[0]["data"] == conf["data"] and rows[1]["data"]["walls"][0]["width"] == 2000
    assert rows[2]["data"] == latest["data"]
    assert set(rows[0]) == {"version", "data", "source", "created_at"}  # no author account, no price
    assert client.get(path, headers=guest).json() == latest


def test_history_is_closed_to_everyone_else(client, customer, admin_headers):
    conf, path = _design(client)
    share = client.post(path + "/share", headers={"X-Guest-Token": conf["guest_token"]}).json()["token"]
    for headers in [{}, customer, {"X-Guest-Token": "wrong"}, {"X-Guest-Token": share}, {"Authorization": "Bearer " + share}]:
        assert client.get(path + "/history", headers=headers).status_code == 404
    assert client.get(API + "/configurations/missing/history", headers=customer).status_code == 404

    _, owned = _design(client, customer)
    other = client.post(API + "/auth/register", json={"name": "אחר", "email": "history-other@example.com",
                                                      "phone": "050-0000000", "password": "secret-pass"}).json()["token"]
    assert client.get(owned + "/history", headers={"Authorization": "Bearer " + other}).status_code == 404
    assert client.get(owned + "/history", headers=customer).status_code == 200
    _change(client, owned, admin_headers, 1, "set_appearance", {"doors": "none"})
    assert client.get(owned + "/history", headers=admin_headers).json()[-1]["source"] == "admin"

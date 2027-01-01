import time

import pytest

from app.routes import reactions
from app.security import make_share_token

API = "/api/v1"
VOTER = "a" * 20


@pytest.fixture(autouse=True)
def fresh_limits():
    reactions.per_client.hits.clear()
    reactions.per_design.hits.clear()


def shared(client, headers=None):
    conf = client.post(API + "/configurations", json={"category": "wardrobe"}, headers=headers or {}).json()
    owner = headers or {"X-Guest-Token": conf["guest_token"]}
    path = API + "/configurations/" + conf["id"]
    token = client.post(path + "/share", headers=owner).json()["token"]
    return conf, path, owner, token


def react(client, token, emoji="heart", cell=0, voter=VOTER, **extra):
    return client.post(API + "/shared-designs/reactions",
                       json={"token": token, "voter": voter, "wall": 0, "cell": cell, "emoji": emoji, **extra})


def test_one_reaction_per_cell_and_browser_and_the_design_is_untouched(client):
    _, path, owner, token = shared(client)
    assert react(client, token).status_code == 200
    assert react(client, token, "fire").status_code == 200  # replaces
    assert react(client, token, "fire", voter="b" * 20).status_code == 200
    assert client.get(path + "/reactions", headers=owner).json() == [
        {"wall": 0, "cell": 0, "emoji": "fire", "moved": False, "count": 2, "earlier": 0}]
    assert react(client, token, None).status_code == 200
    assert client.get(path + "/reactions", headers=owner).json()[0]["count"] == 1
    assert client.get(path, headers=owner).json()["version"] == 1


def test_only_a_closed_list_and_no_free_text(client):
    _, _, _, token = shared(client)
    assert react(client, token, "💩").status_code == 422
    assert react(client, token, note="שלום").status_code == 422
    assert react(client, token, voter="דנה לוי עם טקסט ארוך").status_code == 422
    assert react(client, token, cell=59).status_code == 422


def test_expired_or_forged_link_takes_nothing(client):
    conf, path, owner, token = shared(client)
    for bad in [make_share_token(conf["id"], 1, int(time.time()) - 1), token + "x", conf["guest_token"]]:
        assert react(client, bad).status_code == 404
    assert client.get(path + "/reactions", headers=owner).json() == []


def test_only_the_owner_reads_reactions(client, customer, admin_headers):
    _, path, owner, token = shared(client, customer)
    react(client, token)
    assert len(client.get(path + "/reactions", headers=owner).json()) == 1
    for headers in ({}, admin_headers, {"X-Guest-Token": token}, {"Authorization": "Bearer " + token}):
        assert client.get(path + "/reactions", headers=headers).status_code == 404
    _, guest_path, guest, _ = shared(client)
    assert client.get(guest_path + "/reactions", headers=admin_headers).status_code == 404
    assert client.get(guest_path + "/reactions", headers=guest).status_code == 200


def test_reactions_to_an_older_version_are_marked(client):
    _, path, owner, token = shared(client)
    react(client, token)
    assert client.patch(path, headers=owner, json={"expected_version": 1, "op": "set_appearance",
                                                   "args": {"doors": "sliding"}}).status_code == 200
    assert client.get(path + "/reactions", headers=owner).json()[0]["earlier"] == 1


def test_rate_limit_and_cap(client, monkeypatch):
    _, _, _, token = shared(client)
    monkeypatch.setattr(reactions, "MAX_PER_DESIGN", 2)
    assert [react(client, token, voter=c * 20).status_code for c in "abc"] == [200, 200, 429]
    assert react(client, token, "fire", voter="a" * 20).status_code == 200  # changing is still allowed
    codes = [react(client, token, voter="a" * 20).status_code for _ in range(25)]
    assert 429 in codes


def test_a_full_design_reopens_on_a_new_version_and_the_owner_can_clear(client, monkeypatch):
    _, path, owner, token = shared(client)
    monkeypatch.setattr(reactions, "MAX_PER_DESIGN", 1)
    assert react(client, token).status_code == 200
    assert react(client, token, voter="b" * 20).status_code == 429
    client.patch(path, headers=owner, json={"expected_version": 1, "op": "set_appearance", "args": {"doors": "sliding"}})
    again = client.post(path + "/share", headers=owner).json()["token"]
    assert react(client, again, voter="b" * 20).status_code == 200
    assert client.delete(path + "/reactions").status_code == 404
    assert client.delete(path + "/reactions", headers=owner).status_code == 200
    assert client.get(path + "/reactions", headers=owner).json() == []


def test_a_re_divided_wardrobe_marks_old_reactions_as_moved(client):
    _, path, owner, token = shared(client)
    react(client, token)
    changed = client.patch(path, headers=owner,
                           json={"expected_version": 1, "op": "set_dimensions", "args": {"width": 1200}})
    assert changed.status_code == 200, changed.text
    assert client.get(path + "/reactions", headers=owner).json()[0]["moved"] is True


def test_strangers_without_a_link_leave_no_rate_limit_entries(client):
    assert react(client, "junk").status_code == 404
    assert not reactions.per_client.hits

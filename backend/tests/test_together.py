import pytest
from fastapi import HTTPException
from starlette.websockets import WebSocketDisconnect

from app import services, together
from app.db import Configuration, SessionLocal

API = "/api/v1"
CHANGE = {"op": "set_appearance", "args": {"doors": "sliding"}}


def design(client, headers=None):
    conf = client.post(API + "/configurations", json={"category": "wardrobe"}, headers=headers or {}).json()
    path = API + "/configurations/" + conf["id"]
    owner = headers or {"X-Guest-Token": conf["guest_token"]}
    return conf, path, owner


def invite(client, path, owner):
    r = client.post(path + "/invite", headers=owner)
    assert r.status_code == 200
    return {"X-Invite-Token": r.json()["token"]}


def until(ws, kind):
    while True:
        msg = ws.receive_json()
        if msg["type"] == kind:
            return msg


def test_partner_reads_and_changes_but_nothing_more(client, customer):
    conf, path, owner = design(client, customer)
    partner = invite(client, path, owner)
    assert client.get(path, headers=partner).status_code == 200
    assert "guest_token" not in client.get(path, headers=partner).json()
    assert client.post(path + "/quote", headers=partner).status_code == 200
    assert client.patch(path, headers=partner, json={"expected_version": 1, **CHANGE}).status_code == 200
    for tail in ("/share", "/invite", "/invite/close", "/save", "/submit"):
        assert client.post(path + tail, headers=partner).status_code in (401, 404), tail
    chat = client.post(API + "/agent/chat", headers=partner, json={"config_id": conf["id"], "message": "היי"})
    assert chat.status_code == 404


def test_second_writer_gets_stale_version(client):
    _, path, owner = design(client)
    partner = invite(client, path, owner)
    assert client.patch(path, headers=owner, json={"expected_version": 1, **CHANGE}).status_code == 200
    late = client.patch(path, headers=partner, json={"expected_version": 1, **CHANGE})
    assert late.status_code == 409 and late.json()["code"] == "stale_version"


def test_closed_replaced_expired_and_share_tokens_do_not_edit(client):
    _, path, owner = design(client)
    first = invite(client, path, owner)
    second = invite(client, path, owner)
    assert client.get(path, headers=first).status_code == 404
    assert client.post(path + "/invite/close", headers=owner).status_code == 200
    assert client.get(path, headers=second).status_code == 404
    third = invite(client, path, owner)
    together.get_room(path.rsplit("/", 1)[1]).expires = 0
    assert client.get(path, headers=third).status_code == 404
    share = client.post(path + "/share", headers=owner).json()["token"]
    invite(client, path, owner)
    assert client.patch(path, headers={"X-Invite-Token": share},
                        json={"expected_version": 1, **CHANGE}).status_code == 404


def test_invite_is_for_one_design_only(client):
    _, path, owner = design(client)
    _, other, other_owner = design(client)
    partner = invite(client, path, owner)
    invite(client, other, other_owner)
    assert client.get(other, headers=partner).status_code == 404


def test_live_channel_announces_versions_and_selection(client):
    _, path, owner = design(client)
    partner = invite(client, path, owner)
    with client.websocket_connect(path + "/live") as a, client.websocket_connect(path + "/live") as b:
        a.send_json({"guest": owner["X-Guest-Token"]})
        assert until(a, "welcome")["role"] == "owner"
        assert until(a, "version")["version"] == 1
        b.send_json({"invite": partner["X-Invite-Token"]})
        assert until(b, "welcome")["role"] == "partner"
        b.send_json({"type": "select", "wall": 0, "cell": 1})
        while True:
            peers = until(a, "peers")["peers"]
            if peers and peers[0]["selected"]:
                break
        assert peers[0] == {"id": peers[0]["id"], "role": "partner", "selected": {"wall": 0, "cell": 1}}
        assert client.patch(path, headers=partner, json={"expected_version": 1, **CHANGE}).status_code == 200
        assert until(a, "version")["version"] == 2
        client.post(path + "/invite/close", headers=owner)
        until(a, "closed")
        until(b, "closed")


@pytest.mark.parametrize("hello", [{}, {"invite": "wrong"}, {"guest": "wrong"}, {"invite": "שלום"}])
def test_live_channel_refuses_strangers(client, hello):
    _, path, owner = design(client)
    invite(client, path, owner)
    with client.websocket_connect(path + "/live") as ws:
        ws.send_json(hello)
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code == 4404


def test_live_channel_checks_origin_and_room_size(client):
    _, path, owner = design(client)
    partner = invite(client, path, owner)
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(path + "/live", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()
    room = together.get_room(path.rsplit("/", 1)[1])
    room.peers.update({i: {"role": "partner", "selected": None} for i in range(together.MAX_PEERS - 1)})
    with client.websocket_connect(path + "/live") as ws:
        ws.send_json({"invite": partner["X-Invite-Token"]})
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code == 4429
    with client.websocket_connect(path + "/live") as ws:  # partners cannot lock the owner out
        ws.send_json({"guest": owner["X-Guest-Token"]})
        assert until(ws, "welcome")["role"] == "owner"


def test_change_that_passed_the_lock_check_before_submit_is_rejected(client, customer):
    conf, path, owner = design(client, customer)
    with SessionLocal() as db:
        loaded = db.get(Configuration, conf["id"])  # what a partner's PATCH holds: not locked yet
        assert client.post(path + "/submit", headers=owner).status_code == 200
        with pytest.raises(HTTPException) as refused:
            services.mutate(db, loaded, 1, CHANGE["op"], CHANGE["args"], None, "partner")
    assert refused.value.status_code == 409
    assert client.get(path, headers=owner).json()["version"] == 1


def test_submit_refuses_a_version_the_owner_has_not_seen(client, customer):
    _, path, owner = design(client, customer)
    partner = invite(client, path, owner)
    assert client.patch(path, headers=partner, json={"expected_version": 1, **CHANGE}).status_code == 200
    late = client.post(path + "/submit", headers=owner, json={"expected_version": 1})
    assert late.status_code == 409 and not client.get(path, headers=owner).json()["locked"]
    assert client.post(path + "/submit", headers=owner, json={"expected_version": 2}).status_code == 200


@pytest.mark.parametrize("send", [lambda ws: ws.send_bytes(b"x"), lambda ws: ws.send_json({"guest": "שלום"}),
                                  lambda ws: ws.send_text("[")])
def test_live_channel_closes_cleanly_on_bad_input(client, send):
    _, path, owner = design(client)
    invite(client, path, owner)
    with client.websocket_connect(path + "/live") as ws:
        send(ws)
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code in (4400, 4404)

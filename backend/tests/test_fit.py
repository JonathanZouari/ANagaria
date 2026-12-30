"""The automatic interior: what goes where, what has no room, privacy of the list, and Noa's proposal."""
import copy
import itertools

import pytest

from app import agent, domain, fit
from app.contents import ITEMS
from app.db import RuleSet, SessionLocal
from app.rules import DEFAULT_CONSTRAINTS as C

from .test_agent import new_conf, run, text, tool_use

API = "/api/v1"
MATS = {"oak"}


def listed(level="mid", reserve="none", only=ITEMS, **places):
    return {"items": {k: {"level": level, "place": places.get(k, ITEMS[k].places[0])} for k in only}, "reserve": reserve}


def design(**dims):
    return domain.apply_op(domain.new_config("wardrobe", C, "oak"), "set_dimensions", dims, C, MATS)


def arranged(cfg, contents, **extra):
    return domain.apply_op(cfg, "arrange", {"contents": contents, **extra}, C, MATS)


def placed(view):
    total = {}
    for cell in view["cells"]:
        for i in cell["items"]:
            total[i["item"]] = total.get(i["item"], 0) + i["n"]
    return total


# ---------- the calculation ----------

@pytest.mark.parametrize("width, height, depth", list(itertools.product((600, 1500, 2400, 4000), (1800, 2400, 2800), (350, 600))))
def test_every_proposal_can_be_built_and_loses_no_item(width, height, depth):
    for level, reserve in itertools.product(("few", "mid", "many"), ("none", "much")):
        cfg = arranged(design(width=width, height=height, depth=depth), listed(level, reserve))
        assert domain.validate(cfg, C) == []
        assert (cfg.walls[0].width, cfg.height, cfg.depth) == (width, height, depth)  # the size is the customer's
        view = fit.view(cfg, C)
        missing = {i["item"]: i["n"] for i in view["missing"]}
        for k in ITEMS:
            assert placed(view).get(k, 0) + missing.get(k, 0) == C["storage"]["items"][k][level]


def test_a_small_list_fits_the_default_wardrobe():
    view = fit.view(arranged(design(), listed("few")), C)
    assert view["missing"] == [] and view["reserve_ok"]


def test_long_garments_get_the_height_they_need():
    cfg = arranged(design(), listed("mid", only=["dresses", "shoes"]))
    cells = {(x["wall"], x["cell"]): [i["item"] for i in x["items"]] for x in fit.view(cfg, C)["cells"]}
    for (wi, ci), items in cells.items():
        if "dresses" in items:
            assert fit._space(cfg.walls[wi].cells[ci], cfg.height, C)[0] >= C["storage"]["long_height"]
            assert "shoes" not in items  # the space under long garments is taken


def test_underwear_goes_in_drawers_only():
    cfg = arranged(design(), listed("many", only=["underwear"]))
    for cell in fit.view(cfg, C)["cells"]:
        assert cfg.walls[cell["wall"]].cells[cell["cell"]].drawers


def test_no_rail_in_a_shallow_wardrobe_and_the_fix_is_depth():
    contents = listed("few", only=["shirts"])
    cfg = arranged(design(depth=400), contents)
    assert not any(x.kind in domain.RAIL_KINDS for x in cfg.walls[0].cells)
    assert [i["item"] for i in fit.view(cfg, C)["missing"]] == ["shirts"]
    depth = next(f for f in fit.fixes(cfg, {"contents": contents}, C) if "depth" in f["args"])
    assert depth["solves"] and fit.view(domain.apply_op(design(depth=400), "arrange", depth["args"], C, MATS), C)["missing"] == []


def test_every_fix_does_what_it_says():
    for level, reserve in (("mid", "none"), ("mid", "much"), ("many", "some")):
        args = {"contents": listed(level, reserve)}
        cfg = arranged(design(), args["contents"])
        before = fit._score(cfg, cfg.contents, C, C["storage"])[0]
        assert before > 0
        for f in fit.fixes(cfg, args, C):
            after = domain.apply_op(design(), "arrange", f["args"], C, MATS)
            score = fit._score(after, after.contents, C, C["storage"])[0]
            assert score < before and f["solves"] == (score == 0)
            assert domain.validate(after, C) == []


def test_reserve_shortage_is_not_reported_as_missing_items():
    contents = listed("many", "much", only=["shoes"])
    tight = {**C, "storage": copy.deepcopy(C["storage"])}
    for many in range(10, 300):  # the first amount that fits by itself but not with 30% more
        tight["storage"]["items"]["shoes"]["many"] = many
        view = fit.view(domain.apply_op(design(), "arrange", {"contents": contents}, tight, MATS), tight)
        if not view["reserve_ok"]:
            break
    assert view["missing"] == [] and not view["reserve_ok"]


def test_manual_change_is_checked_again():
    cfg = arranged(design(), listed("few", only=["shirts"]))
    assert fit.view(cfg, C)["missing"] == []
    changed = domain.apply_op(cfg, "apply_template", {"name": "shelves"}, C, MATS)
    assert [i["item"] for i in fit.view(changed, C)["missing"]] == ["shirts"]
    assert fit.view(domain.apply_op(changed, "clear_contents", {}, C, MATS), C) is None


@pytest.mark.parametrize("contents", [
    {"items": {}},
    {"items": {"piano": {"level": "few", "place": "fold"}}},
    {"items": {"shirts": {"level": "tons", "place": "hang"}}},
    {"items": {"dresses": {"level": "few", "place": "fold"}}},
    {"items": {"shirts": {"level": "few", "place": "hang", "n": 5}}},
])
def test_bad_lists_are_rejected(contents):
    with pytest.raises(domain.OpError):
        arranged(design(), contents)


def test_missing_sizes_make_it_unavailable_never_guessed():
    for storage in (None, {**C["storage"], "items": {k: v for k, v in C["storage"]["items"].items() if k != "shoes"}}):
        c = {**C, "storage": storage}
        assert fit.options(c) is None
        with pytest.raises(domain.OpError):
            domain.apply_op(design(), "arrange", {"contents": listed("few")}, c, MATS)
        assert fit.view(arranged(design(), listed("few")), c) == {"available": False}


def test_out_of_range_size_is_refused_before_the_search():
    with pytest.raises(domain.OpError):
        arranged(design(), listed("few"), width=20000)


# ---------- the API ----------

def preview(client, conf, args):
    return client.post(f"{API}/configurations/{conf['id']}/arrange", headers={"X-Guest-Token": conf["guest_token"]}, json={"args": args})


def patch(client, conf, op, args, version=1):
    return client.patch(f"{API}/configurations/{conf['id']}", headers={"X-Guest-Token": conf["guest_token"]},
                        json={"expected_version": version, "op": op, "args": args})


def test_preview_saves_nothing_and_confirming_gives_the_same_result(client):
    conf, args = new_conf(client), {"contents": listed("mid")}
    p = preview(client, conf, args).json()
    path, headers = f"{API}/configurations/{conf['id']}", {"X-Guest-Token": conf["guest_token"]}
    now = client.get(path, headers=headers).json()
    assert now["version"] == 1 and now["data"] == conf["data"] and now["fit"] is None
    assert p["total_diff"] == p["quote"]["total"] - conf["quote"]["total"] and p["fit"]["missing"] and p["fixes"]
    saved = patch(client, conf, "arrange", args).json()
    assert saved["version"] == 2 and saved["data"] == p["data"] and saved["fit"] == p["fit"] and saved["quote"] == p["quote"]


def test_preview_needs_access_to_the_design(client, customer):
    conf = new_conf(client)
    body = {"args": {"contents": listed("few")}}
    assert client.post(f"{API}/configurations/{conf['id']}/arrange", json=body).status_code == 404
    assert client.post(f"{API}/configurations/{conf['id']}/arrange", json=body, headers=customer).status_code == 404


def test_the_list_is_private(client, admin_headers):
    conf = new_conf(client)
    assert patch(client, conf, "arrange", {"contents": listed("few")}).json()["data"]["contents"]
    path = f"{API}/configurations/{conf['id']}"
    token = client.post(path + "/share", headers={"X-Guest-Token": conf["guest_token"]}).json()["token"]
    shared = client.post(API + "/shared-designs/read", json={"token": token}).json()
    assert "contents" not in shared["data"] and shared["fit"] is None
    model = client.post(API + "/admin/catalog/models", headers=admin_headers, json={"config_id": conf["id"], "title": "דגם בדיקה"}).json()
    assert "contents" not in model["template"]
    client.patch(f"{API}/admin/catalog/models/{model['id']}", headers=admin_headers, json={"active": False})


def test_a_list_alone_does_not_cancel_the_fixed_catalog_price():
    from app import pricing
    data = domain.dump(arranged(design(), listed("few")))
    assert "contents" in data and pricing.comparable(data) == pricing.comparable(domain.public(data))
    assert "contents" not in domain.dump(design())  # older designs keep their exact shape


def test_the_carpenter_sees_the_list_and_a_shortage_does_not_block_the_order(client, customer, admin_headers):
    conf = client.post(API + "/configurations", json={}, headers=customer).json()
    r = client.patch(f"{API}/configurations/{conf['id']}", headers=customer,
                     json={"expected_version": 1, "op": "arrange", "args": {"contents": listed("many")}})
    assert r.json()["fit"]["missing"] and r.json()["issues"] == []
    order = client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer)
    assert order.status_code == 200
    seen = client.get(f"{API}/admin/orders/{order.json()['id']}", headers=admin_headers).json()["contents"]
    assert seen["missing"] and len(seen["items"]) == len(ITEMS)


def test_options_and_rules_without_storage(client, admin_headers):
    """A rule set published before this feature has no sizes: the form is not offered until the admin publishes them."""
    def names():
        return client.get(API + "/catalog/options").json()["storage_items"]
    assert [x["code"] for x in names()] == list(ITEMS)
    rules = client.get(API + "/admin/rules/constraints", headers=admin_headers).json()["data"]
    old = {k: v for k, v in rules.items() if k != "storage"}
    version = client.put(API + "/admin/rules/constraints", headers=admin_headers, json=old).json()["version"]
    try:
        assert names() is None
        conf = new_conf(client)
        assert preview(client, conf, {"contents": listed("few")}).status_code == 422
        assert "storage" in client.get(API + "/admin/rules/constraints", headers=admin_headers).json()["missing_defaults"]
    finally:
        with SessionLocal() as db:
            db.query(RuleSet).filter_by(kind="constraints", version=version).delete()
            db.commit()
    for path, value in (("few", 60), ("drawer_clear", 500), ("drawer_side", 500)):  # not ascending, no room left in a drawer
        bad = copy.deepcopy(rules)
        (bad["storage"]["items"]["shirts"] if path == "few" else bad["storage"])[path] = value
        assert client.put(API + "/admin/rules/constraints", headers=admin_headers, json=bad).status_code == 422


# ---------- Noa ----------

def test_noa_proposes_and_the_customer_confirms(client, monkeypatch):
    conf = new_conf(client)
    call = tool_use("suggest_layout", {"items": [{"item": "shirts", "count": 20}, {"item": "shoes", "count": 99}, {"item": "bags", "level": "few"}]})
    r, fake = run(client, monkeypatch, [("tool_use", [call]), ("end_turn", [text("ההצעה מוכנה לבדיקה")])], conf)
    body = r.json()
    assert body["changed"] is False and body["config"]["data"] == conf["data"]
    items = body["proposal"]["contents"]["items"]
    assert items == {"shirts": {"level": "mid", "place": "hang"}, "shoes": {"level": "many", "place": "fold"}, "bags": {"level": "few", "place": "fold"}}
    assert preview(client, conf, body["proposal"]).status_code == 200


@pytest.mark.parametrize("items", [[], [{"item": "piano", "count": 1}], [{"item": "shirts"}], ["shirts"], [{"item": "dresses", "count": 2, "place": "fold"}]])
def test_noa_gets_an_error_for_a_bad_list(client, items):
    from app import services
    with SessionLocal() as db:
        conf = services.create_config(db, None, None, None)
        gateway = agent.Gateway(db, conf, None)
        result = gateway.execute(tool_use("suggest_layout", {"items": items}))
    assert result["is_error"] and gateway.proposal is None

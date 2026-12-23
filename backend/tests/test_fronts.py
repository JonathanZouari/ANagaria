"""Door pictures: one write path, server price, old designs and rules, and the agent tool."""
import re
from pathlib import Path

import pytest

from app import domain, pricing, seed
from app.db import RuleSet, SessionLocal
from app.fronts import FRONTS
from app.rules import DEFAULT_CONSTRAINTS as C, DEFAULT_PRICING as P, active_rules

from .test_agent import API, new_conf, run, text, tool_use

MATS = {"oak", "white"}
FRONTEND = Path(__file__).resolve().parents[2] / "frontend"


def op(cfg, name, **args):
    return domain.apply_op(cfg, name, args, C, MATS)


@pytest.fixture
def cfg():
    return op(domain.new_config("wardrobe", C, "oak"), "set_front", front="great-wave")


def test_front_is_set_and_removed(cfg):
    assert cfg.front == "great-wave"
    assert op(cfg, "set_front", front=None).front is None


def test_front_and_mirror_replace_each_other(cfg):
    mirrored = op(cfg, "set_appearance", mirror=True)
    assert mirrored.mirror and mirrored.front is None
    again = op(mirrored, "set_front", front="eiffel")
    assert again.front == "eiffel" and not again.mirror


def test_front_goes_away_with_the_doors_but_survives_other_changes(cfg):
    assert op(cfg, "set_appearance", doors="none").front is None
    assert op(cfg, "set_category", category="walkin", walls=2).front is None
    assert op(cfg, "set_appearance", doors="sliding").front == "great-wave"
    assert op(cfg, "set_dimensions", width=3000).front == "great-wave"


@pytest.mark.parametrize("args", [{"front": "batman"}, {"front": 7}, {}, {"front": "eiffel", "price": 0}])
def test_bad_front_rejected(cfg, args):
    with pytest.raises(domain.OpError):
        domain.apply_op(cfg, "set_front", args, C, MATS)


def test_front_needs_doors(cfg):
    with pytest.raises(domain.OpError, match="דלתות"):
        op(op(cfg, "set_appearance", doors="none"), "set_front", front="eiffel")


def test_price_is_per_door(cfg):
    q = pricing.calculate(cfg, P, C)
    plain = pricing.calculate(op(cfg, "set_front", front=None), P, C)
    assert next(x for x in q["lines"] if x["key"] == "front")["amount"] == 3 * P["front_per_door"]
    assert q["total"] - plain["total"] == 3 * P["front_per_door"]


def test_missing_front_price_is_unavailable_only_when_a_front_is_chosen(cfg):
    old_rules = {k: v for k, v in P.items() if k != "front_per_door"}
    q = pricing.calculate(cfg, old_rules, C)
    assert not q["available"] and q["total"] is None and q["missing"] == ["front_per_door"]
    assert pricing.calculate(op(cfg, "set_front", front=None), old_rules, C)["available"]


def test_designs_saved_before_fronts_still_work(cfg):
    old = {k: v for k, v in domain.dump(op(cfg, "set_front", front=None)).items() if k != "front"}
    assert domain.parse(old).front is None
    # An old catalog template keeps its fixed price.
    assert pricing.comparable(old) == pricing.comparable({**old, "front": None})
    assert pricing.comparable(old) != pricing.comparable({**old, "front": "eiffel"})


def test_front_reaches_the_order_with_its_price(client, customer):
    conf = client.post(f"{API}/configurations", json={"category": "wardrobe"}, headers=customer).json()
    r = client.patch(f"{API}/configurations/{conf['id']}", headers=customer,
                     json={"expected_version": 1, "op": "set_front", "args": {"front": "hero-nova"}})
    assert r.status_code == 200 and r.json()["data"]["front"] == "hero-nova"
    order = client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer)
    assert order.status_code == 200
    full = client.get(f"{API}/orders/{order.json()['id']}", headers=customer).json()
    assert full["current"]["data"]["front"] == "hero-nova"
    assert any(x["key"] == "front" for x in full["current"]["quote"]["lines"])


def test_admin_can_republish_rules_without_a_front_price(client, admin_headers):
    current = client.get(f"{API}/admin/rules/pricing", headers=admin_headers).json()["data"]
    try:
        old = {k: v for k, v in current.items() if k != "front_per_door"}
        r = client.put(f"{API}/admin/rules/pricing", json=old, headers=admin_headers)
        assert r.status_code == 200 and "front_per_door" not in r.json()["data"]
        assert client.get(f"{API}/catalog/options").json()["front_price"] is None
    finally:
        client.put(f"{API}/admin/rules/pricing", json=current, headers=admin_headers)


@pytest.mark.parametrize("example,expected", [(True, P["front_per_door"]), (False, None)])
def test_existing_database_gets_only_an_example_price(client, example, expected):
    with SessionLocal() as db:
        latest = active_rules(db, "pricing")
        old = {k: v for k, v in latest.data.items() if k != "front_per_door"} | {"example": example}
        db.add(RuleSet(kind="pricing", version=latest.version + 1, data=old))
        seed.run(db)
        assert active_rules(db, "pricing").data.get("front_per_door") == expected
        version = active_rules(db, "pricing").version
        seed.run(db)  # running again changes nothing
        assert active_rules(db, "pricing").version == version
        db.add(RuleSet(kind="pricing", version=version + 1, data=P))
        db.commit()


def test_agent_sets_and_removes_front(client, monkeypatch):
    conf = new_conf(client)
    r, _ = run(client, monkeypatch, [("tool_use", [tool_use("set_front", {"front": "eiffel"})]), ("end_turn", [text("הוספתי.")])], conf)
    assert r.json()["config"]["data"]["front"] == "eiffel"
    r, _ = run(client, monkeypatch, [("tool_use", [tool_use("set_front", {"front": "none"})]), ("end_turn", [text("הסרתי.")])], conf)
    assert r.json()["config"]["data"]["front"] is None


def test_frontend_list_and_files_match():
    listed = dict(re.findall(r'"([a-z0-9-]+)": \{ name: "([^"]+)"', (FRONTEND / "js" / "fronts.js").read_text(encoding="utf-8")))
    assert listed == FRONTS
    for code in FRONTS:
        for suffix in ("", "-thumb", "-guide"):
            assert (FRONTEND / "img" / "fronts" / f"{code}{suffix}.webp").is_file()

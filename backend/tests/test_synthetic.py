"""The synthetic data must look like what the app itself would have stored (backend/synthetic)."""
import re
from collections import Counter

import pytest

from app import domain, pricing
from app.rules import DEFAULT_CONSTRAINTS as C, DEFAULT_PRICING as P
from synthetic.generate import TABLES, generate


@pytest.fixture(scope="module")
def t():
    return generate()


def ids(rows, key="id"):
    return {r[key] for r in rows}


def test_same_seed_same_data(t):
    again = generate()
    assert all(again[k] == t[k] for k in TABLES)
    assert generate(seed=7)["users"] != t["users"]


def test_sizes_follow_the_questionnaire(t):
    assert len(t["users"]) == 301 and sum(u["role"] == "admin" for u in t["users"]) == 1
    assert len(t["configurations"]) == 960
    assert 100 <= len(t["orders"]) <= 130
    paid = sum(o["status"] == "PAID" for o in t["orders"]) / len(t["orders"])
    assert 0.55 <= paid <= 0.85
    walkin = sum(c["data"]["category"] == "walkin" for c in t["configurations"]) / 960
    assert 0.12 <= walkin <= 0.30


def test_no_real_people(t):
    for u in t["users"]:
        assert u["email"].endswith("@example.com")
        assert re.fullmatch(r"050-555-\d{4}", u["phone"])
        assert u["password_hash"] == "!synthetic"          # not a hash: nobody can log in
    assert len(ids(t["users"], "email")) == len(t["users"])
    assert all(p["url"].startswith("https://payments.example.com/") for p in t["payments"])


def test_every_relationship_points_at_a_row(t):
    users, confs, quotes = ids(t["users"]), ids(t["configurations"]), ids(t["quotes"])
    orders, refs = ids(t["orders"]), ids(t["payments"], "provider_ref")
    versions = {(v["config_id"], v["version"]) for v in t["configuration_versions"]}
    assert all(c["owner_id"] in users or c["guest_token"] for c in t["configurations"])
    assert all(c["material_code"] in ids(t["materials"], "code") for c in t["configurations"])
    assert all(c["model_id"] is None or c["model_id"] in ids(t["catalog_models"]) for c in t["configurations"])
    assert all((q["config_id"], q["config_version"]) in versions for q in t["quotes"])
    assert all(o["customer_id"] in users and o["config_id"] in confs and o["current_quote_id"] in quotes for o in t["orders"])
    for k in ("professional_reviews", "customer_acceptances", "payments"):
        assert all(r["order_id"] in orders and r["quote_id"] in quotes for r in t[k])
    assert all(e["provider_ref"] in refs for e in t["payment_events"])
    assert all(c["config_id"] in confs for c in t["conversations"])
    assert len({o["config_id"] for o in t["orders"]}) == len(t["orders"])      # one order per design
    assert len(versions) == len(t["configuration_versions"])                  # (config, version) unique


def test_designs_are_valid_and_current(t):
    latest = {}
    for v in t["configuration_versions"]:
        latest[v["config_id"]] = max(latest.get(v["config_id"], 0), v["version"])
        domain.parse(v["data"])
    for c in t["configurations"]:
        assert c["version"] == latest[c["id"]]
        assert c["material_code"] == c["data"]["material"]
        assert not c["saved"] or c["owner_id"]
    assert all(c["locked"] for c in t["configurations"] if c["id"] in {o["config_id"] for o in t["orders"]})


def test_prices_are_the_servers(t):
    data = {(v["config_id"], v["version"]): v["data"] for v in t["configuration_versions"]}
    models = {m["id"]: m for m in t["catalog_models"]}
    model_of = {c["id"]: c["model_id"] for c in t["configurations"]}
    for q in t["quotes"]:
        cfg = domain.parse(data[(q["config_id"], q["config_version"])])
        assert not domain.validate(cfg, C)
        m = models.get(model_of[q["config_id"]])
        fixed = (m["title"], m["fixed_price"]) if m and m["fixed_price"] and \
            pricing.comparable(domain.dump(cfg)) == pricing.comparable(m["template"]) else None
        expected = pricing.calculate(cfg, P, C, fixed)
        assert q["total"] == expected["total"] > 0 and q["lines"] == expected["lines"]
    totals = {q["id"]: q["total"] for q in t["quotes"]}
    assert all(p["amount"] == totals[p["quote_id"]] for p in t["payments"])


def test_order_states_match_the_workflow(t):
    pays = Counter()
    for p in t["payments"]:
        pays[(p["order_id"], p["status"])] += 1
    for o in t["orders"]:
        paid = pays[(o["id"], "paid")]
        assert paid == (1 if o["status"] == "PAID" else 0)
        if o["status"] == "PAYMENT_PENDING":
            assert pays[(o["id"], "pending")] == 1
        if o["status"] == "SUBMITTED":
            assert not any(p["order_id"] == o["id"] for p in t["payments"])
    statuses = Counter(o["status"] for o in t["orders"])
    assert set(statuses) <= {"SUBMITTED", "REVISION_PENDING_CUSTOMER", "PAYMENT_PENDING", "PAID"}
    assert statuses["REVISION_PENDING_CUSTOMER"] + sum(r["outcome"] == "revised" for r in t["professional_reviews"]) > 0
    assert {"paid", "failed", "superseded"} <= {p["status"] for p in t["payments"]}

"""Task 34: every board of the cut list has its own permanent code."""
from app import cutlist, domain
from app.rules import DEFAULT_CONSTRAINTS

from .test_flow import API, new_design

DESIGN = {"category": "walkin", "height": 2400, "depth": 600, "material": "oak", "doors": "hinged",
          "walls": [{"width": 1800, "cells": [{"kind": "shelves", "shelves": 3}, {"kind": "drawers", "drawers": 2}]},
                    {"width": 1200, "cells": [{"kind": "hang"}]}]}


def codes(result):
    return [p["code"] for b in result["boards"] for p in b["pieces"]]


def test_one_unique_code_per_board():
    result = cutlist.build(domain.parse(DESIGN), DEFAULT_CONSTRAINTS)
    assert len(codes(result)) == len(set(codes(result))) == result["board_count"]
    assert all(len(b["pieces"]) == b["qty"] for b in result["boards"])
    assert {"W1-SIDE1", "W1-PART1", "W1-C1-SH3", "W1-C2-DF2", "W1-C2-DS2R", "W1-C2-DBT1", "W2-DOOR1"} <= set(codes(result))


def test_codes_are_permanent():
    cfg = domain.parse(DESIGN)
    assert codes(cutlist.build(cfg, DEFAULT_CONSTRAINTS)) == codes(cutlist.build(cfg, DEFAULT_CONSTRAINTS))


def test_the_part_view_gets_no_customer_details(client, customer, admin_headers):
    conf = new_design(client, customer)
    order = client.post(f"{API}/configurations/{conf['id']}/submit", headers=customer).json()
    client.post(f"{API}/admin/orders/{order['id']}/review", json={}, headers=admin_headers)
    url = f"{API}/admin/orders/{order['id']}/cutlist"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=customer).status_code == 403
    text = client.get(url, headers=admin_headers).text
    me = client.get(f"{API}/auth/me", headers=customer).json()
    for secret in (me.get("user", me)["email"], me.get("user", me)["name"], "050-0000000"):
        assert secret not in text

"""Task 24: the packing suggestion. The checks measure the result again instead of trusting the algorithm."""
import random
import time

import pytest

from app import domain, packing
from app.rules import DEFAULT_CONSTRAINTS as C

API = "/api/v1"


def design(width=2400, height=2400, depth=600, walls=1, template="mixed"):
    wall = domain.Wall(width=width, cells=tuple(domain.template_cell(template, i) for i in range(domain.cell_count(width, C))))
    return domain.Config(category="walkin" if walls > 1 else "wardrobe", height=height, depth=depth, walls=(wall,) * walls,
                         material="oak", doors="none")


def applied(cfg, plan):
    for step in plan["ops"]:
        cfg = domain.apply_op(cfg, step["op"], step["args"], C, {"oak"})
    return cfg


def check(cfg, items, plan):
    """Every item is somewhere exactly once, and everything fits in the cell as the viewer draws it."""
    new = applied(cfg, plan)
    assert domain.validate(new, C) == []
    total = dict(plan["left"])
    for slot, cell in zip(packing.slots(new, C), plan["cells"], strict=True):
        assert (slot.wall, slot.cell) == (cell["wall"], cell["cell"])
        now, inner = slot.now, new.height - 2 * C["panel"]
        if cell["rail"]:
            assert now.kind in domain.RAIL_KINDS
        longest = 0
        for kind, n in cell["rail"]:
            total[kind] = total.get(kind, 0) + n
            longest = max(longest, packing.SIZES["rail"][kind]["length"])
        assert sum(packing.SIZES["rail"][k]["width"] * n for k, n in cell["rail"]) <= slot.width
        railed = now.kind in domain.RAIL_KINDS
        room = (C["hang_height"] if railed and now.shelves else inner) - packing.RAIL_DROP
        assert longest <= room
        if not cell["items"]:
            continue
        base = inner - (C["hang_height"] if railed and now.shelves else 0)
        step = base / (now.shelves + 1)
        gap = step - C["panel"] if now.shelves else (room - longest if railed else inner)
        assert len(cell["floors"]) == now.shelves + 1
        for floor in cell["floors"]:
            used = 0
            for kind, n, pile in floor:
                total[kind] = total.get(kind, 0) + n
                size = packing.SIZES["shelf"][kind]
                assert size["depth"] <= new.depth - 40
                assert pile <= size["stack"] and pile * size["height"] <= gap
                used += -(-n // pile) * size["width"]
            assert used <= slot.width
    assert total == {k: n for k, n in items.items() if n}


def test_a_family_fits_with_room_to_spare():
    items = {"dress": 6, "shirt": 15, "trousers": 6, "sweater": 10, "shoes": 6}
    plan = packing.suggest(design(), items, C)
    assert (plan["fit"], plan["left"]) == ("roomy", {})
    check(design(), items, plan)


def test_dresses_hang_with_no_shelf_below_them():
    plan = packing.suggest(design(), {"dress": 5}, C)
    cell = next(x for x in plan["cells"] if x["items"])
    new = applied(design(), plan)
    assert new.walls[0].cells[cell["cell"]] == domain.Cell(kind="hang")


def test_too_much_says_exactly_what_is_left():
    items = {"dress": 40, "shirt": 100, "trousers": 50, "sweater": 100, "shoes": 60}
    plan = packing.suggest(design(width=1200), items, C)
    assert plan["fit"] == "partial" and plan["left"]
    check(design(width=1200), items, plan)


@pytest.mark.parametrize("width, items", [
    (2400, {"dress": 60, "sweater": 200, "shoes": 200}), (1200, {"shirt": 60, "trousers": 30}),
    (2400, dict.fromkeys(packing.KINDS, 200))])
def test_when_space_runs_out_every_kind_still_gets_a_share(width, items):
    plan = packing.suggest(design(width), items, C)
    assert plan["fit"] == "partial" and all(plan["left"].get(k, 0) < n for k, n in items.items())
    check(design(width), items, plan)


def test_the_answer_does_not_depend_on_todays_layout():
    items = {"dress": 11, "shirt": 20, "trousers": 10, "shoes": 22, "sweater": 23}
    fits = {t: packing.suggest(design(2150, 2600, template=t), items, C)["fit"] != "partial" for t in domain.TEMPLATES}
    assert len(set(fits.values())) == 1, fits


def test_a_cell_that_stays_empty_is_not_rebuilt():
    cfg = design(3100, 2150)
    plan = packing.suggest(cfg, {"dress": 2, "shirt": 8, "trousers": 3, "sweater": 12}, C)
    empty = {(x["wall"], x["cell"]) for x in plan["cells"] if not x["items"]}
    assert not empty & {(s["args"]["wall"], s["args"]["cell"]) for s in plan["ops"]}


def test_a_rail_that_cannot_be_built_is_never_suggested():
    c = {**C, "hang_height": 2000}
    cfg = design(height=1800, template="shelves")
    plan = packing.suggest(cfg, {"shirt": 5, "sweater": 5}, c)
    assert plan["rails"] is False and plan["left"] == {"shirt": 5}


def test_a_huge_design_is_still_quick():
    wall = domain.Wall(width=9000, cells=(domain.Cell(kind="shelves", shelves=1),) * 30)
    cfg = domain.Config(category="walkin", height=2400, depth=600, walls=(wall,) * 3, material="oak", doors="none")
    start = time.process_time()
    packing.suggest(cfg, dict.fromkeys(packing.KINDS, packing.MAX_ITEMS), C)
    assert time.process_time() - start < 3


def test_everything_but_the_spare_room_is_tight():
    cfg, n = design(width=600), 1
    while packing.suggest(cfg, {"shirt": n + 1}, C)["fit"] != "partial":
        n += 1
    plan = packing.suggest(cfg, {"shirt": n}, C)
    assert (plan["fit"], plan["left"]) == ("tight", {})


def test_shallow_wardrobe_has_no_rail_and_says_so():
    cfg, items = design(depth=400, template="hang"), {"shirt": 5, "sweater": 5}
    plan = packing.suggest(cfg, items, C)
    assert plan["rails"] is False and plan["left"] == {"shirt": 5}
    check(cfg, items, plan)


def test_cells_that_are_not_needed_stay_as_they_are():
    cfg = design()
    plan = packing.suggest(cfg, {"sweater": 2}, C)
    assert len(plan["ops"]) <= 1
    changed = {(s["args"]["wall"], s["args"]["cell"]) for s in plan["ops"]}
    new = applied(cfg, plan)
    assert all(new.walls[0].cells[i] == cfg.walls[0].cells[i] for i in range(3) if (0, i) not in changed)


def test_random_designs_and_lists_always_hold_what_they_claim():
    rnd = random.Random(24)
    slowest = 0.0
    for _ in range(250):
        cfg = design(rnd.randrange(600, 4001, 50), rnd.randrange(1800, 2801, 50), rnd.randrange(350, 701, 10),
                     rnd.choice((1, 1, 2, 3)), rnd.choice(domain.TEMPLATES))
        most = rnd.choice((5, 30, packing.MAX_ITEMS))
        items = {k: rnd.randint(0, most) for k in packing.KINDS}
        start = time.perf_counter()
        plan = packing.suggest(cfg, items, C)
        slowest = max(slowest, time.perf_counter() - start)
        check(cfg, items, plan)
        assert (plan["fit"] == "partial") == bool(plan["left"])
    assert slowest < 2


def _draft(client):
    v = client.post(f"{API}/configurations", json={"category": "wardrobe"}).json()
    return v, {"X-Guest-Token": v["guest_token"]}


def test_the_route_changes_nothing_until_the_ops_are_applied(client):
    v, h = _draft(client)
    url = f"{API}/configurations/{v['id']}"
    r = client.post(f"{url}/packing", headers=h, json={"expected_version": 1, "items": {"dress": 3, "shoes": 4}})
    plan = r.json()
    assert r.status_code == 200 and plan["quote"]["total"] > 0 and plan["sizes"]["example"] is True
    after = client.get(url, headers=h).json()
    assert (after["version"], after["data"]) == (1, v["data"])
    cells = [step["args"] for step in plan["ops"]]
    after = client.patch(f"{url}/cells", headers=h, json={"expected_version": 1, "cells": cells}).json()
    assert after["version"] == 2 and after["data"] == plan["data"] and after["issues"] == []
    assert after["quote"]["total"] == plan["quote"]["total"]


def test_cells_change_together_or_not_at_all(client):
    v, h = _draft(client)
    url = f"{API}/configurations/{v['id']}"
    good = {"wall": 0, "cell": 0, "kind": "shelves", "shelves": 3, "drawers": 0}
    for cells, version, status in (([good, {**good, "cell": 99}], 1, 422), ([good, {**good, "kind": "hat"}], 1, 422),
                                   ([good], 9, 409), ([], 1, 422)):
        assert client.patch(f"{url}/cells", headers=h, json={"expected_version": version, "cells": cells}).status_code == status
    assert client.patch(f"{url}/cells", json={"expected_version": 1, "cells": [good]}).status_code == 404
    after = client.get(url, headers=h).json()
    assert (after["version"], after["data"]) == (1, v["data"])


def test_too_many_suggestions_a_minute_are_refused(client, monkeypatch):
    from app.routes import configs
    from app.security import RateLimiter
    monkeypatch.setattr(configs, "pack_limiter", RateLimiter(1))
    v, h = _draft(client)
    ask = lambda: client.post(f"{API}/configurations/{v['id']}/packing", headers=h, json={"expected_version": 1, "items": {"shirt": 2}})
    assert [ask().status_code, ask().status_code] == [200, 429]


@pytest.mark.parametrize("body, status", [
    ({"expected_version": 1, "items": {}}, 422), ({"expected_version": 1, "items": {"shirt": 0}}, 422),
    ({"expected_version": 1, "items": {"shirt": -1}}, 422), ({"expected_version": 1, "items": {"shirt": 201}}, 422),
    ({"expected_version": 1, "items": {"hat": 2}}, 422), ({"expected_version": 7, "items": {"shirt": 2}}, 409)])
def test_bad_requests(client, body, status):
    v, h = _draft(client)
    assert client.post(f"{API}/configurations/{v['id']}/packing", headers=h, json=body).status_code == status


def test_only_the_owner_may_ask_and_wrong_sizes_come_first(client):
    v, h = _draft(client)
    url, body = f"{API}/configurations/{v['id']}", {"expected_version": 1, "items": {"shirt": 2}}
    assert client.post(f"{url}/packing", json=body).status_code == 404
    client.patch(url, headers=h, json={"expected_version": 1, "op": "set_dimensions", "args": {"width": 9000}})
    r = client.post(f"{url}/packing", headers=h, json={**body, "expected_version": 2})
    assert r.status_code == 422 and "הרוחב" in r.json()["message"]

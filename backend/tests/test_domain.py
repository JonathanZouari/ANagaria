import pytest

from app import domain, pricing
from app.rules import DEFAULT_CONSTRAINTS as C, DEFAULT_PRICING as P

MATS = {"oak", "walnut", "ash", "white"}


def base(**kw):
    return domain.new_config("wardrobe", C, "oak").model_copy(update=kw)


def test_new_config_is_valid_and_split_into_cells():
    cfg = base()
    assert len(cfg.walls[0].cells) == 3  # 2400 / max 1000
    assert domain.validate(cfg, C) == []


def test_width_change_resplits_cells_and_keeps_existing():
    cfg = domain.apply_op(base(), "update_cell", {"cell": 0, "kind": "shelves", "shelves": 5}, C, MATS)
    wider = domain.apply_op(cfg, "set_dimensions", {"width": 3600}, C, MATS)
    assert len(wider.walls[0].cells) == 4
    assert wider.walls[0].cells[0] == cfg.walls[0].cells[0]
    assert cfg.walls[0].width == 2400  # original untouched (immutable)


@pytest.mark.parametrize("op,args,code", [
    ("set_dimensions", {"width": 5000}, "width_range"),
    ("set_dimensions", {"height": 1500}, "height_range"),
    ("set_dimensions", {"depth": 500}, "rail_depth"),
    ("update_cell", {"cell": 1, "drawers": 8, "shelves": 8}, "collision"),
])
def test_rule_violations_have_working_fixes(op, args, code):
    cfg = domain.apply_op(base(), op, args, C, MATS)
    issues = domain.validate(cfg, C)
    issue = next(i for i in issues if i["code"] == code)
    fixed = domain.apply_op(cfg, issue["fix"]["op"], issue["fix"]["args"], C, MATS)
    assert code not in {i["code"] for i in domain.validate(fixed, C)}


def test_drawers_need_wide_cell():
    cfg = domain.apply_op(base(), "set_dimensions", {"width": 1200}, C, MATS)  # 2 cells of 600 → fine
    narrow = domain.apply_op(cfg, "set_dimensions", {"width": 800}, C, MATS)   # 1 cell of 800 → fine
    narrow = domain.apply_op(narrow, "update_cell", {"cell": 0, "kind": "shelves", "shelves": 2, "drawers": 2}, C, MATS)
    assert "drawer_narrow" not in {i["code"] for i in domain.validate(narrow, C)}
    tight = {**C, "drawer_min_cell_width": 900}
    assert "drawer_narrow" in {i["code"] for i in domain.validate(narrow.model_copy(), tight)}


def test_bad_ops_rejected():
    with pytest.raises(domain.OpError):
        domain.apply_op(base(), "set_appearance", {"material": "gold"}, C, MATS)
    with pytest.raises(domain.OpError):
        domain.apply_op(base(), "update_cell", {"cell": 9}, C, MATS)
    with pytest.raises(domain.OpError):
        domain.apply_op(base(), "drop_tables", {}, C, MATS)


def test_custom_quote_is_exact_sum():
    q = pricing.calculate(base(), P, C)
    assert q["available"] and q["total"] == sum(line["amount"] for line in q["lines"])
    # body: 2.4m * 2.4m * 1400 * 1.25 = 10080
    assert next(line for line in q["lines"] if line["key"] == "body")["amount"] == 10080


def test_missing_rule_makes_price_unavailable_not_zero():
    p = {**P, "material_pct": {"walnut": 140}}
    q = pricing.calculate(base(), p, C)
    assert q["available"] is False and q["total"] is None and "material_pct.oak" in q["missing"]


def test_fixed_price_used():
    q = pricing.calculate(base(), P, C, fixed=("נורדי", 9800))
    assert q["mode"] == "fixed" and q["total"] == 9800

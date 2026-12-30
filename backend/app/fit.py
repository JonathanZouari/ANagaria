"""Fit the customer's belongings into the wardrobe: what goes in each cell, what has no room, and an interior that holds it.

pack() answers "what goes where" for any interior, so it also re-checks a design after manual changes.
arrange() searches for an interior with a few deterministic strategies and keeps the best one by pack().
It is a heuristic: when it reports missing items, it did not find room for them.
All sizes come from constraints.storage; without that section the feature is unavailable, never guessed.
"""
from math import ceil

from .contents import ITEMS, Contents
from .domain import RAIL_KINDS, Cell, Config, OpError, cell_width, normalize

SHELF_BACK_GAP = 40   # shelves are this much shallower than the carcass (viewer3d.js)
MAX_OPEN_GAP = 600    # do not propose shelves further apart than this
MAX_DRAWERS = 4       # proposed per cell, so the top drawer stays at a comfortable height
UNAVAILABLE = "הסידור האוטומטי לא זמין כרגע: חסרות מידות אחסון בכללי המידות."


def storage(c: dict) -> dict | None:
    """The storage rules, or None when any item the form offers has no complete rule."""
    s = c.get("storage")
    if not s:
        return None
    for key, kind in ITEMS.items():
        rule = s.get("items", {}).get(key, {})
        needed = ["few", "mid", "many"] + (["hang"] if "hang" in kind.places else []) + \
            (["width", "height", "depth"] if "fold" in kind.places else [])
        if any(rule.get(k) is None for k in needed):
            return None
    return s


def options(c: dict) -> list[dict] | None:
    """The rows of the customer's form."""
    s = storage(c)
    return s and [{"code": k, "label": t.label, "places": list(t.places), "drawer": t.zone == "drawer",
                   "max": {n: s["items"][k][n] for n in ("few", "mid", "many")}} for k, t in ITEMS.items()]


def _amounts(contents: Contents, s: dict) -> tuple[dict[str, int], dict[str, int]]:
    """(what the customer has, the same with the growth reserve), in the fixed item order."""
    pct = s["reserve_pct"].get(contents.reserve, 0)
    base = {k: s["items"][k][contents.items[k].level] for k in ITEMS if k in contents.items}  # type: ignore[index]
    return base, {k: ceil(n * (100 + pct) / 100) for k, n in base.items()}


def _space(cell: Cell, height: int, c: dict) -> tuple[float, list[tuple[float, float]]]:
    """(free height below the rail, [(floor, clear height)] of every open space). Mirrors the 3D view."""
    p, top = c["panel"], height - c["panel"]
    y = p + cell.drawers * c["drawer_height"]
    shelf_top = top - c["hang_height"] if cell.kind in RAIL_KINDS else top
    gap = (shelf_top - y) / (cell.shelves + 1)
    zones = [(y + gap * i, gap - p) for i in range(cell.shelves + 1)] if gap > p else []
    hanging = top - (y + gap * cell.shelves) if cell.kind in RAIL_KINDS else 0
    return hanging, zones


def _pack(cfg: Config, contents: Contents, c: dict, s: dict, want: dict[str, int]) -> tuple[dict, dict[str, int], float]:
    """Place the wanted amounts. Returns ({(wall, cell): {item: n}}, what is left, how far items are from their best height)."""
    left, placed, discomfort = dict(want), {}, 0.0
    cells = [(wi, ci, cell, cell_width(w) - 2 * c["panel"]) for wi, w in enumerate(cfg.walls) for ci, cell in enumerate(w.cells)]
    spaces = {(wi, ci): _space(cell, cfg.height, c) for wi, ci, cell, _ in cells}
    depth, items = cfg.depth - SHELF_BACK_GAP, s["items"]

    def put(where: tuple[int, int], key: str, n: int) -> None:
        if n:
            left[key] -= n
            cell = placed.setdefault(where, {})
            cell[key] = cell.get(key, 0) + n

    # Rails. Long garments go first and use up the space under them; short ones prefer the rails that cannot take long ones.
    hang = [k for k in want if contents.items[k].place == "hang"]  # type: ignore[index]
    under_long: set[tuple[int, int]] = set()
    if cfg.depth >= c["rail_min_depth"]:
        rails = {(wi, ci): iw for wi, ci, cell, iw in cells if cell.kind in RAIL_KINDS}
        is_long = {w: spaces[w][0] >= s["long_height"] for w in rails}
        for key in [k for k in hang if ITEMS[k].long]:
            for w in [w for w in rails if is_long[w]]:
                n = min(left[key], rails[w] // items[key]["hang"])
                rails[w] -= n * items[key]["hang"]
                put(w, key, n)
                if n:
                    under_long.add(w)
        for key in [k for k in hang if not ITEMS[k].long]:
            for w in sorted(rails, key=lambda w: (is_long[w] and w not in under_long, w in under_long)):
                n = min(left[key], rails[w] // items[key]["hang"])
                rails[w] -= n * items[key]["hang"]
                put(w, key, n)

    fold = [k for k in want if contents.items[k].place == "fold"]  # type: ignore[index]

    def fill(spots: list[list], keys: list[str], pile_max: int | None) -> None:
        """spots: [where, floor, clear height, free width]; one kind of item takes whole piles side by side."""
        nonlocal discomfort
        for key in keys:
            r, zone = items[key], ITEMS[key].zone
            order = sorted(spots, key=lambda x: -x[1] if zone == "high" else x[1] if zone == "low" else abs(x[1] - cfg.height * 0.45))
            for spot in order:
                if not left[key]:
                    break
                where, floor, clear, width = spot
                layers = int(clear // r["height"])
                if pile_max:
                    layers = min(layers, max(1, pile_max // r["height"]))
                per_pile = layers * (depth // r["depth"])
                if per_pile <= 0 or width <= 0:
                    continue
                n = min(left[key], per_pile * (width // r["width"]))
                spot[3] -= ceil(n / per_pile) * r["width"]
                put(where, key, n)
                share = n / want[key]
                discomfort += share * {"high": 1 - floor / cfg.height, "low": floor / cfg.height}.get(zone, 0)

    drawers = [[(wi, ci), c["panel"] + d * c["drawer_height"], c["drawer_height"] - s["drawer_clear"], iw - 2 * s["drawer_side"]]
               for wi, ci, cell, iw in cells for d in range(cell.drawers)]
    fill(drawers, [k for k in fold if ITEMS[k].zone == "drawer"], None)
    shelves = [[(wi, ci), floor, clear, iw] for wi, ci, _, iw in cells if (wi, ci) not in under_long
               for floor, clear in spaces[(wi, ci)][1]]
    tall_first = sorted((k for k in fold if ITEMS[k].zone != "drawer"), key=lambda k: -items[k]["height"])
    fill(shelves, tall_first, s["pile_max"])
    return placed, left, discomfort


def _missing(base: dict[str, int], want: dict[str, int], left: dict[str, int]) -> dict[str, int]:
    """Real items without room. A shortage that only eats into the reserve is not a missing item."""
    return {k: n for k in base if (n := left[k] - (want[k] - base[k])) > 0}


def _score(cfg: Config, contents: Contents, c: dict, s: dict) -> tuple[float, float]:
    """(share of the belongings without room, inconvenience); lower is better."""
    base, want = _amounts(contents, s)
    placed, left, discomfort = _pack(cfg, contents, c, s, want)
    missing = _missing(base, want, left)
    parts = sum(x.shelves + x.drawers for w in cfg.walls for x in w.cells)
    kept_together = sum(len(items) for items in placed.values())  # one kind of item in as few cells as possible
    return round(10 * sum(n / base[k] for k, n in missing.items()) + sum(left[k] / want[k] for k in want), 6), 5 * discomfort + 2 * kept_together + parts


def view(cfg: Config, c: dict) -> dict | None:
    """What goes in each cell of this design, and what has no room. None when the customer listed nothing."""
    if cfg.contents is None:
        return None
    s = storage(c)
    if s is None:
        return {"available": False}
    base, want = _amounts(cfg.contents, s)
    placed, left, _ = _pack(cfg, cfg.contents, c, s, want)
    missing = _missing(base, want, left)

    def row(key: str, n: int) -> dict:
        return {"item": key, "label": ITEMS[key].label, "n": n, "place": cfg.contents.items[key].place}  # type: ignore

    # Show the customer's own amounts; room found beyond them is the reserve.
    show, cells = {k: base[k] for k in base}, []
    for (wi, ci) in sorted(placed):
        rows = []
        for key in ITEMS:
            n = min(placed[(wi, ci)].get(key, 0), show.get(key, 0))
            if n:
                show[key] -= n
                rows.append(row(key, n))
        if rows:
            cells.append({"wall": wi, "cell": ci, "items": rows})
    return {"available": True, "items": [row(k, n) for k, n in base.items()], "reserve": cfg.contents.reserve,
            "reserve_ok": not any(left.values()), "cells": cells, "missing": [row(k, n) for k, n in missing.items()]}


# ---------- proposing an interior ----------

def _with_cells(cfg: Config, flat: dict[tuple[int, int], Cell]) -> Config:
    return cfg.model_copy(update={"walls": tuple(
        w.model_copy(update={"cells": tuple(flat[(wi, ci)] for ci in range(len(w.cells)))}) for wi, w in enumerate(cfg.walls))})


def _drawers_needed(cfg: Config, contents: Contents, c: dict, s: dict, want: dict[str, int]) -> int:
    width = min(cell_width(w) for w in cfg.walls) - 2 * c["panel"] - 2 * s["drawer_side"]
    total = 0
    for k, n in want.items():
        if ITEMS[k].zone == "drawer":
            r = s["items"][k]
            per = (width // r["width"]) * ((c["drawer_height"] - s["drawer_clear"]) // r["height"]) * ((cfg.depth - SHELF_BACK_GAP) // r["depth"])
            total += ceil(n / per) if per > 0 else 0
    return total


def _shelf_range(role: str, drawers: int, cfg: Config, c: dict, s: dict) -> range:
    """Shelf counts that pass domain.validate(), leave long garments their height and leave no huge open gap."""
    free = cfg.height - 2 * c["panel"] - drawers * c["drawer_height"] - (0 if role == "shelves" else c["hang_height"])
    most = min(c["max_count"], max(0, free // c["shelf_gap"]))
    if role == "long":
        fits = [n for n in range(most + 1)
                if _space(Cell(kind="hang", shelves=n, drawers=drawers), cfg.height, c)[0] >= s["long_height"]]
        return range(0, max(fits, default=0) + 1)
    return range(min(most, max(0, ceil(free / MAX_OPEN_GAP) - 1)), most + 1)


def _cell(role: str, shelves: int, drawers: int) -> Cell:
    if role == "shelves":
        return Cell(kind="shelves" if shelves else "drawers", shelves=shelves, drawers=drawers)
    return Cell(kind="combo" if drawers else "hang", shelves=shelves, drawers=drawers)


def _build(cfg: Config, contents: Contents, c: dict, s: dict, roles: dict, drawers: int, host: str) -> tuple[tuple, Config]:
    """Place the drawers in cells of the host role first, then tune the shelves of one cell at a time."""
    own = dict.fromkeys(roles, 0)
    for role in dict.fromkeys((host, "shelves", "short", "long")):
        for w in [w for w in roles if roles[w] == role]:
            if cell_width(cfg.walls[w[0]]) < c["drawer_min_cell_width"]:
                continue
            taken = s["long_height"] if role == "long" else c["hang_height"] if role == "short" else 0
            room = (cfg.height - 2 * c["panel"] - taken) // c["drawer_height"]
            own[w] = max(0, min(drawers, MAX_DRAWERS, c["max_count"], room))
            drawers -= own[w]
    ranges = {w: _shelf_range(roles[w], own[w], cfg, c, s) for w in roles}
    flat = {w: _cell(roles[w], ranges[w][0], own[w]) for w in roles}
    best = _score(_with_cells(cfg, flat), contents, c, s)
    for _ in range(3):
        before = best
        for w in roles:
            for n in ranges[w]:
                trial = {**flat, w: _cell(roles[w], n, own[w])}
                score = _score(_with_cells(cfg, trial), contents, c, s)
                if score < best:
                    best, flat = score, trial
        if best == before:
            break
    return best, _with_cells(cfg, flat)


def _arrange(cfg: Config, contents: Contents, c: dict, s: dict) -> tuple[tuple, Config]:
    _, want = _amounts(contents, s)
    cells = [(wi, ci) for wi, w in enumerate(cfg.walls) for ci in range(len(w.cells))]
    inner = {w: cell_width(cfg.walls[w[0]]) - 2 * c["panel"] for w in cells}
    rails_ok = cfg.depth >= c["rail_min_depth"]
    need = {True: 0, False: 0}
    for k, n in want.items():
        if contents.items[k].place == "hang" and rails_ok:  # type: ignore[index]
            need[ITEMS[k].long] += n * s["items"][k]["hang"]
    avg = sum(inner.values()) / len(inner)
    n_long = min(len(cells), ceil(need[True] / avg))
    n_short = min(len(cells) - n_long, ceil(max(0, need[False] - max(0, n_long * avg - need[True])) / avg))
    drawers = _drawers_needed(cfg, contents, c, s, want)

    best: tuple[tuple, Config] | None = None
    # The smallest number of rails first; one more covers rounding, one less leaves room for shelves when space is short.
    for dl, ds in ((0, 0), (0, 1), (1, 0), (0, -1), (-1, 0), (-1, 1), (-1, -1)):
        longs, shorts = n_long + dl, n_short + ds
        if longs < 0 or shorts < 0 or longs + shorts > len(cells) or (longs and not need[True]) or (longs + shorts and not rails_ok):
            continue
        for order in (cells, cells[::-1]) if len(set(inner.values())) > 1 else (cells,):
            # Short hanging first, long hanging last, shelves between them.
            roles = {w: "short" if i < shorts else "long" if i >= len(cells) - longs else "shelves" for i, w in enumerate(order)}
            for host in ("shelves", "short") if drawers else ("shelves",):
                result = _build(cfg, contents, c, s, dict(sorted(roles.items())), drawers, host)
                if best is None or result[0] < best[0]:
                    best = result
        if best and best[0][0] == 0:
            break
    assert best is not None  # (0, 0) always runs
    return best


def _in_range(cfg: Config, c: dict) -> bool:
    return all(c[d][0] <= v <= c[d][1] for d, v in [("height", cfg.height), ("depth", cfg.depth)] + [("width", w.width) for w in cfg.walls])


def arrange(cfg: Config, contents: Contents, c: dict) -> Config:
    """The design with the contents stored and every cell re-arranged for them."""
    s = storage(c)
    if s is None:
        raise OpError(UNAVAILABLE)
    if not _in_range(cfg, c):
        raise OpError("קודם צריך לתקן את מידות הארון, ואז אפשר לסדר אותו.")
    return _arrange(cfg, contents, c, s)[1].model_copy(update={"contents": contents})


def fixes(cfg: Config, args: dict, c: dict) -> list[dict]:
    """Ways to make more fit, for an arranged design: [{label, args, solves}]. Each one was tried and really helps.
    args are complete arguments for the "arrange" operation."""
    s, contents = storage(c), cfg.contents
    if s is None or contents is None:
        return []
    now = _score(cfg, contents, c, s)[0]
    if now == 0:
        return []
    missing = [m["item"] for m in view(cfg, c)["missing"]]  # type: ignore[index]
    out: list[dict] = []

    def offer(label: str, new_cfg: Config, new_contents: Contents, extra: dict) -> None:
        got = _arrange(normalize(new_cfg, c), new_contents, c, s)[0][0]
        if got < now:
            out.append({"label": label, "solves": got == 0, "args": {**args, "contents": new_contents.model_dump(mode="json"), **extra}})

    hanging = [k for k, i in contents.items.items() if i.place == "hang"]
    if hanging and cfg.depth < c["rail_min_depth"] <= c["depth"][1]:
        depth = c["rail_min_depth"]
        offer(f"להגדיל את העומק ל-{depth / 10:g} ס״מ", cfg.model_copy(update={"depth": depth}), contents, {"depth": depth})
    for place, verb in (("fold", "לקפל"), ("hang", "לתלות")):
        moved = [k for k in missing if contents.items[k].place != place and place in ITEMS[k].places]  # type: ignore[index]
        if moved:
            items = {k: i.model_copy(update={"place": place}) if k in moved else i for k, i in contents.items.items()}
            offer(f"{verb} את ה{' ואת ה'.join(ITEMS[k].label for k in moved)}", cfg, contents.model_copy(update={"items": items}), {})
    if contents.reserve != "none":
        offer("לוותר על המקום הפנוי", cfg, contents.model_copy(update={"reserve": "none"}), {})

    # The smallest widening (10 cm steps) that solves it, on the shortest wall: it has the most room to grow, and trying
    # every wall would make this search several times longer.
    wi = min(range(len(cfg.walls)), key=lambda i: cfg.walls[i].width)
    wall = cfg.walls[wi]

    def at(width: int) -> Config:
        walls = cfg.walls[:wi] + (wall.model_copy(update={"width": width}),) + cfg.walls[wi + 1:]
        return normalize(cfg.model_copy(update={"walls": walls}), c)

    steps = list(range((wall.width // 100 + 1) * 100, c["width"][1] + 1, 100))
    if steps and _arrange(at(steps[-1]), contents, c, s)[0][0] == 0:
        lo, top = 0, len(steps) - 1
        while lo < top:
            mid = (lo + top) // 2
            lo, top = (lo, mid) if _arrange(at(steps[mid]), contents, c, s)[0][0] == 0 else (mid + 1, top)
        width = steps[lo]
        where = f"קיר {wi + 1}" if len(cfg.walls) > 1 else "הארון"
        offer(f"להרחיב את {where} ל-{width / 10:g} ס״מ", at(width), contents, {"width": width, "wall": wi})
    return out

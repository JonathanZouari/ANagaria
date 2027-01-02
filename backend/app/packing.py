"""Task 24: suggest an interior that holds what the customer owns, and say what goes into each cell.

A deterministic suggestion, never a change: the customer approves it, and it is then applied through
domain.apply_op() with ordinary update_cell operations. The list of clothes is not stored anywhere.

It is a greedy search (tallest clothes first), so "not everything fits" means that no arrangement was found,
not that none exists. All lengths are integer millimetres.
"""
from collections import Counter
from dataclasses import dataclass
from itertools import product
from math import ceil, isqrt

from . import domain

# EXAMPLE values until the carpenter supplies real ones. rail: width on the rail and length below it.
# shelf: width, height and depth of one folded sweater / one pair, and how many may be stacked.
SIZES = {
    "example": True,
    "rail": {"dress": {"width": 50, "length": 1300}, "shirt": {"width": 40, "length": 850},
             "trousers": {"width": 40, "length": 750}},
    "shelf": {"shoes": {"width": 220, "height": 150, "depth": 300, "stack": 1},
              "sweater": {"width": 300, "height": 80, "depth": 300, "stack": 6}},
}
KINDS = (*SIZES["rail"], *SIZES["shelf"])
MAX_ITEMS = 200       # per kind
SPARE = 0.10          # room that is left free when possible
EFFORT = 1200         # cells filled per search: keeps a huge design as quick as an ordinary one

# Mirrors Viewer._wall() in frontend/js/viewer3d.js: where the rail hangs and how deep a shelf is.
RAIL_DROP = 80
SHELF_INSET = 40
AIR = 30              # free height above a stack, and free width on a rail or shelf


@dataclass(frozen=True)
class Slot:
    """One cell of the design: its place, free width and what it holds today."""
    wall: int
    cell: int
    width: int
    now: domain.Cell


@dataclass(frozen=True)
class Filled:
    slot: Slot
    cell: domain.Cell
    rail: tuple[tuple[str, int], ...]
    floors: tuple[tuple[tuple[str, int, int], ...], ...]  # from the bottom up: kind, how many, how many in a pile

    @property
    def items(self) -> Counter:
        total: Counter = Counter()
        for group in (self.rail, *self.floors):
            for kind, n, *_ in group:
                total[kind] += n
        return total


def slots(cfg: domain.Config, c: dict) -> list[Slot]:
    out = []
    for wi, wall in enumerate(cfg.walls):
        cw, n, p = domain.cell_width(wall), len(wall.cells), c["panel"]
        for ci, cell in enumerate(wall.cells):
            left, right = (p if ci == 0 else p // 2), (p if ci == n - 1 else p // 2)
            out.append(Slot(wi, ci, cw - left - right, cell))
    return out


def _take_rail(left: Counter, width: int, length: int) -> tuple[tuple[str, int], ...]:
    """Hang what fits, longest first."""
    free, out = width - AIR, []
    for kind, size in sorted(SIZES["rail"].items(), key=lambda kv: -kv[1]["length"]):
        if size["length"] > length:
            continue
        n = min(left[kind], max(0, free) // size["width"])
        if n:
            out.append((kind, n))
            left[kind] -= n
            free -= n * size["width"]
    return tuple(out)


def _missing(left: Counter, want: Counter) -> tuple[int, float]:
    """(0, 0) when everything is stored. First the kinds that got no place at all, then the squared shares left out:
    a little of everything beats all of one kind and none of another."""
    kinds = [k for k in KINDS if want[k]]
    return sum(left[k] == want[k] for k in kinds), round(sum((left[k] / want[k]) ** 2 for k in kinds), 9)


def _hold_back(left: Counter, widths: list[int], length: int) -> Counter:
    """When the rails are too short for everyone, leave each kind its share of them. Returns what stays out."""
    kinds = [k for k, size in SIZES["rail"].items() if left[k] and size["length"] <= length]
    need, room = sum(left[k] * SIZES["rail"][k]["width"] for k in kinds), sum(max(0, w - AIR) for w in widths)
    held: Counter = Counter()
    if need > room:
        for k in kinds:
            held[k] = left[k] - max(1, left[k] * room // need)
            left[k] -= held[k]
    return held


def _take_floors(left: Counter, width: int, gaps: list[int], depth: int,
                 kinds: tuple[str, ...] = ("shoes", "sweater"), split: bool = False) -> tuple[tuple[tuple[str, int, int], ...], ...]:
    """Shoes from the bottom up and sweaters from the top down; the second kind gets the width that is left.
    split: the lower half is only for shoes and the upper half only for sweaters."""
    free, out = [width - AIR] * len(gaps), [[] for _ in gaps]
    for kind in kinds:
        size = SIZES["shelf"][kind]
        low, high = range(len(gaps)), reversed(range(len(gaps)))
        if split:
            low, high = range(len(gaps) // 2), reversed(range(len(gaps) // 2, len(gaps)))
        order = low if kind == "shoes" else high
        for k in order:
            layers = min(size["stack"], (gaps[k] - AIR) // size["height"])
            if layers < 1 or size["depth"] > depth:
                continue
            n = min(left[kind], max(0, free[k]) // size["width"] * layers)
            if n:
                out[k].append((kind, n, layers))
                left[kind] -= n
                free[k] -= ceil(n / layers) * size["width"]
    return tuple(tuple(x) for x in out)


def _gaps(height: int, shelves: int, panel: int) -> list[int]:
    """Free height above the floor and above each evenly spread shelf."""
    step = height // (shelves + 1)
    return [step - panel // 2] + [step - panel] * (shelves - 1) + [step - panel // 2] if shelves else [height]


class _Packer:
    def __init__(self, cfg: domain.Config, c: dict):
        self.c, self.panel = c, c["panel"]
        self.interior = cfg.height - 2 * self.panel
        self.depth = cfg.depth - SHELF_INSET
        self.slots = slots(cfg, c)
        self.rails = cfg.depth >= c["rail_min_depth"] and c["hang_height"] <= self.interior
        self.long = self.interior - RAIL_DROP                 # a cell with nothing below the clothes
        self.short = c["hang_height"] - RAIL_DROP             # a cell with shelves below them
        free = self.interior - c["hang_height"]
        self.low = min(c["max_count"], free // c["shelf_gap"])
        self.high = min(c["max_count"], self.interior // c["shelf_gap"])

    def _shelved(self, left: Counter, want: Counter, slot: Slot, height: int, most: int):
        """The number of shelves that leaves the least out, as (stored, shelves, floors, left); on a tie, the fewest."""
        best = None
        for n in range(1, most + 1):
            for kinds, split in ((("shoes", "sweater"), False), (("sweater", "shoes"), False), (("shoes", "sweater"), True)):
                rest = left.copy()
                floors = _take_floors(rest, slot.width, _gaps(height, n, self.panel), self.depth, kinds, split)
                score = _missing(rest, want)
                if best is None or score < best[0]:
                    best = (score, left.total() - rest.total(), n, floors, rest)
        return best[1:] if best else None

    def fill(self, want: Counter, long: int, short: int, order: list[Slot], fair: bool) -> tuple[Counter, list[Filled]]:
        """Pack with a given number of full-height rails and of rails with shelves below them, in the first cells of order."""
        left, out = want.copy(), []
        chosen, rest = order[:long + short], order[long + short:]
        held = _hold_back(left, [s.width for s in chosen], self.long if long else self.short) if fair else Counter()
        for i, slot in enumerate(chosen):
            hung = _take_rail(left, slot.width, self.long if i < long else self.short)
            if i < long:
                lowest = max((SIZES["rail"][k]["length"] for k, _ in hung), default=0)
                floors = _take_floors(left, slot.width, [self.long - lowest], self.depth) if hung else ((),)
                out.append(Filled(slot, domain.Cell(kind="hang"), hung, floors))
            else:
                found = self._shelved(left, want, slot, self.interior - self.c["hang_height"], self.low) if self.low > 0 else None
                if found and found[0]:
                    _, n, floors, left = found
                    out.append(Filled(slot, domain.Cell(kind="hang", shelves=n), hung, floors))
                else:  # nothing to put below: one shelf, as in the ready-made templates
                    n = min(1, max(0, self.low))
                    out.append(Filled(slot, domain.Cell(kind="hang", shelves=n), hung, ((),) * (n + 1)))
        for slot in sorted(rest, key=lambda s: (s.wall, s.cell)):
            found = self._shelved(left, want, slot, self.interior, self.high) if self.high > 0 else None
            if not found or not found[0]:
                break
            _, n, floors, left = found
            out.append(Filled(slot, domain.Cell(kind="shelves", shelves=n), (), floors))
        left.update(held)
        return left, [f for f in out if f.items]

    def orders(self) -> list[list[Slot]]:
        """Which cells get a rail first: those that have one today, then plain order, the widest, the narrowest."""
        found = [sorted(self.slots, key=lambda s: s.now.kind not in domain.RAIL_KINDS), self.slots,
                 sorted(self.slots, key=lambda s: -s.width), sorted(self.slots, key=lambda s: s.width)]
        return [o for i, o in enumerate(found) if o not in found[:i]]

    def best(self, want: Counter, thorough: bool = False) -> tuple[Counter, list[Filled]]:
        """The least left out, then fewest cells, then fewest shelves. thorough: try more ways before giving up."""
        most = min(len(self.slots), sum(want[k] for k in SIZES["rail"])) if self.rails else 0
        points = max(3, isqrt(2 * EFFORT // len(self.slots)))
        counts = range(most + 1) if most < points else sorted({i * most // (points - 1) for i in range(points)})
        orders = self.orders()
        ranked: list[tuple] = []
        for fair, order in product((False, True), orders) if thorough else [(False, orders[0])]:
            for long, short in product(counts, counts):
                if long + short > most:
                    continue
                left, filled = self.fill(want, long, short, order, fair)
                ranked.append((_missing(left, want), len(filled), sum(f.cell.shelves for f in filled), len(ranked), left, filled))
            if not min(ranked, key=lambda r: r[:4])[4].total():
                break
        return min(ranked, key=lambda r: r[:4])[4:]


def _trim(filled: list[Filled], extra: Counter) -> list[Filled]:
    """Take the spare items out again, from the last cell back: they only kept the room free."""
    extra, out = extra.copy(), []

    def cut(group):
        kept = []
        for kind, n, *pile in group:
            drop = min(n, extra[kind])
            extra[kind] -= drop
            if n > drop:
                kept.append((kind, n - drop, *pile))
        return tuple(kept)

    for f in reversed(filled):
        out.append(Filled(f.slot, f.cell, cut(f.rail), tuple(cut(x) for x in f.floors)))
    return [f for f in out[::-1] if f.items]  # a cell that held only spare items is not needed


def blocking_issue(cfg: domain.Config, c: dict) -> str | None:
    """A wrong size has to be fixed first: rearranging the cells cannot repair it."""
    fixable = {"count_range", "drawer_narrow", "collision", "rail_depth"}
    return next((i["message"] for i in domain.validate(cfg, c) if i["code"] not in fixable), None)


def suggest(cfg: domain.Config, items: dict[str, int], c: dict) -> dict:
    """{ops, cells, left, fit}. fit: roomy (with spare room) | tight (everything, without it) | partial."""
    want = Counter({k: items.get(k, 0) for k in KINDS})
    packer = _Packer(cfg, c)
    spare = Counter({k: ceil(n * SPARE) for k, n in want.items()})
    left, filled = packer.best(want + spare)
    if left.total():
        left, filled = packer.best(want, thorough=True)
        fit = "partial" if left.total() else "tight"
    else:
        filled, fit = _trim(filled, spare), "roomy"

    used = {(f.slot.wall, f.slot.cell): f for f in filled}
    broken = {(i["wall"], i["cell"]) for i in domain.validate(cfg, c) if i["cell"] is not None}
    ops, cells = [], []
    for slot in packer.slots:
        f = used.get((slot.wall, slot.cell))
        new = f.cell if f else slot.now  # a cell that is not needed stays as it is, unless it cannot be built
        if not f and ((slot.wall, slot.cell) in broken or (slot.now.kind in domain.RAIL_KINDS and not packer.rails)):
            new = domain.Cell(kind="shelves", shelves=min(1, c["max_count"]))
        if new != slot.now:
            ops.append({"op": "update_cell", "args": {"wall": slot.wall, "cell": slot.cell, **new.model_dump()}})
        cells.append({"wall": slot.wall, "cell": slot.cell, "items": dict(f.items) if f else {},
                      "rail": f.rail if f else (), "floors": f.floors if f else ()})
    return {"ops": ops, "cells": cells, "left": {k: left[k] for k in KINDS if left[k]}, "fit": fit,
            "rails": packer.rails}

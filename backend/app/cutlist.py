"""Cut list (task 13): the boards a carpenter cuts for one approved design, plus the hardware to order.

All lengths are integer millimetres. Every board is length × width × thickness, and vertical parts
(sides, partitions, back, doors) list the height as their length.
Construction assumptions come from constraints["cutlist"] (example values, editable as versioned rules).
A missing rule makes the list unavailable: nothing is guessed.

Corners between walk-in walls are NOT resolved: each wall is listed as its own carcass, the same way
pricing counts it, so the back panels add up to exactly pricing.body_area_mm2().
"""
from typing import Any

from .domain import RAIL_KINDS, Config, door_count

SHEET_LABELS = {"plywood": "דיקט"}
DOOR_LABELS = {"hinged": "דלת ציר", "sliding": "דלת הזזה"}
HANDLE_LABELS = {"bar": "ידית מוט", "knob": "ידית כפתור", "push": "מנגנון פתיחה בלחיצה"}


def build(cfg: Config, c: dict) -> dict:
    """Return {"available", "missing", "boards", "hardware", "notes", ...} for one design and constraints set."""
    missing: list[str] = []

    def need(*path: str) -> Any:
        node: Any = c
        try:
            for key in path:
                node = node[key]
        except (KeyError, TypeError):
            missing.append(".".join(path))
            return None
        return node

    t = need("panel")
    drawer_h = need("drawer_height")
    back_mat, back_t = need("cutlist", "back", "material"), need("cutlist", "back", "thickness")
    box_mat, box_t = need("cutlist", "drawer_box", "material"), need("cutlist", "drawer_box", "thickness")
    bottom_mat, bottom_t = need("cutlist", "drawer_bottom", "material"), need("cutlist", "drawer_bottom", "thickness")
    slide_gap = need("cutlist", "slide_gap")
    box_clearance = need("cutlist", "drawer_box_clearance")
    back_clearance = need("cutlist", "drawer_back_clearance")
    door_gap = need("cutlist", "door_gap")
    if cfg.doors == "sliding":
        need("sliding_panel_max")  # door_count() reads it
    if missing:
        return {"available": False, "missing": missing, "boards": [], "hardware": [], "notes": [],
                "board_count": 0, "back_area_mm2": None}

    boards: dict[tuple, dict] = {}
    parts: dict[tuple, dict] = {}

    def board(key: str, label: str, material: str, thickness: int, length: int, width: int, pieces: list[dict]) -> None:
        if not pieces:
            return
        k = (key, material, thickness, length, width)
        if k not in boards:
            boards[k] = {"key": key, "label": label, "material": material, "material_label": SHEET_LABELS.get(material),
                         "thickness": thickness, "length": length, "width": width, "qty": 0, "pieces": []}
        boards[k]["qty"] += len(pieces)
        boards[k]["pieces"] += pieces

    def part(key: str, label: str, length: int | None, qty: int) -> None:
        if qty <= 0:
            return
        k = (key, label, length)
        if k in parts:
            parts[k]["qty"] += qty
        else:
            parts[k] = {"key": key, "label": label, "length": length, "qty": qty}

    def piece(kind: str, wall: int, cell: int | None = None, index: int = 0, name: str = "") -> dict:
        """One physical board. The code comes only from the board's place in the design (task 34), so the same
        approved version always gives the same codes, and a sticker can be read without a database lookup."""
        where = f"W{wall + 1}" + ("" if cell is None else f"-C{cell + 1}")
        return {"code": f"{where}-{name or kind}", "kind": kind, "wall": wall, "cell": cell, "index": index}

    m, height = cfg.material, cfg.height
    carcass_d = cfg.depth - back_t            # the back is screwed on behind the carcass
    box_h = drawer_h - box_clearance
    box_d = carcass_d - t - back_clearance    # behind an inset drawer front
    doors_total = 0

    for wi, wall in enumerate(cfg.walls):
        width, n = wall.width, len(wall.cells)
        inner = (width - (n + 1) * t) // n    # clear width of each cell between two panels
        box_w = inner - 2 * slide_gap

        board("side", "דופן", m, t, height, carcass_d, [piece("side", wi, index=i, name=f"SIDE{i + 1}") for i in (0, 1)])
        board("top_bottom", "תקרה / רצפה", m, t, width - 2 * t, carcass_d,
              [piece("top", wi, name="TOP"), piece("bottom", wi, name="BOT")])
        board("partition", "מחיצה", m, t, height - 2 * t, carcass_d,
              [piece("partition", wi, index=i, name=f"PART{i + 1}") for i in range(n - 1)])
        board("back", "גב", back_mat, back_t, height, width, [piece("back", wi, name="BACK")])

        for ci, cell in enumerate(wall.cells):
            def each(kind: str, name: str, count: int, suffix: str = "") -> list[dict]:
                return [piece(kind, wi, ci, i, f"{name}{i + 1}{suffix}") for i in range(count)]

            board("shelf", "מדף", m, t, inner, carcass_d, each("shelf", "SH", cell.shelves))
            k = cell.drawers
            board("drawer_front", "חזית מגירה", m, t, inner, drawer_h, each("drawer_front", "DF", k))
            board("drawer_side", "צד קופסת מגירה", box_mat, box_t, box_d, box_h,
                  each("drawer_left", "DS", k, "L") + each("drawer_right", "DS", k, "R"))
            board("drawer_back", "גב קופסת מגירה", box_mat, box_t, box_w - 2 * box_t, box_h, each("drawer_back", "DB", k))
            board("drawer_bottom", "תחתית מגירה", bottom_mat, bottom_t, box_w, box_d, each("drawer_bottom", "DBT", k))
            part("slides", "זוג מסילות למגירה", box_d, k)
            if cell.kind in RAIL_KINDS:
                part("rail", "מוט תלייה", inner, 1)

        doors = door_count(wall, cfg.doors, c)
        if doors:
            door_w = (width - (doors + 1) * door_gap) // doors if cfg.doors == "hinged" else width // doors
            board("door", DOOR_LABELS[cfg.doors], m, t, height - 2 * door_gap, door_w,
                  [piece("door", wi, index=i, name=f"DOOR{i + 1}") for i in range(doors)])
            doors_total += doors

    # Same counts as the quote: one handle per door, one mirror door.
    part("handle", HANDLE_LABELS[cfg.handle], None, doors_total)
    if cfg.mirror and doors_total:
        part("mirror", "מראה (מודבקת על אחת הדלתות)", None, 1)

    notes = ["כל המידות במילימטרים: אורך × רוחב × עובי."]
    if c.get("example"):
        notes.append("הנחות הבנייה (חומר הגב, קופסאות המגירות והמרווחים) הן ערכי דוגמה מכללי המידות, עד שהנגר יאשר אותן.")
    if len(cfg.walls) > 1:
        notes.append("פינות בין הקירות לא מחושבות: כל קיר מופיע כארון נפרד. יש לבדוק את הפינות ידנית.")
    if cfg.doors == "sliding":
        notes.append("דלתות הזזה: החפיפה בין הדלתות והמסילות לא מחושבות.")

    board_list = list(boards.values())
    return {"available": True, "missing": [], "boards": board_list, "hardware": list(parts.values()), "notes": notes,
            "board_count": sum(b["qty"] for b in board_list),
            "back_area_mm2": sum(b["length"] * b["width"] * b["qty"] for b in board_list if b["key"] == "back")}

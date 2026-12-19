"""Panel estimates from an approved configuration.

Dimensions are in millimetres. Geometry follows the 3D preview. Joinery,
edge banding, saw kerf, drawer boxes and sliding-door overlap require carpenter
review before production. Pricing currently uses front area, not sheet area.
"""
from collections import Counter

from .domain import Config, door_count
from .pricing import front_area_mm2


def calculate(cfg: Config, constraints: dict) -> dict:
    p = constraints["panel"]
    h, depth = cfg.height, cfg.depth
    boards = Counter()

    def add(part: str, length: int, width: int, thickness: int = p, material: str = cfg.material, count: int = 1):
        if count <= 0:
            return
        if min(length, width, thickness) <= 0:
            raise ValueError("מידות לוח אינן תקינות. יש לבדוק את העיצוב.")
        boards[(part, length, width, thickness, material)] += count

    for wi, wall in enumerate(cfg.walls):
        w, n = wall.width, len(wall.cells)
        add("side", h, depth, count=2)
        add("top_bottom", w - 2 * p, depth, count=2)
        add("back", h, w, thickness=6, material="backing")
        add("partition", h - 2 * p, depth - 6, count=n - 1)
        for i, cell in enumerate(wall.cells):
            # Integer boundaries preserve the complete width when it is not divisible by n.
            left, right = w * i // n, w * (i + 1) // n
            inner = right - left - (p if i == 0 else p // 2) - (p if i == n - 1 else p - p // 2)
            add("shelf", inner, depth - 40, count=cell.shelves)
            add("drawer_front", inner - 4, constraints["drawer_height"] - 6, count=cell.drawers)
        doors = door_count(wall, cfg.doors, constraints)
        for i in range(doors):
            width = w * (i + 1) // doors - w * i // doors
            # Preview clearances are estimates. Sliding overlap is not a final cut size.
            width = width + 20 if cfg.doors == "sliding" else width - 3
            part = "mirror_door" if cfg.mirror and wi == 0 and i == doors // 2 else "door"
            add(part, h - 4, width)

    rows = [{"part": part, "length_mm": length, "width_mm": width, "thickness_mm": thick,
             "material": material, "quantity": qty, "area_mm2": length * width * qty}
            for (part, length, width, thick, material), qty in sorted(boards.items())]
    total = sum(row["area_mm2"] for row in rows)
    front = front_area_mm2(cfg)
    return {"rows": rows, "total_area_mm2": total, "pricing_front_area_mm2": front,
            "difference_mm2": total - front, "areas_match": total == front,
            "panel_mm": p, "back_mm": 6}

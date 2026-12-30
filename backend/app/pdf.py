"""The carpenter's PDF for an approved order: customer, dimensions, material, cells and price."""
from pathlib import Path

from fpdf import FPDF
from fpdf.enums import XPos, YPos

FONT = Path(__file__).with_name("fonts") / "DejaVuSans.ttf"

# Same wording as LABELS in frontend/js/ui.js; keep in sync.
CATEGORY = {"wardrobe": "ארון", "walkin": "חדר ארונות"}
DOORS = {"hinged": "דלתות ציר", "sliding": "דלתות הזזה", "none": "בלי דלתות"}
HANDLES = {"bar": "מוט שחור", "knob": "כפתור פליז", "push": "לחיצה"}
KINDS = {"hang": "תלייה", "shelves": "מדפים", "drawers": "מגירות", "combo": "תלייה + מגירות"}


def _cm(mm: int) -> str:
    return f"{mm / 10:g} ס״מ"


def spec_rows(data: dict, materials: dict[str, str]) -> list[tuple[str, str]]:
    walls = data["walls"]
    many = len(walls) > 1
    rows = [("סוג", CATEGORY[data["category"]])]
    rows += [(f"רוחב קיר {i}" if many else "רוחב", _cm(w["width"])) for i, w in enumerate(walls, 1)]
    rows += [("גובה", _cm(data["height"])), ("עומק", _cm(data["depth"])),
             ("חומר", materials.get(data["material"], data["material"])),
             ("דלתות", DOORS[data["doors"]] + (" + דלת מראה" if data["mirror"] and data["doors"] != "none" else ""))]
    if data["doors"] != "none":
        rows.append(("ידיות", HANDLES[data["handle"]]))
    for i, wall in enumerate(walls, 1):
        for j, c in enumerate(wall["cells"], 1):
            rows.append((f"קיר {i}, תא {j}" if many else f"תא {j}",
                         f"{KINDS[c['kind']]} · {c['shelves']} מדפים · {c['drawers']} מגירות"))
    return rows


def build(order: dict, materials: dict[str, str]) -> bytes:
    """order is workflow.order_view(admin=True)."""
    pdf = FPDF()
    pdf.set_title(f"הזמנה {order['id']}")
    pdf.add_font("DejaVu", fname=FONT)
    pdf.set_text_shaping(True)  # right-to-left ordering
    pdf.add_page()

    def line(text: str, size: int = 11) -> None:
        pdf.set_font("DejaVu", size=size)
        pdf.multi_cell(0, size * 0.6, text, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    def table(title: str, rows: list[tuple[str, str]]) -> None:
        pdf.ln(4)
        line(title, 14)
        pdf.set_font("DejaVu", size=11)
        # Label on the right, value to its left.
        with pdf.table(col_widths=(65, 35), text_align="RIGHT", first_row_as_headings=False, line_height=7) as t:
            for label, value in rows:
                t.row((value, label))

    current, customer, quote = order["current"], order["customer"], order["current"]["quote"]
    symbol = "₪" if quote["currency"] == "ILS" else quote["currency"]
    line(f"הזמנה {order['id']} · גרסה {current['version']}", 20)
    table("לקוח", [("שם", customer["name"]), ("טלפון", customer["phone"]), ("אימייל", customer["email"])])
    table("מפרט", spec_rows(current["data"], materials))
    table("מחיר", [(x["label"], f"{x['amount']:,} {symbol}") for x in quote["lines"]]
          + [("סה״כ", f"{quote['total']:,} {symbol}")])
    if order["carpenter_note"]:
        pdf.ln(4)
        line("הערות הנגר", 14)
        line(order["carpenter_note"])
    return bytes(pdf.output())

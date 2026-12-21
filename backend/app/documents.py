"""The carpenter's production PDF: the final design, its measurements, the customer and the payment."""
from datetime import datetime, timezone
from pathlib import Path

from fpdf import FPDF
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import storage, workflow
from .db import Material, Order, Payment, User, audit
from .pricing import HANDLE_LABELS
from .security import error

FONTS = Path(__file__).parent / "fonts"
CATEGORY = {"wardrobe": "ארון", "walkin": "חדר ארונות"}
DOORS = {"hinged": "דלתות ציר", "sliding": "דלתות הזזה", "none": "בלי דלתות"}
KIND = {"hang": "תלייה", "shelves": "מדפים", "drawers": "מגירות", "combo": "תלייה + מגירות"}


def order_pdf(db: Session, admin: User, order: Order) -> bytes:
    if order.status not in (workflow.PAID, "HANDED_OFF"):
        raise error(409, "not_final", "המפרט לייצור זמין רק אחרי התשלום")
    path = f"orders/{order.id}/spec-v{order.current_version}.pdf"
    saved = storage.get(path)
    if saved is not None:
        return saved
    payment = db.scalars(select(Payment).where(Payment.order_id == order.id, Payment.status == "paid")).first()
    names = {m.code: m.name for m in db.scalars(select(Material))}
    content = render(workflow.order_view(db, order, admin=True), names, payment.provider_ref if payment else "")
    if not storage.put_new(path, content, "application/pdf"):  # another request saved it a moment ago
        return storage.get(path) or content
    audit(db, admin.id, "order.pdf", f"order:{order.id}", path=path)
    db.commit()
    return content


def cm(mm: float) -> str:
    return f"{round(mm / 10, 1):g}"


def money(amount: int, currency: str) -> str:
    return f"₪{amount:,}" if currency == "ILS" else f"{amount:,} {currency}"


def sections(view: dict, materials: dict, payment_ref: str) -> list[tuple[str, list[tuple[str, str]]]]:
    data, quote, who = view["current"]["data"], view["current"]["quote"], view["customer"] or {}
    many = len(data["walls"]) > 1
    design = [("סוג", CATEGORY[data["category"]])]
    design += [(f"רוחב קיר {i + 1}" if many else "רוחב", f"{cm(w['width'])} ס״מ") for i, w in enumerate(data["walls"])]
    design += [("גובה", f"{cm(data['height'])} ס״מ"), ("עומק", f"{cm(data['depth'])} ס״מ"),
               ("חומר", materials.get(data["material"], data["material"])),
               ("דלתות", DOORS[data["doors"]] + (" + דלת מראה" if data["mirror"] and data["doors"] != "none" else ""))]
    if data["doors"] != "none":
        design.append(("ידיות", HANDLE_LABELS.get(data["handle"], data["handle"])))
    cells = [((f"קיר {wi + 1}, " if many else "") + f"תא {ci + 1}",
              f"{KIND[c['kind']]}, רוחב {cm(w['width'] / len(w['cells']))} ס״מ, מדפים: {c['shelves']}, מגירות: {c['drawers']}")
             for wi, w in enumerate(data["walls"]) for ci, c in enumerate(w["cells"])]
    price = [(line["label"], money(line["amount"], quote["currency"])) for line in quote["lines"]]
    price += [("סה״כ", money(quote["total"], quote["currency"])), ("אסמכתת תשלום", payment_ref or "לא נמצאה")]
    out = [("לקוח", [("שם", who.get("name", "")), ("טלפון", who.get("phone", "")), ("אימייל", who.get("email", ""))]),
           ("מידות וחומרים", design), ("חלוקה פנימית, משמאל לימין בשרטוט", cells), ("מחיר ותשלום", price)]
    if view["carpenter_note"]:
        out.insert(1, ("הערת הנגר", [("הערה", view["carpenter_note"])]))
    return out


class Sheet(FPDF):
    title_text = ""

    def footer(self):
        self.set_y(-14)
        self.set_font("Heebo", size=9)
        self.set_text_color(100)
        self.cell(0, 6, f"{self.title_text} · עמוד {self.page_no()}", align="C")


def render(view: dict, materials: dict, payment_ref: str) -> bytes:
    pdf = Sheet(format="A4")
    for style, name in (("", "Regular"), ("B", "Bold")):
        pdf.add_font("Heebo", style, FONTS / f"Heebo-{name}.ttf")
    pdf.set_font("Heebo", size=11)
    pdf.set_text_shaping(True)  # right-to-left text with numbers inside
    pdf.set_margins(18, 16, 18)
    pdf.set_auto_page_break(True, 20)
    pdf.title_text = f"הזמנה {view['id']} · גרסה {view['current']['version']}"
    pdf.set_title(pdf.title_text)
    pdf.set_lang("he")
    pdf.add_page()
    pdf.set_font("Heebo", "B", 22)
    pdf.cell(0, 11, f"מפרט לייצור, הזמנה {view['id']}", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Heebo", size=11)
    made = datetime.now(timezone.utc)
    pdf.cell(0, 7, f"גרסה {view['current']['version']} · הופק ב-{made:%d.%m.%Y}", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)
    _elevation(pdf, view["current"]["data"])
    for heading, rows in sections(view, materials, payment_ref):
        if pdf.will_page_break(22):
            pdf.add_page()
        pdf.set_font("Heebo", "B", 14)
        pdf.cell(0, 9, heading, align="R", new_x="LMARGIN", new_y="NEXT")
        for label, value in rows:
            _row(pdf, label, value)
        pdf.ln(4)
    return bytes(pdf.output())


def _row(pdf: FPDF, label: str, value: str) -> None:
    label_w, value_w = 62, pdf.epw - 62

    def count(width, text, style):
        pdf.set_font("Heebo", style, 11)
        return len(pdf.multi_cell(width, 6, text, align="R", dry_run=True, output="LINES"))

    height = 6 * max(count(label_w, label, "B"), count(value_w, value or "-", ""))
    if pdf.will_page_break(height + 2):
        pdf.add_page()
    y, page = pdf.get_y() + 1, pdf.page
    pdf.set_draw_color(215)
    pdf.set_line_width(0.2)
    pdf.line(pdf.l_margin, y - 1, pdf.w - pdf.r_margin, y - 1)
    pdf.set_xy(pdf.l_margin + value_w, y)
    pdf.set_font("Heebo", "B", 11)
    pdf.multi_cell(label_w, 6, label, align="R")
    pdf.set_xy(pdf.l_margin, y)
    pdf.set_font("Heebo", size=11)
    pdf.multi_cell(value_w, 6, value or "-", align="R")
    bottom = y + height if pdf.page == page else pdf.get_y()  # a very long note continues on the next page
    pdf.set_xy(pdf.l_margin, bottom + 1)


def _elevation(pdf: FPDF, data: dict) -> None:
    """Front view, the same drawing as elevationSVG() in frontend/js/ui.js (keep in sync)."""
    gap, H = 120, data["height"]
    total = sum(w["width"] for w in data["walls"]) + gap * (len(data["walls"]) - 1)
    k = min(pdf.epw / total, 78 / H)
    left, top = pdf.l_margin + (pdf.epw - total * k) / 2, pdf.get_y()

    def line(x1, y1, x2, y2, width, color=(31, 29, 26)):
        pdf.set_draw_color(*color)
        pdf.set_line_width(width)
        pdf.line(left + x1 * k, top + y1 * k, left + x2 * k, top + y2 * k)

    x = 0
    pdf.set_font("Heebo", size=9)
    for w in data["walls"]:
        cw = w["width"] / len(w["cells"])
        for ci, c in enumerate(w["cells"]):
            cx, y = x + ci * cw, H - 18
            if ci:
                line(cx, 0, cx, H, 0.4)
            pdf.set_draw_color(102, 95, 85)
            pdf.set_line_width(0.25)
            for _ in range(c["drawers"]):
                y -= 200
                pdf.rect(left + (cx + 30) * k, top + (y + 12) * k, (cw - 60) * k, 176 * k)
            rail = c["kind"] in ("hang", "combo")
            start = 1000 if rail else 18
            if rail:
                line(cx + 40, 90, cx + cw - 40, 90, 0.7, (138, 90, 43))
            for s in range(1, c["shelves"] + 1):
                sy = start + (y - start) * s / (c["shelves"] + 1)
                line(cx, sy, cx + cw, sy, 0.3)
        pdf.set_draw_color(31, 29, 26)
        pdf.set_line_width(0.6)
        pdf.rect(left + x * k, top, w["width"] * k, H * k)
        pdf.set_xy(left + x * k, top + H * k + 1)
        pdf.cell(w["width"] * k, 5, f"{cm(w['width'])} ס״מ", align="C")
        x += w["width"] + gap
    pdf.set_xy(pdf.l_margin, top + H * k + 10)

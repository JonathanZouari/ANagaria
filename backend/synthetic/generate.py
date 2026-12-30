"""Synthetic (made-up) data for the `synthetic` schema, see schema.sql. Deterministic: the same seed and end
date always give the same rows.

Designs change only through domain.apply_op() and every price comes from pricing.calculate() with the default
rules, so the data is what the real app would have stored. No real people: names are invented, every email is
@example.com, every phone is 050-555-xxxx, and nobody can log in (no password hash).

    python -m synthetic.generate --dry-run           # counts only, no database
    python -m dotenv -f .env run -- python -m synthetic.generate
                                                      # writes to SYNTHETIC_DATABASE_URL (schema synthetic only)
"""
import argparse
import os
import random
import sys
from datetime import date, datetime, time, timedelta, timezone

from app import domain, pricing
from app.rules import DEFAULT_CONSTRAINTS as C, DEFAULT_PRICING as P
from app.seed import MATERIALS, catalog

SEED, END = 2026, date(2026, 12, 27)
CUSTOMERS, MONTHS = 300, 12
DESIGNS_PER_CUSTOMER, GUEST_SHARE = 3.2, 0.22
SAVED, SUBMITTED, PAID = 0.35, 0.12, 0.70    # of all designs, of all designs, of orders
REVISED, REVIEWED = 0.20, 0.92                # of orders
WALKIN = 0.20
# Orders by calendar month, January first: busy before Pesach, in summer and before the autumn holidays.
SEASON = [0.8, 0.75, 1.25, 1.1, 0.9, 1.15, 1.3, 1.35, 1.5, 1.2, 0.85, 0.9]
TZ = timezone(timedelta(hours=2))

FIRST = [("נועה", "noa"), ("עומר", "omar"), ("אולגה", "olga"), ("דוד", "david"), ("מרים", "miriam"), ("רים", "reem"),
         ("אלכסנדר", "alex"), ("ליאת", "liat"), ("יוסף", "yosef"), ("מאיה", "maya"), ("סמיר", "samir"), ("תמר", "tamar"),
         ("אברהם", "avraham"), ("נטליה", "natalia"), ("איתי", "itai"), ("לינא", "lina"), ("יעל", "yael"), ("מוחמד", "mohammad"),
         ("שירה", "shira"), ("דניאל", "daniel"), ("אסתר", "ester"), ("ולדימיר", "vladimir"), ("הדר", "hadar"), ("אמל", "amal"),
         ("טספאי", "tesfay"), ("רונית", "ronit"), ("גיל", "gil"), ("סבטלנה", "svetlana"), ("עדי", "adi"), ("כרים", "karim")]
LAST = [("לוי", "levi"), ("חדאד", "haddad"), ("קוזלוב", "kozlov"), ("מזרחי", "mizrahi"), ("טספאי", "tesfai"),
        ("חורי", "khoury"), ("פרידמן", "friedman"), ("אדרי", "edri"), ("כהן", "cohen"), ("ביטון", "biton"),
        ("נסאר", "nassar"), ("פרץ", "peretz"), ("גבאי", "gabay"), ("אבו-ריא", "aburia"), ("שלום", "shalom"),
        ("איבנוב", "ivanov"), ("אלמו", "alemu"), ("דהן", "dahan"), ("עזאם", "azzam"), ("ברק", "barak")]
CITIES = [("תל אביב", 14), ("ירושלים", 12), ("חיפה", 9), ("ראשון לציון", 7), ("פתח תקווה", 6), ("אשדוד", 6),
          ("נתניה", 6), ("באר שבע", 6), ("חולון", 4), ("רמת גן", 4), ("נצרת", 4), ("רחובות", 3), ("מודיעין", 3),
          ("כפר סבא", 3), ("אום אל-פחם", 2), ("עכו", 2), ("כרמיאל", 2), ("אילת", 2)]
CHAT = [("אני צריכה ארון לחדר השינה, הקיר ברוחב {w} ס\"מ", "בשמחה. עדכנתי רוחב ל-{w} ס\"מ. מה גובה התקרה?"),
        ("התקרה בגובה {h}", "עדכנתי גובה ל-{h} ס\"מ. רוצים יותר תלייה או יותר מדפים?"),
        ("יותר מגירות בבקשה", "הוספתי מגירות בתא האמצעי. איך זה נראה?"),
        ("אפשר בצבע אחר?", "יש אלון טבעי, אגוז, אפר בהיר ולבן מט. איזה מדבר אליכם?"),
        ("כמה זה עולה בערך?", "המחיר מופיע בצד, ומתעדכן עם כל שינוי. הנגר מאשר אותו בסוף."),
        ("ומה עם דלתות הזזה?", "החלפתי לדלתות הזזה. הן נוחות בחדר צר."),
        ("תודה, אני אשמור", "מעולה. העיצוב נשמר באזור האישי, ואפשר לחזור אליו מתי שרוצים.")]
NOTES = ["הוספתי מדף בתא הימני, כדי שהמידות יתאימו לגומחה.", "צמצמתי עומק ב-5 ס\"מ בגלל פתח החשמל בקיר.",
         "החלפתי לדלתות ציר: מסילת הזזה לא נכנסת מתחת לקורה.", "הגבהתי את המוט, כדי שמעילים ארוכים ייתלו טוב."]
A11Y = ["כפתורי הצבע לא נקראים בקורא המסך", "קשה לגרור את הארון עם המקלדת", "הניגודיות בכפתור 'הבא' נמוכה",
        "הכתוביות בשיחה עם נועה קטנות", "לא ברור איך מגדילים את הטקסט"]
TABLES = ["users", "materials", "catalog_models", "rule_sets", "configurations", "configuration_versions", "quotes",
          "orders", "professional_reviews", "customer_acceptances", "payments", "payment_events", "audit_events",
          "conversations", "accessibility_requests"]


class Gen:
    def __init__(self, seed: int = SEED, end: date = END):
        self.r = random.Random(seed)
        self.end = datetime.combine(end, time(18, 0), TZ)
        self.start = self.end - timedelta(days=round(MONTHS * 30.44))
        self.t: dict[str, list[dict]] = {k: [] for k in TABLES}
        self.ids = {k: 0 for k in TABLES}
        self.materials = {m[0] for m in MATERIALS}

    def nid(self, table: str) -> int:
        self.ids[table] += 1
        return self.ids[table]

    def add(self, table: str, **row) -> dict:
        self.t[table].append(row)
        return row

    def when(self) -> datetime:
        """A moment in the window, weighted by season."""
        while True:
            d = self.start + timedelta(seconds=self.r.uniform(0, (self.end - self.start).total_seconds()))
            if self.r.random() * 1.5 < SEASON[d.month - 1]:
                return d.replace(hour=self.r.choice([9, 10, 11, 13, 16, 19, 20, 21, 22]), minute=self.r.randrange(60))

    def later(self, t: datetime, hours: float) -> datetime:
        return min(self.end, t + timedelta(hours=self.r.uniform(hours * 0.3, hours * 1.7)))

    def audit(self, actor, action, resource, at, **meta):
        self.add("audit_events", id=self.nid("audit_events"), actor_id=actor, action=action, resource=resource,
                 meta=meta, created_at=at)

    # ---------- reference data ----------
    def reference(self):
        for code, name, color, edge, sort in MATERIALS:
            self.add("materials", code=code, name=name, color=color, edge=edge, active=True, sort=sort)
        self.models = []
        for i, m in enumerate(catalog(), 1):
            self.add("catalog_models", id=i, category=m.category, title=m.title, description=m.description,
                     template=m.template, fixed_price=m.fixed_price, active=True, sort=i)
            self.models.append((i, m))
        self.admin = self.add("users", id=self.nid("users"), email="carpenter@example.com", name="הנגר",
                              phone="050-555-0100", password_hash="!synthetic", role="admin", city="חיפה",
                              created_at=self.start - timedelta(days=30))["id"]
        for kind, data in (("constraints", C), ("pricing", P)):
            self.add("rule_sets", id=self.nid("rule_sets"), kind=kind, version=1, data=data, author_id=None,
                     created_at=self.start - timedelta(days=30))

    def customers(self):
        cities, weights = zip(*CITIES)
        self.cust = []
        used = set()
        for _ in range(CUSTOMERS):
            (fh, fl), (lh, ll) = self.r.choice(FIRST), self.r.choice(LAST)
            local = f"{fl}.{ll}"
            n = 1
            while local in used:
                n += 1
                local = f"{fl}.{ll}{n}"
            used.add(local)
            uid = self.nid("users")
            self.add("users", id=uid, email=f"{local}@example.com", name=f"{fh} {lh}",
                     phone=f"050-555-{1000 + uid:04d}", password_hash="!synthetic", role="customer",
                     city=self.r.choices(cities, weights)[0], created_at=self.when())
            self.cust.append(self.t["users"][-1])

    # ---------- designs ----------
    def first_config(self) -> tuple[domain.Config, int | None]:
        if self.r.random() < 0.3:
            mid, m = self.r.choice(self.models)
            return domain.parse({**m.template, "model_id": mid}), mid
        cat = "walkin" if self.r.random() < WALKIN else "wardrobe"
        cfg = domain.new_config(cat, C, self.r.choice(sorted(self.materials)))
        return cfg, None

    def random_op(self, cfg: domain.Config) -> tuple[str, dict]:
        r = self.r
        kind = r.choices(["dims", "look", "template", "cell"], [4, 3, 1, 3])[0]
        if kind == "dims":
            return "set_dimensions", {"width": r.randrange(120, 360, 10) * 10, "height": r.randrange(200, 271, 5) * 10,
                                      "depth": r.choice([450, 550, 600, 600, 650])}
        if kind == "look":
            doors = "none" if cfg.category == "walkin" else r.choice(["hinged", "hinged", "sliding"])
            return "set_appearance", {"material": r.choice(sorted(self.materials)), "doors": doors,
                                      "handle": r.choice(["bar", "knob", "push"]),
                                      "mirror": doors == "sliding" and r.random() < 0.4}
        if kind == "template":
            return "apply_template", {"name": r.choice(domain.TEMPLATES)}
        cells = len(cfg.walls[0].cells)
        k = r.choice(["hang", "shelves", "drawers", "combo"])
        return "update_cell", {"cell": r.randrange(cells), "kind": k, "shelves": r.randint(2, 6) if k == "shelves" else None,
                               "drawers": r.randint(2, 4) if k == "drawers" else None}

    def price(self, cfg: domain.Config, model_id: int | None) -> dict | None:
        """What services.evaluate() would answer: None when the design has issues or no price."""
        if domain.validate(cfg, C):
            return None
        fixed = None
        if model_id is not None:
            m = dict(self.models)[model_id]
            if m.fixed_price and pricing.comparable(domain.dump(cfg)) == pricing.comparable(m.template):
                fixed = (m.title, m.fixed_price)
        q = pricing.calculate(cfg, P, C, fixed)
        return q if q["available"] and q["total"] else None

    def designs(self):
        total = round(CUSTOMERS * DESIGNS_PER_CUSTOMER)
        for n in range(total):
            cid = f"syn-{n + 1:04d}"
            owner = None if self.r.random() < GUEST_SHARE else self.r.choice(self.cust)
            at = self.when()
            if owner and at < owner["created_at"]:
                at = self.later(owner["created_at"], 2)
            cfg, mid = self.first_config()
            versions = [(cfg, "create", at)]
            for _ in range(max(0, round(self.r.gauss(5, 2.5)))):
                op, args = self.random_op(cfg)
                try:
                    cfg = domain.apply_op(cfg, op, args, C, self.materials)
                except domain.OpError:
                    continue
                at = self.later(at, 0.05)
                versions.append((cfg, self.r.choice(["manual", "manual", "agent"]), at))
            for v, (vc, src, vat) in enumerate(versions, 1):
                self.add("configuration_versions", id=self.nid("configuration_versions"), config_id=cid, version=v,
                         data=domain.dump(vc), author_id=owner["id"] if owner else None, source=src, created_at=vat)
            row = self.add("configurations", id=cid, owner_id=owner["id"] if owner else None,
                           guest_token=None if owner else f"guest-{self.r.getrandbits(64):016x}", model_id=mid,
                           material_code=cfg.material, version=len(versions), data=domain.dump(cfg), saved=False,
                           locked=False, updated_at=versions[-1][2])
            row["_cfg"], row["_owner"] = cfg, owner
            if self.r.random() < 0.4:
                self.chat(cid, cfg, versions[0][2])

    def chat(self, cid, cfg, at):
        msgs = []
        for user, noa in self.r.sample(CHAT, self.r.randint(2, 4)):
            w, h = cfg.walls[0].width // 10, cfg.height // 10
            msgs += [{"role": "user", "content": user.format(w=w, h=h)}, {"role": "assistant", "content": noa.format(w=w, h=h)}]
        self.add("conversations", id=f"conv-{cid}", config_id=cid, messages=msgs, updated_at=self.later(at, 0.3))

    def quote(self, conf, version: int, at) -> dict | None:
        data = next(v["data"] for v in self.t["configuration_versions"] if v["config_id"] == conf["id"] and v["version"] == version)
        q = self.price(domain.parse(data), conf["model_id"])
        if not q:
            return None
        return self.add("quotes", id=self.nid("quotes"), config_id=conf["id"], config_version=version, pricing_version=1,
                        lines=q["lines"], total=q["total"], currency=q["currency"], created_at=at)

    # ---------- the funnel ----------
    def funnel(self):
        owned = [c for c in self.t["configurations"] if c["owner_id"]]
        self.r.shuffle(owned)
        total = len(self.t["configurations"])
        n_saved, n_orders = round(total * SAVED), round(total * SUBMITTED)
        orders = 0
        for conf in owned[:n_saved]:
            conf["saved"] = True
            if self.r.random() < 0.4:
                self.quote(conf, max(1, conf["version"] - 1), self.later(conf["updated_at"], 0.1))  # an earlier price seen
            if orders < n_orders and self.order(conf):
                orders += 1

    def order(self, conf) -> bool:
        at = self.later(conf["updated_at"], 24)
        q = self.quote(conf, conf["version"], at)
        if q is None:
            return False
        uid, oid = conf["owner_id"], self.nid("orders")
        conf["locked"] = True
        o = self.add("orders", id=oid, customer_id=uid, config_id=conf["id"], submitted_version=conf["version"],
                     current_version=conf["version"], current_quote_id=q["id"], status="SUBMITTED", carpenter_note="",
                     created_at=at, updated_at=at)
        self.add("customer_acceptances", id=self.nid("customer_acceptances"), order_id=oid,
                 config_version=conf["version"], quote_id=q["id"], user_id=uid, created_at=at)
        self.audit(uid, "order.submit", f"order:{oid}", at, version=conf["version"], quote=q["id"])
        if self.r.random() > REVIEWED:
            return True                                     # still waiting for the carpenter
        at = self.later(at, 48)
        if self.r.random() < REVISED and self.revise(conf, o, at):
            at = self.later(at, 30)
            if self.r.random() < 0.15:
                return True                                 # the customer has not answered yet
            self.add("customer_acceptances", id=self.nid("customer_acceptances"), order_id=oid,
                     config_version=o["current_version"], quote_id=o["current_quote_id"], user_id=uid, created_at=at)
            self.audit(uid, "order.accept", f"order:{oid}", at, version=o["current_version"], quote=o["current_quote_id"])
        else:
            note = self.r.choice(["", "", "המידות נראות טוב, מאשר."])
            self.add("professional_reviews", id=self.nid("professional_reviews"), order_id=oid,
                     config_version=o["current_version"], quote_id=o["current_quote_id"], reviewer_id=self.admin,
                     outcome="approved", notes=note, created_at=at)
            o["carpenter_note"] = note
            self.audit(self.admin, "order.approve", f"order:{oid}", at, version=o["current_version"])
        self.pay(o, at)
        return True

    def revise(self, conf, o, at) -> bool:
        cfg = conf["_cfg"]
        for _ in range(5):
            op, args = self.random_op(cfg)
            try:
                new = domain.apply_op(cfg, op, args, C, self.materials)
            except domain.OpError:
                continue
            if domain.dump(new) != domain.dump(cfg) and self.price(new, conf["model_id"]):
                break
        else:
            return False
        if self.r.random() < 0.3:                            # a link went out before the carpenter changed it
            self.link(o, self.later(o["created_at"], 20), status="superseded")
        v = conf["version"] + 1
        self.add("configuration_versions", id=self.nid("configuration_versions"), config_id=conf["id"], version=v,
                 data=domain.dump(new), author_id=self.admin, source="admin", created_at=at)
        conf.update(version=v, data=domain.dump(new), material_code=new.material, updated_at=at, _cfg=new)
        q = self.quote(conf, v, at)
        note = self.r.choice(NOTES)
        o.update(current_version=v, current_quote_id=q["id"], status="REVISION_PENDING_CUSTOMER", carpenter_note=note,
                 updated_at=at)
        self.add("professional_reviews", id=self.nid("professional_reviews"), order_id=o["id"], config_version=v,
                 quote_id=q["id"], reviewer_id=self.admin, outcome="revised", notes=note, created_at=at)
        self.audit(self.admin, "order.revise", f"order:{o['id']}", at, version=v, quote=q["id"])
        return True

    def link(self, o, at, status="pending") -> dict:
        ref = f"sbx_syn{self.nid('payments'):05d}"
        quote = next(q for q in self.t["quotes"] if q["id"] == o["current_quote_id"])
        p = self.add("payments", id=self.ids["payments"], order_id=o["id"], quote_id=quote["id"],
                     config_version=o["current_version"], amount=quote["total"], currency=quote["currency"],
                     provider_ref=ref, url=f"https://payments.example.com/sandbox/{ref}", status=status, created_at=at)
        self.audit(None, "payment.link", f"order:{o['id']}", at, ref=ref, amount=quote["total"])
        return p

    def event(self, p, kind, result, at):
        eid = f"evt_syn{self.nid('payment_events'):05d}"
        self.add("payment_events", id=self.ids["payment_events"], event_id=eid, provider_ref=p["provider_ref"],
                 status=kind, result=result, created_at=at)
        self.audit(None, f"payment.event.{result}", f"payment:{p['provider_ref']}", at, event=eid)

    def pay(self, o, at):
        p = self.link(o, at)
        o.update(status="PAYMENT_PENDING", updated_at=at)
        # PAID is a share of all orders; some orders never reach a link, so the rate here is a little higher.
        if self.r.random() > PAID / REVIEWED:
            return
        at = self.later(at, 20)
        if self.r.random() < 0.15:                           # the first card was declined, a new link was issued
            p["status"] = "failed"
            self.event(p, "payment.failed", "failed", at)
            at = self.later(at, 6)
            p = self.link(o, at)
        p["status"] = "paid"
        o.update(status="PAID", updated_at=at)
        self.event(p, "payment.succeeded", "paid", at)
        if self.r.random() < 0.3:                            # the provider sent the same event twice
            self.add("payment_events", id=self.nid("payment_events"), event_id=f"evt_syn{self.ids['payment_events']:05d}",
                     provider_ref=p["provider_ref"], status="payment.succeeded", result="ignored_paid",
                     created_at=self.later(at, 0.1))

    def accessibility(self):
        for i in range(max(2, CUSTOMERS // 60)):
            at = self.when()
            name, email = (self.cust[i * 7]["name"], self.cust[i * 7]["email"]) if self.r.random() < 0.7 else ("פונה", "")
            self.add("accessibility_requests", id=self.nid("accessibility_requests"), name=name, email=email, phone="",
                     page=self.r.choice(["/designer.html", "/index.html", "/account.html"]), message=self.r.choice(A11Y),
                     status="handled" if at < self.end - timedelta(days=14) else "open", created_at=at,
                     due_at=at + timedelta(days=45))

    def run(self) -> dict[str, list[dict]]:
        self.reference()
        self.customers()
        self.designs()
        self.funnel()
        self.accessibility()
        for c in self.t["configurations"]:
            c.pop("_cfg", None)
            c.pop("_owner", None)
        return self.t


def generate(seed: int = SEED, end: date = END) -> dict[str, list[dict]]:
    return Gen(seed, end).run()


def write(tables: dict[str, list[dict]], url: str) -> None:
    """Replace everything in schema synthetic, in one transaction. Never touches any other schema.

    Uses pg8000 (pure Python): some Windows machines block psycopg's compiled driver. Always encrypted."""
    import json
    import ssl
    from urllib.parse import unquote, urlsplit

    import pg8000.dbapi

    u = urlsplit(url.replace("postgresql+psycopg://", "postgresql://", 1))
    # Encrypted like libpq's sslmode=require (the Postgres default for Supabase): Supabase signs the pooler with
    # its own CA, which Windows does not know. Set SYNTHETIC_DATABASE_CA to its .crt file to also verify it.
    ca = os.environ.get("SYNTHETIC_DATABASE_CA", "").strip()
    tls = ssl.create_default_context(cafile=ca) if ca else ssl.create_default_context()
    if not ca:
        tls.check_hostname, tls.verify_mode = False, ssl.CERT_NONE
    conn = pg8000.dbapi.connect(user=unquote(u.username or ""), password=unquote(u.password or ""), host=u.hostname,
                                port=u.port or 5432, database=(u.path or "/postgres").lstrip("/") or "postgres",
                                ssl_context=tls, timeout=60)
    try:
        cur = conn.cursor()
        cur.execute("truncate " + ", ".join(f"synthetic.{t}" for t in TABLES))
        for t in TABLES:
            rows = tables[t]
            if not rows:
                continue
            cols = list(rows[0])
            js = [isinstance(rows[0][c], (dict, list)) for c in cols]
            one = "(" + ", ".join("%s::jsonb" if j else "%s" for j in js) + ")"
            for i in range(0, len(rows), 200):          # 200 rows a statement: few round trips
                chunk = rows[i:i + 200]
                params = [json.dumps(r[c], ensure_ascii=False) if j else r[c] for r in chunk for c, j in zip(cols, js)]
                cur.execute(f"insert into synthetic.{t} ({', '.join(cols)}) values " + ", ".join([one] * len(chunk)), params)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def check_url(url: str) -> str | None:
    """What is wrong with the connection string, in words that never repeat any part of it."""
    if "YOUR-PASSWORD" in url or "YOUR_PASSWORD" in url:
        return "still holds the [YOUR-PASSWORD] placeholder: replace it, brackets included, with the database password"
    if not url.startswith(("postgresql://", "postgres://")):
        return "must start with postgresql:// (copy the whole string from Supabase, Connect, Session pooler)"
    if url.count("@") != 1:
        return "has more or fewer than one @: the password may contain @ (choose a password of letters and digits)"
    if "[" in url or "]" in url:
        return "contains [ or ]: remove the square brackets around the password"
    if any(ch.isspace() for ch in url):
        return "contains a space: remove spaces around the address"
    from urllib.parse import urlsplit
    try:
        u = urlsplit(url)
        port = u.port
    except ValueError:
        return "is not a valid address: the password may contain / ? # or : (choose letters and digits)"
    if not (u.hostname or "").endswith("pooler.supabase.com"):
        return "is not the Session pooler address (it should end with pooler.supabase.com:5432/postgres)"
    if port not in (5432, 6543):
        return "has an unexpected port (Session pooler uses 5432)"
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description="Fill schema synthetic with made-up Nagaria data.")
    ap.add_argument("--dry-run", action="store_true", help="generate and print counts, do not connect")
    ap.add_argument("--seed", type=int, default=SEED)
    args = ap.parse_args()
    tables = generate(args.seed)
    for t in TABLES:
        print(f"{t:24} {len(tables[t]):6}")
    if args.dry_run:
        return 0
    url = os.environ.get("SYNTHETIC_DATABASE_URL", "").strip()
    if not url:
        print("SYNTHETIC_DATABASE_URL is empty: add it to backend/.env (never commit it).", file=sys.stderr)
        return 2
    problem = check_url(url)
    if problem:
        print(f"SYNTHETIC_DATABASE_URL: {problem}", file=sys.stderr)
        return 2
    try:
        write(tables, url)
    except Exception as exc:  # never echo the URL: it holds the database password
        print(f"Could not write: {type(exc).__name__}", file=sys.stderr)
        return 1
    print("written to schema synthetic")
    return 0


if __name__ == "__main__":
    sys.exit(main())

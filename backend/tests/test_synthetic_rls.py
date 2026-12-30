"""rls.sql must cover every synthetic table and keep its promises (read from the file, no database needed).
The live check, every role against the real rows, is backend/synthetic/rls_check.sql."""
import pathlib
import re

import pytest

HERE = pathlib.Path(__file__).resolve().parents[1] / "synthetic"
SCHEMA = (HERE / "schema.sql").read_text(encoding="utf-8")
RLS = (HERE / "rls.sql").read_text(encoding="utf-8")
CODE = "\n".join(l.split("--", 1)[0] for l in RLS.splitlines())        # without comments
TABLES = re.findall(r"create table synthetic\.(\w+)", SCHEMA)
APP = ("app_guest", "app_customer", "app_admin", "app_system")
POLICIES = re.findall(r"create policy (\w+) on synthetic\.(\w+) for (\w+)\s+to ([\w, ]+?)\s*(?:using|with check)", CODE)


def test_every_table_has_policies_for_the_app():
    assert len(TABLES) == 15
    covered = {t for _, t, _, _ in POLICIES}
    assert covered == set(TABLES)
    assert "force row level security" in CODE and "enable row level security" in CODE


def test_policy_names_are_unique_and_name_their_table():
    names = [n for n, *_ in POLICIES]
    assert len(names) == len(set(names))
    assert all(n.startswith(t + "_") for n, t, _, _ in POLICIES)


def test_no_app_role_deletes():
    assert not [p for p in POLICIES if p[2] in ("delete", "all")]
    for g in re.findall(r"grant ([^;]+?) on synthetic\.", CODE):
        assert "delete" not in g and "truncate" not in g and g.strip() != "all"


@pytest.mark.parametrize("table", ["rule_sets", "configuration_versions", "quotes", "payment_events",
                                   "professional_reviews", "customer_acceptances", "audit_events"])
def test_history_is_append_only(table):
    assert not [p for p in POLICIES if p[1] == table and p[2] == "update"]
    assert not re.search(rf"grant [^;]*update[^;]* on synthetic\.{table}\b", CODE)


def test_password_hash_and_carpenter_note_are_withheld():
    for g in re.findall(r"grant select[^;]*;", CODE):
        assert "password_hash" not in g
        if "synthetic.users" in g:
            assert "(" in g                                   # column list, never the whole table
    customer_orders = [g for g in re.findall(r"grant (?:select|insert)[^;]*on synthetic\.orders to app_customer;", CODE)]
    assert customer_orders and all("carpenter_note" not in g and "(" in g for g in customer_orders)


def test_customers_never_write_prices_or_payments():
    for table in ("quotes", "payments", "payment_events"):
        writers = {r.strip() for _, t, cmd, roles in POLICIES if t == table and cmd in ("insert", "update")
                   for r in roles.split(",")}
        assert writers == {"app_system"}
    assert re.search(r"quotes_system_insert[^;]*with check \(total > 0\)", CODE)


def test_customer_cannot_promote_themselves():
    grants = re.findall(r"grant update \(([^)]*)\) on synthetic\.users to app_customer", CODE)
    assert grants and all("role" not in g and "email" not in g for g in grants)
    assert re.search(r"users_guest_insert[^;]*with check \(role = 'customer'\)", CODE)


def test_closed_to_the_api_and_no_unsafe_auth():
    for bad in ("anon", "authenticated", "user_metadata", "auth.role()", "bypassrls"):
        grants = " ".join(re.findall(r"grant [^;]*;", CODE))
        assert bad not in grants
    assert "user_metadata" not in CODE and "auth.role()" not in CODE
    # the one SECURITY DEFINER function is closed to everyone but the guest role
    assert CODE.count("security definer") == 1
    assert "revoke all on function synthetic.password_hash_for(text) from public, anon, authenticated" in CODE


def test_policies_call_the_helpers_once_per_query():
    assert "synthetic.app_uid()" in CODE
    bare = re.findall(r"(?<!select )synthetic\.app_(?:uid|guest)\(\)(?!\s*(?:returns|,|from|to))", CODE)
    assert not bare, bare


def test_orders_and_acceptances_are_tied_to_their_own_quote():
    order = re.search(r"create policy orders_customer_insert.*?;", CODE, re.S).group(0)
    assert "c.locked" in order and "synthetic.quotes q" in order and "q.config_id = orders.config_id" in order
    accept = re.search(r"create policy customer_acceptances_customer_insert.*?;", CODE, re.S).group(0)
    assert "o.current_quote_id = quote_id" in accept


def test_designs_keep_their_id_and_token_and_versions_their_author():
    for g in re.findall(r"grant ([^;]*?) on synthetic\.configurations to (app_guest|app_customer)", CODE):
        assert "update" not in g[0] or "(" in g[0]
        assert "guest_token" not in g[0].split("(", 1)[-1] or "update" not in g[0]
    versions = re.search(r"create policy configuration_versions_owner_insert.*?;", CODE, re.S).group(0)
    assert "author_id is not distinct from" in versions and "source <> 'admin'" in versions

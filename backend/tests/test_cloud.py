"""Connecting to the hosted project: secrets stay out of the output, and the file is private."""
import json
import stat

import httpx
import pytest

from app import cloud

PASSWORD, KEY = "p@ss/w:rd'#$x %20", "sb_secret_example"


@pytest.fixture
def linked(tmp_path, monkeypatch):
    link = tmp_path / "link.json"
    link.write_text(json.dumps({"project": {"name": "demo"}, "active_branch": {"ref": "abc", "pooler_url": "postgresql://postgres.abc@pool.test:5432/postgres"}}))
    monkeypatch.setattr(cloud, "LINK_FILE", link)
    monkeypatch.setattr(cloud, "ENV_FILE", tmp_path / ".env.cloud")
    monkeypatch.setattr(cloud.sys.stdin, "isatty", lambda: True, raising=False)
    return tmp_path


def run_setup(monkeypatch, typed):
    values, ran = iter(typed), {}
    monkeypatch.setattr(cloud, "getpass", lambda _="": next(values))
    monkeypatch.setattr(cloud, "check_database", lambda url: None if "wrong" not in url else "סיסמת בסיס הנתונים שגויה.")
    monkeypatch.setattr(cloud, "check_storage", lambda url, key: None if key == KEY else "המפתח לא מתאים.")
    monkeypatch.setattr(cloud.subprocess, "run", lambda cmd, env, cwd: ran.update(cmd=cmd, env=env) or type("R", (), {"returncode": 0}))
    assert cloud.main(["setup"]) == 0
    return ran


def test_setup_saves_privately_and_prints_nothing_secret(linked, monkeypatch, capsys):
    ran = run_setup(monkeypatch, ["wrong", PASSWORD, "sb_publishable_x", KEY])
    out = "".join(capsys.readouterr())
    assert PASSWORD not in out and KEY not in out
    assert stat.S_IMODE(cloud.ENV_FILE.stat().st_mode) == 0o600
    assert ran["cmd"][-1] == "app.set_admin_password"
    url = cloud.make_url(ran["env"]["DATABASE_URL"])
    assert (url.password, url.host, url.query["sslmode"]) == (PASSWORD, "pool.test", "require")
    assert ran["env"]["SUPABASE_URL"] == "https://abc.supabase.co" and ran["env"]["SUPABASE_SECRET_KEY"] == KEY


def test_running_again_keeps_sessions_valid(linked, monkeypatch):
    first = run_setup(monkeypatch, [PASSWORD, KEY])["env"]["SECRET_KEY"]
    assert run_setup(monkeypatch, ["another", KEY])["env"]["SECRET_KEY"] == first


def test_refuses_without_a_terminal(linked, monkeypatch):
    monkeypatch.setattr(cloud.sys.stdin, "isatty", lambda: False, raising=False)
    assert cloud.main(["setup"]) == 1
    assert not cloud.ENV_FILE.exists()


def test_wrong_key_and_no_network(monkeypatch):
    monkeypatch.setattr(httpx, "get", lambda *a, **k: httpx.Response(400))
    assert "Secret key" in cloud.check_storage("http://x", "k")
    monkeypatch.undo()
    assert "אין חיבור" in cloud.check_storage("http://127.0.0.1:9", "k")
    assert "אין חיבור" in cloud.check_database("postgresql://u:p@127.0.0.1:9/x")

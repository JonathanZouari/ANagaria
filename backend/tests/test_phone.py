"""The phone server: site and API on one HTTPS address, and nothing outside frontend/."""
import ssl
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
CHECK = """
from fastapi.testclient import TestClient
import phone
with TestClient(phone.build()) as c:
    assert 'apiUrl: ""' in c.get("/js/env.js").text
    assert "text/html" in c.get("/designer.html").headers["content-type"]
    assert c.get("/health").json()["ok"] and "enabled" in c.get("/api/v1/agent/live").json()
    for path in ("/.env", "/%2e%2e/backend/.env", "/../backend/.env"):
        assert c.get(path).status_code == 404, path
"""


def test_site_and_api_share_one_address():
    # In its own process: build() adds the site to the shared app object.
    done = subprocess.run([sys.executable, "-c", CHECK], cwd=BACKEND, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr


def test_certificate_is_reused_and_its_key_is_private(tmp_path, monkeypatch):
    sys.path.insert(0, str(BACKEND))
    import phone

    monkeypatch.setattr(phone, "CERTS", tmp_path / "certs")
    cert, key = phone.certificate("192.0.2.7")
    ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(cert, key)
    assert phone.CERTS.stat().st_mode & 0o077 == 0
    before = cert.read_bytes()
    assert phone.certificate("192.0.2.7")[0].read_bytes() == before

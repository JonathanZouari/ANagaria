"""Try the site on a phone in the same Wi-Fi: `python phone.py`, then open the printed address on the phone.

Browsers allow the microphone and camera only over HTTPS, so this serves the site and the API together with a self-signed
certificate. The phone shows a warning the first time. Development only: everyone in the network can open the address.
"""
import os
import socket
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
CERTS = HERE / ".phone"  # git-ignored
PORT = int(os.environ.get("PHONE_PORT", "8443"))


def lan_ip() -> str:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 9))  # sends nothing, only picks the network interface
        return s.getsockname()[0]


def certificate(ip: str) -> tuple[Path, Path]:
    cert, key = CERTS / f"{ip}.crt", CERTS / f"{ip}.key"
    if not (cert.exists() and key.exists()):
        CERTS.mkdir(mode=0o700, exist_ok=True)
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "90", "-subj", f"/CN={ip}",
                        "-addext", f"subjectAltName=IP:{ip},DNS:localhost", "-keyout", key, "-out", cert],
                       check=True, capture_output=True)
    return cert, key


def build():
    from fastapi import Response
    from fastapi.staticfiles import StaticFiles

    from app.main import app

    @app.get("/js/env.js", include_in_schema=False)
    def env_js():  # the API is on the same address as the site
        return Response('window.APP_CONFIG = { apiUrl: "" };', media_type="text/javascript", headers={"Cache-Control": "no-store"})

    app.mount("/", StaticFiles(directory=HERE.parent / "frontend", html=True))
    return app


if __name__ == "__main__":
    import uvicorn

    os.chdir(HERE)  # the same dev.db as the regular server
    ip = lan_ip()
    cert, key = certificate(ip)
    print(f"\n  https://{ip}:{PORT}/designer.html\n", flush=True)
    uvicorn.run(build(), host="0.0.0.0", port=PORT, ssl_certfile=str(cert), ssl_keyfile=str(key))

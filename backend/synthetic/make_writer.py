"""Gives the generator its own database login, without anyone seeing a password.

Makes a random password for the synthetic_writer role, writes the pooler URL with it into backend/.env
(SYNTHETIC_DATABASE_URL, replacing the line that is there; its host and port are kept) and prints ONLY the
SCRAM-SHA-256 verifier, a salted hash. Paste that into writer_role.sql where it says VERIFIER and run the SQL in
Supabase (SQL editor or MCP). The role can read and write schema synthetic and nothing else.

    python -m synthetic.make_writer
"""
import base64, hashlib, hmac, os, pathlib, secrets, string
from urllib.parse import urlsplit

env = pathlib.Path(__file__).resolve().parents[1] / ".env"
lines = env.read_text(encoding="utf-8").splitlines()
key = "SYNTHETIC_DATABASE_URL"
idx = next(i for i, l in enumerate(lines) if l.split("=", 1)[0].strip() == key)
old = urlsplit(lines[idx].split("=", 1)[1].strip())
host, port = old.hostname, old.port or 5432
ref = (old.username or "").split(".", 1)[1]           # postgres.<project ref>

pw = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(32))
salt, it = os.urandom(16), 4096
salted = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, it)
client_key = hmac.new(salted, b"Client Key", hashlib.sha256).digest()
stored = hashlib.sha256(client_key).digest()
server = hmac.new(salted, b"Server Key", hashlib.sha256).digest()
b = lambda x: base64.b64encode(x).decode()
verifier = f"SCRAM-SHA-256${it}:{b(salt)}${b(stored)}:{b(server)}"

lines[idx] = f"{key}=postgresql://synthetic_writer.{ref}:{pw}@{host}:{port}/postgres"
env.write_text("\n".join(lines) + "\n", encoding="utf-8")
del pw
print(verifier)

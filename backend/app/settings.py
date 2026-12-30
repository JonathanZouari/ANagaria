"""Environment configuration. Every secret comes from the environment, never from code."""
import os
import secrets


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name) or default


APP_ENV = _env("APP_ENV", "development")
IS_DEV = APP_ENV == "development"

DATABASE_URL = _env("DATABASE_URL", "sqlite:///./dev.db")
if DATABASE_URL.startswith("postgres://") or DATABASE_URL.startswith("postgresql://"):
    # Supabase hands out plain postgres URLs; SQLAlchemy needs the driver name.
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL.split("://", 1)[1]

SECRET_KEY = _env("SECRET_KEY")
if not SECRET_KEY:
    if not IS_DEV:
        raise RuntimeError("SECRET_KEY must be set outside development")
    SECRET_KEY = secrets.token_hex(32)  # dev only: tokens reset on restart

TOKEN_TTL_SECONDS = int(_env("TOKEN_TTL_SECONDS", str(7 * 24 * 3600)))

CORS_ORIGINS = [o.strip() for o in _env("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]
PUBLIC_API_URL = _env("PUBLIC_API_URL", "http://localhost:8000").rstrip("/")
FRONTEND_URL = _env("FRONTEND_URL", "http://localhost:5173").rstrip("/")

ADMIN_EMAIL = _env("ADMIN_EMAIL")
ADMIN_PASSWORD = _env("ADMIN_PASSWORD")

# OpenAI model for Noa. Its own variable name, so an old AI_MODEL=claude-... line in .env is not picked up.
AI_MODEL = _env("OPENAI_MODEL", "gpt-6.2-sol")
AI_EFFORT = _env("AI_EFFORT", "medium")
AI_ENABLED = _env("AI_ENABLED", "true") == "true"
AI_MAX_TOOL_ROUNDS = int(_env("AI_MAX_TOOL_ROUNDS", "6"))
# Requests per minute per client IP on the agent endpoint. Real quota is TBD (T16).
AI_RATE_PER_MINUTE = int(_env("AI_RATE_PER_MINUTE", "12"))
# Photos sent to Noa per client per hour (photos cost more than text). Task 6.
AI_IMAGES_PER_HOUR = int(_env("AI_IMAGES_PER_HOUR", "10"))

# Live voice/video call with Noa (GPT-Live, T01 chosen by Natalie: OpenAI gpt-live-1.2, voice "marin").
# The browser talks to OpenAI over WebRTC; the key stays here. Limits are example values until T16 sets real quotas.
OPENAI_API_KEY = _env("OPENAI_API_KEY")
LIVE_ENABLED = _env("LIVE_ENABLED", "true") == "true"
LIVE_MODEL = _env("LIVE_MODEL", "gpt-live-1.2")
LIVE_VOICE = _env("LIVE_VOICE", "marin")
LIVE_SESSIONS_PER_HOUR = int(_env("LIVE_SESSIONS_PER_HOUR", "6"))
LIVE_MAX_MINUTES = int(_env("LIVE_MAX_MINUTES", "10"))

# Payment provider is TBD (T06): only the built-in sandbox exists. Live payments are blocked.
PAYMENT_MODE = _env("PAYMENT_MODE", "sandbox")
PAYMENT_WEBHOOK_SECRET = _env("PAYMENT_WEBHOOK_SECRET")
if not PAYMENT_WEBHOOK_SECRET:
    if not IS_DEV:
        raise RuntimeError("PAYMENT_WEBHOOK_SECRET must be set outside development")
    PAYMENT_WEBHOOK_SECRET = secrets.token_hex(32)
if PAYMENT_MODE != "sandbox":
    raise RuntimeError("Only PAYMENT_MODE=sandbox is implemented; live provider is TBD (T06)")

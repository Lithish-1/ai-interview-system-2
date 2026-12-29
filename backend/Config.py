"""Configuration loader for the AI Interview System."""

from __future__ import annotations

import os
from pathlib import Path
from threading import Lock

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "ai_interview_system.db"
ENV_FILE = BASE_DIR / ".env"

_runtime_lock = Lock()
_runtime_api_key: str | None = None
_runtime_model: str | None = None


def load_dotenv(path: Path = ENV_FILE) -> None:
    """Minimal .env parser using only the standard library."""
    if not path.exists():
        return
    try:
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError:
        pass


load_dotenv()

HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8000"))
DEFAULT_MODEL = os.environ.get("GEMINI_MODEL", "gemini-helium")


def get_api_key() -> str:
    with _runtime_lock:
        if _runtime_api_key is not None:
            return _runtime_api_key
    return os.environ.get("GEMINI_API_KEY", "").strip()


def get_model() -> str:
    with _runtime_lock:
        if _runtime_model:
            return _runtime_model
    return os.environ.get("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL


def set_runtime_ai_config(api_key: str | None = None, model: str | None = None) -> None:
    global _runtime_api_key, _runtime_model
    with _runtime_lock:
        if api_key is not None:
            _runtime_api_key = api_key.strip()
        if model is not None and model.strip():
            _runtime_model = model.strip()


def get_masked_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:4]}{'*' * min(16, len(key) - 8)}{key[-4:]}"

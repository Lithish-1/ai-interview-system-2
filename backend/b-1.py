"""HTTP REST API and static frontend server for the AI Interview System.

Runs with Python standard library only (zero required pip installs).
Start via: python backend/server.py
"""

from __future__ import annotations

import json
import mimetypes
import sys
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

# Ensure package imports work regardless of current working directory
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import FRONTEND_DIR, HOST, PORT, set_runtime_ai_config
from backend.database import (
    clear_all_sessions,
    delete_session,
    get_dashboard_stats,
    get_profile,
    get_session,
    init_db,
    list_sessions,
    update_profile,
)
from backend.services.communication_service import analyze_communication, list_prompts
from backend.services.data_bank import DEPARTMENTS, ROLES
from backend.services.gd_service import (
    evaluate_gd_session,
    list_topics_and_panel,
    start_gd_session,
    submit_gd_turn,
)
from backend.services.gemini_service import get_ai_status, test_connection
from backend.services.mock_test_service import list_domains, start_mock_test, submit_mock_test

# Register reliable MIME types on Windows
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


class InterviewAPIHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:  # noqa: A002
        print(f"[HTTP] {self.address_string()} - {fmt % args}")

    def _send_json(self, data: Any, status: int = 200) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        if length > 2 * 1024 * 1024:
            raise ValueError("Payload too large (max 2 MB).")
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw.strip() else {}

    def _serve_static(self, rel_path: str) -> None:
        clean = unquote(rel_path).lstrip("/")
        if not clean:
            clean = "index.html"
        target = (FRONTEND_DIR / clean).resolve()
        # Prevent path traversal outside frontend/
        try:
            target.relative_to(FRONTEND_DIR.resolve())
        except ValueError:
            self._send_json({"error": "Forbidden"}, 403)
            return
        if not target.is_file():
            # SPA fallback to index.html for extension-less routes
            if "." not in Path(clean).name:
                target = FRONTEND_DIR / "index.html"
            else:
                self._send_json({"error": "Not found"}, 404)
                return
        content = target.read_bytes()
        mime, _ = mimetypes.guess_type(str(target))
        mime = mime or "application/octet-stream"
        if mime.startswith("text/") or mime in ("application/javascript", "image/svg+xml"):
            mime = f"{mime}; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(content)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            if not path.startswith("/api/"):
                self._serve_static(path)
                return

            if path == "/api/health":
                stats = get_dashboard_stats()
                self._send_json({
                    "status": "ok",
                    "app": "AI Interview System (IT & CSE)",
                    "ai": get_ai_status(),
                    "total_sessions": stats["total_sessions"],
                })
                return

            if path == "/api/meta":
                self._send_json({
                    "departments": DEPARTMENTS,
                    "roles": ROLES,
                    "mock_domains": list_domains(),
                    "ai": get_ai_status(),
                })
                return

            if path == "/api/dashboard":
                self._send_json({
                    **get_dashboard_stats(),
                    "profile": get_profile(),
                    "ai": get_ai_status(),
                })
                return

            if path == "/api/profile":
                self._send_json({
                    "profile": get_profile(),
                    "departments": DEPARTMENTS,
                    "roles": ROLES,
                })
                return

            if path == "/api/ai/status":
                self._send_json(get_ai_status())
                return

            if path == "/api/communication/prompts":
                role = (qs.get("role") or [None])[0]
                category = (qs.get("category") or [None])[0]
                self._send_json({"prompts": list_prompts(role=role, category=category)})
                return

            if path == "/api/gd/topics":
                self._send_json(list_topics_and_panel())
                return

            if path == "/api/mock-test/domains":
                self._send_json({"domains": list_domains()})
                return

            if path == "/api/history":
                module = (qs.get("module") or ["all"])[0]
                limit = min(200, max(1, int((qs.get("limit") or ["60"])[0])))
                self._send_json({"sessions": list_sessions(module=module, limit=limit)})
                return

            if path.startswith("/api/history/"):
                sid = path[len("/api/history/"):].strip()
                item = get_session(sid)
                if not item:
                    self._send_json({"error": "Session not found"}, 404)
                else:
                    self._send_json({"session": item})
                return

            self._send_json({"error": f"Unknown API endpoint: {path}"}, 404)
        except Exception as exc:
            traceback.print_exc()
            self._send_json({"error": str(exc)}, 500)

    def do_POST(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        try:
            body = self._read_json_body()

            if path == "/api/ai/configure":
                api_key = body.get("api_key")
                model = body.get("model")
                set_runtime_ai_config(
                    api_key=str(api_key) if api_key is not None else None,
                    model=str(model) if model is not None else None,
                )
                status = get_ai_status()
                self._send_json({"status": status, "message": "AI settings updated for this session."})
                return

            if path == "/api/ai/test":
                self._send_json(test_connection())
                return

            if path == "/api/communication/analyze":
                self._send_json(analyze_communication(body))
                return

            if path == "/api/gd/start":
                self._send_json(start_gd_session(body))
                return

            if path == "/api/gd/turn":
                self._send_json(submit_gd_turn(body))
                return

            if path == "/api/gd/evaluate":
                self._send_json(evaluate_gd_session(body))
                return

            if path == "/api/mock-test/start":
                self._send_json(start_mock_test(body))
                return

            if path == "/api/mock-test/submit":
                self._send_json(submit_mock_test(body))
                return

            if path == "/api/history/clear":
                removed = clear_all_sessions()
                self._send_json({"cleared": removed})
                return

            self._send_json({"error": f"Unknown API endpoint: {path}"}, 404)
        except ValueError as exc:
            self._send_json({"error": str(exc)}, 400)
        except Exception as exc:
            traceback.print_exc()
            self._send_json({"error": str(exc)}, 500)

    def do_PUT(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        try:
            body = self._read_json_body()
            if path == "/api/profile":
                self._send_json({"profile": update_profile(body)})
                return
            self._send_json({"error": f"Unknown API endpoint: {path}"}, 404)
        except Exception as exc:
            traceback.print_exc()
            self._send_json({"error": str(exc)}, 500)

    def do_DELETE(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        try:
            if path.startswith("/api/history/"):
                sid = path[len("/api/history/"):].strip()
                ok = delete_session(sid)
                self._send_json({"deleted": ok}, 200 if ok else 404)
                return
            self._send_json({"error": f"Unknown API endpoint: {path}"}, 404)
        except Exception as exc:
            traceback.print_exc()
            self._send_json({"error": str(exc)}, 500)


def run_server(host: str = HOST, port: int = PORT) -> None:
    init_db()
    server = ThreadingHTTPServer((host, port), InterviewAPIHandler)
    ai = get_ai_status()
    print("=" * 60)
    print("  AI Interview System — IT & CSE Edition")
    print(f"  Frontend + API : http://{host}:{port}")
    print(f"  AI Engine      : {ai['mode']} ({ai['transport']})")
    print(f"  Gemini Model   : {ai['model']}")
    print("=" * 60)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down AI Interview System...")
    finally:
        server.server_close()


if __name__ == "__main__":
    run_server()
"""SQLite database layer for the AI Interview System."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from threading import Lock
from typing import Any

from backend.config import DATA_DIR, DB_PATH

_db_lock = Lock()


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _db_lock:
        conn = get_connection()
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS profile (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    name TEXT NOT NULL DEFAULT 'Candidate',
                    department TEXT NOT NULL DEFAULT 'CSE',
                    target_role TEXT NOT NULL DEFAULT 'Software Engineer',
                    experience_level TEXT NOT NULL DEFAULT 'Fresher / Campus',
                    company_tier TEXT NOT NULL DEFAULT 'Product Engineering',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    module TEXT NOT NULL,
                    title TEXT NOT NULL,
                    role TEXT NOT NULL,
                    department TEXT NOT NULL,
                    score REAL NOT NULL,
                    engine TEXT NOT NULL DEFAULT 'local-hybrid',
                    duration_seconds INTEGER NOT NULL DEFAULT 0,
                    summary TEXT NOT NULL DEFAULT '',
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS active_gd_sessions (
                    id TEXT PRIMARY KEY,
                    state_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS active_mock_tests (
                    id TEXT PRIMARY KEY,
                    state_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_sessions_module ON sessions(module);
                CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(created_at DESC);
                """
            )
            cur = conn.execute("SELECT id FROM profile WHERE id = 1")
            if cur.fetchone() is None:
                conn.execute(
                    """
                    INSERT INTO profile (id, name, department, target_role, experience_level, company_tier, updated_at)
                    VALUES (1, 'Aarav Sharma', 'CSE', 'Software Engineer', 'Fresher / Campus', 'Product Engineering', ?)
                    """,
                    (_utc_now(),),
                )
            conn.commit()
        finally:
            conn.close()


def get_profile() -> dict[str, Any]:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute("SELECT * FROM profile WHERE id = 1").fetchone()
            return dict(row) if row else {
                "name": "Candidate",
                "department": "CSE",
                "target_role": "Software Engineer",
                "experience_level": "Fresher / Campus",
                "company_tier": "Product Engineering",
            }
        finally:
            conn.close()


def update_profile(data: dict[str, Any]) -> dict[str, Any]:
    current = get_profile()
    merged = {
        "name": str(data.get("name", current.get("name", "Candidate"))).strip()[:80] or "Candidate",
        "department": str(data.get("department", current.get("department", "CSE"))).strip()[:20] or "CSE",
        "target_role": str(data.get("target_role", current.get("target_role", "Software Engineer"))).strip()[:80] or "Software Engineer",
        "experience_level": str(data.get("experience_level", current.get("experience_level", "Fresher / Campus"))).strip()[:50],
        "company_tier": str(data.get("company_tier", current.get("company_tier", "Product Engineering"))).strip()[:60],
        "updated_at": _utc_now(),
    }
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute(
                """
                UPDATE profile
                SET name = ?, department = ?, target_role = ?, experience_level = ?, company_tier = ?, updated_at = ?
                WHERE id = 1
                """,
                (
                    merged["name"],
                    merged["department"],
                    merged["target_role"],
                    merged["experience_level"],
                    merged["company_tier"],
                    merged["updated_at"],
                ),
            )
            conn.commit()
        finally:
            conn.close()
    return merged


def save_session(
    module: str,
    title: str,
    role: str,
    department: str,
    score: float,
    engine: str,
    duration_seconds: int,
    summary: str,
    payload: dict[str, Any],
    session_id: str | None = None,
) -> dict[str, Any]:
    sid = session_id or f"{module[:3]}_{uuid.uuid4().hex[:10]}"
    created_at = _utc_now()
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute(
                """
                INSERT INTO sessions (id, module, title, role, department, score, engine, duration_seconds, summary, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sid,
                    module,
                    title[:160],
                    role[:80],
                    department[:20],
                    round(float(score), 1),
                    engine,
                    int(max(0, duration_seconds)),
                    summary[:400],
                    json.dumps(payload),
                    created_at,
                ),
            )
            conn.commit()
        finally:
            conn.close()
    return {
        "id": sid,
        "module": module,
        "title": title,
        "role": role,
        "department": department,
        "score": round(float(score), 1),
        "engine": engine,
        "duration_seconds": int(max(0, duration_seconds)),
        "summary": summary,
        "created_at": created_at,
    }


def list_sessions(module: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    with _db_lock:
        conn = get_connection()
        try:
            if module and module != "all":
                rows = conn.execute(
                    """
                    SELECT id, module, title, role, department, score, engine, duration_seconds, summary, created_at
                    FROM sessions WHERE module = ? ORDER BY created_at DESC LIMIT ?
                    """,
                    (module, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT id, module, title, role, department, score, engine, duration_seconds, summary, created_at
                    FROM sessions ORDER BY created_at DESC LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()


def get_session(session_id: str) -> dict[str, Any] | None:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if not row:
                return None
            item = dict(row)
            try:
                item["payload"] = json.loads(item.pop("payload_json", "{}"))
            except json.JSONDecodeError:
                item["payload"] = {}
            return item
        finally:
            conn.close()


def delete_session(session_id: str) -> bool:
    with _db_lock:
        conn = get_connection()
        try:
            cur = conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()


def clear_all_sessions() -> int:
    with _db_lock:
        conn = get_connection()
        try:
            cur = conn.execute("DELETE FROM sessions")
            conn.execute("DELETE FROM active_gd_sessions")
            conn.execute("DELETE FROM active_mock_tests")
            conn.commit()
            return cur.rowcount
        finally:
            conn.close()


def save_active_gd(session_id: str, state: dict[str, Any]) -> None:
    now = _utc_now()
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute(
                """
                INSERT INTO active_gd_sessions (id, state_json, created_at, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at
                """,
                (session_id, json.dumps(state), now, now),
            )
            conn.commit()
        finally:
            conn.close()


def get_active_gd(session_id: str) -> dict[str, Any] | None:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute("SELECT state_json FROM active_gd_sessions WHERE id = ?", (session_id,)).fetchone()
            return json.loads(row["state_json"]) if row else None
        finally:
            conn.close()


def delete_active_gd(session_id: str) -> None:
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute("DELETE FROM active_gd_sessions WHERE id = ?", (session_id,))
            conn.commit()
        finally:
            conn.close()


def save_active_mock_test(test_id: str, state: dict[str, Any]) -> None:
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute(
                """
                INSERT INTO active_mock_tests (id, state_json, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json
                """,
                (test_id, json.dumps(state), _utc_now()),
            )
            conn.commit()
        finally:
            conn.close()


def get_active_mock_test(test_id: str) -> dict[str, Any] | None:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute("SELECT state_json FROM active_mock_tests WHERE id = ?", (test_id,)).fetchone()
            return json.loads(row["state_json"]) if row else None
        finally:
            conn.close()


def delete_active_mock_test(test_id: str) -> None:
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute("DELETE FROM active_mock_tests WHERE id = ?", (test_id,))
            conn.commit()
        finally:
            conn.close()


def get_dashboard_stats() -> dict[str, Any]:
    with _db_lock:
        conn = get_connection()
        try:
            rows = conn.execute(
                """
                SELECT id, module, title, role, department, score, engine, duration_seconds, summary, payload_json, created_at
                FROM sessions ORDER BY created_at DESC
                """
            ).fetchall()
        finally:
            conn.close()

    by_module: dict[str, list[dict[str, Any]]] = {"communication": [], "gd": [], "mock_test": []}
    all_sessions: list[dict[str, Any]] = []
    domain_totals: dict[str, list[float]] = {}

    for r in rows:
        item = dict(r)
        payload = {}
        try:
            payload = json.loads(item.pop("payload_json", "{}"))
        except json.JSONDecodeError:
            pass
        all_sessions.append(item)
        if item["module"] in by_module:
            by_module[item["module"]].append(item)

        if item["module"] == "mock_test":
            for d in payload.get("domain_breakdown", []):
                name = d.get("domain")
                pct = d.get("accuracy")
                if name and isinstance(pct, (int, float)):
                    domain_totals.setdefault(name, []).append(float(pct))

    def avg(items: list[dict[str, Any]]) -> float:
        return round(sum(float(x["score"]) for x in items) / len(items), 1) if items else 0.0

    comm_avg = avg(by_module["communication"])
    gd_avg = avg(by_module["gd"])
    test_avg = avg(by_module["mock_test"])

    active_avgs = [x for x in [comm_avg, gd_avg, test_avg] if x > 0]
    readiness = round(sum(active_avgs) / len(active_avgs), 1) if active_avgs else 0.0

    # Chronological trend (last 12 sessions)
    trend = [
        {
            "id": s["id"],
            "label": s["created_at"][5:10],
            "score": s["score"],
            "module": s["module"],
            "title": s["title"],
        }
        for s in reversed(all_sessions[:12])
    ]

    # Radar metrics (aggregate 6 core interview readiness axes)
    radar = [
        {"axis": "Clarity", "value": comm_avg or 0},
        {"axis": "GD Leadership", "value": gd_avg or 0},
        {"axis": "CS Fundamentals", "value": test_avg or 0},
        {"axis": "Tech Depth", "value": round((test_avg * 0.6 + comm_avg * 0.4), 1) if (test_avg or comm_avg) else 0},
        {"axis": "Collaboration", "value": gd_avg or 0},
        {"axis": "Readiness", "value": readiness},
    ]

    # Compute fine-grained radar from most recent session payloads if available
    comm_latest = next((r for r in rows if r["module"] == "communication"), None)
    gd_latest = next((r for r in rows if r["module"] == "gd"), None)
    if comm_latest:
        try:
            cp = json.loads(comm_latest["payload_json"])
            dims = cp.get("dimensions", {})
            radar[0]["value"] = round(float(dims.get("clarity", comm_avg)), 1)
            radar[3]["value"] = round(float(dims.get("technical_articulation", radar[3]["value"])), 1)
        except Exception:
            pass
    if gd_latest:
        try:
            gp = json.loads(gd_latest["payload_json"])
            dims = gp.get("dimensions", {})
            radar[1]["value"] = round(float(dims.get("leadership", gd_avg)), 1)
            radar[4]["value"] = round(float(dims.get("listening_synthesis", gd_avg)), 1)
        except Exception:
            pass

    domain_mastery = [
        {
            "domain": name,
            "accuracy": round(sum(vals) / len(vals), 1),
            "attempts": len(vals),
        }
        for name, vals in sorted(domain_totals.items(), key=lambda kv: sum(kv[1]) / len(kv[1]))
    ]

    total_seconds = sum(int(s.get("duration_seconds", 0)) for s in all_sessions)

    return {
        "total_sessions": len(all_sessions),
        "total_practice_minutes": round(total_seconds / 60, 1),
        "readiness_score": readiness,
        "modules": {
            "communication": {
                "count": len(by_module["communication"]),
                "avg_score": comm_avg,
                "best_score": max((s["score"] for s in by_module["communication"]), default=0.0),
            },
            "gd": {
                "count": len(by_module["gd"]),
                "avg_score": gd_avg,
                "best_score": max((s["score"] for s in by_module["gd"]), default=0.0),
            },
            "mock_test": {
                "count": len(by_module["mock_test"]),
                "avg_score": test_avg,
                "best_score": max((s["score"] for s in by_module["mock_test"]), default=0.0),
            },
        },
        "trend": trend,
        "radar": radar,
        "domain_mastery": domain_mastery,
        "recent_sessions": all_sessions[:8],
    }

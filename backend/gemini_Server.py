"""Gemini API integration using the current Interactions API.

Uses the official `google-genai` SDK if installed; otherwise falls back to
calling the official Gemini Interactions REST endpoint with Python's stdlib
`urllib.request`. If no API key is configured or the network is unavailable,
returns None so the caller can seamlessly use the built-in IT/CSE hybrid AI engine.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any

from backend.config import get_api_key, get_masked_key, get_model

INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"
API_REVISION = "2026-05-20"


def has_google_genai_sdk() -> bool:
    try:
        import google.genai  # noqa: F401
        return True
    except Exception:
        return False


def get_ai_status() -> dict[str, Any]:
    key = get_api_key()
    return {
        "configured": bool(key),
        "mode": "gemini-live" if key else "local-hybrid",
        "model": get_model(),
        "masked_key": get_masked_key(key),
        "sdk_installed": has_google_genai_sdk(),
        "transport": "google-genai-sdk" if (key and has_google_genai_sdk()) else ("interactions-rest" if key else "local-nlp-engine"),
    }


def _extract_text_from_rest_response(data: dict[str, Any]) -> str:
    if isinstance(data.get("output_text"), str) and data["output_text"].strip():
        return data["output_text"]
    steps = data.get("steps") or []
    parts: list[str] = []
    for step in reversed(steps):
        if step.get("type") == "model_output":
            for item in reversed(step.get("content") or []):
                if item.get("type") == "text" and isinstance(item.get("text"), str):
                    parts.append(item["text"])
            if parts:
                break
    return "".join(reversed(parts)).strip()


def _strip_code_fences(text: str) -> str:
    s = text.strip()
    if s.startswith("```"):
        lines = s.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return s


def generate_structured_json(
    prompt: str,
    schema: dict[str, Any],
    system_instruction: str | None = None,
    timeout_seconds: int = 35,
) -> dict[str, Any] | None:
    """Call Gemini Interactions API for strict JSON output. Returns None on fallback."""
    api_key = get_api_key()
    if not api_key:
        return None

    model = get_model()
    full_prompt = f"{system_instruction}\n\n{prompt}" if system_instruction else prompt

    # 1. Try official google-genai SDK when available
    if has_google_genai_sdk():
        try:
            from google import genai  # type: ignore

            client = genai.Client(api_key=api_key)
            kwargs: dict[str, Any] = {
                "model": model,
                "input": full_prompt,
                "response_format": {
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": schema,
                },
                "store": False,
            }
            interaction = client.interactions.create(**kwargs)
            raw = getattr(interaction, "output_text", None) or ""
            if raw:
                return json.loads(_strip_code_fences(raw))
        except Exception:
            # Fall through to REST attempt
            pass

    # 2. Direct REST call to Gemini Interactions API (zero dependencies)
    payload = {
        "model": model,
        "input": full_prompt,
        "response_format": {
            "type": "text",
            "mime_type": "application/json",
            "schema": schema,
        },
        "store": False,
    }
    req = urllib.request.Request(
        INTERACTIONS_ENDPOINT,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
            "Api-Revision": API_REVISION,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        raw = _extract_text_from_rest_response(body)
        if not raw:
            return None
        return json.loads(_strip_code_fences(raw))
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError, OSError):
        return None


def test_connection() -> dict[str, Any]:
    """Verify the configured Gemini API key with a lightweight structured ping."""
    api_key = get_api_key()
    if not api_key:
        return {
            "ok": False,
            "mode": "local-hybrid",
            "message": "No Gemini API key configured. Using built-in IT/CSE Hybrid AI Engine.",
        }
    schema = {
        "type": "object",
        "properties": {
            "status": {"type": "string"},
            "message": {"type": "string"},
        },
        "required": ["status", "message"],
    }
    res = generate_structured_json(
        prompt='Respond with status "ok" and message "Gemini AI Interview Engine ready."',
        schema=schema,
        timeout_seconds=15,
    )
    if res and res.get("status"):
        return {
            "ok": True,
            "mode": "gemini-live",
            "model": get_model(),
            "message": f"Connected to {get_model()} successfully.",
        }
    return {
        "ok": False,
        "mode": "local-hybrid",
        "model": get_model(),
        "message": "Could not reach Gemini API with the provided key. Check key/network; Hybrid AI fallback stays active.",
    }

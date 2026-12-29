"""Group Discussion (GD) AI Simulation & Transcript Analysis Service."""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from typing import Any

from backend.database import (
    delete_active_gd,
    get_active_gd,
    get_profile,
    save_active_gd,
    save_session,
)
from backend.services.data_bank import GD_PANELISTS, GD_TOPICS
from backend.services.gemini_service import generate_structured_json

TURN_SCHEMA = {
    "type": "object",
    "properties": {
        "replies": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "speaker_id": {"type": "string"},
                    "text": {"type": "string"},
                },
                "required": ["speaker_id", "text"],
            },
        },
        "coaching_nudge": {"type": "string"},
    },
    "required": ["replies", "coaching_nudge"],
}

EVAL_SCHEMA = {
    "type": "object",
    "properties": {
        "overall_score": {"type": "number"},
        "leadership": {"type": "number"},
        "listening_synthesis": {"type": "number"},
        "technical_depth": {"type": "number"},
        "clarity_conciseness": {"type": "number"},
        "relevance": {"type": "number"},
        "conflict_resolution": {"type": "number"},
        "airtime_balance": {"type": "number"},
        "politeness_turn_taking": {"type": "number"},
        "executive_summary": {"type": "string"},
        "strengths": {"type": "array", "items": {"type": "string"}},
        "improvements": {"type": "array", "items": {"type": "string"}},
        "action_plan": {"type": "array", "items": {"type": "string"}},
        "standout_quote": {"type": "string"},
    },
    "required": [
        "overall_score", "leadership", "listening_synthesis", "technical_depth",
        "clarity_conciseness", "relevance", "conflict_resolution", "airtime_balance",
        "politeness_turn_taking", "executive_summary", "strengths", "improvements",
        "action_plan", "standout_quote",
    ],
}

PANELIST_MAP = {p["id"]: p for p in GD_PANELISTS}


def _clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return round(max(lo, min(hi, val)), 1)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _word_count(text: str) -> int:
    return len(re.findall(r"[A-Za-z0-9_+#%/.-]+", text))


def list_topics_and_panel() -> dict[str, Any]:
    return {
        "topics": GD_TOPICS,
        "panelists": GD_PANELISTS,
    }


def start_gd_session(payload: dict[str, Any]) -> dict[str, Any]:
    topic_id = str(payload.get("topic_id", "")).strip()
    custom_topic = str(payload.get("custom_topic", "")).strip()
    role = str(payload.get("role") or get_profile().get("target_role") or "Software Engineer").strip()
    department = str(payload.get("department") or get_profile().get("department") or "CSE").strip()
    difficulty = str(payload.get("difficulty") or "Intermediate").strip()

    topic = next((t for t in GD_TOPICS if t["id"] == topic_id), None)
    if not topic and custom_topic:
        topic = {
            "id": f"custom_{uuid.uuid4().hex[:6]}",
            "title": custom_topic[:120],
            "category": "Custom IT/CSE Topic",
            "difficulty": difficulty,
            "brief": f"Discuss architectural trade-offs, engineering risks, security, cost, and team execution for: {custom_topic[:180]}.",
            "keywords": [w.lower() for w in re.findall(r"[A-Za-z]{4,}", custom_topic)][:10] + ["scalability", "security", "cost", "latency", "trade-off", "team"],
            "opening": {
                "speaker": "ananya",
                "text": f"Let's kick off our discussion on '{custom_topic[:100]}'. Before picking a side, how should we define success metrics like latency, reliability, and maintainability for our engineering org?",
            },
            "counter": {
                "speaker": "rohan",
                "text": "Good framing, Ananya. I'd also push us to evaluate security blast radius, failure modes, and total cost of ownership so our decision holds up at scale.",
            },
        }
    elif not topic:
        topic = GD_TOPICS[0]

    session_id = f"gd_{uuid.uuid4().hex[:10]}"
    now = _now_iso()
    opening_msg = {
        "id": f"m_{uuid.uuid4().hex[:6]}",
        "speaker_id": topic["opening"]["speaker"],
        "speaker_name": PANELIST_MAP[topic["opening"]["speaker"]]["name"],
        "speaker_title": PANELIST_MAP[topic["opening"]["speaker"]]["title"],
        "is_user": False,
        "text": topic["opening"]["text"],
        "timestamp": now,
    }
    counter_msg = {
        "id": f"m_{uuid.uuid4().hex[:6]}",
        "speaker_id": topic["counter"]["speaker"],
        "speaker_name": PANELIST_MAP[topic["counter"]["speaker"]]["name"],
        "speaker_title": PANELIST_MAP[topic["counter"]["speaker"]]["title"],
        "is_user": False,
        "text": topic["counter"]["text"],
        "timestamp": now,
    }

    state = {
        "session_id": session_id,
        "topic": topic,
        "role": role,
        "department": department,
        "difficulty": difficulty,
        "panelists": GD_PANELISTS,
        "messages": [opening_msg, counter_msg],
        "started_at": now,
        "user_turns": 0,
        "engine_used": "local-hybrid",
    }
    save_active_gd(session_id, state)
    return {
        **state,
        "airtime": _compute_airtime(state["messages"]),
    }


def _compute_airtime(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counts: dict[str, int] = {"candidate": 0, **{p["id"]: 0 for p in GD_PANELISTS}}
    for m in messages:
        sid = "candidate" if m.get("is_user") else m.get("speaker_id", "ananya")
        counts[sid] = counts.get(sid, 0) + max(1, _word_count(m.get("text", "")))
    total = max(1, sum(counts.values()))
    out = [
        {
            "speaker_id": "candidate",
            "name": "You (Candidate)",
            "words": counts.get("candidate", 0),
            "share": round((counts.get("candidate", 0) / total) * 100, 1),
            "color": "#1E293B",
        }
    ]
    for p in GD_PANELISTS:
        w = counts.get(p["id"], 0)
        out.append({
            "speaker_id": p["id"],
            "name": p["name"],
            "words": w,
            "share": round((w / total) * 100, 1),
            "color": p["color"],
        })
    return out


def _local_panel_replies(state: dict[str, Any], user_text: str) -> tuple[list[dict[str, str]], str]:
    lower = user_text.lower()
    turn_idx = state["user_turns"]
    keywords = state["topic"].get("keywords", [])
    matched_kw = [k for k in keywords if k in lower]

    mentions_security = any(w in lower for w in ("security", "auth", "breach", "mtls", "risk", "injection", "compliance", "audit"))
    mentions_cost = any(w in lower for w in ("cost", "budget", "price", "roi", "tco", "spend", "expensive"))
    mentions_scale = any(w in lower for w in ("scale", "latency", "throughput", "p99", "traffic", "load", "users", "cluster"))
    references_peer = any(w in lower for w in ("ananya", "rohan", "meera", "agree", "building on", "point", "however", "fair"))

    replies: list[dict[str, str]] = []
    if mentions_security or turn_idx == 1:
        replies.append({
            "speaker_id": "rohan",
            "text": (
                f"Good point on {', '.join(matched_kw[:2]) if matched_kw else 'the trade-off'}. "
                "Let me push back slightly though: how do we enforce automated security guardrails and rollback paths without turning code reviews into a bottleneck for junior engineers?"
            ),
        })
    if mentions_cost or mentions_scale or turn_idx % 2 == 0:
        replies.append({
            "speaker_id": "ananya",
            "text": (
                "I like how you're framing the decision around constraints instead of hype. "
                "If we had to pick a phased 90-day rollout plan with measurable exit criteria, what metric would convince you it's time to move to the next phase?"
            ),
        })
    if not replies or turn_idx % 3 == 2:
        replies.append({
            "speaker_id": "meera",
            "text": (
                "From an SRE and team-velocity angle, I'd add observability and on-call load to that checklist. "
                "Could you summarize how your recommendation protects uptime SLAs while keeping onboarding smooth for new IT/CSE hires?"
            ),
        })

    # Limit to 2 crisp panelists per turn
    replies = replies[:2]

    if not references_peer and turn_idx >= 1:
        nudge = "Tip: Acknowledge a panelist by name (e.g., 'Building on Rohan's security point...') to boost your Listening & Synthesis score."
    elif not matched_kw:
        nudge = f"Tip: Bring in topic-specific engineering terms ({', '.join(keywords[:3])}) to raise Technical Depth."
    elif _word_count(user_text) < 20:
        nudge = "Tip: Aim for 35–85 words per turn: claim -> engineering reasoning -> concrete example or trade-off."
    elif _word_count(user_text) > 130:
        nudge = "Tip: Keep GD turns concise so you invite dialogue instead of dominating airtime."
    else:
        nudge = "Strong turn! Clear technical framing — consider summarizing a middle-ground proposal next."

    return replies, nudge


def submit_gd_turn(payload: dict[str, Any]) -> dict[str, Any]:
    session_id = str(payload.get("session_id", "")).strip()
    user_text = str(payload.get("text", "")).strip()
    if len(user_text) < 5:
        raise ValueError("Please enter or speak your discussion contribution.")

    state = get_active_gd(session_id)
    if not state:
        raise ValueError("Group discussion session not found or already concluded.")

    now = _now_iso()
    user_msg = {
        "id": f"m_{uuid.uuid4().hex[:6]}",
        "speaker_id": "candidate",
        "speaker_name": "You (Candidate)",
        "speaker_title": f"{state['role']} Candidate",
        "is_user": True,
        "text": user_text,
        "timestamp": now,
    }
    state["messages"].append(user_msg)
    state["user_turns"] = int(state.get("user_turns", 0)) + 1

    # Try Gemini live multi-agent responses
    transcript_str = "\n".join(
        f"{m['speaker_name']} ({m['speaker_id']}): {m['text']}" for m in state["messages"][-10:]
    )
    panel_desc = "\n".join(f"- {p['id']}: {p['name']} ({p['title']}) — {p['style']}" for p in GD_PANELISTS)
    prompt = (
        f"You are simulating an IT/CSE company Group Discussion.\n"
        f"Topic: {state['topic']['title']}\nBrief: {state['topic']['brief']}\n"
        f"Candidate Target Role: {state['role']} ({state['difficulty']})\n\n"
        f"AI Panelists:\n{panel_desc}\n\n"
        f"Recent Transcript:\n{transcript_str}\n\n"
        "Generate 1 or 2 short, sharp, natural in-character panelist replies (2-3 sentences each) responding directly to the candidate's latest point, "
        "plus one concise 1-sentence coaching_nudge for the candidate."
    )
    ai_res = generate_structured_json(prompt, TURN_SCHEMA, timeout_seconds=25)
    engine = "local-hybrid"
    if ai_res and ai_res.get("replies"):
        engine = "gemini-live"
        state["engine_used"] = "gemini-live"
        raw_replies = []
        for r in ai_res["replies"][:2]:
            sid = str(r.get("speaker_id", "ananya")).lower()
            if sid not in PANELIST_MAP:
                sid = "ananya"
            raw_replies.append({"speaker_id": sid, "text": str(r.get("text", "")).strip()})
        nudge = str(ai_res.get("coaching_nudge", "Keep building on others' ideas with concrete engineering trade-offs."))
    else:
        raw_replies, nudge = _local_panel_replies(state, user_text)

    added_messages = []
    for r in raw_replies:
        if not r["text"]:
            continue
        p = PANELIST_MAP[r["speaker_id"]]
        msg = {
            "id": f"m_{uuid.uuid4().hex[:6]}",
            "speaker_id": p["id"],
            "speaker_name": p["name"],
            "speaker_title": p["title"],
            "is_user": False,
            "text": r["text"],
            "timestamp": _now_iso(),
        }
        state["messages"].append(msg)
        added_messages.append(msg)

    save_active_gd(session_id, state)
    return {
        "session_id": session_id,
        "engine": engine,
        "user_message": user_msg,
        "new_replies": added_messages,
        "coaching_nudge": nudge,
        "messages": state["messages"],
        "airtime": _compute_airtime(state["messages"]),
        "user_turns": state["user_turns"],
    }


def _local_evaluate_gd(state: dict[str, Any]) -> dict[str, Any]:
    messages = state["messages"]
    user_msgs = [m for m in messages if m.get("is_user")]
    combined = " ".join(m["text"] for m in user_msgs)
    lower = combined.lower()
    turns = len(user_msgs)
    total_user_words = _word_count(combined)
    airtime = _compute_airtime(messages)
    user_share = next((a["share"] for a in airtime if a["speaker_id"] == "candidate"), 0.0)

    keywords = state["topic"].get("keywords", [])
    matched_kw = [k for k in keywords if k in lower]
    kw_ratio = len(matched_kw) / max(1, min(8, len(keywords)))

    peer_refs = sum(
        1 for w in ("ananya", "rohan", "meera", "agree with", "building on", "fair point", "add to", "great point")
        if w in lower
    )
    consensus_words = sum(
        1 for w in ("trade-off", "hybrid", "balance", "phased", "compromise", "both", "however", "on the other hand", "instead", "middle ground", "criteria")
        if w in lower
    )
    leadership_words = sum(
        1 for w in ("summarize", "conclude", "next step", "framework", "first", "second", "let's", "metric", "sla", "roadmap", "proposal", "recommend")
        if w in lower
    )
    polite_words = sum(
        1 for w in ("please", "thank", "appreciate", "respect", "valid", "understand", "fair", "good point", "makes sense")
        if w in lower
    )
    aggressive_words = sum(1 for w in ("wrong", "stupid", "nonsense", "obviously", "totally useless", "shut up") if w in lower)

    # Ideal airtime in a 4-person GD is ~22%–36%
    if 20 <= user_share <= 38:
        airtime_score = 94.0
    elif 12 <= user_share < 20 or 38 < user_share <= 48:
        airtime_score = 78.0
    elif user_share < 12:
        airtime_score = _clamp(42 + user_share * 2.5)
    else:
        airtime_score = _clamp(88 - (user_share - 48) * 1.1)

    leadership = _clamp(46 + turns * 7 + leadership_words * 6.5)
    listening_synthesis = _clamp(45 + peer_refs * 10 + consensus_words * 4.5 + (6 if turns >= 3 else 0))
    technical_depth = _clamp(44 + kw_ratio * 38 + min(18, total_user_words / 12.0))
    avg_turn_words = total_user_words / max(1, turns)
    clarity_conciseness = _clamp(88 - abs(avg_turn_words - 55) * 0.55 + (4 if turns >= 2 else -12))
    relevance = _clamp(56 + kw_ratio * 34 + (8 if turns >= 2 else 0))
    conflict_resolution = _clamp(52 + consensus_words * 7.5 + polite_words * 4 - aggressive_words * 15)
    politeness = _clamp(80 + polite_words * 4.5 + peer_refs * 2.5 - aggressive_words * 22)

    overall = _clamp(
        leadership * 0.15
        + listening_synthesis * 0.15
        + technical_depth * 0.20
        + clarity_conciseness * 0.12
        + relevance * 0.12
        + conflict_resolution * 0.10
        + airtime_score * 0.08
        + politeness * 0.08
    )

    strengths: list[str] = []
    improvements: list[str] = []

    if turns >= 3:
        strengths.append(f"Consistent participation with {turns} active contributions across the discussion.")
    else:
        improvements.append("Aim for at least 3–4 substantive turns (opening frame, counter/build, synthesis/conclusion).")

    if matched_kw:
        strengths.append(f"Grounded arguments in relevant IT/CSE concepts: {', '.join(matched_kw[:6])}.")
    else:
        improvements.append(f"Reference core domain terms ({', '.join(keywords[:4])}) to show stronger engineering rigor.")

    if peer_refs >= 1:
        strengths.append("Demonstrated active listening by explicitly building on panelist perspectives.")
    else:
        improvements.append("Refer to panelists by name when responding to visibly signal active listening and collaboration.")

    if 20 <= user_share <= 38:
        strengths.append(f"Well-balanced airtime ({user_share}%) for a 4-participant technical group discussion.")
    elif user_share < 20:
        improvements.append(f"Airtime was low ({user_share}%). Step in earlier with structured frameworks and concrete data points.")
    else:
        improvements.append(f"Airtime was slightly high ({user_share}%). Leave space and invite quieter panelists to weigh in.")

    if consensus_words >= 2:
        strengths.append("Constructive trade-off thinking instead of rigid one-sided debate.")
    else:
        improvements.append("Propose balanced trade-offs (e.g., phased rollout, hybrid architecture, measurable exit criteria).")

    standout = max(user_msgs, key=lambda m: _word_count(m["text"]))["text"] if user_msgs else "No candidate turns recorded."
    if len(standout) > 220:
        standout = standout[:217] + "..."

    return {
        "overall_score": overall,
        "dimensions": {
            "leadership": leadership,
            "listening_synthesis": listening_synthesis,
            "technical_depth": technical_depth,
            "clarity_conciseness": clarity_conciseness,
            "relevance": relevance,
            "conflict_resolution": conflict_resolution,
            "airtime_balance": airtime_score,
            "politeness_turn_taking": politeness,
        },
        "airtime": airtime,
        "stats": {
            "user_turns": turns,
            "user_words": total_user_words,
            "user_airtime_share": user_share,
            "keywords_matched": matched_kw,
            "peer_references": peer_refs,
        },
        "executive_summary": (
            f"Overall GD score: {overall}/100 on \"{state['topic']['title']}\". "
            f"You contributed {turns} turn(s) ({total_user_words} words, {user_share}% airtime share) and covered {len(matched_kw)} topic keyword(s)."
        ),
        "strengths": strengths[:5],
        "improvements": improvements[:5],
        "action_plan": [
            "Open your first turn with a 1-line decision framework (e.g., cost, reliability, security, team velocity).",
            "Use the 'Acknowledge -> Evidence -> Bridge' pattern when responding to opposing viewpoints.",
            "Close the final 20% of the GD with a crisp consensus summary and measurable next steps.",
        ],
        "standout_quote": standout,
    }


def evaluate_gd_session(payload: dict[str, Any]) -> dict[str, Any]:
    session_id = str(payload.get("session_id", "")).strip()
    state = get_active_gd(session_id)
    if not state:
        raise ValueError("Group discussion session not found.")
    user_msgs = [m for m in state["messages"] if m.get("is_user")]
    if not user_msgs:
        raise ValueError("Submit at least one contribution before requesting final evaluation.")

    local = _local_evaluate_gd(state)
    engine = state.get("engine_used", "local-hybrid")

    transcript_str = "\n".join(f"{m['speaker_name']}: {m['text']}" for m in state["messages"])
    prompt = (
        f"You are an HR & Engineering Assessment Panelist scoring a candidate in an IT/CSE Group Discussion.\n"
        f"Topic: {state['topic']['title']}\nRole: {state['role']}\n"
        f"Candidate Airtime Share: {local['stats']['user_airtime_share']}%\n\n"
        f"Full Transcript:\n{transcript_str}\n\n"
        "Score ONLY the candidate ('You (Candidate)') from 0-100 across all rubric dimensions, provide a crisp 2-sentence executive_summary, "
        "3-5 strengths, 3-5 improvements, a 3-step action_plan, and pick the candidate's standout_quote."
    )
    ai_res = generate_structured_json(prompt, EVAL_SCHEMA, timeout_seconds=35)
    if ai_res:
        engine = "gemini-live"
        local["overall_score"] = _clamp(float(ai_res.get("overall_score", local["overall_score"])))
        for k in (
            "leadership", "listening_synthesis", "technical_depth", "clarity_conciseness",
            "relevance", "conflict_resolution", "airtime_balance", "politeness_turn_taking",
        ):
            if isinstance(ai_res.get(k), (int, float)):
                local["dimensions"][k] = _clamp(float(ai_res[k]))
        for list_key in ("strengths", "improvements", "action_plan"):
            if ai_res.get(list_key):
                local[list_key] = list(ai_res[list_key])[:5]
        if ai_res.get("executive_summary"):
            local["executive_summary"] = str(ai_res["executive_summary"])
        if ai_res.get("standout_quote"):
            local["standout_quote"] = str(ai_res["standout_quote"])

    # Compute duration
    try:
        t0 = datetime.fromisoformat(state["started_at"])
        dur = max(30, int((datetime.now(timezone.utc) - t0).total_seconds()))
    except Exception:
        dur = 180

    result = {
        **local,
        "engine": engine,
        "topic": state["topic"],
        "role": state["role"],
        "department": state["department"],
        "transcript": state["messages"],
        "duration_seconds": dur,
    }

    saved = save_session(
        module="gd",
        title=f"GD: {state['topic']['title'][:65]}",
        role=state["role"],
        department=state["department"],
        score=result["overall_score"],
        engine=engine,
        duration_seconds=dur,
        summary=result["executive_summary"],
        payload=result,
        session_id=session_id,
    )
    delete_active_gd(session_id)
    result["session_id"] = saved["id"]
    result["created_at"] = saved["created_at"]
    return result

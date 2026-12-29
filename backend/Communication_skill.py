"""Communication Skills AI Analysis Service (Hybrid Gemini + Local NLP Engine)."""

from __future__ import annotations

import re
from typing import Any

from backend.database import get_profile, save_session
from backend.services.data_bank import COMMUNICATION_PROMPTS
from backend.services.gemini_service import generate_structured_json

FILLER_WORDS = [
    "um", "uh", "erm", "like", "you know", "basically", "actually", "literally",
    "sort of", "kind of", "i mean", "well", "so yeah", "honestly", "right",
]

HEDGING_PHRASES = [
    "maybe", "perhaps", "i guess", "i think maybe", "probably", "not really sure",
    "hopefully", "somewhat", "a little bit", "just trying to",
]

STAR_MARKERS = {
    "situation": ["situation", "context", "project", "when i", "during", "at my", "our team", "in production", "faced", "last year", "semester"],
    "task": ["task", "goal", "responsibility", "needed to", "objective", "assigned", "requirement", "had to", "challenge was"],
    "action": ["implemented", "designed", "debugged", "analyzed", "built", "refactored", "migrated", "optimized", "wrote", "configured", "benchmarked", "profiled", "resolved", "proposed"],
    "result": ["reduced", "improved", "increased", "saved", "achieved", "result", "outcome", "percent", "%", "ms", "seconds", "latency", "faster", "uptime", "resolved", "learned"],
}

TECH_VOCAB = {
    "api", "rest", "graphql", "grpc", "database", "sql", "nosql", "postgres", "mongodb",
    "redis", "cache", "index", "query", "latency", "throughput", "scalability", "microservices",
    "monolith", "docker", "kubernetes", "ci/cd", "pipeline", "git", "testing", "unit test",
    "monitoring", "logs", "metrics", "observability", "rollback", "blue-green", "canary",
    "acid", "sharding", "replication", "consistency", "availability", "partition", "queue",
    "kafka", "async", "thread", "mutex", "semaphore", "deadlock", "algorithm", "complexity",
    "architecture", "deployment", "cloud", "aws", "gcp", "azure", "security", "xss", "csrf",
    "jwt", "oauth", "encryption", "rbac", "parameterized", "benchmark", "profiling", "model",
    "overfitting", "precision", "recall", "validation", "drift", "sla", "slo", "downtime",
}

GEMINI_COMM_SCHEMA = {
    "type": "object",
    "properties": {
        "overall_score": {"type": "number"},
        "clarity": {"type": "number"},
        "grammar_fluency": {"type": "number"},
        "structure_star": {"type": "number"},
        "confidence_tone": {"type": "number"},
        "technical_articulation": {"type": "number"},
        "conciseness": {"type": "number"},
        "pacing_delivery": {"type": "number"},
        "strengths": {"type": "array", "items": {"type": "string"}},
        "improvements": {"type": "array", "items": {"type": "string"}},
        "executive_summary": {"type": "string"},
        "suggested_rewrite": {"type": "string"},
    },
    "required": [
        "overall_score", "clarity", "grammar_fluency", "structure_star",
        "confidence_tone", "technical_articulation", "conciseness", "pacing_delivery",
        "strengths", "improvements", "executive_summary", "suggested_rewrite",
    ],
}


def _clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return round(max(lo, min(hi, val)), 1)


def _count_phrase_hits(text_lower: str, phrases: list[str]) -> dict[str, int]:
    hits: dict[str, int] = {}
    for phrase in phrases:
        pattern = r"\b" + re.escape(phrase) + r"\b"
        count = len(re.findall(pattern, text_lower))
        if count > 0:
            hits[phrase] = count
    return hits


def _build_highlighted_segments(text: str) -> list[dict[str, str]]:
    """Annotate transcript tokens for filler words, hedging phrases, and technical terms."""
    fillers_sorted = sorted(FILLER_WORDS, key=len, reverse=True)
    hedges_sorted = sorted(HEDGING_PHRASES, key=len, reverse=True)
    tech_sorted = sorted(TECH_VOCAB, key=len, reverse=True)

    patterns = []
    for p in fillers_sorted:
        patterns.append(("filler", r"\b" + re.escape(p) + r"\b"))
    for p in hedges_sorted:
        patterns.append(("hedge", r"\b" + re.escape(p) + r"\b"))
    for p in tech_sorted:
        patterns.append(("tech", r"\b" + re.escape(p) + r"\b"))

    combined = "|".join(f"(?P<g{i}_{kind}>{pat})" for i, (kind, pat) in enumerate(patterns))
    regex = re.compile(combined, re.IGNORECASE)

    segments: list[dict[str, str]] = []
    pos = 0
    for m in regex.finditer(text):
        if m.start() > pos:
            segments.append({"text": text[pos:m.start()], "tag": "plain"})
        group_name = m.lastgroup or ""
        tag = "plain"
        if "_filler" in group_name:
            tag = "filler"
        elif "_hedge" in group_name:
            tag = "hedge"
        elif "_tech" in group_name:
            tag = "tech"
        segments.append({"text": m.group(0), "tag": tag})
        pos = m.end()
    if pos < len(text):
        segments.append({"text": text[pos:], "tag": "plain"})
    return segments


def _local_analyze(
    transcript: str,
    question: str,
    duration_seconds: int,
    role: str,
    expected_concepts: list[str],
    pause_count: int = 0,
) -> dict[str, Any]:
    text = transcript.strip()
    lower = text.lower()
    words = re.findall(r"[A-Za-z0-9_+#%/.-]+", text)
    word_count = len(words)
    sentences = [s.strip() for s in re.split(r"[.!?]+", text) if s.strip()]
    sentence_count = max(1, len(sentences))
    avg_sentence_len = word_count / sentence_count

    filler_hits = _count_phrase_hits(lower, FILLER_WORDS)
    filler_total = sum(filler_hits.values())
    filler_ratio = filler_total / max(1, word_count)

    hedge_hits = _count_phrase_hits(lower, HEDGING_PHRASES)
    hedge_total = sum(hedge_hits.values())

    detected_tech = sorted({t for t in TECH_VOCAB if re.search(r"\b" + re.escape(t) + r"\b", lower)})
    concept_matches = [c for c in expected_concepts if c.lower() in lower]
    has_metrics = bool(re.search(r"\b\d+(\.\d+)?\s*(%|ms|s|sec|seconds|minutes|x|k|m|gb|mb|users|qps|rps)\b", lower))

    star_detected = {
        k: any(marker in lower for marker in markers)
        for k, markers in STAR_MARKERS.items()
    }
    star_count = sum(1 for v in star_detected.values() if v)

    # Pacing (WPM)
    wpm = 0
    if duration_seconds > 4:
        wpm = round((word_count / duration_seconds) * 60)
    else:
        wpm = 0

    if wpm == 0:
        pacing_score = 72.0 if word_count >= 35 else 58.0
        pacing_label = "Typed response (use Voice mode for live WPM)"
    elif 120 <= wpm <= 160:
        pacing_score = 94.0
        pacing_label = "Optimal conversational engineering pace"
    elif 100 <= wpm < 120 or 160 < wpm <= 180:
        pacing_score = 80.0
        pacing_label = "Slightly slow — keep momentum" if wpm < 120 else "Slightly fast — pause between key points"
    else:
        pacing_score = 62.0
        pacing_label = "Too slow — organize bullet points mentally" if wpm < 100 else "Too fast — slow down for interviewer clarity"

    if pause_count > 6:
        pacing_score = max(45.0, pacing_score - min(12.0, (pause_count - 5) * 2.0))

    # Vocabulary richness
    unique_words = len({w.lower() for w in words if len(w) > 2})
    lexical_diversity = unique_words / max(1, word_count)

    # Scoring dimensions
    length_factor = min(1.0, word_count / 75.0)
    clarity = _clamp(68 + 20 * length_factor - filler_ratio * 190 - abs(avg_sentence_len - 17) * 1.1)
    if sentence_count >= 3:
        clarity = _clamp(clarity + 5)

    grammar_fluency = _clamp(78 + (lexical_diversity * 18) - filler_ratio * 180 - (4 if avg_sentence_len > 36 else 0))
    structure_star = _clamp(42 + star_count * 13 + (8 if has_metrics else 0) + (4 if sentence_count >= 3 else 0))
    confidence_tone = _clamp(88 - hedge_total * 6.5 - filler_ratio * 160 + (6 if has_metrics else 0))

    tech_ratio = len(concept_matches) / max(1, len(expected_concepts)) if expected_concepts else min(1.0, len(detected_tech) / 5.0)
    technical_articulation = _clamp(45 + tech_ratio * 36 + min(18, len(detected_tech) * 3.5) + (6 if has_metrics else 0))

    if 65 <= word_count <= 220:
        conciseness = _clamp(92 - max(0, avg_sentence_len - 24) * 1.4 - filler_total * 2)
    elif word_count < 65:
        conciseness = _clamp(48 + word_count * 0.65)
    else:
        conciseness = _clamp(85 - (word_count - 220) * 0.14 - filler_total * 1.5)

    overall = _clamp(
        clarity * 0.18
        + grammar_fluency * 0.12
        + structure_star * 0.18
        + confidence_tone * 0.14
        + technical_articulation * 0.22
        + conciseness * 0.08
        + pacing_score * 0.08
    )

    strengths: list[str] = []
    improvements: list[str] = []

    if filler_total == 0 and word_count >= 30:
        strengths.append("Zero filler words detected — crisp and deliberate phrasing.")
    elif filler_total >= 3:
        top_fillers = ", ".join(f'"{k}" ({v}x)' for k, v in sorted(filler_hits.items(), key=lambda x: -x[1])[:3])
        improvements.append(f"Reduce filler words ({top_fillers}) by replacing them with a brief 1-second silent pause.")

    if len(detected_tech) >= 4:
        strengths.append(f"Strong IT/CSE vocabulary ({', '.join(detected_tech[:5])}) signals real hands-on fluency.")
    else:
        missing = [c for c in expected_concepts if c.lower() not in lower][:4]
        hint_str = f" such as {', '.join(missing)}" if missing else ""
        improvements.append(f"Anchor your answer with more concrete technical terminology{hint_str}.")

    if has_metrics:
        strengths.append("Quantified engineering impact with concrete numbers or metrics.")
    else:
        improvements.append("Add a measurable outcome (e.g., 'cut p95 latency by 38%', 'reduced build time from 12m to 4m').")

    if star_count >= 3:
        strengths.append("Well-structured narrative covering most STAR elements cleanly.")
    else:
        missing_star = [k.upper() for k, present in star_detected.items() if not present]
        improvements.append(f"Strengthen answer structure by explicitly including: {', '.join(missing_star)}.")

    if hedge_total >= 2:
        improvements.append(f"Replace tentative hedging ({', '.join(list(hedge_hits.keys())[:3])}) with direct ownership phrasing.")
    elif word_count >= 40:
        strengths.append("Confident, decisive tone appropriate for technical panel interviews.")

    if word_count < 45:
        improvements.append("Expand your response to ~80–150 words so the interviewer can evaluate depth and trade-offs.")

    if not strengths:
        strengths.append("Clear baseline attempt addressing the core interview prompt.")

    # Craft a clean STAR-oriented rewrite suggestion
    cleaned = re.sub(r"\b(" + "|".join(re.escape(f) for f in FILLER_WORDS) + r")\b[,\s]*", "", text, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    role_label = role or "Software Engineer"
    sample_concepts = ", ".join(expected_concepts[:3]) if expected_concepts else "architecture, reliability, and performance"
    suggested_rewrite = (
        f"[STAR Frame for {role_label}] Context: In a high-priority engineering deliverable, we faced the core challenge asked in this prompt. "
        f"Action: I evaluated the trade-offs around {sample_concepts}, documented our design, and executed a verified fix with automated tests and monitoring. "
        f"Result: This measurably improved reliability and latency while keeping delivery on schedule.\n\n"
        f"Cleaned version of your response:\n\"{cleaned[:420]}{'...' if len(cleaned) > 420 else ''}\""
    )

    executive_summary = (
        f"Your response scored {overall}/100 for {role_label} communication readiness. "
        f"Detected {word_count} words across {sentence_count} sentence(s), {filler_total} filler word(s), "
        f"and {len(detected_tech)} core IT/CSE technical term(s)."
    )

    return {
        "overall_score": overall,
        "dimensions": {
            "clarity": clarity,
            "grammar_fluency": grammar_fluency,
            "structure_star": structure_star,
            "confidence_tone": confidence_tone,
            "technical_articulation": technical_articulation,
            "conciseness": conciseness,
            "pacing_delivery": pacing_score,
        },
        "metrics": {
            "word_count": word_count,
            "sentence_count": sentence_count,
            "avg_sentence_length": round(avg_sentence_len, 1),
            "duration_seconds": duration_seconds,
            "wpm": wpm,
            "pacing_label": pacing_label,
            "filler_count": filler_total,
            "filler_breakdown": filler_hits,
            "hedge_count": hedge_total,
            "hedge_breakdown": hedge_hits,
            "pause_count": pause_count,
            "lexical_diversity": round(lexical_diversity * 100, 1),
            "has_metrics": has_metrics,
        },
        "star_coverage": star_detected,
        "technical_terms_detected": detected_tech,
        "expected_concepts_matched": concept_matches,
        "highlighted_segments": _build_highlighted_segments(text),
        "strengths": strengths[:5],
        "improvements": improvements[:5],
        "executive_summary": executive_summary,
        "suggested_rewrite": suggested_rewrite,
    }


def list_prompts(role: str | None = None, category: str | None = None) -> list[dict[str, Any]]:
    prompts = COMMUNICATION_PROMPTS
    if category and category != "All":
        prompts = [p for p in prompts if p["category"].lower() == category.lower()]
    if role and role not in ("All", "All IT/CSE Roles"):
        r_low = role.lower()
        filtered = [p for p in prompts if p["role"] == "All IT/CSE Roles" or r_low in p["role"].lower() or p["role"].lower() in r_low]
        if filtered:
            prompts = filtered
    return prompts


def analyze_communication(payload: dict[str, Any]) -> dict[str, Any]:
    transcript = str(payload.get("transcript", "")).strip()
    if len(transcript) < 10:
        raise ValueError("Please provide at least a short sentence (10+ characters) to analyze.")

    question = str(payload.get("question", "Tell me about a technical project or engineering challenge.")).strip()
    prompt_id = str(payload.get("prompt_id", "")).strip()
    role = str(payload.get("role") or get_profile().get("target_role") or "Software Engineer").strip()
    department = str(payload.get("department") or get_profile().get("department") or "CSE").strip()
    duration_seconds = int(payload.get("duration_seconds") or 0)
    pause_count = int(payload.get("pause_count") or 0)
    input_mode = str(payload.get("input_mode") or "text")

    matched_prompt = next((p for p in COMMUNICATION_PROMPTS if p["id"] == prompt_id), None)
    expected_concepts = matched_prompt["key_concepts"] if matched_prompt else []

    local = _local_analyze(transcript, question, duration_seconds, role, expected_concepts, pause_count)
    engine = "local-hybrid"

    # Attempt live Gemini enhancement if API key is configured
    sys_prompt = (
        "You are a Principal Engineering Hiring Manager evaluating an IT/CSE candidate's spoken or typed interview response. "
        "Return strict JSON matching the schema with honest scores from 0 to 100. Be specific, constructive, and practical."
    )
    user_prompt = (
        f"Department: {department}\nRole: {role}\nInput Mode: {input_mode}\n"
        f"Interview Question: {question}\n"
        f"Duration (seconds): {duration_seconds}\nDetected WPM: {local['metrics']['wpm']}\n"
        f"Local Filler Hits: {local['metrics']['filler_breakdown']}\n"
        f"Candidate Response:\n\"\"\"{transcript}\"\"\"\n\n"
        "Evaluate clarity, grammar_fluency, structure_star, confidence_tone, technical_articulation, conciseness, pacing_delivery, "
        "strengths (3-5 crisp bullets), improvements (3-5 actionable bullets), executive_summary (2 sentences), and a stronger STAR suggested_rewrite."
    )
    ai_res = generate_structured_json(user_prompt, GEMINI_COMM_SCHEMA, system_instruction=sys_prompt)
    if ai_res:
        engine = "gemini-live"
        local["overall_score"] = _clamp(float(ai_res.get("overall_score", local["overall_score"])))
        for k in ("clarity", "grammar_fluency", "structure_star", "confidence_tone", "technical_articulation", "conciseness", "pacing_delivery"):
            if isinstance(ai_res.get(k), (int, float)):
                local["dimensions"][k] = _clamp(float(ai_res[k]))
        if ai_res.get("strengths"):
            local["strengths"] = list(ai_res["strengths"])[:5]
        if ai_res.get("improvements"):
            local["improvements"] = list(ai_res["improvements"])[:5]
        if ai_res.get("executive_summary"):
            local["executive_summary"] = str(ai_res["executive_summary"])
        if ai_res.get("suggested_rewrite"):
            local["suggested_rewrite"] = str(ai_res["suggested_rewrite"])

    result = {
        **local,
        "engine": engine,
        "question": question,
        "transcript": transcript,
        "role": role,
        "department": department,
        "input_mode": input_mode,
    }

    title = matched_prompt["category"] + ": " + question[:56] if matched_prompt else question[:70]
    saved = save_session(
        module="communication",
        title=title,
        role=role,
        department=department,
        score=result["overall_score"],
        engine=engine,
        duration_seconds=max(duration_seconds, 15),
        summary=result["executive_summary"],
        payload=result,
    )
    result["session_id"] = saved["id"]
    result["created_at"] = saved["created_at"]
    return result

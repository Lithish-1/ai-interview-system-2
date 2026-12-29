"""AI Mock Test Generator, Adaptive Grader & Study Roadmap Service (IT & CSE)."""

from __future__ import annotations

import random
import re
import uuid
from typing import Any

from backend.database import (
    delete_active_mock_test,
    get_active_mock_test,
    get_profile,
    save_active_mock_test,
    save_session,
)
from backend.services.data_bank import MOCK_DOMAINS, MOCK_QUESTION_BANK
from backend.services.gemini_service import generate_structured_json

GENERATE_TEST_SCHEMA = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "domain": {"type": "string"},
                    "type": {"type": "string"},
                    "difficulty": {"type": "string"},
                    "prompt": {"type": "string"},
                    "code": {"type": "string"},
                    "options": {"type": "array", "items": {"type": "string"}},
                    "correct_index": {"type": "integer"},
                    "expected_concepts": {"type": "array", "items": {"type": "string"}},
                    "sample_answer": {"type": "string"},
                    "explanation": {"type": "string"},
                },
                "required": ["domain", "type", "difficulty", "prompt", "explanation"],
            },
        }
    },
    "required": ["questions"],
}

GRADE_OPEN_SCHEMA = {
    "type": "object",
    "properties": {
        "score": {"type": "number"},
        "feedback": {"type": "string"},
        "missing_concepts": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["score", "feedback", "missing_concepts"],
}


def list_domains() -> list[str]:
    return MOCK_DOMAINS


def _public_question(q: dict[str, Any], index: int) -> dict[str, Any]:
    out = {
        "id": q["id"],
        "index": index,
        "domain": q["domain"],
        "type": q["type"],
        "difficulty": q["difficulty"],
        "prompt": q["prompt"],
    }
    if q.get("code"):
        out["code"] = q["code"]
    if q["type"] == "mcq":
        out["options"] = q.get("options", [])
    return out


def _select_local_questions(
    domains: list[str],
    difficulty: str,
    count: int,
    include_open: bool,
) -> list[dict[str, Any]]:
    pool = [q for q in MOCK_QUESTION_BANK if q["domain"] in domains] if domains else list(MOCK_QUESTION_BANK)
    if not include_open:
        pool = [q for q in pool if q["type"] == "mcq"]
    if len(pool) < count:
        # Broaden to full bank while preserving preference
        extras = [q for q in MOCK_QUESTION_BANK if q not in pool and (include_open or q["type"] == "mcq")]
        pool.extend(extras)

    # Sort to prioritize matching difficulty, then shuffle within tiers
    diff_lower = difficulty.lower()
    matching = [q for q in pool if q["difficulty"].lower() == diff_lower]
    other = [q for q in pool if q["difficulty"].lower() != diff_lower]
    random.shuffle(matching)
    random.shuffle(other)
    ordered = matching + other

    # Guarantee at least 1-2 open/coding questions if requested and available
    if include_open and count >= 4:
        open_qs = [q for q in ordered if q["type"] in ("coding", "short_answer")]
        mcqs = [q for q in ordered if q["type"] == "mcq"]
        target_open = min(len(open_qs), max(1, count // 3))
        picked = open_qs[:target_open] + mcqs[: max(0, count - target_open)]
        if len(picked) < count:
            rest = [q for q in ordered if q not in picked]
            picked.extend(rest[: count - len(picked)])
        random.shuffle(picked)
        return picked[:count]

    return ordered[:count]


def start_mock_test(payload: dict[str, Any]) -> dict[str, Any]:
    profile = get_profile()
    role = str(payload.get("role") or profile.get("target_role") or "Software Engineer").strip()
    department = str(payload.get("department") or profile.get("department") or "CSE").strip()
    difficulty = str(payload.get("difficulty") or "Intermediate").strip()
    domains = payload.get("domains") or MOCK_DOMAINS[:5]
    if not isinstance(domains, list) or not domains:
        domains = MOCK_DOMAINS[:5]
    count = max(3, min(15, int(payload.get("question_count") or 8)))
    duration_minutes = max(5, min(60, int(payload.get("duration_minutes") or max(8, count * 2))))
    include_open = bool(payload.get("include_open", True))
    use_ai_generation = bool(payload.get("use_ai_generation", True))

    questions: list[dict[str, Any]] = []
    engine = "local-hybrid"

    if use_ai_generation:
        open_note = (
            "Include roughly 70% type='mcq' (4 options, 0-based correct_index) and 30% type='short_answer' or 'coding' (include expected_concepts list and sample_answer)."
            if include_open
            else "All questions must be type='mcq' with exactly 4 options and 0-based correct_index."
        )
        prompt = (
            f"Create a realistic IT/CSE company technical mock test for a {role} ({department} department).\n"
            f"Difficulty: {difficulty}\n"
            f"Exact Question Count: {count}\n"
            f"Target Domains: {', '.join(domains)}\n"
            f"{open_note}\n"
            "Ensure every question is unambiguous, practical, industry-relevant, and has a crisp explanation."
        )
        ai_res = generate_structured_json(prompt, GENERATE_TEST_SCHEMA, timeout_seconds=40)
        if ai_res and isinstance(ai_res.get("questions"), list) and len(ai_res["questions"]) >= 3:
            normalized = []
            for idx, q in enumerate(ai_res["questions"][:count]):
                qtype = str(q.get("type", "mcq")).lower()
                if qtype not in ("mcq", "short_answer", "coding"):
                    qtype = "mcq" if q.get("options") else "short_answer"
                item = {
                    "id": f"ai_{idx}_{uuid.uuid4().hex[:5]}",
                    "domain": str(q.get("domain") or domains[idx % len(domains)]),
                    "type": qtype,
                    "difficulty": str(q.get("difficulty") or difficulty),
                    "prompt": str(q.get("prompt", "")).strip(),
                    "explanation": str(q.get("explanation", "")).strip(),
                }
                if q.get("code"):
                    item["code"] = str(q["code"])
                if qtype == "mcq":
                    opts = [str(o) for o in (q.get("options") or [])][:4]
                    if len(opts) < 4 or not item["prompt"]:
                        continue
                    cidx = int(q.get("correct_index", 0))
                    item["options"] = opts
                    item["correct_index"] = cidx if 0 <= cidx < len(opts) else 0
                else:
                    item["expected_concepts"] = [str(c).lower() for c in (q.get("expected_concepts") or [])]
                    item["sample_answer"] = str(q.get("sample_answer") or item["explanation"])
                normalized.append(item)
            if len(normalized) >= max(3, count - 1):
                questions = normalized
                engine = "gemini-live"

    if not questions:
        questions = _select_local_questions(domains, difficulty, count, include_open)

    test_id = f"tst_{uuid.uuid4().hex[:10]}"
    state = {
        "test_id": test_id,
        "role": role,
        "department": department,
        "difficulty": difficulty,
        "domains": domains,
        "duration_minutes": duration_minutes,
        "engine": engine,
        "questions": questions,
    }
    save_active_mock_test(test_id, state)

    return {
        "test_id": test_id,
        "role": role,
        "department": department,
        "difficulty": difficulty,
        "domains": domains,
        "duration_minutes": duration_minutes,
        "engine": engine,
        "question_count": len(questions),
        "questions": [_public_question(q, i) for i, q in enumerate(questions)],
    }


def _grade_open_local(q: dict[str, Any], answer_text: str) -> tuple[float, str, list[str]]:
    ans = answer_text.strip()
    if not ans:
        return 0.0, "No answer submitted.", list(q.get("expected_concepts", []))[:5]
    lower = ans.lower()
    concepts = q.get("expected_concepts", [])
    matched = [c for c in concepts if c.lower() in lower]
    missing = [c for c in concepts if c.lower() not in lower]

    word_cnt = len(re.findall(r"[A-Za-z0-9_+#%/.-]+", ans))
    concept_score = (len(matched) / max(1, len(concepts))) * 78.0 if concepts else min(65.0, word_cnt * 1.4)
    depth_bonus = min(22.0, (word_cnt / 45.0) * 22.0)
    score = round(min(100.0, concept_score + depth_bonus), 1)

    if score >= 80:
        fb = f"Strong answer! You covered key engineering concepts ({', '.join(matched[:4])})."
    elif score >= 50:
        fb = f"Partial credit. You mentioned {', '.join(matched[:3]) or 'some relevant points'}, but missed a few critical details."
    else:
        fb = "Brief or incomplete response. Review the sample engineering answer and focus on core concepts."
    return score, fb, missing[:5]


def submit_mock_test(payload: dict[str, Any]) -> dict[str, Any]:
    test_id = str(payload.get("test_id", "")).strip()
    answers = payload.get("answers") or {}
    time_spent = int(payload.get("time_spent_seconds") or 0)

    state = get_active_mock_test(test_id)
    if not state:
        raise ValueError("Mock test session not found or already submitted.")

    questions = state["questions"]
    engine = state.get("engine", "local-hybrid")
    reviews: list[dict[str, Any]] = []
    domain_scores: dict[str, list[float]] = {}
    correct_count = 0

    for i, q in enumerate(questions):
        qid = q["id"]
        user_ans = answers.get(qid)
        qtype = q["type"]

        if qtype == "mcq":
            selected = int(user_ans) if isinstance(user_ans, (int, float, str)) and str(user_ans).isdigit() else -1
            is_correct = selected == int(q.get("correct_index", -99))
            q_score = 100.0 if is_correct else 0.0
            if is_correct:
                correct_count += 1
            reviews.append({
                "index": i,
                "id": qid,
                "domain": q["domain"],
                "type": qtype,
                "difficulty": q["difficulty"],
                "prompt": q["prompt"],
                "options": q.get("options", []),
                "user_answer": selected,
                "correct_index": q.get("correct_index"),
                "score": q_score,
                "status": "correct" if is_correct else ("unanswered" if selected == -1 else "incorrect"),
                "feedback": "Correct!" if is_correct else ("Skipped." if selected == -1 else "Incorrect option selected."),
                "explanation": q.get("explanation", ""),
            })
        else:
            text_ans = str(user_ans or "").strip()
            q_score, fb, missing = _grade_open_local(q, text_ans)
            if text_ans:
                ai_grade = generate_structured_json(
                    prompt=(
                        f"Grade this IT/CSE {qtype} interview answer from 0 to 100.\n"
                        f"Question: {q['prompt']}\nCode Context: {q.get('code', 'N/A')}\n"
                        f"Reference Answer: {q.get('sample_answer', '')}\n"
                        f"Candidate Answer: {text_ans}\n"
                        "Provide fair partial credit, concise 2-sentence feedback, and up to 4 missing_concepts."
                    ),
                    schema=GRADE_OPEN_SCHEMA,
                    timeout_seconds=20,
                )
                if ai_grade and isinstance(ai_grade.get("score"), (int, float)):
                    engine = "gemini-live"
                    q_score = round(max(0.0, min(100.0, float(ai_grade["score"]))), 1)
                    fb = str(ai_grade.get("feedback", fb))
                    missing = list(ai_grade.get("missing_concepts", missing))[:4]
            if q_score >= 70:
                correct_count += 1
            reviews.append({
                "index": i,
                "id": qid,
                "domain": q["domain"],
                "type": qtype,
                "difficulty": q["difficulty"],
                "prompt": q["prompt"],
                "code": q.get("code"),
                "user_answer": text_ans,
                "sample_answer": q.get("sample_answer", ""),
                "score": q_score,
                "status": "strong" if q_score >= 75 else ("partial" if q_score >= 40 else ("unanswered" if not text_ans else "weak")),
                "feedback": fb,
                "missing_concepts": missing,
                "explanation": q.get("explanation", ""),
            })

        domain_scores.setdefault(q["domain"], []).append(q_score)

    overall = round(sum(r["score"] for r in reviews) / max(1, len(reviews)), 1)
    domain_breakdown = [
        {
            "domain": d,
            "accuracy": round(sum(vals) / len(vals), 1),
            "questions": len(vals),
        }
        for d, vals in sorted(domain_scores.items(), key=lambda kv: sum(kv[1]) / len(kv[1]))
    ]

    weak_domains = [d["domain"] for d in domain_breakdown if d["accuracy"] < 65]
    roadmap = []
    if weak_domains:
        for d in weak_domains[:3]:
            roadmap.append(f"Priority revision in {d}: review fundamentals, solve 5 targeted interview problems, and explain trade-offs aloud.")
    else:
        roadmap.append("Solid foundation across all tested domains! Increase difficulty to Advanced and add timed System Design rounds.")
    roadmap.append("Pair mock test review with a Communication Studio turn explaining one missed concept in under 60 seconds.")

    grade_band = (
        "Interview Ready (Strong Hire Signal)" if overall >= 82
        else "Solid Progress (Hire Bar Approaching)" if overall >= 65
        else "Needs Focused Revision" if overall >= 45
        else "Foundation Building Stage"
    )

    result = {
        "test_id": test_id,
        "engine": engine,
        "role": state["role"],
        "department": state["department"],
        "difficulty": state["difficulty"],
        "overall_score": overall,
        "grade_band": grade_band,
        "total_questions": len(reviews),
        "passed_count": correct_count,
        "time_spent_seconds": time_spent,
        "domain_breakdown": domain_breakdown,
        "weak_domains": weak_domains,
        "study_roadmap": roadmap,
        "reviews": reviews,
    }

    summary = (
        f"Scored {overall}/100 ({correct_count}/{len(reviews)} passed) on {state['difficulty']} {state['role']} mock test. "
        + (f"Focus next on: {', '.join(weak_domains[:3])}." if weak_domains else "Strong coverage across all tested domains.")
    )

    saved = save_session(
        module="mock_test",
        title=f"Mock Test: {state['role']} ({state['difficulty']})",
        role=state["role"],
        department=state["department"],
        score=overall,
        engine=engine,
        duration_seconds=max(time_spent, 30),
        summary=summary,
        payload=result,
        session_id=test_id,
    )
    delete_active_mock_test(test_id)
    result["session_id"] = saved["id"]
    result["created_at"] = saved["created_at"]
    return result

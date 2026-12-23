"""Courses for the mobile app: the same courses, in the same order and with the same numbers, as the old
courses page (templates/Learner/courses.html) shows the signed-in learner.

The old /courses route still decides everything (which country, ready or coming soon, which files, the
learner's grade); these endpoints run it and read the course files it chose as data
(app/courses/jsdata.py). Progress is not here: like the website, the app keeps it under
"myCoursesData_<email>" in the saved browser data (/api/storage).
"""
from __future__ import annotations

import os
import re
import threading

from fastapi import APIRouter, HTTPException

from app.api.deps import CurrentUser
from app.courses import activities as acts
from app.courses.daily import smart_daily
from app.courses.jsdata import parse_course_file
from app.legacy import flaskshim
from app.services.accounts import _session_of

router = APIRouter(prefix="/courses", tags=["courses"])

# the old page's subject names and search words (COURSE_SUBJECTS in courses.html)
COURSE_SUBJECTS = {
    "math": {"subject": "Mathematics", "words": "maths math hisabati numbers algebra geometry"},
    "english": {"subject": "English", "words": "english language grammar literature"},
    "kiswahili": {"subject": "Kiswahili", "words": "kiswahili swahili lugha fasihi"},
    "csl": {"subject": "Community Service Learning", "words": "csl community service learning"},
}

_cache: dict[str, tuple[float, list[dict]]] = {}
_lock = threading.Lock()


def _read(path: str) -> list[dict]:
    """A course file's courses, read again only when the file changes."""
    mtime = os.path.getmtime(path)
    with _lock:
        hit = _cache.get(path)
        if hit and hit[0] == mtime:
            return hit[1]
    with open(path, encoding="utf-8") as fh:
        data = parse_course_file(fh.read())
    for c in data:   # the page's "real course numbers"
        mods = c.get("modules") or []
        c["stats"] = {**(c.get("stats") or {}),
                      "lessons": len(mods),
                      "exercises": sum(len(m.get("mcQuestions") or []) or _int(m.get("exercises")) for m in mods),
                      "quizzes": sum(1 for m in mods if m.get("mcQuestions")) + (1 if c.get("quizQuestions") else 0)}
    with _lock:
        _cache[path] = (mtime, data)
    return data


def _int(v) -> int:
    try:
        return int(v or 0)
    except (TypeError, ValueError):
        return 0


def _grade(c: dict) -> str:
    m = re.search(r"grade-(\d+)", str(c.get("level") or ""))
    return f"Grade {m.group(1)}" if m else ""


def _subject(c: dict) -> str:
    return (COURSE_SUBJECTS.get(c.get("id"), {}).get("subject")
            or re.sub(r"\s*\(.*\)$", "", re.sub(r"^Grade\s+\d+\s+", "", str(c.get("name") or ""), flags=re.I)))


def _page(user) -> dict:
    """What the old /courses route chose for this learner."""
    from app.legacy import oldapp as old
    sess = _session_of(user, False)
    req = flaskshim._Request(method="GET", path="/courses", query=b"", headers=[], body=b"", remote_addr=None, url="/courses")

    def run():
        r = old.courses()
        ctx = r.get_json()["context"]
        code = ctx["course_country"]
        files = [os.path.join(flaskshim.app.static_folder, "courses", code, n) for n in old.COURSE_FILES.get(code, [])] \
            if ctx["courses_ready"] else []
        return ctx, files
    return flaskshim.run_in_request(req, sess, run)


def _all(files: list[str]) -> list[dict]:
    out = []
    for path in files:
        if os.path.isfile(path):
            out.extend(_read(path))
    return out


def _summary(c: dict) -> dict:
    return {
        "id": c.get("id"), "name": c.get("name"), "code": c.get("code"), "level": c.get("level") or "",
        "grade": _grade(c), "subject": _subject(c), "words": COURSE_SUBJECTS.get(c.get("id"), {}).get("words", ""),
        "category": c.get("category") or "", "icon": c.get("icon") or "", "icon_style": c.get("iconStyle") or "fab",
        "color": c.get("color") or "#2563eb", "description": c.get("description") or "",
        "popular": bool(c.get("popular")), "new": bool(c.get("new")), "rating": c.get("rating"),
        "stats": c.get("stats"), "has_quiz": bool(c.get("quizQuestions")), "quiz_count": len(c.get("quizQuestions") or []),
        "modules": [{"name": m.get("name") or "", "type": m.get("type") or "", "duration": m.get("duration") or "",
                     "questions": len(m.get("mcQuestions") or [])} for m in (c.get("modules") or [])],
    }


@router.get("")
def list_courses(user: CurrentUser) -> dict:
    """The learner's courses (summaries, no lessons) and the state of the page."""
    ctx, files = _page(user)
    return {
        "country": ctx["course_country"], "country_name": ctx["course_country_name"],
        "ready": bool(ctx["courses_ready"]), "coming": bool(ctx["courses_coming"]),
        "grade": ctx.get("learner_grade") or "",
        "courses": [_summary(c) for c in _all(files)],
    }


def _run_old(user, method: str, path: str, fn, body: dict | None = None):
    """Runs an old endpoint as this learner; gives its JSON answer."""
    import json as _json
    sess = _session_of(user, False)
    raw = _json.dumps(body).encode() if body is not None else b""
    headers = [("content-type", "application/json")] if body is not None else []
    req = flaskshim._Request(method=method, path=path, query=b"", headers=headers, body=raw, remote_addr=None, url=path)
    return flaskshim.run_in_request(req, sess, lambda: fn().get_json())


@router.get("/daily-quiz")
def daily_quiz(user: CurrentUser) -> dict:
    """Today's Daily Quiz Test, as the courses page shows it: the one Eschool planned (marked on the server by
    POST /api/daily-quiz/submit), or else the one made for this learner from their courses (app/courses/daily.py)."""
    from app.legacy import oldapp as old
    today = _run_old(user, "GET", "/api/daily-quiz/today", old.api_daily_quiz_today)
    if today.get("success") and today.get("planned") and (today.get("quiz") or {}).get("questions"):
        q = today["quiz"]
        return {"day": today["day"], "planned": True, "title": q.get("title") or "Daily Quiz", "why": "",
                "pass_pct": q.get("pass_pct") or 60, "strategy": q.get("strategy"), "career": q.get("career"),
                "result": today.get("result"),
                "questions": [{"question": x["question"], "options": x["options"], "correct": x["correct"]}
                              for x in q["questions"]]}
    ctx, files = _page(user)
    day = today.get("day") or old._nairobi_today()
    if not ctx["courses_ready"]:
        return {"day": day, "planned": False, "title": "Daily Quiz", "why": "", "pass_pct": 60, "questions": [], "result": None}
    items = _run_old(user, "GET", "/api/storage", old.api_storage).get("items") or {}
    qs, why, keep = smart_daily(_all(files), items, user.email, ctx.get("learner_grade") or "", day)
    if keep:   # the page keeps the day's pick in the saved data, so the website shows the same questions
        import json as _json
        _run_old(user, "POST", "/api/storage", old.api_storage,
                 {"items": {f"dqToday_{user.email}": _json.dumps(keep, ensure_ascii=False, separators=(",", ":"))}})
    return {"day": day, "planned": False, "title": "Daily Quiz", "why": why, "pass_pct": 60, "result": None,
            "questions": [{"question": q["question"], "options": q["options"], "correct": q["correct"],
                           "explanation": q.get("explanation") or ""} for q in qs]}


@router.get("/activities/content")
def activity_content(user: CurrentUser, course: str = "all", questions: int = 120, topics: int = 150) -> dict:
    """Questions and topics for the Activities, from one course or all of them, picked at random
    (the page shuffled the whole list each time and used the first few)."""
    _, files = _page(user)
    chosen = [c for c in _all(files) if course == "all" or c.get("id") == course]
    qs = [q for c in chosen for q in acts.course_questions(c)]
    ts = [t for c in chosen for t in acts.course_topics(c)]
    keep = ("question", "options", "correct", "course", "module")
    return {"questions": [{k: q[k] for k in keep if k in q} for q in acts.sample(qs, max(0, min(questions, 400)))],
            "topics": acts.sample(ts, max(0, min(topics, 400)))}


@router.get("/{course_id}/modules/{index}/points")
def module_points(course_id: str, index: int, user: CurrentUser) -> dict:
    """A module's key points, for checking a Brain Dump."""
    _, files = _page(user)
    for c in _all(files):
        if c.get("id") == course_id and 0 <= index < len(c.get("modules") or []):
            m = c["modules"][index]
            return {"name": acts.clean(m.get("name")), "points": acts.module_points(m)}
    raise HTTPException(status_code=404, detail="Module not found")


@router.get("/{course_id}")
def get_course(course_id: str, user: CurrentUser) -> dict:
    """One course in full: every module's lesson and questions, and the course quiz."""
    _, files = _page(user)
    for c in _all(files):
        if c.get("id") == course_id:
            return {**_summary(c), "long_description": c.get("longDescription") or "",
                    "modules": c.get("modules") or [], "quiz_questions": c.get("quizQuestions") or []}
    raise HTTPException(status_code=404, detail="Course not found")

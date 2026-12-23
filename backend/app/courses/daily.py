"""The Daily Quiz Test the courses page makes for a learner when Eschool hasn't planned one (buildSmartDaily in
templates/Learner/courses.html), worked out here so the app shows the same 5 questions as the website.

It is the page's code line for line, including its random numbers (hashString + seededRandom, 32-bit maths),
so for the same day, learner and saved data the pick is identical. Like the page, the day's pick is kept in the
learner's saved data (dqToday_<email>), so whichever opens it first, the website or the app, the other agrees.
"""
from __future__ import annotations

import json
import re
from datetime import date

DAILY_QUIZ_SIZE = 5
M32 = 0xFFFFFFFF


def _i32(x: int) -> int:
    x &= M32
    return x - (1 << 32) if x & 0x80000000 else x


def _imul(a: int, b: int) -> int:
    return _i32((a & M32) * (b & M32))


def hash_string(s: str) -> int:
    """hashString(): over UTF-16 code units, like JavaScript's charCodeAt."""
    units = s.encode("utf-16-le")
    codes = [units[i] | (units[i + 1] << 8) for i in range(0, len(units), 2)]
    h = _i32(1779033703 ^ len(codes))
    for c in codes:
        h = _imul(h ^ c, 3432918353)
        h = _i32(((h << 13) & M32) | ((h & M32) >> 19))
    return h & M32


def seeded_random(seed: int):
    """seededRandom() (mulberry32)."""
    state = [_i32(seed)]

    def rand() -> float:
        a = _i32(state[0] + 0x6D2B79F5)
        state[0] = a
        t = _imul(a ^ ((a & M32) >> 15), 1 | a)
        t = _i32(_i32(t + _imul(t ^ ((t & M32) >> 7), 61 | t)) ^ t)
        return ((t ^ ((t & M32) >> 14)) & M32) / 4294967296
    return rand


def _days_between(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def _read(items: dict, key: str, fallback):
    try:
        v = json.loads(items.get(key) or "null")
    except (TypeError, ValueError):
        return fallback
    return fallback if v is None else v


def _bank(courses: list[dict]) -> list[dict]:
    out = []

    def add(q, c, mi, lesson):
        if (isinstance(q, dict) and q.get("question") and isinstance(q.get("options"), list)
                and isinstance(q.get("correct"), (int, float)) and not isinstance(q.get("correct"), bool)
                and 0 <= int(q["correct"]) < len(q["options"]) and q["options"][int(q["correct"])] is not None):
            out.append({"q": q, "course": c.get("id"), "level": c.get("level") or "", "mi": mi, "lesson": lesson})
    for c in courses:
        for mi, m in enumerate(c.get("modules") or []):
            for q in m.get("mcQuestions") or []:
                add(q, c, mi, m.get("name"))
        for q in c.get("quizQuestions") or []:
            add(q, c, -1, "Course quiz")
    return out


def _my_courses(items: dict, email: str, courses: list[dict]) -> list[dict]:
    """loadMyCoursesFromStorage(): only the cleaned completed lists matter here."""
    raw = _read(items, f"myCoursesData_{email}", [])
    out = []
    for e in raw if isinstance(raw, list) else []:
        if not isinstance(e, dict):
            continue
        c = next((x for x in courses if x.get("id") == e.get("courseId")), None)
        total = len(c.get("modules") or []) if c else 0
        done = [i for i in (e.get("completed") or [])
                if c and isinstance(i, (int, float)) and not isinstance(i, bool) and 0 <= i < total]
        out.append({"courseId": e.get("courseId"), "completed": done})
    return out


def smart_daily(courses: list[dict], items: dict, email: str, grade_text: str, today: str) -> tuple[list[dict], str, dict | None]:
    """(questions, why, item to save or None). The item is dqToday_<email> when a new pick was made."""
    bank = _bank(courses)
    by_text = {}
    for b in bank:
        by_text[b["q"]["question"]] = b
    kept = _read(items, f"dqToday_{email}", None)
    if isinstance(kept, dict) and kept.get("date") == today and isinstance(kept.get("texts"), list):
        qs = [by_text[t]["q"] for t in kept["texts"] if isinstance(t, str) and t in by_text]
        if qs:
            return qs, kept.get("why") or "", None

    rand = seeded_random(hash_string(today + email))

    def mix(a):
        a = list(a)
        for i in range(len(a) - 1, 0, -1):
            j = int(rand() * (i + 1))
            a[i], a[j] = a[j], a[i]
        return a

    seen = {}
    for d, texts in (_read(items, f"dqSeen_{email}", {}) or {}).items():
        try:
            if _days_between(d, today) <= 7 and d != today:
                for t in texts or []:
                    seen[t] = 1
        except (TypeError, ValueError):
            continue
    picked, used = [], {}

    def take(lst, k):
        n = 0
        for b in mix(lst):
            if n >= k or len(picked) >= DAILY_QUIZ_SIZE:
                break
            t = b["q"]["question"]
            if t not in used and t not in seen:
                used[t] = 1
                picked.append(b)
                n += 1
        return n

    mine = {}
    for e in _my_courses(items, email, courses):
        done = [int(n) for n in e["completed"] if n >= 0]
        mine[e["courseId"]] = max(done) + 1 if done else 0
    my_ids = [i for i in mine if any(c.get("id") == i for c in courses)]
    m = re.search(r"grade\s*(\d+)", str(grade_text or ""), re.I)
    grade = f"grade-{m.group(1)}" if m else ""
    missed_raw = _read(items, f"dqMissed_{email}", [])
    missed = [by_text[x["q"]] for x in (missed_raw if isinstance(missed_raw, list) else [])
              if isinstance(x, dict) and x.get("q") in by_text]
    n_miss = take(missed, 1)
    studied = [b for b in bank if b["course"] in mine and 0 <= b["mi"] < mine[b["course"]]]
    n_studied = take(studied, 2)
    current = [b for b in bank if b["course"] in mine and (b["mi"] == mine[b["course"]] or b["mi"] == -1)]
    take(current, DAILY_QUIZ_SIZE)
    same_grade = [b for b in bank if (not grade or b["level"] == grade) and ((b["course"] in my_ids) if my_ids else True)]
    take(same_grade, DAILY_QUIZ_SIZE)
    take([b for b in bank if not grade or b["level"] == grade], DAILY_QUIZ_SIZE)
    if len(picked) < DAILY_QUIZ_SIZE:
        seen.clear()
        take(bank, DAILY_QUIZ_SIZE)
    parts = []
    if n_miss:
        parts.append("1 you got wrong before")
    if n_studied:
        parts.append(f"{n_studied} from lessons you studied")
    rest = len(picked) - n_miss - n_studied
    if rest > 0:
        parts.append(f"{rest}{' from your courses' if my_ids else ' from your subjects'}")
    why = "Picked for you: " + ", ".join(parts) + "." if parts else ""
    order = mix(picked)
    keep = {"date": today, "texts": [b["q"]["question"] for b in order], "why": why}
    return [b["q"] for b in order], why, keep

"""What the courses page's Activities are made from (templates/Learner/courses.html, the ACTIVITIES script):
questions from every course, topics from module names and lesson headings, and a module's key points.
The page worked these out in the browser from all the course files; the app gets them from here, worked out
with the same rules (clean, JUNK, GENERIC, moduleHeadings)."""
from __future__ import annotations

import random
import re
from html.parser import HTMLParser

# clean(): emojis out, a leading "Topic 1.2:" / "3." out, spaces tidied
_EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F]")
_LEAD = re.compile(r"^\s*(topic\s*)?[\d.]+\s*[:.)-]?\s*", re.I)
_JS_WS = "\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
_SPACES = re.compile(f"[{_JS_WS}]+")
JUNK = re.compile("^(" + "|".join([
    r"introduction", r"intro", r"summary.*", r".*\brevision\b.*", r"key points", r"key terms", r"conclusion", r"examples?",
    r"worked examples?", r"exercises?", r"practice.*", r"questions?", r"answers?", r"activity", r"activities", r"muhtasari.*",
    r"marudio.*", r"mfano", r"mifano", r"maswali.*", r"zoezi.*", r"mazoezi.*", r"utangulizi", r"hitimisho"]) + ")$", re.I)
GENERIC = re.compile(r"\b(" + "|".join([
    r"learning objectives?", r"lesson objectives?", r"objectives?", r"lesson summary", r"think about it",
    r"imagine (this|the) situation",
    r"teacher'?s? (key )?message", r"key message", r"did you know", r"reflection", r"reflect", r"case study", r"discussion",
    r"group (work|activity)", r"assessment", r"quick check", r"check your understanding", r"remember", r"important",
    r"tips?", r"note",
    r"vocabulary", r"glossary", r"overview", r"background", r"lesson \d+", r"in this lesson", r"what you will learn", r"let'?s",
    r"try this", r"your turn", r"malengo", r"lengo", r"tafakari", r"kumbuka", r"muhimu", r"zingatia", r"shughuli", r"kazi ya",
    r"swali"]) + r")\b", re.I)


def _js_trim(s: str) -> str:
    return s.strip(_JS_WS.replace("\u2000-\u200a", "".join(chr(c) for c in range(0x2000, 0x200B))))


def clean(t) -> str:
    s = _EMOJI.sub("", str(t or ""))
    s = _LEAD.sub("", s, count=1)
    return _js_trim(_SPACES.sub(" ", s))


class _Headings(HTMLParser):
    """The text of every <h2> and <h3>, like querySelectorAll('h2, h3') + textContent."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.buf: list[str] = []
        self.out: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in ("h2", "h3"):
            if self.depth == 0:
                self.buf = []
            self.depth += 1

    def handle_endtag(self, tag):
        if tag in ("h2", "h3") and self.depth:
            self.depth -= 1
            if self.depth == 0:
                self.out.append("".join(self.buf))

    def handle_data(self, data):
        if self.depth:
            self.buf.append(data)


def module_headings(m: dict) -> list[str]:
    p = _Headings()
    try:
        p.feed(m.get("description") or "")
        p.close()
    except Exception:
        return []
    return [t for t in (clean(h) for h in p.out) if 2 < len(t) < 60 and not GENERIC.search(t)]


_topic_cache: dict[int, list[dict]] = {}


def course_topics(c: dict) -> list[dict]:
    """topics(): each module's name and lesson headings, once each, junk left out."""
    key = id(c)
    if key not in _topic_cache:
        seen, arr = set(), []
        for i, m in enumerate(c.get("modules") or []):
            for t in [clean(m.get("name"))] + module_headings(m):
                k = t.lower()
                if t and k not in seen and not JUNK.search(t):
                    seen.add(k)
                    arr.append({"title": t, "course": c.get("id"), "module": i})
        _topic_cache[key] = arr
    return _topic_cache[key]


def course_questions(c: dict) -> list[dict]:
    """questions(): the course quiz, then every module's questions."""
    out = [{"course": c.get("id"), **q} for q in c.get("quizQuestions") or []]
    for i, m in enumerate(c.get("modules") or []):
        out += [{"course": c.get("id"), "module": i, **q} for q in m.get("mcQuestions") or []]
    return [q for q in out if _ok(q) and q["options"][q["correct"]] is not None]


def _ok(q: dict) -> bool:
    return bool(q.get("question")) and isinstance(q.get("options"), list) and isinstance(q.get("correct"), int) \
        and 0 <= q["correct"] < len(q["options"])


def module_points(m: dict) -> list[dict]:
    """dumpCheck(): the module's headings (once each), then each question's right answer."""
    heads, low = [], []
    for t in module_headings(m):
        if not JUNK.search(t) and t.lower() not in low:
            heads.append(t)
            low.append(t.lower())
    answers = [{"t": q["options"][q["correct"]], "sub": q["question"]} for q in m.get("mcQuestions") or [] if _ok(q)]
    return [{"t": t, "sub": ""} for t in heads] + answers


def sample(items: list, n: int) -> list:
    """A random handful (the page shuffled the whole list and used the first few)."""
    return random.sample(items, min(n, len(items)))

"""Does the same things on the old Flask app and the new FastAPI backend, and compares every answer.

Old: signs in with the old forms (session cookie). New: signs in with /api/v1/auth (bearer token).
Both start from EMPTY databases. Times and random tokens are blanked out before comparing.

    OLD_URL=http://localhost:5000 NEW_URL=http://localhost:8000 python api_parity.py
"""
import json
import os
import re
import sys

import requests

OLD = os.environ.get("OLD_URL", "http://localhost:5000")
NEW = os.environ.get("NEW_URL", "http://localhost:8000")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}


class OldClient:
    def __init__(self):
        self.s = requests.Session()
        self.s.headers.update(UA)

    def register(self, first, email, role, country="KE"):
        self.s.post(OLD + "/register", data={"role": {"student": "learner"}.get(role, role), "firstname": first, "lastname": "Test",
                                             "email": email, "country": country, "password": "Str0ng!Pass",
                                             "confirm_password": "Str0ng!Pass"}, allow_redirects=False)

    def login(self, email):
        self.s = requests.Session(); self.s.headers.update(UA)
        self.s.post(OLD + "/Login", data={"email": email, "password": "Str0ng!Pass"}, allow_redirects=False)

    def call(self, method, path, body=None):
        h = {"Origin": OLD, "Sec-Fetch-Site": "same-origin"}
        return self.s.request(method, OLD + path, json=body, headers=h, allow_redirects=False)


class NewClient:
    def __init__(self):
        self.token = None

    def register(self, first, email, role, country="KE"):
        r = requests.post(NEW + "/api/v1/auth/register", headers=UA, json={
            "firstname": first, "lastname": "Test", "email": email, "password": "Str0ng!Pass",
            "confirm_password": "Str0ng!Pass", "role": role, "country": country})
        self.token = r.json()["access_token"]

    def login(self, email):
        r = requests.post(NEW + "/api/v1/auth/login", headers=UA, json={"email": email, "password": "Str0ng!Pass"})
        self.token = r.json()["access_token"]

    def call(self, method, path, body=None):
        h = dict(UA, Authorization=f"Bearer {self.token}")
        return requests.request(method, NEW + path, json=body, headers=h, allow_redirects=False)


TIME = re.compile(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?")


def norm(text: str):
    try:
        data = json.loads(text)
    except ValueError:
        return text.strip()[:200]

    def walk(v, key=""):
        if isinstance(v, dict):
            return {k: walk(x, k) for k, x in v.items()}
        if isinstance(v, list):
            return [walk(x, key) for x in v]
        if isinstance(v, str):
            v = TIME.sub("<time>", v)
            if key in ("token", "code", "ach_cursor") or re.fullmatch(r"[A-Za-z0-9_-]{20,}", v):
                return "<token>"
            if re.search(r"\b(\d+ (seconds?|minutes?) ago|just now)\b", v, re.I):
                return "<ago>"
        return v
    return walk(data)


STEPS = []   # (who, method, path, body)


def step(who, method, path, body=None):
    STEPS.append((who, method, path, body))


# --- the scenario: a learner's first visit to the dashboard, then friends and notes
step("a", "GET", "/api/whoami")
step("a", "GET", "/api/settings")
step("a", "GET", "/api/starter")
step("a", "GET", "/api/calls/incoming")
step("a", "GET", "/api/group-calls/incoming")
step("a", "GET", "/api/people/follow-stats")
step("a", "GET", "/api/notifications")
step("a", "GET", "/api/people?type=friends&q=")
step("a", "GET", "/api/notes")
step("a", "GET", "/api/accounts")
step("a", "GET", "/api/home-stats")
step("a", "POST", "/api/profile/details", {"grade_level": "Grade 10"})
step("a", "POST", "/api/profile/details", {"dream_career": "Nurse", "career_area": "science_health"})
step("a", "GET", "/api/profile/details")
step("a", "POST", "/api/storage", {"items": {"studyTimeData_amina@example.com": "{\"total\":12}", "loginDays_amina@example.com": "[\"2026-12-21\"]"}})
step("a", "GET", "/api/storage")
step("a", "POST", "/api/notes", {"text": "Photosynthesis needs light", "color": "yellow"})
step("a", "GET", "/api/notes")
step("a", "PATCH", "/api/notes/1", {"text": "Photosynthesis needs light and water"})
step("a", "GET", "/api/notes")
step("a", "POST", "/api/settings", {"account": {"loginNotifications": False, "sessionTimeoutMinutes": 60}})
step("a", "GET", "/api/settings")
step("a", "GET", "/api/people?q=Bri")
step("a", "POST", "/api/users/2/follow")
step("a", "GET", "/api/users/2/relationship")
step("b", "GET", "/api/notifications")
step("b", "GET", "/api/people/follow-stats")
step("b", "POST", "/api/friend-requests/1/respond", {"accept": True})
step("b", "GET", "/api/friends")
step("a", "GET", "/api/friends")
step("a", "GET", "/api/people/follow-stats")
step("a", "GET", "/api/notifications")
step("a", "POST", "/notifications/read-all")
step("a", "GET", "/api/notifications")
step("a", "GET", "/api/starter")
step("a", "GET", "/api/rewards/check")
step("a", "DELETE", "/api/notes/1")
step("a", "GET", "/api/notes")
step("a", "GET", "/api/notification-prefs")
step("a", "GET", "/badge-dp/1.svg")
step("a", "GET", "/badge-art/phoenix.svg")
step("x", "GET", "/api/notes")          # not signed in


def run(Client):
    a, b, x = Client(), Client(), Client()
    a.register("Amina", "amina@example.com", "student")
    b.register("Brian", "brian@example.com", "student")
    a.login("amina@example.com")
    b.login("brian@example.com")
    out = []
    for who, m, p, body in STEPS:
        c = {"a": a, "b": b, "x": x}[who]
        if who == "x" and isinstance(c, NewClient):
            r = requests.request(m, NEW + p, headers=UA)
        elif who == "x":
            r = requests.request(m, OLD + p, headers=UA, allow_redirects=False)
        else:
            r = c.call(m, p, body)
        ctype = r.headers.get("content-type", "").split(";")[0]
        out.append((r.status_code, ctype, norm(r.text) if "svg" not in ctype else r.text))
    return out


old, new = run(OldClient), run(NewClient)
same = 0
for (who, m, p, _), o, n in zip(STEPS, old, new):
    if o == n:
        same += 1
        print(f"SAME  {who} {m:6} {p}")
    else:
        print(f"DIFF  {who} {m:6} {p}\n      old: {str(o)[:400]}\n      new: {str(n)[:400]}")
print(f"\n{same} of {len(STEPS)} answers identical")
sys.exit(0 if same == len(STEPS) else 1)

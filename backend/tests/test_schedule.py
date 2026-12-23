"""The schedule: events (once and repeating), done/missed, removing one day, marked days, study plans and goals."""
from datetime import date, timedelta

from tests.conftest import auth_header


def _day(n):
    from app.legacy.oldapp import _nairobi_today
    return (date.fromisoformat(_nairobi_today()) + timedelta(days=n)).isoformat()


def test_events_marks_and_page(client, register):
    h = auth_header(register(country="KE").json())
    assert client.get("/schedule", headers=h).headers.get("x-eschool-template") == "Learner/schedule.html"
    bad = client.post("/api/teacher/events", json={"title": "", "day": _day(1), "start_time": "16:00"}, headers=h)
    assert bad.status_code == 400 and bad.json()["errors"]["title"]
    past = client.post("/api/teacher/events", json={"title": "Old", "day": _day(-1), "start_time": "16:00"}, headers=h)
    assert past.status_code == 400
    one = client.post("/api/teacher/events", json={"title": "Maths revision", "kind": "study", "day": _day(1), "start_time": "16:00", "minutes": 45}, headers=h).json()
    rep = client.post("/api/teacher/events", json={"title": "Chemistry class", "kind": "class", "day": _day(0), "start_time": "09:00",
                                                   "repeat": "daily", "repeat_until": _day(4)}, headers=h).json()
    assert one["success"] and rep["success"]
    s = client.get("/api/teacher/schedule", headers=h).json()
    assert s["success"] and set(s["kinds"]) == {"class", "study", "exam", "deadline", "meeting", "personal"}
    chem = [i for i in s["items"] if i["title"] == "Chemistry class"]
    assert len(chem) == 5 and chem[0]["time"] == "09:00"
    # done today, one repeat day removed
    assert client.post(f"/api/teacher/events/{rep['id']}/status", json={"day": _day(0), "status": "done"}, headers=h).json()["success"]
    r = client.request("DELETE", f"/api/teacher/events/{rep['id']}?scope=one&day={_day(2)}", headers=h).json()
    assert r["success"] and "other days stay" in r["message"]
    s = client.get("/api/teacher/schedule", headers=h).json()
    chem = {i["day"]: i for i in s["items"] if i["title"] == "Chemistry class"}
    assert _day(2) not in chem and chem[_day(0)]["status"] == "done"
    # edit, then delete the whole event
    assert client.patch(f"/api/teacher/events/{one['id']}", json={"title": "Maths past paper"}, headers=h).json()["success"]
    assert any(i["title"] == "Maths past paper" for i in client.get("/api/teacher/schedule", headers=h).json()["items"])
    assert client.request("DELETE", f"/api/teacher/events/{one['id']}", headers=h).json()["success"]
    # a marked day
    m = client.post("/api/teacher/marks", json={"day": _day(3), "label": "Sports day", "color": "#10b981"}, headers=h).json()
    assert m["success"]
    assert any(x["label"] == "Sports day" for x in client.get("/api/teacher/schedule", headers=h).json()["marks"])
    assert client.request("DELETE", f"/api/teacher/marks/{m['id']}", headers=h).json()["success"]


def test_plans_and_goals(client, register):
    h = auth_header(register(email="goals@example.com", country="KE").json())
    p = client.post("/api/learner/plans", json={"name": "Exam prep", "color": "#14b8a6"}, headers=h).json()
    assert p["success"], p
    plans = client.get("/api/learner/plans", headers=h).json()
    assert any(x["name"] == "Exam prep" for x in plans["plans"])
    g = client.get("/api/learner/goals", headers=h).json()
    assert g["success"] and {t["key"] for t in g["types"]} >= {"points", "quizzes", "modules", "course"}
    made = client.post("/api/learner/goals", json={"type": "points", "target": 100, "due": _day(7)}, headers=h).json()
    assert made["success"], made
    goal = made["goals"][0]
    assert goal["target"] == 100 and goal["status"] == "active" and "title" in goal
    assert client.request("DELETE", f"/api/learner/goals/{goal['id']}", headers=h).json()["success"]

"""The teacher area: its pages (rendered here from templates/Teacher, as the old app did), the dashboard's to-do list,
the private-lesson profile, the schedule, rankings, and the after-page additions the old app made to every page."""
from datetime import date, timedelta

from tests.conftest import auth_header

PAGES = {
    "/teacher-dashboard": "Teacher/teacher_dashboard.html", "/teacher-messages": "Teacher/teacher-messages.html",
    "/teacher-rankings": "Teacher/teacher-rankings.html", "/teacher-parent": "Teacher/teacher-parent.html",
    "/teacher-settings": "Teacher/teacher-settings.html", "/teacher-support": "Teacher/teacher-support.html",
    "/teacher-schedule": "Teacher/teacher-schedule.html", "/teacher-live": "Teacher/teacher-live.html",
    "/teacher-profile": "Teacher/teacher-profile.html", "/teacher-progress": "Teacher/teacher-progress.html",
}


def test_teacher_pages(client, register):
    t = register(email="t.pages@example.com", role="teacher").json()
    h = auth_header(t)
    for path, template in PAGES.items():
        r = client.get(path, headers=h)
        assert r.status_code == 200, path
        assert r.headers.get("x-eschool-template") == template
        assert "Amina" in r.text and "{{" not in r.text, path
    # the old redirects: uploads are Eschool's job, resources and tutoring moved
    assert client.get("/teacher-upload", headers=h, follow_redirects=False).headers["location"] == "/teacher-tutoring"
    assert client.get("/teacher-resourses", headers=h, follow_redirects=False).headers["location"] == "/teacher-rankings"
    assert client.get("/teacher-tutoring", headers=h, follow_redirects=False).headers["location"] == "/teacher-parent"
    # the message box gets the old attach-a-document script, as every page with one did
    assert "/eschool-files.js" in client.get("/teacher-messages", headers=h).text
    # a learner isn't let in
    kid = auth_header(register(email="t.kid@example.com").json())
    assert client.get("/teacher-dashboard", headers=kid, follow_redirects=False).status_code == 302


def test_todos(client, register):
    h = auth_header(register(email="t.todo@example.com", role="teacher").json())
    assert client.post("/api/teacher/todos", json={"text": "  "}, headers=h).json()["message"] == "Write the task first."
    due = (date.today() + timedelta(days=2)).isoformat()
    todos = client.post("/api/teacher/todos", json={"text": "Mark Grade 7 tests", "due": due}, headers=h).json()["todos"]
    assert todos[0]["text"] == "Mark Grade 7 tests" and todos[0]["due"] == due and not todos[0]["done"]
    tid = todos[0]["id"]
    assert client.patch(f"/api/teacher/todos/{tid}", json={"done": True}, headers=h).json()["todos"][0]["done"]
    assert client.delete(f"/api/teacher/todos/{tid}", headers=h).json()["todos"] == []
    kid = auth_header(register(email="t.todo.kid@example.com").json())
    assert client.get("/api/teacher/todos", headers=kid).status_code == 403


def test_tutor_profile_and_schedule(client, register):
    t = register(email="t.tutor@example.com", role="teacher").json()
    h = auth_header(t)
    bad = client.post("/api/tutor-profile", json={"rate": 5}, headers=h)
    assert bad.status_code == 400 and "lesson price" in bad.json()["message"]
    ok = client.post("/api/tutor-profile", json={"headline": "Maths made simple", "bio": "Ten years teaching.", "subjects": ["Mathematics"],
                                                  "levels": ["Grade 7"], "rate": 600, "accepting": True}, headers=h).json()
    assert ok["success"]
    kid = auth_header(register(email="t.tutor.kid@example.com", country="KE").json())
    card = client.get(f"/api/tutoring/teachers/{t['user']['id']}", headers=kid).json()["teacher"]
    assert card["headline"] == "Maths made simple" and "Mathematics" in card["subjects"]

    day = (date.today() + timedelta(days=1)).isoformat()
    err = client.post("/api/teacher/events", json={"title": ""}, headers=h)
    assert err.status_code == 400 and err.json()["errors"]["title"] == "Give it a title."
    ev = client.post("/api/teacher/events", json={"title": "Grade 7 revision", "kind": "class", "day": day, "start_time": "16:00",
                                                  "minutes": 45}, headers=h).json()
    assert ev["success"]
    sched = client.get(f"/api/teacher/schedule?start={day}&end={day}", headers=h).json()
    assert "Grade 7 revision" in str(sched)

    ranks = client.get("/api/teacher/rankings", headers=h).json()
    assert ranks and client.get("/api/teacher/dashboard", headers=h).status_code == 200


def test_reviews_need_a_lesson(client, register):
    """A teacher's reviews: a learner can review only after a lesson; a teacher answers only reviews of them."""
    t = register(email="t.rev@example.com", role="teacher").json()
    kid = auth_header(register(email="t.rev.kid@example.com").json())
    r = client.post(f"/api/users/{t['user']['id']}/ratings", json={"stars": 5, "comment": "Great"}, headers=kid)
    assert r.status_code == 403 and "after a lesson" in r.json()["error"]
    assert client.get(f"/api/users/{t['user']['id']}/ratings", headers=kid).status_code == 200
    assert client.post("/api/ratings/999999/reply", json={"reply": "Thanks"}, headers=auth_header(t)).status_code == 404
    pic = client.get("/teacher-legend/unbreakable.svg?locked=1")
    assert pic.status_code == 200 and pic.headers["content-type"].startswith("image/svg+xml")
    assert client.get("/teacher-legend/nobody.svg").status_code == 404


def test_answer_and_stop_teaching(client, register):
    """Lesson requests from the teacher's side: decline one, accept another with a fee, then stop teaching that family."""
    t = register(email="t.req@example.com", role="teacher").json()
    th = auth_header(t)
    kid = register(email="t.req.kid@example.com", country="KE").json()
    h = auth_header(kid)
    ask = {"teacher_id": t["user"]["id"], "child_id": kid["user"]["id"], "subject": "Mathematics", "sessions_per_week": 1,
           "preferred_times": "Saturdays", "goals": "Fractions", "message": "Hi"}
    assert client.post("/api/tutoring", json=ask, headers=h).json()["success"]
    first = client.get("/api/tutoring/teacher", headers=th).json()["engagements"][0]
    assert client.get("/api/tutoring/teacher/count", headers=th).json()["pending"] == 1
    assert client.post(f"/api/tutoring/{first['id']}/respond", json={"action": "decline", "note": "My Saturdays are full."}, headers=th).json()["success"]
    assert client.get("/api/tutoring", headers=h).json()["engagements"][0]["status"] == "declined"

    assert client.post("/api/tutoring", json={**ask, "subject": "Science"}, headers=h).json()["success"]
    eng = next(e for e in client.get("/api/tutoring/teacher", headers=th).json()["engagements"] if e["status"] == "pending")
    assert client.post(f"/api/tutoring/{eng['id']}/respond", json={"action": "accept", "rate": 800, "session_minutes": 45, "note": ""}, headers=th).json()["success"]
    short = client.post(f"/api/tutoring/{eng['id']}/teacher-end", json={"reason": "no"}, headers=th)
    assert short.status_code == 400 and short.json()["message"] == "Tell the parent why, in a sentence."
    done = client.post(f"/api/tutoring/{eng['id']}/teacher-end", json={"reason": "I have moved to a full-time job."}, headers=th).json()
    assert done["success"]
    assert next(e for e in client.get("/api/tutoring/teacher", headers=th).json()["engagements"] if e["id"] == eng["id"])["status"] == "ended"

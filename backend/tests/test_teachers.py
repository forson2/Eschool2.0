"""Private teachers for a learner: the list, a teacher's page, asking for lessons, the teacher accepting with a price,
paying needs the M-Pesa details (not set up here), and withdrawing the request."""
from tests.conftest import auth_header


def test_find_ask_accept_withdraw(client, register):
    t = register(email="mrs.wanjiru@example.com", role="teacher").json()
    th = auth_header(t)
    r = register(email="kid@example.com", country="KE").json()
    h = auth_header(r)
    assert client.get("/teachers", headers=h).headers.get("x-eschool-template") == "Learner/teachers.html"
    lst = client.get("/api/tutoring/teachers", headers=h).json()
    card = next(x for x in lst["teachers"] if x["id"] == t["user"]["id"])
    assert card["name"] == "Amina Otieno" and "subjects" in card and lst["subjects"]
    me = lst["children"][0]
    assert me["id"] == r["user"]["id"]                 # a learner hires for themselves
    about = client.get(f"/api/tutoring/teachers/{t['user']['id']}", headers=h).json()["teacher"]
    assert about["name"] == "Amina Otieno"

    bad = client.post("/api/tutoring", json={"teacher_id": t["user"]["id"], "child_id": me["id"], "subject": "Mathematics"}, headers=h)
    assert bad.status_code == 400 and "suit" in bad.json()["message"]
    ok = client.post("/api/tutoring", json={"teacher_id": t["user"]["id"], "child_id": me["id"], "subject": "Mathematics", "sessions_per_week": 2,
                                            "preferred_times": "Weekdays 5-6 pm", "goals": "Quadratics", "message": "Hello"}, headers=h).json()
    assert ok.get("success"), ok
    e = client.get("/api/tutoring", headers=h).json()
    eng = e["engagements"][0]
    assert eng["status"] == "pending" and eng["subject"] == "Mathematics" and eng["sessions_per_week"] == 2
    assert e["packs"] and "payment" in e

    # the teacher accepts with a price; the learner sees it and could pay
    tid = eng["id"]
    assert client.post(f"/api/tutoring/{tid}/respond", json={"action": "accept", "rate": 500, "note": "Happy to help!"}, headers=th).json()["success"]
    eng = client.get("/api/tutoring", headers=h).json()["engagements"][0]
    assert eng["status"] == "accepted" and eng["rate"] == 500 and eng["teacher_note"] == "Happy to help!"
    pay = client.post(f"/api/tutoring/{tid}/pay", json={"sessions": 4, "reference": "SJK3H7XQ2P", "phone": "0712345678"}, headers=h)
    assert pay.status_code in (200, 503)               # 503 when Eschool's M-Pesa number isn't set up (as here)

    # withdraw before paying
    assert client.post(f"/api/tutoring/{tid}/cancel", headers=h).json()["success"]
    assert client.get("/api/tutoring", headers=h).json()["engagements"][0]["status"] == "cancelled"


def test_plans_page(client, register):
    h = auth_header(register(email="planner@example.com", country="KE").json())
    assert client.get("/plans", headers=h).headers.get("x-eschool-template") == "Learner/plans.html"
    d = client.get("/api/learner/plan", headers=h).json()
    assert d["success"] and d["current"]["key"] == "free" and d["payments"] == []
    o = d["options"]
    assert [p["key"] for p in o["plans"]] == ["basic", "pro"] and o["plans"][0]["prices"] and o["free_plan"]["name"]
    # paying needs Eschool's M-Pesa number or card account (not set up here)
    r = client.post("/api/parent/payments", json={"plan": "basic", "days": 30, "reference": "SJK3H7XQ2P"}, headers=h)
    assert r.status_code == 503 and "not set up" in r.json()["message"]
    assert client.post("/api/parent/payments/online", json={"plan": "basic", "days": 30, "method": "card"}, headers=h).status_code == 503


def test_teacher_picture(client, register):
    """A teacher's picture (the numbered Eschool Educator emblem until their first Legend), as the old app drew it."""
    t = register(email="pic.teacher@example.com", role="teacher").json()
    r = client.get(f"/teacher-dp/{t['user']['id']}.svg?v=educator&d=16")
    assert r.status_code == 200 and r.headers["content-type"].startswith("image/svg+xml") and r.text.startswith("<svg"), r.text[:200]

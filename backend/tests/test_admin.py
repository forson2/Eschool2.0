"""The admin area: who may use it, every admin page, the overview, people (search, one person, role, plan,
suspend and lift it, sign out), announcements, a support ticket answered and solved, payments, the activity log
and the sidebar numbers."""
from sqlalchemy import text

from app.db import engine
from tests.conftest import STRONG, auth_header

PAGES = {"/admin-dashboard": "admin_dashboard", "/admin-users": "admin_users", "/admin-payments": "admin_payments",
         "/admin_resources": "admin_resources", "/admin-live": "admin_live", "/admin-planner": "admin_planner",
         "/admin-reviews": "admin_reviews", "/admin_messages": "admin_messages", "/admin_support": "admin_support",
         "/admin-announcements": "admin_announcements", "/admin-activity": "admin_activity", "/admin-settings": "admin_settings"}


def _admin(client, register, email="boss@example.com"):
    """An admin: a normal sign-up, made admin in the database, then signed in again (the role is in the token)."""
    register(email=email)
    with engine.begin() as c:
        c.execute(text("UPDATE users SET role = 'admin' WHERE email = :e"), {"e": email})
    tokens = client.post("/api/v1/auth/login", json={"email": email, "password": STRONG}).json()
    return {**auth_header(tokens), "X-Requested-With": "XMLHttpRequest"}, tokens["user"]["id"]


def test_only_admins(client, register):
    learner = {**auth_header(register(email="kid@example.com").json()), "X-Requested-With": "XMLHttpRequest"}
    assert client.get("/admin-users", headers=learner, follow_redirects=False).status_code == 302
    assert client.get("/api/admin/badges", headers=learner).status_code == 403
    assert client.get("/api/admin/people", headers=learner).status_code in (401, 403)
    assert client.get("/api/admin/dashboard/overview").status_code in (401, 403)


def test_every_admin_page(client, register):
    h, _ = _admin(client, register)
    for path, name in PAGES.items():
        r = client.get(path, headers={"Authorization": h["Authorization"]})
        assert r.status_code == 200, path
        assert r.headers["x-eschool-template"] == f"Admin/{name}.html"
        assert "Signed in as" in r.text and "Learning planner" in r.text      # the old sidebar, every group listed
    ov = client.get("/api/admin/dashboard/overview", headers=h).json()
    assert ov["success"] and isinstance(ov["system"]["db"], int) and ov["system"]["db"] > 0   # PostgreSQL's size
    assert client.get("/api/admin/badges", headers=h).json()["success"]


def test_people_and_one_person(client, register):
    h, me = _admin(client, register)
    kid = register(email="baraka@example.com", firstname="Baraka").json()
    kid_id = kid["user"]["id"]
    found = client.get("/api/admin/people?q=baraka", headers=h).json()
    assert [p["id"] for p in found["people"]] == [kid_id]
    one = client.get(f"/api/admin/people/{kid_id}", headers=h).json()
    assert one["success"] and one["person"]["email"] == "baraka@example.com"

    # an admin can't suspend or change themselves
    assert client.post(f"/api/admin/people/{me}/action", json={"action": "suspend", "reason": "testing"}, headers=h).status_code == 400

    # suspend: a reason is needed; the person is signed out and can't sign in, and sees the reason
    assert client.post(f"/api/admin/people/{kid_id}/action", json={"action": "suspend", "reason": "no"}, headers=h).status_code == 400
    assert client.post(f"/api/admin/people/{kid_id}/action", json={"action": "suspend", "reason": "Rude messages to others", "days": 7},
                       headers=h).json()["success"]
    assert client.get("/api/v1/auth/me", headers=auth_header(kid)).status_code == 401
    r = client.post("/api/v1/auth/login", json={"email": "baraka@example.com", "password": STRONG})
    assert r.status_code == 403 and "Rude messages to others" in r.text
    assert client.post(f"/api/admin/people/{kid_id}/action", json={"action": "unsuspend"}, headers=h).json()["success"]
    kid = client.post("/api/v1/auth/login", json={"email": "baraka@example.com", "password": STRONG}).json()
    assert kid["user"]["id"] == kid_id

    # a plan by hand, then a role
    assert client.post(f"/api/admin/people/{kid_id}/plan", json={"plan": "pro", "days": 30}, headers=h).json()["success"]
    with engine.begin() as c:
        assert c.execute(text("SELECT plan FROM users WHERE id = :i"), {"i": kid_id}).scalar() == "pro"
    assert client.post(f"/api/admin/people/{kid_id}/action", json={"action": "role", "role": "teacher"}, headers=h).json()["success"]
    with engine.begin() as c:
        assert c.execute(text("SELECT role FROM users WHERE id = :i"), {"i": kid_id}).scalar() == "teacher"

    # sign out everywhere
    kid = client.post("/api/v1/auth/login", json={"email": "baraka@example.com", "password": STRONG}).json()
    assert client.post(f"/api/admin/people/{kid_id}/action", json={"action": "sign_out"}, headers=h).json()["success"]
    assert client.get("/api/v1/auth/me", headers=auth_header(kid)).status_code == 401

    # every one of these is in the activity log
    log = client.get("/api/admin/log?days=7", headers=h).json()
    kinds = {x.get("action") or x.get("kind") or x.get("what") for x in log["log"]}
    assert {"Suspended account", "Lifted suspension", "Signed out of all devices"} <= kinds, kinds


def test_announcement_reaches_learners_and_is_withdrawn(client, register):
    h, _ = _admin(client, register)
    kid = {**auth_header(register(email="reader@example.com").json()), "X-Requested-With": "XMLHttpRequest"}
    sent = client.post("/api/admin/announcements", json={"audience": "student", "title": "Exams week",
                                                         "message": "Revision classes every evening this week."}, headers=h).json()
    assert sent["success"], sent
    notes = client.get("/api/notifications", headers=kid).json()
    assert any(n["title"] == "Exams week" for n in notes)
    listed = client.get("/api/admin/announcements", headers=h).json()["announcements"]
    aid = next(a["id"] for a in listed if a["title"] == "Exams week")
    assert client.delete(f"/api/admin/announcements/{aid}", headers=h).json()["success"]


def test_support_ticket_answered_and_solved(client, register):
    h, _ = _admin(client, register)
    kid = {**auth_header(register(email="asker@example.com").json()), "X-Requested-With": "XMLHttpRequest"}
    tid = client.post("/api/complaints", json={"subject": "My EP isn't showing", "category": "academic", "priority": "high",
                                               "description": "I finished a module but my EP did not go up."}, headers=kid).json()["complaint"]["id"]
    tickets = client.get("/api/admin/support", headers=h).json()
    assert any(t["id"] == tid for t in tickets["tickets"])
    assert client.post(f"/api/admin/support/{tid}", json={"action": "reply", "text": "Fixed it: your EP shows now."}, headers=h).json()["success"]
    assert client.post(f"/api/admin/support/{tid}", json={"action": "resolve"}, headers=h).json()["success"]
    mine = client.get("/api/complaints/mine", headers=kid).json()["complaints"]
    t = next(x for x in mine if x["id"] == tid)
    assert t["status"] == "resolved" and "your EP shows now" in str(t)


def test_payments_list(client, register):
    h, _ = _admin(client, register)
    r = client.get("/api/admin/payments?status=pending", headers=h).json()
    assert r == {"payments": []}
    assert client.get("/api/admin/money", headers=h).json()["success"]

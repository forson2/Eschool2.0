"""The parent area: the pages, linking a child (code, look-up, unlinking), the children list and progress,
controls (limits, quiet hours, pause, bonus time), contacts and activity, and goals (create, edit, cancel)."""
from datetime import datetime, timedelta, timezone

from tests.conftest import auth_header


def _linked(client, register):
    kid_r = register(email="kid@example.com", country="KE").json()
    kid = auth_header(kid_r)
    mum = auth_header(register(email="mum@example.com", role="parent", firstname="Grace").json())
    code = client.post("/api/student/link-code", headers=kid).json()["code"]
    r = client.post("/api/parent/link", json={"email": "kid@example.com", "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=mum)
    assert r.json().get("success"), r.text
    return kid, mum, kid_r["user"]["id"]


def test_parent_pages_and_children(client, register):
    kid, mum, cid = _linked(client, register)
    for path, tpl in (("/parent-dashboard", "Parent/parent-dashboard.html"), ("/parent-children", "Parent/parent-children.html"),
                      ("/parent-progress", "Parent/parent-progress.html"), ("/parent-goals", "Parent/parent-goals.html"),
                      ("/parent-message", "Parent/parent-message.html"), ("/parent-teacher", "Parent/parent-teacher.html"),
                      ("/parent-link", "Parent/parent-link.html"), ("/parent-controls", "Parent/parent-controls.html")):
        assert client.get(path, headers=mum).headers.get("x-eschool-template") == tpl, path
    # a learner is sent to their own home; a parent's settings and support are the shared pages
    assert client.get("/parent-children", headers=kid, follow_redirects=False).status_code in (301, 302)
    assert client.get("/parent-settings", headers=mum).headers.get("x-eschool-template") == "Parent/parent-settings.html"
    assert client.get("/parent-settings", headers=kid, follow_redirects=False).status_code in (301, 302)

    kids = client.get("/api/parent/children", headers=mum).json()
    assert kids["children"][0]["id"] == cid and kids["children"][0]["name"] == "Amina Otieno"
    prog = client.get(f"/api/parent/children/{cid}/progress", headers=mum).json()
    assert "achievements" in prog, prog
    assert client.get("/api/parent/children/9999/progress", headers=mum).status_code in (403, 404)
    links = client.get("/api/parent/links", headers=mum).json()
    assert len(links["links"]) == 1 and links["links"][0]["method"] == "code"
    assert "activity" in client.get(f"/api/parent/children/{cid}/activity", headers=mum).json()
    assert client.get(f"/api/parent/children/{cid}/contacts", headers=mum).json() == {"contacts": []}
    assert client.get(f"/api/parent/children/{cid}/requests", headers=mum).json() == {"requests": []}
    assert client.get("/api/parent/quick-contacts", headers=mum).json()["contacts"][0]["note"] == "Your child"


def test_controls_pause_bonus(client, register):
    kid, mum, cid = _linked(client, register)
    c = client.get(f"/api/parent/children/{cid}/controls", headers=mum).json()
    assert "controls" in c and "usage" in c and c["link_id"]
    ctl = c["controls"]
    ctl["screen_time"]["quiet_hours"] = {"enabled": True, "start": "21:00", "end": "21:00"}
    assert client.put(f"/api/parent/children/{cid}/controls", json={"controls": ctl}, headers=mum).status_code == 400
    ctl["screen_time"]["quiet_hours"]["end"] = "06:00"
    ctl["features"]["messaging"] = False
    ctl["contacts"] = {"mode": ctl["contacts"]["mode"], "allowed": [], "blocked": []}
    saved = client.put(f"/api/parent/children/{cid}/controls", json={"controls": ctl}, headers=mum).json()
    assert saved["controls"]["screen_time"]["quiet_hours"]["end"] == "06:00" and saved["controls"]["features"]["messaging"] is False
    notes = client.get("/api/notifications", headers=kid).json()
    assert any("updated your Eschool rules" in n["title"] for n in notes), notes
    p = client.post(f"/api/parent/children/{cid}/pause", json={"minutes": 30}, headers=mum)
    assert p.status_code in (200, 400, 410), p.text
    assert client.delete(f"/api/parent/children/{cid}/pause", headers=mum).status_code in (200, 410)
    assert client.post(f"/api/parent/children/{cid}/bonus-time", json={"minutes": 7}, headers=mum).status_code in (400, 410)


def test_goals_create_edit_cancel_and_unlink(client, register):
    kid, mum, cid = _linked(client, register)
    assert client.get(f"/api/parent/goals/suggestions?child={cid}", headers=mum).json()["success"]
    due = (datetime.now(timezone.utc) + timedelta(days=14)).strftime("%Y-%m-%d")
    bad = client.post("/api/parent/goals", json={"child_id": cid, "type": "points", "target": 1, "due": due}, headers=mum)
    assert bad.status_code == 400
    g = client.post("/api/parent/goals", json={"child_id": cid, "type": "points", "target": 200, "due": due, "reward": "A trip to the park"}, headers=mum).json()
    assert g["success"], g
    gid = g["goal"]["id"]
    lst = client.get("/api/parent/goals", headers=mum).json()
    assert any(x["id"] == gid for x in lst["goals"]), lst
    assert client.patch(f"/api/parent/goals/{gid}", json={"target": 300}, headers=mum).json()["success"]
    assert client.post(f"/api/parent/goals/{gid}/cancel", headers=mum).json()["success"]
    # the learner sees goals from parents on their own goals endpoint
    assert client.get("/api/learner/goals", headers=kid).status_code == 200
    link = client.get("/api/parent/links", headers=mum).json()["links"][0]
    assert client.delete(f"/api/parent/links/{link['id']}", headers=mum).json()["success"]
    assert client.get("/api/parent/children", headers=mum).json()["children"] == []


def test_parent_pages_give_the_app_their_values(client, register):
    """The app asks a parent page for the values it was drawn with (X-Eschool-Context: 1) instead of its HTML."""
    kid, mum, cid = _linked(client, register)
    html = client.get("/parent-dashboard", headers=mum)
    assert html.headers["content-type"].startswith("text/html") and "Welcome back" in html.text
    page = client.get("/parent-dashboard", headers={**mum, "X-Eschool-Context": "1"})
    assert page.headers["content-type"].startswith("application/json"), page.headers
    ctx = page.json()["context"]
    assert ctx["stats"]["children_count"] == 1 and ctx["children"][0]["id"] == cid
    assert {"activities", "alerts", "calendar_events", "leaderboard", "performance", "today_key"} <= set(ctx)
    kids = client.get("/parent-children", headers={**mum, "X-Eschool-Context": "1"}).json()["context"]
    assert kids["children"][0]["link_id"] and "plans" in kids["payment_options"]
    # a learner still can't open a parent page, data or not
    assert client.get("/parent-dashboard", headers={**kid, "X-Eschool-Context": "1"}, follow_redirects=False).status_code in (301, 302)

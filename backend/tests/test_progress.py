"""The progress page's endpoints: the page itself, the weekly EP goal (set once), the EP summary and the leaderboard."""
from tests.conftest import auth_header


def test_progress_page_goal_and_leaderboard(client, register):
    h = auth_header(register(country="KE").json())
    assert client.get("/progres", headers=h).headers.get("x-eschool-template") == "Learner/progres.html"
    r = client.get("/progress", headers=h, follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"].endswith("/progres")
    # the weekly goal: a whole number in range, and only once
    assert client.post("/api/ep/goal", json={"goal": "lots"}, headers=h).status_code == 400
    assert client.post("/api/ep/goal", json={"goal": 5}, headers=h).status_code == 400
    ok = client.post("/api/ep/goal", json={"goal": 300}, headers=h).json()
    assert ok["success"] and ok["week"]["goal"] == 300, ok
    again = client.post("/api/ep/goal", json={"goal": 400}, headers=h)
    assert again.status_code == 409 and "can't be changed" in again.json()["message"]
    s = client.get("/api/ep/summary", headers=h).json()
    assert s["week"]["goal"] == 300 and s["week"]["percent"] == 0 and s["level"] == 1
    lb = client.get("/api/leaderboard?limit=1", headers=h).json()
    assert lb["success"], lb


def test_parents_cant_set_an_ep_goal(client, register):
    h = auth_header(register(email="p@example.com", role="parent").json())
    assert client.post("/api/ep/goal", json={"goal": 300}, headers=h).status_code == 403


def test_leaderboard_ranks_learners_with_ep(client, register):
    a = auth_header(register(email="a@example.com", country="KE").json())
    b = auth_header(register(email="b@example.com", country="KE", firstname="Brian").json())
    assert client.post("/api/ep/activity", json={"activity": "lucky"}, headers=a).json()["success"]
    assert client.post("/api/ep/activity", json={"activity": "lucky"}, headers=b).json()["success"]
    for scope in ("all", "following", "career"):
        r = client.get(f"/api/leaderboard?scope={scope}", headers=a)
        assert r.status_code == 200 and r.json()["success"], (scope, r.text)
    lb = client.get("/api/leaderboard", headers=a).json()
    assert lb["total"] == 2 and len(lb["entries"]) == 2 and lb["me"], lb
    assert all(e.get("ep", 0) > 0 for e in lb["entries"])


def test_achievements_list_and_pages(client, register):
    h = auth_header(register(email="ach@example.com", country="KE").json())
    assert client.post("/api/ep/activity", json={"activity": "lucky"}, headers=h).json()["success"]
    d = client.get("/api/achievements", headers=h).json()
    assert d["success"] and d["is_me"] and d["total"] == len(d["achievements"]) > 20
    assert {c["key"] for c in d["categories"]} >= {"start", "learning", "quizzes", "streaks"}
    first = d["achievements"][0]
    assert {"title", "icon", "tier_label", "unlocked", "progress", "target", "percent", "holders", "rarity"} <= set(first)
    assert any(a["unlocked"] for a in d["achievements"])          # the starter badge, at least
    for path, template in (("/achievements", "Learner/achievements.html"), ("/leaderboard", "Learner/leaderboard.html")):
        assert client.get(path, headers=h).headers.get("x-eschool-template") == template
    parent = auth_header(register(email="par@example.com", role="parent").json())
    assert client.get("/api/achievements", headers=parent).status_code == 400


def _finish_math(client, h):
    """EP the normal way: every module of Mathematics passed and the course finished (module EP plus the course bonus)."""
    from app.courses.jsdata import parse_course_file
    course = parse_course_file(open("content/courses/KE/math.js", encoding="utf-8").read())[0]
    n = len(course["modules"])
    payload = {"courses": [{"id": course["id"], "completed": list(range(n)), "finished": True,
                            "tests": {str(i): {"score": 5, "total": 5} for i in range(n)}}],
               "quizzes": [], "daily": [], "streaks": {"module": 0, "quiz": 0}}
    r = client.post("/api/ep/sync", json=payload, headers=h)
    assert r.status_code == 200, r.text


def test_points_shop_redeem_once_and_wear(client, register):
    r = register(email="shop@example.com", country="KE").json()
    h = auth_header(r)
    p = client.get("/api/points", headers=h).json()
    assert p["success"] and {g["key"] for g in p["groups"]} == {"plans", "titles", "frames"}
    poor = client.post("/api/points/redeem", json={"reward": "title_bookworm"}, headers=h)
    assert poor.status_code == 400 and "more EP" in poor.json()["message"]
    _finish_math(client, h)
    before = client.get("/api/points", headers=h).json()["balance"]
    rid = "testrequest12345"
    ok = client.post("/api/points/redeem", json={"reward": "title_bookworm", "request_id": rid}, headers=h).json()
    assert ok.get("success"), ok
    assert ok["balance"] == before - 200 and ok["equipped"]["title"] == "title_bookworm", (before, ok["balance"], ok["equipped"])
    again = client.post("/api/points/redeem", json={"reward": "title_bookworm", "request_id": rid}, headers=h).json()
    assert again.get("duplicate") and again["balance"] == before - 200          # a retry is charged once
    owned = client.post("/api/points/redeem", json={"reward": "title_bookworm"}, headers=h)
    assert owned.status_code == 409
    off = client.post("/api/points/equip", json={"slot": "title", "item": None}, headers=h).json()
    assert off["equipped"]["title"] is None
    assert client.post("/api/points/equip", json={"slot": "frame", "item": "frame_gold"}, headers=h).status_code == 403
    hist = client.get("/api/points/history?type=spend", headers=h).json()
    assert hist["total"] == 1 and hist["items"][0]["amount"] == -200
    assert client.get("/points", headers=h).headers.get("x-eschool-template") == "Learner/points.html"

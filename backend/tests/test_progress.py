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

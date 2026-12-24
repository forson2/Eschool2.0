"""Career growth: the state with and without a dream career, this week's missions, the interest test flag."""
from tests.conftest import auth_header


def test_career_state_missions_and_test(client, register):
    h = auth_header(register(country="KE").json())
    assert client.get("/careerD", headers=h).headers.get("x-eschool-template") == "Learner/careerD.html"
    s = client.get("/api/career/me", headers=h).json()
    assert s["success"] and s["career"] is None and len(s["careers"]) > 10 and s["featured"]["career"]["name"]
    # choose a dream career in Settings, then the page has the path, subjects and missions
    assert client.post("/api/profile/details", json={"dream_career": "Doctor", "career_area": "science_health"}, headers=h).json()["success"]
    s = client.get("/api/career/me", headers=h).json()
    assert s["career"] and s["career"]["name"] == "Doctor", s["career"]
    assert s["subjects"] and s["checklist"][0]["done"] and 0 <= s["readiness"] <= 100 and len(s["path"]) == 5
    assert s["badge"]["levels"] and "compare" in s
    m = s["missions"]
    assert m and m[0]["state"] == "open" and all(x["state"] == "locked" for x in m[1:])
    bad = client.post("/api/career/mission", json={"id": m[1]["id"], "answer": 0}, headers=h)
    assert bad.status_code == 400 and "before this one" in bad.json()["message"]
    r = client.post("/api/career/mission", json={"id": m[0]["id"], "answer": 0}, headers=h).json()
    assert r["success"] and isinstance(r["correct"], bool) and "why" in r
    again = client.post("/api/career/mission", json={"id": m[0]["id"], "answer": 0}, headers=h)
    assert again.status_code == 400
    s = client.get("/api/career/me", headers=h).json()
    assert s["missions"][0]["state"] in ("right", "wrong") and s["missions"][1]["state"] == "open"
    assert not s["test_done"]
    assert client.post("/api/career/test-done", headers=h).json()["success"]
    assert client.get("/api/career/me", headers=h).json()["test_done"]
    # grades from the Progress page (the app sends them as the website does)
    p = client.post("/api/career/me", json={"grades": {"math": {"avg": 80, "tests": 3, "quizzes": 2, "progress": 50}}}, headers=h).json()
    assert p["success"]

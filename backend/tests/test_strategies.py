"""Learning strategies: the For me plan (reviews due after passing a module, focus blocks with EP, picked for you,
my strategies, used today, the surprise spin), likes on strategies, and community tips (share, like, report, delete)."""
from sqlalchemy import text

from app.db import engine
from tests.conftest import auth_header
from tests.test_progress import _finish_math


def test_strategies_for_me(client, register):
    r = register(email="st@example.com", country="KE").json()
    h = auth_header(r)
    assert client.get("/strategies", headers=h).headers.get("x-eschool-template") == "Learner/strategies.html"
    me = client.get("/api/strategies/me", headers=h).json()
    assert me["success"] and me["reviews_due"] == 0 and me["pick"]["sid"] == 2 and me["using"] == []
    assert len(me["focus"]["week"]) == 7 and me["spin"]["spins_left"] == 3 and me["review_days"] == [1, 3, 7, 14, 30]
    assert any(c["id"] == "math" for c in me["courses"])

    # pass every Mathematics module; push them a day back, so the first review is due today
    _finish_math(client, h)
    with engine.begin() as c:
        c.execute(text("UPDATE ep_events SET day = to_char(now() - interval '1 day', 'YYYY-MM-DD') WHERE kind = 'module'"))
    me = client.get("/api/strategies/me", headers=h).json()
    assert me["reviews_due"] > 0 and me["reviews"][0]["course"] == "math" and me["reviews"][0]["stage"] == 0
    first = me["reviews"][0]
    bad = client.post("/api/strategies/review", json={"course": "math", "module": first["module"], "score": 1, "total": 5}, headers=h).json()
    assert bad["passed"] is False and "Not yet" in bad["message"]
    good = client.post("/api/strategies/review", json={"course": "math", "module": first["module"], "score": 5, "total": 5}, headers=h).json()
    assert good["passed"] and good["ep"] == 3 and "Next review in 3 days" in good["message"]
    again = client.post("/api/strategies/review", json={"course": "math", "module": first["module"], "score": 5, "total": 5}, headers=h)
    assert again.status_code == 400

    # a focus block of 25 minutes gives EP and shows in the week
    f = client.post("/api/strategies/focus", json={"minutes": 25, "subject": "math"}, headers=h).json()
    assert f["success"] and f["ep"] == 2
    assert client.post("/api/strategies/focus", json={"minutes": 25}, headers=h).status_code == 409
    assert client.post("/api/strategies/focus", json={"minutes": 5}, headers=h).status_code == 400
    me = client.get("/api/strategies/me", headers=h).json()
    assert me["focus"]["week_minutes"] == 25 and me["focus"]["today_blocks"] == 1

    # my strategies (up to 6) and "I used it today"
    assert client.post("/api/strategies/use", json={"sids": [1, 5, 6]}, headers=h).json()["success"]
    assert client.post("/api/strategies/use", json={"sids": [2, 3, 4, 7]}, headers=h).status_code == 400
    assert client.post("/api/strategies/use", json={"sid": 6, "on": False}, headers=h).json()["success"]
    assert client.post("/api/strategies/used-today", json={"sid": 1}, headers=h).json()["success"]
    me = client.get("/api/strategies/me", headers=h).json()
    assert [u["sid"] for u in me["using"]] == [1, 5] and me["using"][0]["today"] and me["using"][0]["days7"] == 1

    # surprise me: 3 spins a day, each lands somewhere new; doing the task gives +5 EP once
    s1 = client.post("/api/strategies/spin", json={"mode": "any"}, headers=h).json()["spin"]
    s2 = client.post("/api/strategies/spin", json={"mode": "any"}, headers=h).json()["spin"]
    assert s2["sid"] != s1["sid"] and s2["spins_left"] == 1
    s3 = client.post("/api/strategies/spin", json={"mode": "quick"}, headers=h).json()["spin"]
    assert s3["minutes"] <= 15 and s3["spins_left"] == 0
    assert client.post("/api/strategies/spin", json={"mode": "any"}, headers=h).status_code == 400
    done = client.post("/api/strategies/used-today", json={"sid": s3["sid"]}, headers=h).json()
    assert done["surprise_ep"] == 5
    assert client.get("/api/strategies/me", headers=h).json()["spin"]["done"] is True


def test_strategy_likes_and_tips(client, register):
    a = auth_header(register(email="a@example.com", country="KE").json())
    b = auth_header(register(email="b@example.com", country="KE").json())
    assert client.post("/api/strategies/3/like", headers=a).json()["success"]
    assert client.post("/api/strategies/3/like", headers=a).json()["success"]
    likes = client.get("/api/strategies/likes", headers=a).json()
    assert likes["liked"] == [3] and int(likes["counts"]["3"]) == 1

    bad = client.post("/api/opinions", json={"text": "Call me on 0712345678", "tag": "reading"}, headers=a)
    assert bad.status_code == 400
    tip = client.post("/api/opinions", json={"text": "I write 5 questions after each lesson.", "tag": "memorization"}, headers=a).json()
    assert tip["success"]
    tid = tip["opinion"]["id"]
    client.post("/api/opinions", json={"text": "Short breaks help me.", "tag": "general", "anonymous": True}, headers=b)
    feed = client.get("/api/opinions?sort=new", headers=b).json()
    assert feed["total"] == 2 and feed["counts"]["memorization"] == 1
    assert [o["text"] for o in client.get("/api/opinions?tag=memorization", headers=b).json()["opinions"]] == ["I write 5 questions after each lesson."]
    assert client.post(f"/api/opinions/{tid}/like", headers=b).json()["likes"] == 1
    top = client.get("/api/opinions?sort=top", headers=b).json()["opinions"]
    assert top[0]["id"] == tid and top[0]["liked_by_current_user"]
    assert client.post(f"/api/opinions/{tid}/report", json={}, headers=a).status_code == 400   # your own: delete instead
    assert client.post(f"/api/opinions/{tid}/report", json={}, headers=b).json()["hidden"] is False
    assert client.get("/api/opinions", headers=b).json()["opinions"][-1]["reported_by_me"] is True
    assert client.delete(f"/api/opinions/{tid}", headers=b).status_code == 403
    assert client.delete(f"/api/opinions/{tid}", headers=a).json()["success"]
    assert client.get("/api/opinions", headers=a).json()["total"] == 1

"""Help & Support: a learner sends a ticket, adds to it, the team replies (a new reply shows until it is opened),
the learner marks it solved, and a reopened ticket goes back to the team."""
from sqlalchemy import text

from app.db import engine
from tests.conftest import auth_header


def test_ticket_from_send_to_solved(client, register):
    h = auth_header(register(email="help@example.com", country="KE").json())
    assert client.get("/support", headers=h).headers.get("x-eschool-template") == "Learner/support.html"
    assert client.get("/api/complaints/mine", headers=h).json()["complaints"] == []
    assert client.post("/api/complaints", json={"subject": "", "description": "x"}, headers=h).status_code == 400
    sent = client.post("/api/complaints", json={"subject": "My EP isn't showing", "category": "academic", "priority": "high",
                                                "description": "I passed module 3 of Mathematics yesterday but got no EP."}, headers=h).json()
    assert sent["success"]
    tid = sent["complaint"]["id"]
    mine = client.get("/api/complaints/mine", headers=h).json()["complaints"]
    assert mine[0]["subject"] == "My EP isn't showing" and mine[0]["priority"] == "high" and mine[0]["status"] == "pending"
    assert mine[0]["new_reply"] is False
    assert client.post(f"/api/complaints/{tid}/add", json={"text": "It was around 4 pm."}, headers=h).json()["success"]
    assert "It was around 4 pm." in client.get("/api/complaints/mine", headers=h).json()["complaints"][0]["description"]

    # the team replies
    admin = register(email="team@example.com").json()
    with engine.begin() as c:
        c.execute(text("UPDATE users SET role = 'admin' WHERE id = :i"), {"i": admin["user"]["id"]})
    ah = auth_header(client.post("/api/v1/auth/login", json={"email": "team@example.com", "password": "Str0ng!Pass"}).json())
    r = client.post(f"/api/complaints/{tid}/respond", json={"response": "Thanks! We added the 10 EP."}, headers=ah).json()
    assert r["success"], r
    t = client.get("/api/complaints/mine", headers=h).json()["complaints"][0]
    assert t["response"] == "Thanks! We added the 10 EP." and t["new_reply"] is True
    assert client.post(f"/api/complaints/{tid}/seen", headers=h).json()["success"]
    assert client.get("/api/complaints/mine", headers=h).json()["complaints"][0]["new_reply"] is False

    # solved, then reopened with more information
    assert client.post(f"/api/complaints/{tid}/close", headers=h).json()["success"]
    assert client.get("/api/complaints/mine", headers=h).json()["complaints"][0]["status"] == "resolved"
    assert client.post(f"/api/complaints/{tid}/add", json={"text": "It happened again today."}, headers=h).json()["success"]
    assert client.get("/api/complaints/mine", headers=h).json()["complaints"][0]["status"] != "resolved"
    # someone else's ticket can't be touched
    other = auth_header(register(email="other@example.com").json())
    assert client.post(f"/api/complaints/{tid}/close", headers=other).status_code in (403, 404)

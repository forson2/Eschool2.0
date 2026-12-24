"""Live classes: the list (with the plan lock), reminders, recording consent, joining, the teacher going live,
connection messages between teacher and learner, chat, raised hands, the end of the class and rating it."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import text

from app.db import engine
from tests.conftest import auth_header


def _plan(uid, plan="basic"):
    end = (datetime.now(timezone.utc) + timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    with engine.begin() as c:
        c.execute(text("UPDATE users SET plan = :p, plan_started_at = :s, plan_expires_at = :e WHERE id = :i"),
                  {"p": plan, "s": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "e": end, "i": uid})


def test_live_class_from_list_to_rating(client, register):
    t = register(email="teacher@example.com", role="teacher").json()
    th = auth_header(t)
    start = (datetime.now(timezone.utc) + timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
    made = client.post("/api/live-classes", json={"title": "Quadratic equations", "subject": "math", "grade": "Grade 10",
                                                  "description": "Factorising and the formula.", "topics": ["Factorising", "The formula"],
                                                  "duration": 45, "start": start}, headers=th).json()
    assert made["success"], made
    cid = made["live_class"]["id"]

    learner = register(email="learner@example.com", country="KE").json()
    h = auth_header(learner)
    assert client.get("/live", headers=h).headers.get("x-eschool-template") == "Learner/live.html"
    lst = client.get("/api/live-classes", headers=h).json()
    item = next(x for x in lst["live_classes"] if x["id"] == cid)
    assert item["locked"] == "plan" and item["teacher"] == "Amina Otieno" and item["topics"] == ["Factorising", "The formula"]
    assert lst["subjects"] and lst["server_time"]
    assert client.post(f"/api/live/{cid}/join", headers=h).json()["locked"] == "plan"

    # on Basic: reminder, then the recording question, then in
    _plan(learner["user"]["id"])
    assert client.post(f"/api/live-classes/{cid}/reminder", headers=h).json()["reminded"] is True
    item = next(x for x in client.get("/api/live-classes", headers=h).json()["live_classes"] if x["id"] == cid)
    assert item["locked"] == "" and item["reminded"] is True
    need = client.post(f"/api/live/{cid}/join", headers=h)
    assert need.status_code == 428 and need.json()["consent"] is True
    assert client.post("/api/recording/consent", headers=h).json()["agreed"] is True
    j = client.post(f"/api/live/{cid}/join", headers=h).json()
    assert j["success"] and j["info"]["state"] == "scheduled" and j["info"]["teacher"] == "Amina Otieno"

    # the teacher goes live; the learner hears about it and asks for the picture
    assert client.post("/api/recording/consent", headers=th).json()["agreed"]
    assert client.post(f"/api/live/{cid}/start", headers=th).json()["info"]["state"] == "live"
    s = client.get(f"/api/live/{cid}/state", headers=h).json()
    assert s["info"]["state"] == "live" and s["teacher_online"] and s["my_hand"] is False
    tid = t["user"]["id"]
    assert client.post(f"/api/live/{cid}/signal", json={"to": tid, "kind": "ready", "payload": None}, headers=h).json()["success"]
    ts = client.get(f"/api/live/{cid}/state", headers=th).json()
    assert ts["signals"] == [{"from": learner["user"]["id"], "kind": "ready", "payload": None}] and ts["viewers_count"] == 1
    offer = {"type": "offer", "sdp": "v=0..."}
    assert client.post(f"/api/live/{cid}/signal", json={"to": learner["user"]["id"], "kind": "offer", "payload": offer}, headers=th).json()["success"]
    s = client.get(f"/api/live/{cid}/state", headers=h).json()
    assert s["signals"] == [{"from": tid, "kind": "offer", "payload": offer}]
    # a learner can't send connection messages to another learner
    assert client.post(f"/api/live/{cid}/signal", json={"to": 9999, "kind": "offer", "payload": {}}, headers=h).status_code == 400

    # chat and hands
    assert client.post(f"/api/live/{cid}/chat", json={"text": "Good morning!"}, headers=h).json()["success"]
    assert client.post(f"/api/live/{cid}/chat", json={"text": "again"}, headers=h).status_code == 429
    s = client.get(f"/api/live/{cid}/state?chat=0", headers=h).json()
    assert [c["text"] for c in s["chat"]] == ["Good morning!"]
    assert client.post(f"/api/live/{cid}/hand", json={"up": True}, headers=h).json()["success"]
    assert client.get(f"/api/live/{cid}/state", headers=h).json()["my_hand"] is True
    assert client.get(f"/api/live/{cid}/state", headers=th).json()["viewers"][0]["hand"] is True
    assert client.post(f"/api/live/{cid}/settings", json={"chat_locked": True}, headers=th).json()["success"]
    locked = client.post(f"/api/live/{cid}/chat", json={"text": "hello?"}, headers=h)
    assert locked.status_code == 403 and "paused" in locked.json()["message"]

    # not rateable until it is over; then rated once (and changed)
    assert client.post(f"/api/live/{cid}/rate", json={"stars": 5}, headers=h).status_code == 409
    end = client.post(f"/api/live/{cid}/end", headers=th).json()
    assert end["success"] and end["summary"]["learners"] == 1 and end["summary"]["messages"] == 1
    assert client.post(f"/api/live/{cid}/rate", json={"stars": 4, "comment": "Clear"}, headers=h).json()["success"]
    s = client.get(f"/api/live/{cid}/state", headers=h).json()
    assert s["info"]["state"] == "ended" and s["my_rating"] == {"stars": 4, "comment": "Clear"} and s["can_rate"]
    assert client.post(f"/api/live/{cid}/leave", headers=h).json()["success"]
    assert client.delete(f"/api/live-classes/{cid}/reminder", headers=h).json()["reminded"] is False


def test_teacher_records_a_live_class(client, register, tmp_path, monkeypatch):
    """The teacher app's studio sends the recording in pieces while the class is live."""
    from app.legacy import oldapp
    monkeypatch.setattr(oldapp, "RECORDINGS_DIR", str(tmp_path))
    t = register(email="rec-teacher@example.com", role="teacher").json()
    th = auth_header(t)
    start = (datetime.now(timezone.utc) + timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    cid = client.post("/api/live-classes", json={"title": "Halves", "subject": "math", "grade": "Grade 6", "description": "",
                                                 "topics": [], "duration": 30, "start": start}, headers=th).json()["live_class"]["id"]
    url = f"/api/live/{cid}/recording"
    webm = {**th, "Content-Type": "video/webm"}
    assert client.post(url + "?seq=0", content=b"x" * 10, headers=webm).status_code == 409          # not live yet

    assert client.post(f"/api/live/{cid}/start", headers=th).status_code == 428                    # the teacher agrees first
    client.post("/api/recording/consent", headers=th)
    assert client.post(f"/api/live/{cid}/start", headers=th).json()["success"]

    assert client.post(url + "?seq=0", content=b"x", headers={**th, "Content-Type": "text/plain"}).status_code == 415
    first = client.post(url + "?seq=0", content=b"a" * 100, headers=webm).json()
    rid = first["rid"]
    assert client.post(url + f"?seq=1&rid={rid}", content=b"b" * 50, headers=webm).json()["success"]
    client.post(url + f"?seq=1&rid={rid}", content=b"b" * 50, headers=webm)                         # a resent piece is ignored
    assert client.post(url + f"?seq=2&rid={rid}&final=1", content=b"c" * 25, headers=webm).json()["success"]

    with engine.begin() as c:
        row = c.execute(text("SELECT bytes, chunks, status, file_name FROM session_recordings WHERE id = :i"), {"i": rid}).one()
    assert (row.bytes, row.chunks, row.status) == (175, 3, "done")
    assert (tmp_path / row.file_name).stat().st_size == 175

    learner = register(email="rec-learner@example.com").json()                                     # only the teacher may send it
    assert client.post(url + "?seq=0", content=b"x", headers={**auth_header(learner), "Content-Type": "video/webm"}).status_code in (403, 404)

"""Messages: the old endpoints, run as the old code on PostgreSQL (conversations, threads, search, block, mute,
report, files)."""
from tests.conftest import auth_header


def friends(client, register):
    a = register(email="amina@example.com").json()
    b = register(email="brian@example.com", firstname="Brian").json()
    ha, hb = auth_header(a), auth_header(b)
    client.post(f"/api/users/{b['user']['id']}/friend", headers=ha)
    req = next(n for n in client.get("/api/notifications", headers=hb).json() if n.get("action") == "friend_request")
    assert client.post(f"/api/friend-requests/{req['ref_id']}/respond", json={"action": "accept"}, headers=hb).json()["success"]
    return a, b, ha, hb


def test_send_thread_conversations_and_read(client, register):
    a, b, ha, hb = friends(client, register)
    bid, aid = b["user"]["id"], a["user"]["id"]
    r = client.post("/messages/send", json={"receiver_id": bid, "text": "Habari Brian"}, headers=ha).json()
    assert r["success"] and r["message"]["text"] == "Habari Brian" and r["message"]["timestamp"].endswith("Z")
    client.post("/messages/send", json={"receiver_id": aid, "text": "Poa!"}, headers=hb)
    conv = client.get("/messages/conversations", headers=ha).json()
    row = next(c for c in conv if c["id"] == bid)
    assert row["name"] == "Brian Otieno" and row["lastMessage"] == "Poa!" and row["unread"] == 1
    thread = client.get(f"/messages/conversation/{bid}", headers=ha).json()
    assert [m["text"] for m in thread] == ["Habari Brian", "Poa!"]
    # opening the thread marks Brian's message read
    assert next(c for c in client.get("/messages/conversations", headers=ha).json() if c["id"] == bid)["unread"] == 0
    newer = client.get(f"/messages/conversation/{bid}?after={thread[0]['id']}", headers=ha).json()
    assert [m["text"] for m in newer] == ["Poa!"]
    # Brian got a bell notification
    assert any(n["title"].startswith("New message from Amina") for n in client.get("/api/notifications", headers=hb).json())


def test_search_user_info_block_mute_report(client, register):
    a, b, ha, hb = friends(client, register)
    bid = b["user"]["id"]
    found = client.get("/messages/search_users?q=Bri", headers=ha).json()
    assert [u["name"] for u in found] == ["Brian Otieno"]
    assert client.get("/messages/search_users?q=B", headers=ha).json() == []
    info = client.get(f"/messages/user/{bid}", headers=ha).json()
    assert info["success"] and info["can_message"] and not info["blocked"] and not info["muted"]
    assert client.post(f"/messages/mute/{bid}", headers=ha).json()["success"]
    assert client.get(f"/messages/user/{bid}", headers=ha).json()["muted"]
    assert client.post(f"/messages/block/{bid}", headers=ha).json()["success"]
    assert client.get(f"/messages/user/{bid}", headers=ha).json()["blocked"]
    r = client.post("/messages/send", json={"receiver_id": a["user"]["id"], "text": "hi"}, headers=hb)
    assert r.status_code == 403
    assert client.delete(f"/messages/block/{bid}", headers=ha).json()["success"]
    rep = client.post(f"/messages/report/{bid}", json={"reason": "spam", "details": "test"}, headers=ha)
    assert rep.status_code in (200, 201) and rep.json()["success"], rep.text


def test_files_only_for_the_two_people(client, register):
    a, b, ha, hb = friends(client, register)
    bid = b["user"]["id"]
    r = client.post("/messages/send-file", data={"receiver_id": str(bid)}, files={"file": ("notes.txt", b"Fractions: 1/2 + 1/4 = 3/4", "text/plain")}, headers=ha)
    assert r.status_code == 200 and r.json()["success"], r.text
    msg = r.json()["message"]
    assert msg["kind"] == "file" and msg["file"]["name"] == "notes.txt"
    got = client.get(msg["file"]["url"], headers=hb)
    assert got.status_code == 200 and got.content == b"Fractions: 1/2 + 1/4 = 3/4"
    c = register(email="carol@example.com", firstname="Carol").json()
    assert client.get(msg["file"]["url"], headers=auth_header(c)).status_code in (403, 404)
    files = client.get(f"/messages/files?with={a['user']['id']}", headers=hb).json()["files"]
    assert files[0]["name"] == "notes.txt" and files[0]["id"] == msg["id"]
    thread = client.get(f"/messages/conversation/{a['user']['id']}", headers=hb).json()
    assert thread[-1]["file"]["name"] == "notes.txt"


def test_messages_page_chosen_by_the_old_route(client, register):
    h = auth_header(register().json())
    r = client.get("/messages", headers=h)
    assert r.headers.get("x-eschool-template") == "Learner/messages.html"


def test_files_script_is_served():
    from fastapi.testclient import TestClient

    from app.main import app
    r = TestClient(app).get("/eschool-files.js")
    assert r.status_code == 200 and "paperclip" in r.text and r.headers["content-type"].startswith("application/javascript")

"""What the app needs for the old learner shell: Switch account without a browser cookie jar (the eschool_accounts
cookie goes back and forth in X-Eschool-Cookie), notes, and the reward check."""
from tests.conftest import STRONG, auth_header

XR = {"X-Requested-With": "XMLHttpRequest"}


def _learner(register, email, first):
    t = register(email=email, firstname=first).json()
    return {**auth_header(t), **XR}, t["user"]["id"]


def test_switch_account_through_the_header(client, register):
    a, aid = _learner(register, "a@example.com", "Amina")
    _, bid = _learner(register, "b@example.com", "Brian")
    assert [x["id"] for x in client.get("/api/accounts", headers=a).json()["accounts"]] == [aid]
    r = client.post("/api/accounts/add", headers=a, json={"email": "b@example.com", "password": "wrong-Pass-1"})
    assert r.status_code == 401 and r.json()["message"] == "Invalid email or password"
    r = client.post("/api/accounts/add", headers=a, json={"email": "b@example.com", "password": STRONG})
    assert r.json()["success"]
    kept = r.headers["x-eschool-cookie"]
    assert kept.startswith("eschool_accounts=")
    client.cookies.clear()          # like the app: no cookie jar, only the header
    # without the cookie the list is just you (a new request knows nothing); with it, both accounts
    assert len(client.get("/api/accounts", headers=a).json()["accounts"]) == 1
    both = client.get("/api/accounts", headers={**a, "X-Eschool-Cookie": kept}).json()["accounts"]
    assert sorted(x["id"] for x in both) == sorted([aid, bid])
    # an unrelated or forged value is ignored
    assert len(client.get("/api/accounts", headers={**a, "X-Eschool-Cookie": "eschool_accounts=forged; other=x"}).json()["accounts"]) == 1
    sw = client.post(f"/api/accounts/switch/{bid}", headers={**a, "X-Eschool-Cookie": kept})
    assert sw.json()["success"] and "x-eschool-tokens" in sw.headers
    import json
    tokens = json.loads(sw.headers["x-eschool-tokens"])
    me = client.get("/api/v1/auth/me", headers=auth_header(tokens)).json()
    assert me["id"] == bid
    # not added on this device: refused
    client.cookies.clear()
    assert client.post(f"/api/accounts/switch/{bid}", headers=a).status_code == 403


def test_notes_and_rewards(client, register):
    a, _ = _learner(register, "a@example.com", "Amina")
    n = client.post("/api/notes", headers=a, json={"body": "Revise indices<br>a^m x a^n", "context_key": "page:/dashboard",
                                                   "context_label": "Dashboard", "context_url": "/dashboard"}).json()["note"]
    assert n["title"] == "Revise indices" and n["context_label"] == "Dashboard"
    assert client.patch(f"/api/notes/{n['id']}", headers=a, json={"pinned": True}).json()["note"]["pinned"]
    assert client.delete(f"/api/notes/{n['id']}", headers=a).json()["success"]
    first = client.get("/api/rewards/check", headers=a).json()
    assert first["ep"] == [] and first["ep_cursor"] is not None        # the first check only notes where things are
    assert client.post("/api/ep/activity", headers=a, json={"activity": "lucky"}).json()["success"]
    later = client.get(f"/api/rewards/check?ep_after={first['ep_cursor']}&ach_after={first['ach_cursor']}", headers=a).json()
    assert [x["ep"] for x in later["ep"]] == [2]

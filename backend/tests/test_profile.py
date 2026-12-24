"""Profiles (the old /profile and /profile/<id>): which page each viewer gets (the website's HTML, or the values for
the app), a friend request made and accepted, a private profile, a parent, a teacher, and the data addresses the
profile tabs read."""
from tests.conftest import auth_header

CTX = {"X-Eschool-Context": "1", "X-Requested-With": "XMLHttpRequest"}


def _person(client, register, email, first, role="student"):
    t = register(email=email, firstname=first, role=role).json()
    return {**auth_header(t), "X-Requested-With": "XMLHttpRequest"}, t["user"]["id"]


def test_own_profile_by_role(client, register):
    kid, _ = _person(client, register, "kid@example.com", "Amina")
    mum, _ = _person(client, register, "mum@example.com", "Grace", "parent")
    teacher, _ = _person(client, register, "t@example.com", "Peter", "teacher")
    r = client.get("/profile", headers={"Authorization": kid["Authorization"]})
    assert r.status_code == 200 and r.headers["x-eschool-template"] == "Learner/profile.html"
    assert "Amina Otieno" in r.text and "Edit Profile" in r.text           # drawn here, in the learner layout
    r = client.get("/profile", headers={"Authorization": teacher["Authorization"]})
    assert r.status_code == 200 and r.headers["x-eschool-template"] == "Teacher/teacher-profile.html"
    r = client.get("/profile", headers={"Authorization": mum["Authorization"]}, follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"].endswith("/parent-settings")
    assert client.get("/profile", follow_redirects=False).status_code == 302   # signed out: to sign in


def test_friends_from_profiles(client, register):
    a, aid = _person(client, register, "a@example.com", "Amina")
    b, bid = _person(client, register, "b@example.com", "Brian")
    page = client.get(f"/profile/{bid}", headers={**a, **CTX}).json()
    assert page["template"] == "Learner/profile.html"
    assert page["context"]["rel_state"] == "none" and not page["context"]["is_own_profile"]
    sent = client.post(f"/api/users/{bid}/follow", headers=a).json()
    assert sent["relationship"]["state"] == "sent"
    mine = client.get("/profile", headers={**b, **CTX}).json()["context"]
    assert mine["friend_requests_count"] == 1
    req = client.get(f"/api/friends?user_id={bid}", headers=b).json()["incoming"][0]
    assert client.post(f"/api/friend-requests/{req['request_id']}/respond", json={"action": "accept"}, headers=b).json()["success"]
    page = client.get(f"/profile/{bid}", headers={**a, **CTX}).json()["context"]
    assert page["rel_state"] == "friends" and page["friends_count"] == 1
    # your own id goes to your own profile
    assert client.get(f"/profile/{aid}", headers=a, follow_redirects=False).headers["location"].endswith("/profile")


def test_private_preview_parent_and_teacher(client, register):
    a, _ = _person(client, register, "a@example.com", "Amina")
    c, cid = _person(client, register, "c@example.com", "Cara")
    _, mid = _person(client, register, "m@example.com", "Grace", "parent")
    _, tid = _person(client, register, "t@example.com", "Peter", "teacher")
    assert client.post("/api/privacy", headers=c, json={"profile_visibility": "friends"}).status_code == 200
    r = client.get(f"/profile/{cid}", headers={**a, **CTX})
    assert r.json()["template"] == "Profile/preview" and r.json()["context"]["vis"] == "friends"
    assert "only shares their full profile with friends" in client.get(f"/profile/{cid}", headers=a).text
    assert client.post("/api/privacy", headers=c, json={"profile_visibility": "private"}).status_code == 200
    r = client.get(f"/profile/{cid}", headers={**a, **CTX})
    assert r.status_code == 403 and r.json() == {"template": "Profile/private", "context": {"first": "Cara", "mode": "only_me", "name": "Cara Otieno", "vis": "private"}}
    assert "profile is private" in client.get(f"/profile/{cid}", headers=a).text
    r = client.get(f"/profile/{mid}", headers={**a, **CTX})
    assert r.json() == {"template": "Profile/parent", "context": {"name": "Grace Otieno"}}
    r = client.get(f"/profile/{tid}", headers={**a, **CTX}).json()
    assert r["template"] == "Learner/profile.html" and r["context"]["rel_state"] == "teacher"
    # what the teacher's tabs read
    assert client.get(f"/api/resources/user/{tid}", headers=a).json() == {"resources": [], "success": True, "total": 0}
    assert client.get(f"/api/users/{tid}/live-classes", headers=a).json() == {"classes": [], "success": True}
    assert client.get(f"/api/users/{tid}/ratings", headers=a).json()["can_review"] is False
    # teachers are hired, not followed (the old app's answer)
    r = client.post(f"/api/users/{tid}/follow", headers=a)
    assert r.status_code == 400 and "Teachers can't be followed" in r.json()["message"]


def test_profile_data_addresses(client, register):
    a, aid = _person(client, register, "a@example.com", "Amina")
    assert client.get(f"/api/career/profile/{aid}", headers=a).json() == {"career": None, "own": True, "success": True}
    assert client.get(f"/api/users/{aid}/learner-profile", headers=a).json()["success"]
    assert client.get("/api/users/suggestions", headers=a).json()["success"]
    assert client.get("/api/teachers/follow-stats", headers=a).json()["success"]
    assert client.post("/api/profile/details", headers=a, json={"bio": "I love maths"}).json()["success"]
    assert client.get("/profile", headers={**a, **CTX}).json()["context"]["bio"] == "I love maths"

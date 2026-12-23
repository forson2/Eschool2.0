"""Settings: the old endpoints on PostgreSQL, and how they work with the new sign-ins (a new password signs out
other devices but keeps this one, with fresh tokens; signing out a device ends its sign-in)."""
import json

from tests.conftest import STRONG, auth_header

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\rIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7\x35\x81\x84\x00\x00\x00\x00IEND\xaeB`\x82")


def login(client, email, password=STRONG):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password, "client": "mobile", "remember": True}).json()


def test_profile_details_settings_notifications_privacy(client, register):
    h = auth_header(register(country="KE").json())
    r = client.post("/api/profile/details", json={"grade_level": "Grade 9", "school": "Moi Girls", "bio": "I love maths"}, headers=h)
    assert r.json()["success"], r.text
    d = client.get("/api/profile/details", headers=h).json()
    assert d["details"]["grade_level"] == "Grade 9" and d["details"]["school"] == "Moi Girls"
    s = client.get("/api/settings", headers=h).json()
    assert s["success"] and s["account"]["sessionTimeoutMinutes"] == 30
    assert client.post("/api/settings", json={"account": {"autoSignOutMinutes": 60}}, headers=h).json()["success"]
    assert client.get("/api/settings", headers=h).json()["account"]["autoSignOutMinutes"] == 60
    n = client.get("/api/notification-prefs", headers=h).json()
    assert n["success"]
    p = client.get("/api/privacy", headers=h).json()
    assert p["success"], p
    key = next(k for k, v in p["privacy"].items() if isinstance(v, bool))
    assert client.post("/api/privacy", json={key: not p["privacy"][key]}, headers=h).json()["success"]
    assert client.get("/api/privacy", headers=h).json()["privacy"][key] is (not p["privacy"][key])


def test_new_password_signs_out_other_devices_not_this_one(client, register):
    first = register(email="pw@example.com").json()
    other = login(client, "pw@example.com")
    h, ho = auth_header(first), {"Authorization": f"Bearer {other['access_token']}"}
    bad = client.post("/api/account/change-password", json={"currentPassword": "wrong-one", "newPassword": "N3w!Passphrase"}, headers=h)
    assert bad.status_code == 400 and "not correct" in bad.json()["message"]
    r = client.post("/api/account/change-password", json={"currentPassword": STRONG, "newPassword": "N3w!Passphrase"}, headers=h)
    assert r.json()["success"], r.text
    fresh = json.loads(r.headers["X-Eschool-Tokens"])
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {fresh['access_token']}"}).status_code == 200
    # the other device is signed out (its token and its refresh)
    assert client.get("/api/v1/auth/me", headers=ho).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": other["refresh_token"]}).status_code == 401
    # this device can still renew
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]}).status_code == 200
    assert login(client, "pw@example.com", "N3w!Passphrase").get("access_token")


def test_devices_list_and_sign_out_one(client, register):
    first = register(email="dev@example.com").json()
    other = login(client, "dev@example.com")
    h = auth_header(first)
    sec = client.get("/api/account/security", headers=h).json()
    assert sec["success"] and len(sec["devices"]) >= 2
    mine = next(d for d in sec["devices"] if d.get("this"))
    them = next(d for d in sec["devices"] if not d.get("this"))
    assert client.post(f"/api/account/devices/{them['id']}/signout", headers=h).json()["success"]
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {other['access_token']}"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers=h).status_code == 200 and mine["id"] != them["id"]


def test_photos_cant_be_changed_but_old_ones_are_served(client, register):
    """The old site's rule: profile pictures can't be changed (learners use a badge). Photos from before, copied over
    from the old site, are served at their old address."""
    import os

    from app.legacy.flaskshim import UPLOAD_FOLDER
    for role in ("student", "teacher"):
        h = auth_header(register(email=f"{role}@example.com", role=role).json())
        assert client.post("/api/settings/upload-photo", files={"photo": ("me.png", PNG, "image/png")}, headers=h).status_code == 403
    folder = os.path.join(UPLOAD_FOLDER, "avatars", "424242")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "old.png"), "wb") as fh:
        fh.write(PNG)
    got = client.get("/static/uploads/avatars/424242/old.png")
    assert got.status_code == 200 and got.content == PNG
    assert client.get("/static/uploads/../../main.py").status_code == 404


def test_deactivate_then_sign_in_again(client, register):
    t = register(email="off@example.com").json()
    h = auth_header(t)
    r = client.post("/api/account/deactivate", json={"password": STRONG}, headers=h)
    assert r.json()["success"], r.text
    assert client.get("/api/v1/auth/me", headers=h).status_code == 401
    assert login(client, "off@example.com").get("access_token")    # signing in again turns it back on


def test_settings_page_and_parent_access(client, register):
    h = auth_header(register().json())
    assert client.get("/settings", headers=h).headers.get("x-eschool-template") == "Learner/settings.html"
    assert client.get("/api/student/parent-requests", headers=h).json() == {"linked": [], "requests": []}


def test_link_code_profile_changes_and_app_can_read_new_tokens(client, register):
    h = auth_header(register(country="KE").json())
    c = client.post("/api/student/link-code", headers=h).json()
    assert c["success"] and len(c["code"]) == 11 and c["code"].count("-") == 2
    # a name and country changed in Settings show up in the signed-in user
    r = client.post("/api/profile/details", json={"firstname": "Wanjiru", "country": "TZ"}, headers=h).json()
    assert r["success"], r
    me = client.get("/api/v1/auth/me", headers=h).json()
    assert me["firstname"] == "Wanjiru" and me["country"] == "TZ"
    bad = client.post("/api/profile/details", json={"bio": "call me 0712345678"}, headers=h)
    assert bad.status_code == 400 and "bio" in bad.json()["errors"]
    # the app on the web may read the token hand-back header
    from app.core.config import get_settings
    origin = get_settings().cors_origin_list[0]
    got = client.get("/api/settings", headers={**h, "Origin": origin})
    assert "x-eschool-tokens" in got.headers.get("access-control-expose-headers", "").lower()


def test_parent_links_with_code_and_learner_controls_sharing(client, register):
    kid = auth_header(register(email="kid@example.com", country="KE").json())
    mum = auth_header(register(email="mum@example.com", role="parent", firstname="Grace").json())
    code = client.post("/api/student/link-code", headers=kid).json()["code"]
    r = client.post("/api/parent/link", json={"email": "kid@example.com", "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=mum)
    assert r.json().get("success"), r.text
    p = client.get("/api/privacy", headers=kid).json()
    assert len(p["parents"]) == 1
    link = p["parents"][0]
    msgs = next(x for x in link["permissions"] if x["key"] == "messages")
    assert msgs["allowed"] is False            # reading messages starts off
    # the parent asks to read messages; the learner sees it waiting and says yes
    ask = client.patch(f"/api/parent/links/{link['link_id']}/permissions", json={"permissions": {"messages": True}}, headers=mum)
    assert ask.status_code == 200, ask.text
    link = client.get("/api/privacy", headers=kid).json()["parents"][0]
    assert [x["key"] for x in link["pending"]] == ["messages"]
    ok = client.post(f"/api/student/parent-access/{link['link_id']}", json={"action": "approve"}, headers=kid).json()
    assert ok["success"] and ok["permissions"]["messages"] is True and ok["pending"] == []
    # the learner switches one off themselves, then removes the link
    off = client.post(f"/api/student/parent-access/{link['link_id']}", json={"action": "set", "key": "grades", "on": False}, headers=kid).json()
    assert off["permissions"]["grades"] is False
    assert client.delete(f"/api/student/parent-links/{link['link_id']}", headers=kid).json()["success"]
    assert client.get("/api/privacy", headers=kid).json()["parents"] == []

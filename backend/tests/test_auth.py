from datetime import timedelta

from werkzeug.security import generate_password_hash

from app.core.security import utcnow
from app.models import AccountDevice, AccountSecurity, AccountState, User
from tests.conftest import STRONG, auth_header

API = "/api/v1"


def test_health(client):
    assert client.get(f"{API}/health").json() == {"status": "ok"}


def test_countries_list_has_other_last(client):
    rows = client.get(f"{API}/meta/countries").json()
    assert rows[-1]["code"] == "OT"
    assert {"code": "KE", "name": "Kenya"} in rows


# ---------- register ----------


def test_register_learner_goes_to_welcome(register):
    r = register(country="Kenya")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["next"] == "welcome"
    assert body["user"]["role"] == "student"
    assert body["user"]["country"] == "KE"
    assert body["access_token"] and body["refresh_token"]
    assert "password" not in body["user"]


def test_register_teacher_goes_home(register):
    assert register(role="teacher").json()["next"] == "home"


def test_cannot_register_as_admin(register):
    assert register(role="admin").status_code == 422


def test_register_stores_hash_not_password(register, db):
    register()
    u = db.query(User).one()
    assert u.password.startswith(("scrypt:", "pbkdf2:"))
    assert STRONG not in u.password
    assert db.get(AccountSecurity, u.id).pw_score is not None      # the old note_password() ran
    assert u.joined_at                                              # the old _mark_joined() ran


def test_duplicate_email_ignores_case(register):
    register(email="amina@example.com")
    r = register(email="AMINA@Example.com")
    assert r.status_code == 409
    assert "already exists" in r.json()["detail"]


def test_weak_password_rejected_with_old_message(register):
    r = register(password="password1")
    assert r.status_code == 422
    assert r.json()["detail"] == "Your password needs an uppercase letter and a special character (like ! or #)."


def test_passwords_must_match(register):
    r = register(confirm_password="Different!1")
    assert r.status_code == 422
    assert "don't match" in r.json()["detail"]


# ---------- login ----------


def test_login_and_me(client, register):
    register()
    r = client.post(f"{API}/auth/login", json={"email": "Amina@example.com", "password": STRONG})
    assert r.status_code == 200, r.text
    me = client.get(f"{API}/auth/me", headers=auth_header(r.json()))
    assert me.json()["email"] == "amina@example.com"


def test_old_flask_password_hash_still_works(client, db):
    """Users moved over from users.db keep their passwords."""
    for i, method in enumerate(("scrypt", "pbkdf2:sha256")):
        db.add(User(firstname="Old", lastname="User", email=f"old{i}@example.com", role="teacher",
                    password=generate_password_hash("OldPass#2024", method=method)))
    db.commit()
    for i in range(2):
        r = client.post(f"{API}/auth/login", json={"email": f"old{i}@example.com", "password": "OldPass#2024"})
        assert r.status_code == 200, r.text


def test_plain_text_password_never_accepted(client, db):
    db.add(User(firstname="P", lastname="T", email="plain@example.com", password="OldPass#2024"))
    db.commit()
    r = client.post(f"{API}/auth/login", json={"email": "plain@example.com", "password": "OldPass#2024"})
    assert r.status_code == 401


def test_wrong_password_and_unknown_email_look_the_same(client, register):
    register()
    a = client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": "Nope!1234"})
    b = client.post(f"{API}/auth/login", json={"email": "nobody@example.com", "password": "Nope!1234"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json() == {"detail": "Invalid email or password."}


def test_too_many_wrong_passwords_locks_for_a_while(client, register):
    register()
    for _ in range(5):
        client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": "Wrong!123"})
    r = client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG})
    assert r.status_code == 429
    assert "wait 15 minutes" in r.json()["detail"]


def test_success_clears_wrong_password_count(client, register):
    register()
    for _ in range(4):
        client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": "Wrong!123"})
    assert client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG}).status_code == 200
    for _ in range(4):
        client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": "Wrong!123"})
    assert client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG}).status_code == 200


def test_suspended_account_cannot_sign_in(client, register, db):
    register()
    u = db.query(User).one()
    st = db.get(AccountState, u.id) or AccountState(user_id=u.id)
    st.suspended, st.suspended_reason = 1, "Spam"
    st.suspended_until = (utcnow() + timedelta(days=3)).strftime("%Y-%m-%dT%H:%M:%SZ")
    db.merge(st); db.commit()
    r = client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG})
    assert r.status_code == 403
    assert "suspended" in r.json()["detail"] and "Spam" in r.json()["detail"]


def test_suspension_that_ended_allows_sign_in(client, register, db):
    register()
    u = db.query(User).one()
    st = db.get(AccountState, u.id) or AccountState(user_id=u.id)
    st.suspended = 1
    st.suspended_until = (utcnow() - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    db.merge(st); db.commit()
    assert client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG}).status_code == 200


def test_signing_in_reactivates_deactivated_account(client, register, db):
    register()
    u = db.query(User).one()
    st = db.get(AccountState, u.id) or AccountState(user_id=u.id)
    st.deactivated = 1
    db.merge(st); db.commit()
    assert client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG}).status_code == 200
    db.expire_all()
    assert db.get(AccountState, u.id).deactivated == 0


# ---------- tokens ----------


def test_refresh_gives_a_new_access_token(client, register):
    tokens = register().json()
    r = client.post(f"{API}/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200
    new = r.json()
    assert new["refresh_token"] == tokens["refresh_token"]       # the device's token, like the old session
    assert client.get(f"{API}/auth/me", headers=auth_header(new)).status_code == 200
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": "x" * 30}).status_code == 401


def test_logout_ends_only_that_device(client, register):
    phone = register(client="mobile").json()
    laptop = client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG}).json()
    client.post(f"{API}/auth/logout", json={"refresh_token": phone["refresh_token"]})
    assert client.get(f"{API}/auth/me", headers=auth_header(phone)).status_code == 401
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": phone["refresh_token"]}).status_code == 401
    assert client.get(f"{API}/auth/me", headers=auth_header(laptop)).status_code == 200


def test_logout_all_ends_every_device(client, register):
    a = register().json()
    b = client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG}).json()
    assert client.post(f"{API}/auth/logout-all", headers=auth_header(a)).status_code == 200
    for t in (a, b):
        assert client.get(f"{API}/auth/me", headers=auth_header(t)).status_code == 401
        assert client.post(f"{API}/auth/refresh", json={"refresh_token": t["refresh_token"]}).status_code == 401


def test_me_requires_token(client):
    assert client.get(f"{API}/auth/me").status_code == 401
    assert client.get(f"{API}/auth/me", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_refresh_token_is_not_an_access_token(client, register):
    tokens = register().json()
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {tokens['refresh_token']}"}).status_code == 401


def test_device_rows_like_the_old_app(client, db):
    client.post(f"{API}/auth/register", json={"firstname": "A", "lastname": "B", "email": "a@example.com", "password": STRONG,
                "role": "student", "client": "mobile"}, headers={"User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel) Mobile Chrome/120"})
    dev = db.query(AccountDevice).one()
    assert (dev.label, dev.kind, dev.method, dev.remember) == ("Chrome on Android", "phone", "signup", 1)


# ---------- dashboard ----------


def test_each_role_gets_its_own_sections(client, register):
    for i, role in enumerate(("student", "parent", "teacher")):
        tokens = register(email=f"u{i}@example.com", role=role).json()
        d = client.get(f"{API}/dashboard", headers=auth_header(tokens)).json()
        assert d["role"] == role
        assert d["greeting"].endswith("Amina")
        assert len(d["sections"]) > 5


def test_ip_lock_uses_forwarded_ip_only_from_trusted_server(client, register, monkeypatch):
    """The TestClient connects as 'testclient'. Untrusted: X-Forwarded-For is ignored,
    so faking a new IP doesn't get around the lock."""
    from app.core.config import get_settings
    register()
    monkeypatch.setattr(get_settings(), "login_max_fails_per_ip", 3)
    monkeypatch.setattr(get_settings(), "login_max_fails_per_email", 100)
    for i in range(3):
        client.post(f"{API}/auth/login", json={"email": f"x{i}@example.com", "password": "Wrong!123"},
                    headers={"X-Forwarded-For": f"10.0.0.{i}"})
    r = client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG},
                    headers={"X-Forwarded-For": "10.0.0.99"})
    assert r.status_code == 429
    # now trust the caller: each forwarded IP counts separately
    monkeypatch.setattr(get_settings(), "trusted_proxies", "testclient")
    r = client.post(f"{API}/auth/login", json={"email": "amina@example.com", "password": STRONG},
                    headers={"X-Forwarded-For": "10.0.0.99"})
    assert r.status_code == 200


def test_trusted_proxy_ranges():
    from app.core.config import Settings
    s = Settings(jwt_secret="x" * 40, trusted_proxies="127.0.0.1, 172.16.0.0/12, web")
    assert s.is_trusted_proxy("127.0.0.1") and s.is_trusted_proxy("172.18.0.5") and s.is_trusted_proxy("web")
    assert not s.is_trusted_proxy("8.8.8.8") and not s.is_trusted_proxy(None) and not s.is_trusted_proxy("testclient")


# ---------- home, welcome, badges, profile (ported from the old app) ----------


def test_home_stats_counts_people_and_courses(client, register):
    register(email="a@example.com"); register(email="b@example.com", role="teacher"); register(email="c@example.com", role="parent")
    s = client.get("/api/home-stats").json()
    assert (s["students"], s["teachers"], s["parents"], s["courses"]) == (1, 1, 1, 59)
    assert s["subjects"]["Mathematics"]["courses"] == 1 and s["subjects"]["English"]["courses"] == 1
    assert set(s["subjects"]) == {"Mathematics", "Science", "History", "English", "Physics", "Business", "Biology", "Computer Studies"}


def test_welcome_and_saving_grade_and_career(client, register):
    t = register(country="KE").json()
    w = client.get(f"{API}/welcome", headers=auth_header(t)).json()
    assert w["courses_ready"] is True and w["country_name"] == "Kenya" and "Grade 10" in w["grades"]
    assert w["badge_url"] == "/badge-dp/1.svg?v=starter&d=16" and len(w["careers"]) == 20
    r = client.post("/api/profile/details", json={"grade_level": "Grade 10"}, headers=auth_header(t))
    assert r.json()["success"] and r.json()["details"]["grade_level"] == "Grade 10"
    r = client.post("/api/profile/details", json={"dream_career": "Nurse", "career_area": "science_health"}, headers=auth_header(t))
    assert r.json()["details"]["dream_career"] == "Nurse"
    # changing to another career within a week is blocked, with the old message
    r = client.post("/api/profile/details", json={"dream_career": "Pilot", "career_area": "tech_engineering"}, headers=auth_header(t))
    assert r.status_code == 200  # the first switch from a first choice starts the week
    r = client.post("/api/profile/details", json={"dream_career": "Doctor", "career_area": "science_health"}, headers=auth_header(t))
    assert r.status_code == 400 and r.json()["code"] == "career_locked"
    assert r.json()["message"].startswith("You can change your dream career once a week.")
    r = client.post("/api/profile/details", json={"grade_level": "x" * 31, "career_area": "space"}, headers=auth_header(t))
    assert r.status_code == 400
    assert r.json()["errors"] == {"grade_level": "Too long (max 30 characters).", "career_area": "Pick an option from the list."}


def test_welcome_is_for_learners_only(client, register):
    t = register(role="teacher").json()
    assert client.get(f"{API}/welcome", headers=auth_header(t)).status_code == 403


def test_badge_pictures(client, register):
    from app.legacy.oldapp import _badge_svg
    t = register().json()
    anon = client.get("/badge-dp/1.svg")
    assert anon.headers["content-type"].startswith("image/svg+xml") and anon.text == _badge_svg("genesis", None)
    assert client.get("/badge-dp/1.svg", headers=auth_header(t)).text == _badge_svg("genesis", 1)
    assert client.get("/badge-art/genesis.svg?n=5").text == _badge_svg("genesis", 5)
    assert client.get("/badge-art/nope.svg").status_code == 404

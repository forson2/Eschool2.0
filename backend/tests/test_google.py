"""Sign in with Google (Google's side is faked: its token address answers with an id_token for the email we choose).
Not set up: the old message. Set up: a new email makes a learner account with a random password nobody knows (so the
email/password form can't open it) and signs in; the same email again signs into the same account; an unverified Google email and a
token for another app are refused; a suspended account is refused; and the app's way (start, Google, callback, a
one-time hand-off code in the app's own link) signs in once."""
import base64
import json
import time
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import text

from app.core.config import get_settings
from app.db import engine
from tests.conftest import STRONG

CLIENT = "test-client.apps.googleusercontent.com"


def _token(**claims):
    body = {"iss": "https://accounts.google.com", "aud": CLIENT, "exp": time.time() + 600, "email_verified": True, **claims}
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")  # noqa: E731
    return f"{enc({'alg': 'RS256'})}.{enc(body)}.sig"


@pytest.fixture
def google_on(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "google_client_id", CLIENT)
    monkeypatch.setattr(s, "google_client_secret", "secret")
    answers = {}

    class R:
        def __init__(self, code, data):
            self.status_code, self._d = code, data

        def json(self):
            return self._d

    def fake_post(url, data=None, timeout=None):
        assert url == "https://oauth2.googleapis.com/token" and data["client_secret"] == "secret"
        claims = answers.get(data["code"])
        return R(200, {"id_token": _token(**claims)}) if claims else R(400, {"error": "invalid_grant"})

    monkeypatch.setattr("app.services.google.requests.post", fake_post)
    return answers


def test_not_set_up(client, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "google_client_id", "")
    assert client.get("/api/v1/auth/google/config").json() == {"enabled": False}
    r = client.post("/api/v1/auth/google", json={"code": "x", "redirect_uri": "http://localhost:3000/login/google/callback"})
    assert r.status_code == 503 and "isn't available right now" in r.text


def test_new_and_returning_google_accounts(client, google_on):
    google_on["c1"] = {"email": "Wanjiru@Gmail.com", "given_name": "Wanjiru", "family_name": "Mwangi"}
    cb = "http://localhost:3000/login/google/callback"
    assert client.get("/api/v1/auth/google/config").json() == {"enabled": True, "client_id": CLIENT}
    first = client.post("/api/v1/auth/google", json={"code": "c1", "redirect_uri": cb}).json()
    assert first["user"]["role"] == "student" and first["user"]["firstname"] == "Wanjiru" and first["access_token"]
    uid = first["user"]["id"]
    with engine.begin() as c:
        assert c.execute(text("SELECT password FROM users WHERE id = :i"), {"i": uid}).scalar()    # random, unknown
    # the sign-in form can't open it
    assert client.post("/api/v1/auth/login", json={"email": "wanjiru@gmail.com", "password": STRONG}).status_code == 401
    # the same email again: the same account
    google_on["c2"] = {"email": "wanjiru@gmail.com"}
    again = client.post("/api/v1/auth/google", json={"code": "c2", "redirect_uri": cb}).json()
    assert again["user"]["id"] == uid
    # refused: a wrong code, an unverified email, a token made for another app
    assert client.post("/api/v1/auth/google", json={"code": "nope", "redirect_uri": cb}).status_code == 400
    google_on["c3"] = {"email": "x@gmail.com", "email_verified": False}
    r = client.post("/api/v1/auth/google", json={"code": "c3", "redirect_uri": cb})
    assert r.status_code == 400 and "verify your Google email" in r.text
    google_on["c4"] = {"email": "y@gmail.com", "aud": "someone-else"}
    assert client.post("/api/v1/auth/google", json={"code": "c4", "redirect_uri": cb}).status_code == 400


def test_existing_password_account_and_suspension(client, register, google_on):
    t = register(email="teacher@gmail.com", role="teacher").json()
    google_on["c"] = {"email": "teacher@gmail.com"}
    r = client.post("/api/v1/auth/google", json={"code": "c", "redirect_uri": "http://x/cb"}).json()
    assert r["user"]["id"] == t["user"]["id"] and r["user"]["role"] == "teacher"
    with engine.begin() as c:
        c.execute(text("INSERT INTO account_state (user_id, suspended, suspended_reason) VALUES (:i, 1, 'Spam') "
                       "ON CONFLICT (user_id) DO UPDATE SET suspended = 1, suspended_reason = 'Spam'"), {"i": t["user"]["id"]})
    google_on["d"] = {"email": "teacher@gmail.com"}
    r = client.post("/api/v1/auth/google", json={"code": "d", "redirect_uri": "http://x/cb"})
    assert r.status_code == 403 and "Spam" in r.text


def test_the_apps_way(client, google_on):
    back = "exp://192.168.1.5:8081/--/google"
    assert client.get("/api/v1/auth/google/start", params={"return_to": "https://evil.example/steal"}).status_code == 400
    r = client.get("/api/v1/auth/google/start", params={"return_to": back}, follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"].startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    q = parse_qs(urlparse(r.headers["location"]).query)
    assert q["redirect_uri"][0].endswith("/api/v1/auth/google/callback")
    google_on["app"] = {"email": "phone@gmail.com", "given_name": "Baraka"}
    r = client.get("/api/v1/auth/google/callback", params={"state": q["state"][0], "code": "app"}, follow_redirects=False)
    loc = r.headers["location"]
    assert r.status_code == 302 and loc.startswith(back + "?handoff=")
    code = parse_qs(urlparse(loc).query)["handoff"][0]
    out = client.post("/api/v1/auth/google/handoff", json={"code": code}).json()
    assert out["user"]["firstname"] == "Baraka" and out["refresh_token"]
    assert client.post("/api/v1/auth/google/handoff", json={"code": code}).status_code == 400      # once only
    # a tampered state, or Google saying no, goes back to the app with the old message
    assert client.get("/api/v1/auth/google/callback", params={"state": "x", "code": "app"}).status_code == 400
    r = client.get("/api/v1/auth/google/callback", params={"state": q["state"][0], "error": "access_denied"}, follow_redirects=False)
    assert "error=Google%20sign-in%20failed" in r.headers["location"]

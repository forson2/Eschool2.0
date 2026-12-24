"""Sign in with Google, as the old google_login()/google_callback() did: Google's one-time code is swapped for the
person's Google account (with this server's client secret, straight from Google over HTTPS), their email is matched
to an Eschool account, and a new learner account is made the first time (no password: it can only sign in with
Google, its password is random and unknown). Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, the same values the old app used.

The app signs in through this server (/api/v1/auth/google/start and /callback, then a one-time hand-off code); the
website keeps the old addresses (/login/google and /login/google/callback) and sends the code here."""
from __future__ import annotations

import base64
import json
import secrets
import threading
import time
from dataclasses import dataclass
from urllib.parse import urlencode

import requests
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import User

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
ISSUERS = {"accounts.google.com", "https://accounts.google.com"}

NOT_SET_UP = "Google sign-in isn't available right now. Please sign in with your email and password."
FAILED = "Google sign-in failed. Please try again."
NOT_VERIFIED = "Please verify your Google email address first, then try again."


class GoogleError(Exception):
    """A problem with the sign-in, with the old app's message for it."""


@dataclass
class GoogleUser:
    email: str
    firstname: str
    lastname: str


def configured() -> bool:
    s = get_settings()
    return bool(s.google_client_id and s.google_client_secret)


def auth_url(redirect_uri: str, state: str) -> str:
    """Where to send the person to choose their Google account."""
    q = {"client_id": get_settings().google_client_id, "redirect_uri": redirect_uri, "response_type": "code",
         "scope": "openid email profile", "state": state, "prompt": "select_account", "access_type": "online"}
    return f"{AUTH_URL}?{urlencode(q)}"


def _claims(id_token: str) -> dict:
    """The id_token's claims. It comes straight from Google's token address over HTTPS in answer to our own client
    secret, so (as OpenID Connect allows for this case) its contents are trusted; the audience, issuer and expiry
    are still checked."""
    try:
        part = id_token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
    except (IndexError, ValueError):
        raise GoogleError(FAILED) from None


def exchange(code: str, redirect_uri: str) -> GoogleUser:
    """Swaps Google's one-time code for who the person is."""
    if not configured():
        raise GoogleError(NOT_SET_UP)
    s = get_settings()
    try:
        form = {"code": code, "client_id": s.google_client_id, "client_secret": s.google_client_secret,
                "redirect_uri": redirect_uri, "grant_type": "authorization_code"}
        r = requests.post(s.google_token_url, data=form, timeout=15)
    except requests.RequestException:
        raise GoogleError(FAILED) from None
    if r.status_code != 200:
        raise GoogleError(FAILED)
    token = r.json().get("id_token")
    if not token:
        raise GoogleError(FAILED)
    c = _claims(token)
    if c.get("aud") != s.google_client_id or c.get("iss") not in ISSUERS or float(c.get("exp") or 0) < time.time():
        raise GoogleError(FAILED)
    email = str(c.get("email") or "").strip()
    if not email:
        raise GoogleError(FAILED)
    if c.get("email_verified") is False or c.get("email_verified") == "false":
        raise GoogleError(NOT_VERIFIED)
    return GoogleUser(email=email, firstname=str(c.get("given_name") or ""), lastname=str(c.get("family_name") or ""))


def account_for(db: Session, g: GoogleUser) -> tuple[User, bool]:
    """The Eschool account with this email, or a new learner account (as the old callback made). Returns (user, new)."""
    user = db.scalar(select(User).where(func.lower(User.email) == g.email.lower()).order_by(User.id))
    if user:
        return user, False
    from app.legacy import oldapp
    from app.legacy import sqlite_compat as sqlite3
    conn = sqlite3.connect("users.db")
    try:
        cur = conn.cursor()
        # The old callback saved no password, but the old database (and so this one) requires one: like
        # scripts/migrate_from_sqlite.py does for Google-only accounts, a random one nobody knows, so the email and
        # password form still can't open the account.
        from app.core.security import hash_password
        cur.execute("INSERT INTO users (firstname, lastname, email, password, role) VALUES (?, ?, ?, ?, ?)",
                    (g.firstname, g.lastname, g.email, hash_password(secrets.token_urlsafe(32)), "student"))
        conn.commit()
        new_id = cur.lastrowid
        oldapp._mark_joined(conn, new_id)
    finally:
        conn.close()
    db.expire_all()
    return db.get(User, new_id), True


# ---------------------------------------------------------------- the app's one-time hand-off codes
# After Google sends the person back to this server, the app gets a short code in its own link (eschool://...) and swaps
# it for its sign-in here. The codes live a minute, work once, and are kept in this server's memory (the API runs as
# one process).
_HANDOFF: dict[str, tuple[float, dict]] = {}
_LOCK = threading.Lock()


def handoff_put(payload: dict) -> str:
    code = secrets.token_urlsafe(32)
    with _LOCK:
        now = time.time()
        for k in [k for k, (t, _) in _HANDOFF.items() if t < now]:
            _HANDOFF.pop(k, None)
        _HANDOFF[code] = (now + 60, payload)
    return code


def handoff_take(code: str) -> dict | None:
    with _LOCK:
        item = _HANDOFF.pop(code or "", None)
    if not item or item[0] < time.time():
        return None
    return item[1]


# links the app may be sent back to: its own scheme, Expo Go while developing, and the app on the web while developing
APP_RETURN_PREFIXES = ("eschool://", "exp://", "exps://", "http://localhost:", "http://127.0.0.1:")


def app_return_ok(url: str) -> bool:
    return isinstance(url, str) and len(url) < 500 and url.startswith(APP_RETURN_PREFIXES)

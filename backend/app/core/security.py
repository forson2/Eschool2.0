"""Passwords and tokens."""
from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from werkzeug.security import check_password_hash, generate_password_hash

from app.core.config import get_settings

# ---------- passwords ----------
# Same hashing library and format as the old Flask app, so passwords
# from users.db keep working after the data is moved over.


def hash_password(plain: str) -> str:
    return generate_password_hash(plain)


def password_matches(stored: str | None, given: str | None) -> bool:
    if not stored or not given:
        return False
    if not stored.startswith(("scrypt:", "pbkdf2:")):
        return False  # plain-text passwords are never accepted (the migration hashes them)
    try:
        return check_password_hash(stored, given)
    except (ValueError, TypeError):
        return False


# a real hash of a random string, checked when the email doesn't exist,
# so a wrong email takes as long as a wrong password
_DUMMY_HASH = generate_password_hash(secrets.token_urlsafe(16))


def burn_password_check(given: str) -> None:
    check_password_hash(_DUMMY_HASH, given or "")


def password_problem(password: str) -> str | None:
    """None if the password follows the sign-up rules, else what's missing (same rules as the old app)."""
    if not 8 <= len(password or "") <= 128:
        return "Please choose a password of at least 8 characters."
    missing = []
    if not re.search(r"[A-Z]", password):
        missing.append("an uppercase letter")
    if not re.search(r"[0-9]", password):
        missing.append("a number")
    if not re.search(r"[^A-Za-z0-9]", password):
        missing.append("a special character (like ! or #)")
    if missing:
        joined = ", ".join(missing[:-1]) + (" and " if len(missing) > 1 else "") + missing[-1]
        return f"Your password needs {joined}."
    return None


def password_score(password: str, email: str = "", name: str = "") -> int:
    """Rough strength 0-4. Only the score is stored, never the password."""
    pw = password or ""
    score = 0
    if len(pw) >= 8:
        score += 1
    if len(pw) >= 12:
        score += 1
    kinds = sum(bool(re.search(p, pw)) for p in (r"[a-z]", r"[A-Z]", r"[0-9]", r"[^A-Za-z0-9]"))
    if kinds >= 3:
        score += 1
    if kinds == 4 and len(pw) >= 10:
        score += 1
    low = pw.lower()
    for bit in (email.split("@")[0].lower() if email else "", (name or "").lower()):
        if len(bit) >= 3 and bit in low:
            score = max(0, score - 2)
    return min(score, 4)


# ---------- tokens ----------


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def create_access_token(user_id: int, role: str, session_version: int, device_id: int) -> tuple[str, int]:
    s = get_settings()
    expires_in = s.access_token_minutes * 60
    now = utcnow()
    payload = {
        "sub": str(user_id),
        "role": role,
        "sv": session_version,
        "did": device_id,
        "iat": now,
        "exp": now + timedelta(seconds=expires_in),
        "type": "access",
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=s.jwt_algorithm), expires_in


def decode_access_token(token: str) -> dict:
    s = get_settings()
    payload = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm], options={"require": ["exp", "sub"]})
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("not an access token")
    return payload


def new_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()

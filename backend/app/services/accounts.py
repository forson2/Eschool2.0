"""Sign-in, sign-up and sign-out using the old app's own functions, so everything they did still
happens: the device row, the "new sign-in" notification, the account activity, the password strength,
the joined date. The device's token is the refresh token the website and app keep."""
from __future__ import annotations

import time
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session as DBSession

from app.core.security import create_access_token, hash_password
from app.legacy import flaskshim
from app.legacy import sqlite_compat as sqlite3
from app.models import AccountDevice, AccountState, Role, User, now_iso, parse_any

REMEMBER_DAYS = 30        # "Remember me" (and the phone app): the old PERMANENT_SESSION_LIFETIME
SESSION_DAYS = 1          # without it: the sign-in ends after a day without use


def _old():
    from app.legacy import oldapp  # the ported old code (loaded on first use)
    return oldapp


def _request(user_agent: str | None, ip: str | None, path: str = "/Login", method: str = "POST") -> flaskshim._Request:
    headers = [("User-Agent", user_agent or "")]
    return flaskshim._Request(method=method, path=path, query=b"", headers=headers, body=b"", remote_addr=ip, url=path)


def _session_of(user: User, permanent: bool) -> flaskshim.Session:
    s = flaskshim.Session(user_id=user.id, firstname=user.firstname, lastname=user.lastname, email=user.email,
                          role=user.role_key, country=user.country)
    s.permanent = permanent
    return s


def run_old(fn, *args, user: User | None = None, permanent=False, user_agent=None, ip=None, sess=None, **kw):
    """Runs one old function as if inside the old app's request (for request.headers / session)."""
    sess = sess if sess is not None else (_session_of(user, permanent) if user else flaskshim.Session())
    return flaskshim.run_in_request(_request(user_agent, ip), sess, fn, *args, **kw), sess


def create_user(db: DBSession, *, firstname, lastname, email, password, role, country) -> User:
    """The old register(): same INSERT, then the joined date."""
    conn = sqlite3.connect("users.db", timeout=10)
    try:
        cur = conn.cursor()
        cur.execute("INSERT INTO users (firstname, lastname, email, password, role, country) VALUES (?, ?, ?, ?, ?, ?)",
                    (firstname, lastname, email, hash_password(password), role, country))
        conn.commit()
        new_id = cur.lastrowid
        _old()._mark_joined(conn, new_id)
    finally:
        conn.close()
    db.expire_all()
    return db.get(User, new_id)


def start_session(db: DBSession, user: User, *, method: str, remember: bool, password: str | None,
                  user_agent: str | None, ip: str | None, notify: bool) -> tuple[AccountDevice, str]:
    """The old sign-in steps (account_on_login + note_password). Returns the device and its token."""
    old = _old()
    _, sess = run_old(old.account_on_login, user.id, notify=notify, method=method,
                      user=user, permanent=remember, user_agent=user_agent, ip=ip)
    token = sess.get("dev")
    if password is not None:
        conn = sqlite3.connect("users.db")
        try:
            run_old(old.note_password, conn, user.id, password, changed=(method == "signup"), email=user.email,
                    name=user.firstname, sess=sess, user_agent=user_agent, ip=ip)
            conn.commit()
        finally:
            conn.close()
    db.expire_all()
    dev = db.scalar(select(AccountDevice).where(AccountDevice.token == token))
    return dev, token


def failed_password(email: str, user_agent: str | None, ip: str | None) -> None:
    """The old account_failed_password(): adds it to that account's activity."""
    run_old(_old().account_failed_password, email, user_agent=user_agent, ip=ip)


def epoch_of(db: DBSession, user_id: int) -> int:
    st = db.get(AccountState, user_id)
    return int(st.session_epoch or 0) if st else 0


def token_pair(db: DBSession, user: User, dev: AccountDevice, refresh_token: str) -> dict:
    access, expires_in = create_access_token(user.id, user.role_key, epoch_of(db, user.id), dev.id)
    return {"access_token": access, "refresh_token": refresh_token, "token_type": "bearer", "expires_in": expires_in}


def device_alive(dev: AccountDevice | None) -> bool:
    if dev is None or dev.ended:
        return False
    seen = parse_any(dev.last_seen) or parse_any(dev.created_at)
    if seen is None:
        return False
    days = REMEMBER_DAYS if dev.remember else SESSION_DAYS
    from datetime import datetime, timezone
    return datetime.now(timezone.utc) - seen < timedelta(days=days)


def find_device(db: DBSession, token: str) -> AccountDevice | None:
    dev = db.scalar(select(AccountDevice).where(AccountDevice.token == token))
    return dev if device_alive(dev) else None


def touch(db: DBSession, dev: AccountDevice) -> None:
    """Keeps 'last active' fresh (the old _device_check did it every few minutes)."""
    dev.last_seen = now_iso()
    db.commit()


def end_device(db: DBSession, dev: AccountDevice) -> None:
    dev.ended = 1
    db.commit()


def end_everywhere(db: DBSession, user_id: int) -> None:
    """Signs out every device: the old 'log out everywhere' (new session epoch, every device ended)."""
    conn = sqlite3.connect("users.db")
    try:
        acc = _old()._account_row(conn, user_id)
        _old()._account_upsert(conn, user_id, session_epoch=int(acc["epoch"]) + 1)
        conn.commit()
    finally:
        conn.close()
    db.execute(update(AccountDevice).where(AccountDevice.user_id == user_id, AccountDevice.ended == 0).values(ended=1))
    db.commit()


def session_values(claims: dict) -> dict | None:
    """What the old code finds in Flask's session for this signed-in request (None if the sign-in isn't valid)."""
    from app.db import SessionLocal
    db = SessionLocal()
    try:
        user = db.get(User, int(claims["sub"]))
        dev = db.get(AccountDevice, int(claims.get("did", 0)))
        if user is None or dev is None or dev.user_id != user.id or not device_alive(dev):
            return None
        st = db.get(AccountState, user.id)
        if int(claims.get("sv", -1)) != (int(st.session_epoch or 0) if st else 0):
            return None
        if st and st.deactivated:
            return None
        created = parse_any(dev.created_at)
        return {
            "user_id": user.id, "firstname": user.firstname, "lastname": user.lastname, "email": user.email,
            "role": user.role_key, "country": user.country, "dev": dev.token, "dev_seen": int(time.time()),
            "epoch": int(st.session_epoch or 0) if st else 0,
            "signed_in_at": int(created.timestamp()) if created else int(time.time()),
            "_permanent": bool(dev.remember), "_uid_at_start": user.id,
        }
    finally:
        db.close()


__all__ = ["Role", "create_user", "start_session", "failed_password", "token_pair", "find_device", "touch",
           "end_device", "end_everywhere", "session_values", "run_old"]

"""Too many wrong passwords -> wait a while. Same rules as the old app
(per email and per device/IP, inside a 15-minute window)."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import utcnow
from app.models import LoginAttempt


def _keys(email: str, ip: str | None) -> list[tuple[str, int]]:
    s = get_settings()
    return [
        ("em:" + (email or "").strip().lower(), s.login_max_fails_per_email),
        ("ip:" + (ip or "unknown"), s.login_max_fails_per_ip),
    ]


def wait_minutes(db: Session, email: str, ip: str | None) -> int:
    """0 if signing in is allowed now, otherwise minutes left to wait."""
    s = get_settings()
    window = timedelta(minutes=s.login_lock_minutes)
    now = utcnow()
    wait = 0
    for key, limit in _keys(email, ip):
        rows = db.scalars(
            select(LoginAttempt.at)
            .where(LoginAttempt.key == key, LoginAttempt.at > now - window)
            .order_by(LoginAttempt.at.desc())
            .limit(limit)
        ).all()
        if len(rows) >= limit:
            oldest_counted = rows[-1]
            left = window - (now - oldest_counted)
            wait = max(wait, int(left.total_seconds() // 60) + 1)
    return wait


def record_failure(db: Session, email: str, ip: str | None) -> None:
    for key, _ in _keys(email, ip):
        db.add(LoginAttempt(key=key))
    # tidy up old rows now and then
    cutoff = utcnow() - timedelta(minutes=get_settings().login_lock_minutes * 4)
    db.execute(delete(LoginAttempt).where(LoginAttempt.at < cutoff))


def record_success(db: Session, email: str) -> None:
    db.execute(delete(LoginAttempt).where(LoginAttempt.key == "em:" + (email or "").strip().lower()))


def count_recent(db: Session, key: str) -> int:  # used by tests
    return db.scalar(select(func.count()).select_from(LoginAttempt).where(LoginAttempt.key == key)) or 0


def too_many_attempts_message(minutes: int) -> str:
    return (
        f"Too many wrong passwords. For your safety, please wait {minutes} "
        f"minute{'s' if minutes != 1 else ''} and try again, or use Forgot password."
    )

"""Account tables, mapped onto the old app's own layout (same names, columns and loose types:
text dates, 0/1 flags), so the old endpoint code and the new sign-in share the same rows.
The tables themselves are created by migration 0003 from app/legacy/schema.sql."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Role:
    """The stored role names (the old app stores "student"; the pages call it "Learner")."""

    student = "student"
    parent = "parent"
    teacher = "teacher"
    admin = "admin"
    ALL = ("student", "parent", "teacher", "admin")


def now_iso() -> str:
    """The old app's _now_iso(): UTC, 'YYYY-MM-DDTHH:MM:SSZ'."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_any(v: str | None) -> datetime | None:
    """Reads the old app's text dates ('...Z', '+00:00', or 'YYYY-MM-DD HH:MM:SS' in UTC)."""
    if not v:
        return None
    s = str(v).strip().replace("Z", "+00:00")
    try:
        d = datetime.fromisoformat(s)
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    firstname: Mapped[str] = mapped_column(Text)
    lastname: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text)
    password: Mapped[str] = mapped_column(Text)
    role: Mapped[str | None] = mapped_column(Text)
    avatar_filename: Mapped[str | None] = mapped_column(Text)
    bio: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    country: Mapped[str | None] = mapped_column(Text)
    timezone: Mapped[str | None] = mapped_column(Text)
    address: Mapped[str | None] = mapped_column(Text)
    preferences_json: Mapped[str | None] = mapped_column(Text)
    session_version: Mapped[int | None] = mapped_column(BigInteger, default=0)
    is_active: Mapped[int | None] = mapped_column(BigInteger, default=1)
    google_id: Mapped[str | None] = mapped_column(Text)
    oauth_provider: Mapped[str | None] = mapped_column(Text)
    plan: Mapped[str | None] = mapped_column(Text, default="free")
    plan_started_at: Mapped[str | None] = mapped_column(Text)
    plan_expires_at: Mapped[str | None] = mapped_column(Text)
    joined_at: Mapped[str | None] = mapped_column(Text)

    state: Mapped[AccountState | None] = relationship(uselist=False, viewonly=True,
                                                      primaryjoin="User.id == foreign(AccountState.user_id)")
    details: Mapped[UserDetails | None] = relationship(uselist=False, viewonly=True,
                                                       primaryjoin="User.id == foreign(UserDetails.user_id)")

    @property
    def role_key(self) -> str:
        """COALESCE(role, 'student'), like the old code."""
        return self.role if self.role in Role.ALL else Role.student

    @property
    def full_name(self) -> str:
        return f"{self.firstname} {self.lastname}".strip()


class AccountState(Base):
    __tablename__ = "account_state"

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    session_epoch: Mapped[int] = mapped_column(BigInteger, default=0)
    deactivated: Mapped[int] = mapped_column(BigInteger, default=0)
    settings: Mapped[str | None] = mapped_column(Text)
    suspended: Mapped[int] = mapped_column(BigInteger, default=0)
    suspended_reason: Mapped[str | None] = mapped_column(Text)
    suspended_until: Mapped[str | None] = mapped_column(Text)
    suspended_by: Mapped[int | None] = mapped_column(BigInteger)


class AccountSecurity(Base):
    __tablename__ = "account_security"

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    pw_score: Mapped[int | None] = mapped_column(BigInteger)
    pw_set_at: Mapped[str | None] = mapped_column(Text)
    backup_email: Mapped[str | None] = mapped_column(Text)
    backup_verified: Mapped[int] = mapped_column(BigInteger, default=0)
    backup_code: Mapped[str | None] = mapped_column(Text)
    backup_code_at: Mapped[str | None] = mapped_column(Text)
    backup_tries: Mapped[int] = mapped_column(BigInteger, default=0)
    reauth: Mapped[int] = mapped_column(BigInteger, default=1)


class AccountDevice(Base):
    """One row per signed-in browser or phone (the old app's own table). `token` is the device's
    secret: the website and app keep it as their refresh token, the old code compares it with session['dev']."""

    __tablename__ = "account_devices"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    token: Mapped[str] = mapped_column(Text)
    label: Mapped[str | None] = mapped_column(Text)
    kind: Mapped[str | None] = mapped_column(Text)
    method: Mapped[str | None] = mapped_column(Text)
    remember: Mapped[int] = mapped_column(BigInteger, default=0)
    created_at: Mapped[str] = mapped_column(Text)
    last_seen: Mapped[str] = mapped_column(Text)
    ended: Mapped[int] = mapped_column(BigInteger, default=0)


class UserDetails(Base):
    __tablename__ = "user_details"

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    phone: Mapped[str | None] = mapped_column(Text)
    bio: Mapped[str | None] = mapped_column(Text)
    date_of_birth: Mapped[str | None] = mapped_column(Text)
    gender: Mapped[str | None] = mapped_column(Text)
    school: Mapped[str | None] = mapped_column(Text)
    grade_level: Mapped[str | None] = mapped_column(Text)
    admission_no: Mapped[str | None] = mapped_column(Text)
    city: Mapped[str | None] = mapped_column(Text)
    address: Mapped[str | None] = mapped_column(Text)
    timezone: Mapped[str | None] = mapped_column(Text)
    guardian_name: Mapped[str | None] = mapped_column(Text)
    guardian_phone: Mapped[str | None] = mapped_column(Text)
    guardian_relation: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[str | None] = mapped_column(Text)
    dream_career: Mapped[str | None] = mapped_column(Text)
    career_area: Mapped[str | None] = mapped_column(Text)
    fav_subjects: Mapped[str | None] = mapped_column(Text)
    learning_goal: Mapped[str | None] = mapped_column(Text)
    study_time: Mapped[str | None] = mapped_column(Text)
    career_changed_at: Mapped[str | None] = mapped_column(Text)


class LoginAttempt(Base):
    """Failed sign-ins (new table): kept in the database so the limit works with several server processes."""

    __tablename__ = "login_attempts"
    __table_args__ = (Index("ix_login_attempts_key_at", "key", "at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    key: Mapped[str] = mapped_column(String(300))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


__all__ = ["AccountDevice", "AccountSecurity", "AccountState", "LoginAttempt", "Role", "User", "UserDetails",
           "ForeignKey", "now_iso", "parse_any"]

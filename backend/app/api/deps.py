from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timezone
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db import get_db
from app.models import AccountDevice, AccountState, User, parse_any
from app.services.accounts import device_alive, epoch_of

bearer = HTTPBearer(auto_error=False)

DB = Annotated[Session, Depends(get_db)]


def _unauthorized(detail: str = "Please sign in again.") -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail=detail, headers={"WWW-Authenticate": "Bearer"})


def account_block_reason(db: Session, user: User) -> str | None:
    """Why this account may not be used right now, or None."""
    if user.is_active is not None and not int(user.is_active):
        return "This account has been closed."
    st = db.get(AccountState, user.id)
    if st and st.suspended:
        until = parse_any(st.suspended_until)
        if until is None or until > datetime.now(timezone.utc):
            when = f" until {until:%d %b %Y}" if until else ""
            why = f" Reason: {st.suspended_reason}" if st.suspended_reason else ""
            return f"This account is suspended{when}.{why}"
    return None


def get_current_device_and_user(
    db: DB, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> tuple[AccountDevice, User]:
    if creds is None or creds.scheme.lower() != "bearer":
        raise _unauthorized("Not signed in.")
    try:
        payload = decode_access_token(creds.credentials)
        user_id = int(payload["sub"])
        device_id = int(payload.get("did", 0))
    except (jwt.PyJWTError, KeyError, ValueError):
        raise _unauthorized()
    user = db.get(User, user_id)
    if user is None or payload.get("sv") != epoch_of(db, user_id):
        raise _unauthorized()          # account gone, or "log out everywhere" was used
    dev = db.get(AccountDevice, device_id)
    if dev is None or dev.user_id != user.id or not device_alive(dev):
        raise _unauthorized()          # this device was signed out
    st = db.get(AccountState, user.id)
    if st and st.deactivated:
        raise _unauthorized()          # deactivated: signing in again reactivates it
    reason = account_block_reason(db, user)
    if reason:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=reason)
    return dev, user


def get_current_user(pair: Annotated[tuple[AccountDevice, User], Depends(get_current_device_and_user)]) -> User:
    return pair[1]


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: str) -> Callable[[User], User]:
    def checker(user: CurrentUser) -> User:
        if user.role_key not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="You don't have access to this.")
        return user

    return checker


def optional_user(
    db: DB, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> User | None:
    """The signed-in user if there is a valid token, else None (for pages anyone may see)."""
    if creds is None:
        return None
    try:
        _, user = get_current_device_and_user(db, creds)
    except HTTPException:
        return None
    return user

"""Sign-up, sign-in, sign-out for the website and the app, with the old app's rules and messages.
The steps after a sign-in (device row, notification, activity, password strength) are the old code."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser, account_block_reason, get_current_device_and_user
from app.core.config import get_settings
from app.core.security import burn_password_check, password_matches, password_problem
from app.models import AccountDevice, Role, User
from app.schemas.auth import AuthOut, LoginIn, MessageOut, RefreshIn, RegisterIn, TokenPair, UserOut
from app.services import accounts, login_throttle
from app.services.countries import clean_country

router = APIRouter(prefix="/auth", tags=["auth"])


def _ip(request: Request) -> str | None:
    """The visitor's IP. Only trusted servers (like the Next.js web server) may tell us
    the real one in X-Forwarded-For; anyone else could fake it."""
    direct = request.client.host if request.client else None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded and get_settings().is_trusted_proxy(direct):
        return forwarded.split(",")[-1].strip()[:64] or direct
    return direct


def user_out(user: User) -> UserOut:
    return UserOut(id=user.id, firstname=user.firstname, lastname=user.lastname, email=user.email, role=user.role_key,
                   country=user.country, avatar_filename=user.avatar_filename, plan=user.plan or "free",
                   plan_expires_at=user.plan_expires_at, joined_at=user.joined_at, timezone=user.timezone)


@router.post("/register", response_model=AuthOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, db: DB) -> AuthOut:
    problem = password_problem(body.password)
    if problem:
        raise HTTPException(422, detail=problem)
    if body.confirm_password is not None and body.confirm_password != body.password:
        raise HTTPException(422, detail="The two passwords don't match. Please type them again.")
    email = body.email.strip()
    exists_msg = "An account with this email already exists. Please log in or use a different email."
    if db.scalar(select(User.id).where(func.lower(User.email) == email.lower())):
        raise HTTPException(status.HTTP_409_CONFLICT, detail=exists_msg)
    try:
        user = accounts.create_user(db, firstname=body.firstname, lastname=body.lastname, email=email,
                                    password=body.password, role=body.role, country=clean_country(body.country))
    except accounts.sqlite3.IntegrityError:          # two sign-ups with the same email at the same moment
        raise HTTPException(status.HTTP_409_CONFLICT, detail=exists_msg)
    ua = request.headers.get("user-agent")
    dev, token = accounts.start_session(db, user, method="signup", remember=body.remember or body.client == "mobile",
                                        password=body.password, user_agent=ua, ip=_ip(request), notify=False)
    return AuthOut(**accounts.token_pair(db, user, dev, token), user=user_out(user),
                   next="welcome" if user.role_key == Role.student else "home")


@router.post("/login", response_model=AuthOut)
def login(body: LoginIn, request: Request, db: DB) -> AuthOut:
    email = (body.email or "").strip()
    ip, ua = _ip(request), request.headers.get("user-agent")
    wait = login_throttle.wait_minutes(db, email, ip)
    if wait:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail=login_throttle.too_many_attempts_message(wait))

    # same lookup as the old login(): any account with this email whose password matches
    candidates = db.scalars(select(User).where(func.lower(User.email) == email.lower(), User.password.is_not(None))).all()
    user = next((u for u in candidates if password_matches(u.password, body.password)), None)
    if not candidates:
        burn_password_check(body.password)   # same time taken as a wrong password
    if user is None:
        login_throttle.record_failure(db, email, ip)
        db.commit()
        accounts.failed_password(email, ua, ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    reason = account_block_reason(db, user)
    if reason:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=reason)
    login_throttle.record_success(db, email)
    db.commit()
    dev, token = accounts.start_session(db, user, method="password", remember=body.remember or body.client == "mobile",
                                        password=body.password, user_agent=ua, ip=ip, notify=True)
    db.refresh(user)
    return AuthOut(**accounts.token_pair(db, user, dev, token), user=user_out(user))


@router.post("/refresh", response_model=TokenPair)
def refresh(body: RefreshIn, db: DB) -> TokenPair:
    dev = accounts.find_device(db, body.refresh_token)
    if dev is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Please sign in again.")
    user = db.get(User, dev.user_id)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Please sign in again.")
    reason = account_block_reason(db, user)
    if reason:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=reason)
    from app.models import AccountState
    st = db.get(AccountState, user.id)
    if st and st.deactivated:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Please sign in again.")
    accounts.touch(db, dev)
    return TokenPair(**accounts.token_pair(db, user, dev, body.refresh_token))


@router.post("/logout", response_model=MessageOut)
def logout(body: RefreshIn, db: DB) -> MessageOut:
    """Signs out this one device (the old /logout). Always answers OK so it can't be used to test tokens."""
    dev = db.scalar(select(AccountDevice).where(AccountDevice.token == body.refresh_token))
    if dev is not None and not dev.ended:
        accounts.end_device(db, dev)
    return MessageOut(message="Signed out.")


@router.post("/logout-all", response_model=MessageOut)
def logout_all(pair: Annotated[tuple[AccountDevice, User], Depends(get_current_device_and_user)], db: DB) -> MessageOut:
    """Signs out every device, including this one."""
    _, user = pair
    accounts.end_everywhere(db, user.id)
    return MessageOut(message="Signed out on all devices.")


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return user_out(user)

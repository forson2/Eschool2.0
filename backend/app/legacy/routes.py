"""Serves the old endpoints (app/legacy/oldapp.py) through FastAPI, at their old addresses
(/api/notes, /notifications/read-all, ...), with the signed-in user as Flask's `session`."""
from __future__ import annotations

import mimetypes
import os
import re
import time
from typing import Any

import jwt
from fastapi import APIRouter, Request
from fastapi.responses import Response as FastResponse
from starlette.concurrency import run_in_threadpool

from app.core.security import decode_access_token
from app.legacy import flaskshim
from app.legacy.flaskshim import HTTPException, Session, _Request, run_in_request, to_response

_ENDPOINTS: dict[str, str] = {}


def _fastapi_path(rule: str) -> str:
    """'/api/notes/<int:note_id>' -> '/api/notes/{note_id:int}'."""
    def conv(m):
        kind, name = (m.group(1) or "string"), m.group(2)
        return "{" + name + {"int": ":int", "float": ":float", "path": ":path"}.get(kind, "") + "}"
    return re.sub(r"<(?:(\w+):)?(\w+)>", conv, rule)


def url_for_endpoint(endpoint: str, **values) -> str:
    rule = _ENDPOINTS.get(endpoint)
    if rule is None:
        known = {"login": "/Login", "dashboard": "/dashboard", "teacher_dashboard": "/teacher-dashboard",
                 "parent_dashboard": "/parent-dashboard", "admin_dashboard": "/admin-dashboard", "logout": "/logout",
                 "static": "/static/{filename}"}
        rule = known.get(endpoint, "/" + endpoint)
    used = set()

    def fill(m):
        used.add(m.group(2))
        return str(values.get(m.group(2), ""))
    path = re.sub(r"<(?:(\w+):)?(\w+)>", fill, rule).replace("{filename}", str(values.pop("filename", "")))
    rest = {k: v for k, v in values.items() if k not in used and k != "_external"}
    if rest:
        from urllib.parse import urlencode
        path += "?" + urlencode(rest)
    if values.get("_external"):
        # a full link (e.g. in an email) to the website the person is using, as Flask did with the request's host
        h = flaskshim.request.headers
        host = (h.get("x-forwarded-host") or h.get("host") or "localhost").split(",")[0].strip()
        proto = (h.get("x-forwarded-proto") or "http").split(",")[0].strip()
        path = f"{proto}://{host}{path}"
    return path


def file_response(path_or_file, mimetype=None, as_attachment=False, download_name=None, **kwargs):
    path = path_or_file if isinstance(path_or_file, str) else None
    if path is None or not os.path.isfile(path):
        flaskshim.abort(404)
    with open(path, "rb") as fh:
        data = fh.read()
    r = flaskshim.Response(data, mimetype=mimetype or mimetypes.guess_type(path)[0] or "application/octet-stream")
    if as_attachment:
        r.headers["Content-Disposition"] = f'attachment; filename="{download_name or os.path.basename(path)}"'
    return r


# Flask-session values the old code keeps between requests that aren't part of the sign-in itself.
# They travel in one signed cookie (like Flask's own session cookie did).
STICKY = ("tz_seen",)
# cookies the old code keeps on the device that the app must keep too: the app has no browser cookie jar on the web,
# so it sends them back in X-Eschool-Cookie and gets new values in the X-Eschool-Cookie answer header
APP_COOKIES = ("eschool_accounts",)


def _app_cookie_header(headers) -> list[tuple[str, str]]:
    """The request's headers, with the app's X-Eschool-Cookie added to its cookies (only the cookies in APP_COOKIES)."""
    from http.cookies import SimpleCookie
    items = list(headers)
    extra = next((v for k, v in items if k.lower() == "x-eschool-cookie"), "")
    if not extra:
        return items
    jar = SimpleCookie()
    try:
        jar.load(extra)
    except Exception:
        return items
    add = "; ".join(f"{k}={m.value}" for k, m in jar.items() if k in APP_COOKIES)
    if not add:
        return items
    out = [(k, v) for k, v in items if k.lower() != "cookie"]
    have = next((v for k, v in items if k.lower() == "cookie"), "")
    out.append(("cookie", f"{have}; {add}" if have else add))
    return out
STICKY_COOKIE = "es_sticky"


def _sign(data: str) -> str:
    import hashlib
    import hmac
    key = hashlib.sha256(("sticky:" + flaskshim.app.secret_key).encode()).digest()
    return hmac.new(key, data.encode(), hashlib.sha256).hexdigest()[:32]


def read_sticky(cookie_header: str) -> dict:
    import base64
    import json
    from http.cookies import SimpleCookie
    jar = SimpleCookie()
    try:
        jar.load(cookie_header or "")
        raw = jar[STICKY_COOKIE].value
        data, sig = raw.rsplit(".", 1)
        if _sign(data) != sig:
            return {}
        values = json.loads(base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)))
        return {k: v for k, v in values.items() if k in STICKY}
    except Exception:
        return {}


def sticky_cookie(sess) -> str:
    import base64
    import json
    values = {k: sess.get(k) for k in STICKY if sess.get(k) is not None}
    data = base64.urlsafe_b64encode(json.dumps(values, separators=(",", ":")).encode()).decode().rstrip("=")
    from app.core.config import get_settings
    secure = "; Secure" if get_settings().environment == "production" else ""     # https only on a live site
    return f"{STICKY_COOKIE}={data}.{_sign(data)}; Path=/; HttpOnly; SameSite=Lax{secure}"


def _session_for(token: str | None) -> tuple[Session, dict | None]:
    """Flask's session for a request with this access token (empty if there's no valid sign-in)."""
    sess = Session()
    if not token:
        return sess, None
    try:
        claims = decode_access_token(token)
    except jwt.PyJWTError:
        return sess, None
    from app.services.accounts import session_values  # here to avoid an import loop
    values = session_values(claims)
    if values:
        sess.update(values)
        sess.permanent = bool(values.get("_permanent"))
        sess.modified = False
    return sess, claims


def build_router() -> APIRouter:
    from app.legacy import oldapp  # (registers the routes on flaskshim.app)
    allowed = set(oldapp.PORTED_ENDPOINTS)

    router = APIRouter(include_in_schema=False)
    seen: set[tuple[str, str]] = set()
    for rule, methods, fn, endpoint in flaskshim.app.routes:
        _ENDPOINTS.setdefault(endpoint, rule)
        if fn.__name__ not in allowed and endpoint not in allowed:
            continue
        path = _fastapi_path(rule)
        ms = [m for m in methods if (path, m) not in seen]
        if not ms:
            continue
        seen.update((path, m) for m in ms)
        router.add_api_route(path, _make_endpoint(fn, endpoint), methods=ms, name=f"legacy_{endpoint}")
    return router


def _make_endpoint(fn, endpoint: str):
    async def handler(request: Request) -> FastResponse:
        body = await request.body()
        form_pairs: list[tuple[str, Any]] = []
        files: dict[str, Any] = {}
        ctype = request.headers.get("content-type", "")
        if ctype.startswith(("multipart/form-data", "application/x-www-form-urlencoded")):
            form = await request.form()
            for k, v in form.multi_items():
                if hasattr(v, "filename"):
                    files[k] = _UploadedFile(v.filename, await v.read(), v.content_type)
                else:
                    form_pairs.append((k, v))
        auth = request.headers.get("authorization", "")
        token = auth[7:] if auth.lower().startswith("bearer ") else None
        sess, _ = _session_for(token)
        if sess.get("user_id"):
            sess.update(read_sticky(request.headers.get("cookie", "")))
        sticky_before = {k: sess.get(k) for k in STICKY}
        req = _Request(
            method=request.method, path=request.url.path, query=request.url.query.encode(),
            headers=_app_cookie_header(request.headers.items()), body=body,
            remote_addr=(request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
                         or (request.client.host if request.client else None)),
            form_pairs=form_pairs, files=files, endpoint=endpoint, url=str(request.url),
        )
        kwargs = dict(request.path_params)

        def call():
            try:
                return to_response(fn(**kwargs))
            except HTTPException as e:
                if e.response is not None:
                    return e.response
                return flaskshim.Response(_error_page(e.code, e.description), status=e.code)

        start_uid, start_epoch = sess.get("user_id"), sess.get("epoch")
        r = await run_in_threadpool(run_in_request, req, sess, call)
        out = FastResponse(content=r.data, status_code=r.status_code, headers=r.headers)
        app_cookies = []
        for c in getattr(r, "cookies_out", []):
            out.raw_headers.append((b"set-cookie", c.encode("latin-1")))
            pair = c.split(";", 1)[0]
            if pair.split("=", 1)[0] in APP_COOKIES:
                app_cookies.append(pair)
        if app_cookies:
            out.headers["X-Eschool-Cookie"] = "; ".join(app_cookies)
        if sess.get("user_id") and start_uid and sess.get("user_id") != start_uid and sess.get("dev"):
            # the old code switched to another linked account (and started a device for it): new tokens for it
            out.headers["X-Eschool-Tokens"] = await run_in_threadpool(_tokens_for, sess)
        elif sess.get("user_id") and sess.get("user_id") == start_uid and sess.get("dev") and sess.get("epoch") != start_epoch:
            # e.g. a new password: other devices were signed out, this one stays signed in with new tokens
            out.headers["X-Eschool-Tokens"] = await run_in_threadpool(_tokens_for, sess)
        elif sess.cleared and not sess.get("user_id"):
            out.headers["X-Eschool-Session"] = "cleared"      # the old code signed the person out
        if {k: sess.get(k) for k in STICKY} != sticky_before:
            out.raw_headers.append((b"set-cookie", sticky_cookie(sess).encode("latin-1")))
        return out
    handler.__name__ = f"legacy_{endpoint}"
    return handler


def _tokens_for(sess) -> str:
    """Access + refresh token for the account the old code switched to, or for this device after a new sign-in
    generation (JSON: the website sets its cookies from it; the app updates its stored tokens)."""
    import json as _json

    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import AccountDevice, User
    from app.services.accounts import token_pair
    db = SessionLocal()
    try:
        user = db.get(User, int(sess["user_id"]))
        dev = db.scalar(select(AccountDevice).where(AccountDevice.token == sess["dev"]))
        pair = token_pair(db, user, dev, sess["dev"])
        pair["remember"] = bool(dev.remember)
        return _json.dumps(pair)
    finally:
        db.close()


def _error_page(code: int, description: str | None) -> str:
    """Werkzeug's plain error page, as the old app sent it."""
    name = flaskshim._REASONS.get(code, "Error")
    desc = description or {404: "The requested URL was not found on the server. If you entered the URL manually please check your spelling and try again.",
                           403: "You don't have the permission to access the requested resource. It is either read-protected or not readable by the server.",
                           400: "The browser (or proxy) sent a request that this server could not understand.",
                           401: "The server could not verify that you are authorized to access the URL requested. You either supplied the wrong credentials (e.g. a bad password), or your browser doesn't understand how to supply the credentials required.",
                           405: "The method is not allowed for the requested URL."}.get(code, "")
    return (f'<!doctype html>\n<html lang=en>\n<title>{code} {name}</title>\n<h1>{name}</h1>\n<p>{desc}</p>\n')


class _UploadedFile:
    """Flask's FileStorage (enough for the old upload code)."""

    def __init__(self, filename, data: bytes, content_type):
        self.filename = filename
        self.content_type = content_type
        self.mimetype = (content_type or "").split(";")[0]
        self._data = data
        self.stream = __import__("io").BytesIO(data)

    def read(self, *a):
        return self.stream.read(*a)

    def seek(self, *a):
        return self.stream.seek(*a)

    def tell(self):
        return self.stream.tell()

    def save(self, dst):
        with open(dst, "wb") as fh:
            fh.write(self._data)


def now() -> float:
    return time.time()

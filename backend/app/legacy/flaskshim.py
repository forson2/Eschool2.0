"""Lets the old Flask endpoint code run unchanged inside FastAPI.

The old handlers use Flask's `request`, `session`, `g`, `jsonify`, `abort`... This module gives
them objects with the same names and behaviour, filled from the FastAPI request and the signed-in
user, and turns what they return (jsonify(...), (body, status), a dict, a str) into a FastAPI response.

Routes are registered with the same `@app.route(...)` decorators as before; app/legacy/routes.py
turns them into FastAPI routes at the old addresses.
"""
from __future__ import annotations

import contextvars
import json
import logging
import os
from datetime import date, datetime
from decimal import Decimal
from email.utils import format_datetime
from types import SimpleNamespace
from typing import Any
from urllib.parse import parse_qsl

_ctx: contextvars.ContextVar["_RequestState"] = contextvars.ContextVar("flask_ctx")

# ------------------------------------------------------------------ request data


class MultiDict(dict):
    """Flask's request.args / request.form: .get(key, default, type=int), .getlist(key)."""

    def __init__(self, pairs=()):
        super().__init__()
        self._lists: dict[str, list] = {}
        for k, v in pairs:
            self._lists.setdefault(k, []).append(v)
            if k not in self:
                super().__setitem__(k, v)

    def get(self, key, default=None, type=None):  # noqa: A002
        if key not in self:
            return default
        v = dict.__getitem__(self, key)
        if type is not None:
            try:
                return type(v)
            except (ValueError, TypeError):
                return default
        return v

    def getlist(self, key, type=None):  # noqa: A002
        vals = list(self._lists.get(key, []))
        if type is not None:
            out = []
            for v in vals:
                try:
                    out.append(type(v))
                except (ValueError, TypeError):
                    pass
            return out
        return vals

    def to_dict(self, flat=True):
        return dict(self) if flat else {k: list(v) for k, v in self._lists.items()}


class Headers(dict):
    def __init__(self, items):
        super().__init__()
        for k, v in items:
            super().__setitem__(k.lower(), v)

    def get(self, key, default=None, type=None):  # noqa: A002
        v = super().get(key.lower(), default)
        if type is not None and v is not None:
            try:
                return type(v)
            except (ValueError, TypeError):
                return default
        return v

    def __getitem__(self, key):
        return super().__getitem__(key.lower())

    def __contains__(self, key):
        return super().__contains__(key.lower())


class _Request:
    def __init__(self, method, path, query: bytes, headers, body: bytes, remote_addr, form_pairs=(), files=None,
                 endpoint=None, url=""):
        self.method = method
        self.path = path
        self.query_string = query
        self.args = MultiDict(parse_qsl(query.decode("latin-1"), keep_blank_values=True))
        self.headers = Headers(headers)
        self.data = body
        self.remote_addr = remote_addr
        self.form = MultiDict(form_pairs)
        self.files = MultiDict((files or {}).items())
        self.values = MultiDict(list(self.args.items()) + list(self.form.items()))
        self.endpoint = endpoint
        from http.cookies import SimpleCookie
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("cookie", ""))
        except Exception:
            pass
        self.cookies = {k: m.value for k, m in jar.items()}
        self.url = url
        self.host = self.headers.get("host", "")
        self.host_url = (url.split(path)[0] + "/") if path and path in url else "/"
        self.is_secure = url.startswith("https")
        # on the server the API is reached over plain http from Caddy or the website, which say what the visitor used:
        # follow them, as url_for(_external=True) does (at worst a cookie is marked https-only when it needn't be)
        fwd_proto = (self.headers.get("x-forwarded-proto") or "").split(",")[0].strip()
        fwd_host = (self.headers.get("x-forwarded-host") or "").split(",")[0].strip()
        if fwd_proto == "https":
            self.is_secure = True
        if fwd_host and fwd_proto in ("http", "https"):
            self.host_url = f"{fwd_proto}://{fwd_host}/"
        self.mimetype = (self.headers.get("content-type") or "").split(";")[0].strip()
        self.content_length = len(body or b"")

    @property
    def is_json(self):
        return self.mimetype == "application/json" or self.mimetype.endswith("+json")

    def get_json(self, force=False, silent=False, cache=True):
        if not (force or self.is_json):
            if silent:
                return None
            abort(415)
        try:
            return json.loads(self.data or b"null")
        except ValueError:
            if silent:
                return None
            abort(400)

    @property
    def json(self):
        return self.get_json()

    def get_data(self, cache=True, as_text=False, parse_form_data=False):
        return self.data.decode("utf-8", "replace") if as_text else self.data


class Session(dict):
    """Flask's session for this request, filled from the signed-in user. Changes stay in this request,
    except the ones app/legacy/routes.py reads back (like signing out)."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.permanent = False
        self.modified = False
        self.cleared = False

    def clear(self):
        super().clear()
        self.cleared = True
        self.modified = True

    def __setitem__(self, k, v):
        super().__setitem__(k, v)
        self.modified = True


class _RequestState:
    def __init__(self, request: _Request, session: Session):
        self.request = request
        self.session = session
        self.g = SimpleNamespace()


class _Proxy:
    """Looks up the current request's object, like Flask's request/session/g."""

    def __init__(self, attr):
        object.__setattr__(self, "_attr", attr)

    def _obj(self):
        try:
            return getattr(_ctx.get(), self._attr)
        except LookupError:
            raise RuntimeError("Working outside of request context.") from None

    def __getattr__(self, name):
        return getattr(self._obj(), name)

    def __setattr__(self, name, value):
        setattr(self._obj(), name, value)

    def __getitem__(self, k):
        return self._obj()[k]

    def __setitem__(self, k, v):
        self._obj()[k] = v

    def __delitem__(self, k):
        del self._obj()[k]

    def __contains__(self, k):
        return k in self._obj()

    def __iter__(self):
        return iter(self._obj())

    def __bool__(self):
        try:
            _ctx.get()
            return True
        except LookupError:
            return False


request: Any = _Proxy("request")
session: Any = _Proxy("session")


class _G(_Proxy):
    def get(self, name, default=None):
        return getattr(self._obj(), name, default)

    def setdefault(self, name, default=None):
        o = self._obj()
        if not hasattr(o, name):
            setattr(o, name, default)
        return getattr(o, name)

    def pop(self, name, default=None):
        return self._obj().__dict__.pop(name, default)

    def __contains__(self, name):
        return hasattr(self._obj(), name)

    def __getattribute__(self, name):
        # the old code caches per request with g.__dict__.setdefault(...): that must be this request's store, not
        # the proxy's own attributes (which would keep the values for every later request)
        if name == "__dict__":
            return object.__getattribute__(self, "_obj")().__dict__
        return object.__getattribute__(self, name)


g: Any = _G("g")


def has_request_context() -> bool:
    try:
        _ctx.get()
        return True
    except LookupError:
        return False


def run_in_request(req: _Request, sess: Session, fn, *args, **kwargs):
    token = _ctx.set(_RequestState(req, sess))
    try:
        return fn(*args, **kwargs)
    finally:
        _ctx.reset(token)


# ------------------------------------------------------------------ responses


def _json_default(o):
    if isinstance(o, datetime):
        return format_datetime(o, usegmt=o.tzinfo is not None) if o.tzinfo else o.strftime("%a, %d %b %Y %H:%M:%S GMT")
    if isinstance(o, date):
        return o.strftime("%a, %d %b %Y 00:00:00 GMT")
    if isinstance(o, Decimal):
        return str(o)
    if isinstance(o, (set, frozenset)):
        raise TypeError(f"Object of type {type(o).__name__} is not JSON serializable")
    if hasattr(o, "__html__"):
        return str(o.__html__())
    raise TypeError(f"Object of type {type(o).__name__} is not JSON serializable")


def dumps(obj) -> str:
    """Exactly how Flask's jsonify writes JSON: sorted keys, compact, ASCII, newline at the end."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True, default=_json_default) + "\n"


class Response:
    """Flask's Response (enough of it for the old endpoints)."""

    def __init__(self, response=None, status=None, headers=None, mimetype=None, content_type=None, direct_passthrough=False):
        if isinstance(response, str):
            response = response.encode("utf-8")
        elif response is None:
            response = b""
        elif not isinstance(response, (bytes, bytearray)):
            response = b"".join(x.encode() if isinstance(x, str) else x for x in response)
        self.data = bytes(response)
        self.status_code = int(status) if isinstance(status, int) or (isinstance(status, str) and status.isdigit()) else (
            int(str(status).split()[0]) if status else 200)
        self.headers: dict[str, str] = dict(headers or {})
        if content_type:
            self.headers["Content-Type"] = content_type
        elif mimetype:
            self.headers["Content-Type"] = mimetype + ("; charset=utf-8" if mimetype.startswith("text/") else "")
        else:
            self.headers.setdefault("Content-Type", "text/html; charset=utf-8")
        self.mimetype = self.headers["Content-Type"].split(";")[0]
        self.cookies_out: list[str] = []

    direct_passthrough = False

    def get_data(self, as_text=False):
        return self.data.decode("utf-8") if as_text else self.data

    def set_data(self, value):
        self.data = value.encode("utf-8") if isinstance(value, str) else bytes(value)

    def get_json(self, silent=True):
        try:
            return json.loads(self.data)
        except ValueError:
            return None

    def set_cookie(self, key, value="", max_age=None, expires=None, path="/", domain=None, secure=False,
                   httponly=False, samesite=None):
        """Like Flask: the cookie is sent back with the answer (the website passes it on to the browser)."""
        from http.cookies import SimpleCookie
        c = SimpleCookie()
        c[key] = value
        m = c[key]
        m["path"] = path or "/"
        if max_age is not None:
            m["max-age"] = int(max_age.total_seconds()) if hasattr(max_age, "total_seconds") else int(max_age)
        if expires is not None:
            m["expires"] = expires if isinstance(expires, str) else format_datetime(expires, usegmt=True) \
                if hasattr(expires, "tzinfo") and expires.tzinfo else "Thu, 01 Jan 1970 00:00:00 GMT"
        if domain:
            m["domain"] = domain
        if secure:
            m["secure"] = True
        if httponly:
            m["httponly"] = True
        if samesite:
            m["samesite"] = samesite
        self.cookies_out.append(m.OutputString())

    def delete_cookie(self, key, path="/", domain=None, **k):
        self.set_cookie(key, "", max_age=0, expires="Thu, 01 Jan 1970 00:00:00 GMT", path=path, domain=domain)


def jsonify(*args, **kwargs) -> Response:
    if args and kwargs:
        raise TypeError("jsonify() behavior undefined when passed both args and kwargs")
    data = args[0] if len(args) == 1 else (list(args) if args else kwargs)
    return Response(dumps(data), mimetype="application/json")


class HTTPException(Exception):
    def __init__(self, code, description=None, response=None):
        super().__init__(description or str(code))
        self.code = code
        self.description = description
        self.response = response


_REASONS = {400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
            409: "Conflict", 413: "Request Entity Too Large", 415: "Unsupported Media Type", 429: "Too Many Requests",
            500: "Internal Server Error"}


def abort(code, description=None):
    if isinstance(code, Response):
        raise HTTPException(code.status_code, response=code)
    raise HTTPException(code, description)


def redirect(location, code=302):
    r = Response(b"", status=code)
    r.headers["Location"] = location
    return r


def make_response(*args):
    rv = args[0] if len(args) == 1 else args
    return to_response(rv)


def to_response(rv) -> Response:
    """Whatever an old view returned -> Response, the way Flask does it."""
    status, headers = None, None
    if isinstance(rv, tuple):
        if len(rv) == 3:
            rv, status, headers = rv
        elif len(rv) == 2:
            if isinstance(rv[1], (dict, list)) and not isinstance(rv[1], int):
                rv, headers = rv
            else:
                rv, status = rv
    if isinstance(rv, Response):
        r = rv
    elif isinstance(rv, (dict, list)):
        r = jsonify(rv)
    elif isinstance(rv, (str, bytes)):
        r = Response(rv)
    elif rv is None:
        raise TypeError("The view function did not return a valid response.")
    else:
        r = Response(rv)
    if status is not None:
        r.status_code = int(status)
    if headers:
        r.headers.update(dict(headers))
    return r


def url_for(endpoint, **values):
    from app.legacy.routes import url_for_endpoint
    return url_for_endpoint(endpoint, **values)


TEMPLATE_HEADER = "X-Eschool-Template"


def _plain(v):
    """Template values as plain JSON (the website fills the old page's HTML with them)."""
    if isinstance(v, dict):
        return {str(k): _plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, set)):
        return [_plain(x) for x in v]
    if isinstance(v, (str, int, float, bool)) or v is None:
        return v
    if isinstance(v, Decimal):
        return float(v)
    return str(v)


CONTEXT_PROCESSORS: list = []
TEMPLATES = os.path.join(os.path.dirname(__file__), "templates")
# Old templates rendered here for real, with Jinja as the old app did (tools/copy_templates.py copies them, with
# CDN links pointed at this site's copies). Their pages loop over live data (each child, plan, grade), so they
# can't be turned into fixed HTML ahead of time like the learner pages.
# the learner profile is drawn here too: it is one page shared by every role (a learner's own, anyone's from a
# notification, a parent looking at a child), and the old route picks the layout around it
RENDERED = ("Parent/", "Teacher/", "Admin/", "Learner/profile.html")
_jinja = None


def _jinja_env():
    global _jinja
    if _jinja is None:
        from jinja2 import Environment, FileSystemLoader, select_autoescape
        _jinja = Environment(loader=FileSystemLoader(TEMPLATES), autoescape=select_autoescape(["html", "xml"]))
        _jinja.globals.update(url_for=url_for, get_flashed_messages=lambda *a, **k: [])
    return _jinja


def render_template(name, **ctx):
    """Most pages are drawn by the Next.js website, from the old templates' own HTML: the old route code runs
    unchanged here and answers with which template it chose and its values. The folders in RENDERED are
    rendered here, with the same values the old app gave them (its context processors too)."""
    # the app asks for a page's values, not its HTML (X-Eschool-Context: 1), and draws the screen itself
    if name.startswith(RENDERED) and request.headers.get("X-Eschool-Context") != "1":
        values = {}
        for fn in CONTEXT_PROCESSORS:
            values.update(fn() or {})
        values.update(session=session, request=request, config={})
        values.update(ctx)
        html = _jinja_env().get_template(name).render(**values)
        r = Response(html, mimetype="text/html")
        # the old after_request hooks that added to every signed-in page (saved browser data; the calls, time-zone
        # and attach-a-document scripts), as /page-extras does for the pages the website builds
        from app.legacy import oldapp
        r = oldapp.add_call_script_to_pages(oldapp.add_storage_sync_to_pages(r))
        r.headers[TEMPLATE_HEADER] = name
        r.headers["X-Eschool-Rendered"] = "1"
        return r
    r = Response(dumps({"template": name, "context": _plain(ctx)}), mimetype="application/json")
    r.headers[TEMPLATE_HEADER] = name
    return r


def render_template_string(source, **ctx):
    """Pages the old code wrote inline (a profile someone keeps private, a parent's "no profile" note, the profile
    inside the parent layout): rendered here with the same values as render_template. The app asks for the values
    instead (X-Eschool-Context: 1) and gets which of these pages it is: Profile/parent, Profile/private,
    Profile/preview, or the profile itself (Learner/profile.html or Teacher/teacher-profile.html)."""
    if request.headers.get("X-Eschool-Context") == "1":
        from app.legacy import oldapp
        kinds = {"NO_PARENT_PROFILE_PAGE": "Profile/parent", "PRIVATE_PROFILE_PAGE": "Profile/private",
                 "PREVIEW_PROFILE_PAGE": "Profile/preview"}
        name = next((v for k, v in kinds.items() if getattr(oldapp, k, None) == source), None)
        if name is None:
            name = "Teacher/teacher-profile.html" if ctx.get("profile_role") == "teacher" else "Learner/profile.html"
        r = Response(dumps({"template": name, "context": _plain(ctx)}), mimetype="application/json")
        r.headers[TEMPLATE_HEADER] = name
        return r
    values = {}
    for fn in CONTEXT_PROCESSORS:
        values.update(fn() or {})
    values.update(session=session, request=request, config={})
    values.update(ctx)
    r = Response(_jinja_env().from_string(source).render(**values), mimetype="text/html")
    from app.legacy import oldapp
    r = oldapp.add_call_script_to_pages(oldapp.add_storage_sync_to_pages(r))
    r.headers[TEMPLATE_HEADER] = "inline"
    r.headers["X-Eschool-Rendered"] = "1"
    return r


def send_from_directory(directory, path, **kwargs):
    from app.legacy.routes import file_response
    return file_response(os.path.join(directory, path), **kwargs)


def send_file(path_or_file, mimetype=None, as_attachment=False, download_name=None, **kwargs):
    from app.legacy.routes import file_response
    return file_response(path_or_file, mimetype=mimetype, as_attachment=as_attachment, download_name=download_name)


def flash(*a, **k):
    pass


# ------------------------------------------------------------------ email (Flask-Mail's Message and Mail)


class Message:
    """Flask-Mail's Message: the old code builds emails with it (contact form, password reset)."""

    def __init__(self, subject="", recipients=None, body=None, html=None, sender=None, reply_to=None, cc=None, bcc=None, **_):
        self.subject, self.recipients, self.body, self.html = subject, list(recipients or []), body, html
        self.sender, self.reply_to, self.cc, self.bcc = sender, reply_to, list(cc or []), list(bcc or [])


class Mail:
    """Flask-Mail's Mail: sends through the SMTP server in app.config (MAIL_SERVER, MAIL_PORT, MAIL_USE_TLS,
    MAIL_USERNAME, MAIL_PASSWORD), like the old app."""

    def __init__(self, app=None):
        self.app = app

    def send(self, msg: Message):
        import smtplib
        from email.message import EmailMessage
        cfg = (self.app or app).config
        em = EmailMessage()
        em["Subject"] = msg.subject
        em["From"] = msg.sender or cfg.get("MAIL_DEFAULT_SENDER") or cfg.get("MAIL_USERNAME")
        em["To"] = ", ".join(msg.recipients)
        if msg.cc:
            em["Cc"] = ", ".join(msg.cc)
        if msg.reply_to:
            em["Reply-To"] = msg.reply_to
        em.set_content(msg.body or "")
        if msg.html:
            em.add_alternative(msg.html, subtype="html")
        with smtplib.SMTP(cfg.get("MAIL_SERVER", "smtp.gmail.com"), int(cfg.get("MAIL_PORT", 587)), timeout=20) as s:
            if cfg.get("MAIL_USE_TLS", True):
                s.starttls()
            if cfg.get("MAIL_USERNAME"):
                s.login(cfg["MAIL_USERNAME"], cfg.get("MAIL_PASSWORD", ""))
            s.send_message(em, to_addrs=msg.recipients + msg.cc + msg.bcc)


# ------------------------------------------------------------------ the old `app` object


class _Logger:
    def __init__(self):
        self._log = logging.getLogger("eschool.legacy")

    def __getattr__(self, name):
        return getattr(self._log, name)


class LegacyApp:
    """Collects @app.route / hooks from the old code. app/legacy/routes.py serves them."""

    def __init__(self):
        self.routes: list[tuple[str, list[str], Any, str]] = []
        self.before: list = []
        self.after: list = []
        # the old app's email settings (same names), read from the environment
        self.config: dict = {
            "MAIL_SERVER": os.environ.get("MAIL_SERVER", "smtp.gmail.com"),
            "MAIL_PORT": int(os.environ.get("MAIL_PORT", "587")),
            "MAIL_USE_TLS": os.environ.get("MAIL_USE_TLS", "1") not in ("0", "false", "False"),
            "MAIL_USERNAME": os.environ.get("MAIL_USERNAME", ""),
            "MAIL_PASSWORD": os.environ.get("MAIL_PASSWORD", ""),
        }
        self.config["MAIL_DEFAULT_SENDER"] = os.environ.get("MAIL_DEFAULT_SENDER", self.config["MAIL_USERNAME"])
        self.logger = _Logger()
        self.static_folder = os.environ.get("LEGACY_STATIC_DIR", os.path.join(os.path.dirname(__file__), "..", "..", "content"))
        self.secret_key = os.environ.get("JWT_SECRET", "")
        self.json = SimpleNamespace(sort_keys=True)
        # the old admin sidebar lists a page only if its template file exists (_admin_template_exists)
        self.root_path = os.path.dirname(__file__)
        self.template_folder = os.path.join(os.path.dirname(__file__), "templates")

    @property
    def jinja_env(self):
        return _jinja_env()

    @property
    def jinja_loader(self):
        return _jinja_env().loader

    def route(self, rule, methods=None, **options):
        def deco(fn):
            self.routes.append((rule, [m.upper() for m in (methods or ["GET"])], fn, options.get("endpoint") or fn.__name__))
            return fn
        return deco

    def add_url_rule(self, rule, endpoint=None, view_func=None, methods=None, **options):
        # the old app added its admin pages in a loop (ADMIN_PAGE_ROUTES), each with its own endpoint name
        self.routes.append((rule, [m.upper() for m in (methods or ["GET"])], view_func, endpoint or view_func.__name__))

    def get(self, rule, **o):
        return self.route(rule, methods=["GET"], **o)

    def post(self, rule, **o):
        return self.route(rule, methods=["POST"], **o)

    def before_request(self, fn):
        self.before.append(fn)
        return fn

    def after_request(self, fn):
        self.after.append(fn)
        return fn

    def context_processor(self, fn):
        # the old app's shared template values (CURRENCY, the avatar, the country name...), for pages rendered here
        CONTEXT_PROCESSORS.append(fn)
        return fn

    def errorhandler(self, *a):
        return lambda fn: fn

    def teardown_appcontext(self, fn):
        return fn

    def app_context(self):
        import contextlib
        return contextlib.nullcontext()


app = LegacyApp()
current_app = app


# Where the old code saved profile photos ('static/uploads' next to the old app). Here: the uploads volume, so a
# rebuild keeps them; they are served at the old address, /static/uploads/... (app/main.py).
UPLOAD_FOLDER = os.environ.get("LEGACY_UPLOAD_FOLDER", os.path.join(os.path.dirname(__file__), "uploads", "static"))
os.makedirs(os.path.join(UPLOAD_FOLDER, "avatars"), exist_ok=True)

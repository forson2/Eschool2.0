"""Ports the old public pages (templates/Home/*.html on fronten.html) into the website as the old HTML itself.

The old route code still decides which page to show and with what (it runs on the API and answers with the
template's name and values). This tool renders each template with Jinja, the way Flask did, once for each
case the page can be in, with live values left as markers that web/src/legacy/pages/fill.ts fills in:

  @@text:NAME@@           a value written into the page (escaped like Jinja did)
  @@num:KEY@@ / @@numc:KEY@@   a number from home_stats, plain / with thousands commas (KEY like
                               "students" or "subjects.Biology.courses")

Every <style> and <script> stays where it was. The only change: Google Fonts and Font Awesome come from this
site (same files) instead of the CDNs.

    python tools/port_pages.py /path/to/old/templates
"""
import ast
import hashlib
import itertools
import json
import re
import shutil
import sys
from pathlib import Path

from jinja2 import Environment, FileSystemLoader
from jinja2.filters import do_int

ROOT = Path(__file__).resolve().parent.parent
OLD = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/oldapp/templates")
OLD_APP = OLD.parent / "backen.py"
OUT = ROOT / "web" / "src" / "legacy" / "pages"
FONTS = ROOT / "web" / "public" / "vendor" / "fonts"
FONTSOURCE = ROOT / "web" / "node_modules" / "@fontsource"
OUT.mkdir(parents=True, exist_ok=True)

# page -> how the old route can render it. "vars": the values the template tests with {% if %}, and every case
# the old code produces (True = has a value). "texts": values only written into the page (always markers).
PAGES = {
    "Home/aboutus.html": {"path": "/aboutus", "signed": [False, True]},
    "Home/services.html": {"path": "/services", "signed": [False, True]},
    "Home/earn.html": {"path": "/earn", "signed": [False, True]},
    "Home/contact.html": {"path": "/contact", "signed": [False, True]},
    "Home/support.html": {"path": "/support", "signed": [False]},
    "Home/intro.html": {"path": "/intro", "signed": [False]},
    "Home/forgot_password.html": {
        "path": "/forgot-password", "signed": [False], "texts": ["email"],
        "vars": [{"sent": False, "error": False}, {"sent": False, "error": True}, {"sent": True, "error": False}],
    },
    "Home/reset_password.html": {
        "path": "/reset-password/token", "signed": [False, True], "texts": ["email"],
        "vars": [{"invalid": True, "error": False}, {"invalid": False, "error": False}, {"invalid": False, "error": True}],
    },
}


class Text(str):
    """A string value of the page: renders as its marker."""


class Num:
    """A number from home_stats: survives |int and '{:,}'.format() as a marker."""

    def __init__(self, key):
        self.key = key

    def __bool__(self):
        return True

    def __str__(self):
        return f"@@num:{self.key}@@"

    def __format__(self, spec):
        return f"@@numc:{self.key}@@" if "," in spec else str(self)


class Stats(dict):
    """home_stats (or one subject's numbers in it): every value becomes a Num marker."""

    def __init__(self, prefix=""):
        super().__init__()
        self.prefix = prefix

    def __bool__(self):          # `(hs.get('subjects') or {})` must keep it, not fall back to {}
        return True

    def get(self, key, default=None):
        if self.prefix == "" and key == "subjects":
            return Subjects()
        return Num(self.prefix + key)


class Subjects(dict):
    def __bool__(self):
        return True

    def get(self, name, default=None):
        return Stats(f"subjects.{name}.")


def _int(value, default=0, base=10):
    return value if isinstance(value, Num) else do_int(value, default, base)


def endpoints() -> dict:
    """url_for: endpoint name -> path, from the old app's @app.route lines."""
    out = {}
    tree = ast.parse(OLD_APP.read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef):
            for d in node.decorator_list:
                if isinstance(d, ast.Call) and getattr(d.func, "attr", "") == "route" and d.args \
                        and isinstance(d.args[0], ast.Constant):
                    out.setdefault(node.name, d.args[0].value)
    return out


ROUTES = endpoints()


def url_for(endpoint, **values):
    rule = ROUTES.get(endpoint, "/" + endpoint)
    return re.sub(r"<(?:\w+:)?(\w+)>", lambda m: str(values.pop(m.group(1), "")), rule)


class Req:
    def __init__(self, path):
        self.path, self.args, self.endpoint = path, {}, None


env = Environment(loader=FileSystemLoader(str(OLD)), autoescape=True)
env.filters["int"] = _int


# fonts: the same Google font files, from this site (tools/localfonts.py)
from localfonts import local_font_css  # noqa: E402


def localize(html: str) -> str:
    html = html.replace("https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css",
                        "/vendor/fontawesome-6.4.0/css/all.min.css")
    html = re.sub(r'https://fonts\.googleapis\.com/css2\?[^"\']+', lambda m: local_font_css(m.group(0)), html)
    html = re.sub(r'\s*<link rel="preconnect" href="https://fonts\.g[^>]*>', "", html)
    left = re.findall(r"https://(?:fonts\.g|cdnjs)[^\"' ]*", html)
    if left:
        raise SystemExit(f"a CDN address is left: {left[:3]}")
    return html


def render(template: str, path: str, signed: bool, values: dict, texts: list) -> str:
    ctx = {
        "request": Req(path),
        "session": {"user_id": 1, "role": "student"} if signed else {},
        "url_for": url_for,
        "home_stats": Stats(),
        "get_flashed_messages": lambda *a, **k: [],
    }
    for k in texts:
        ctx[k] = Text(f"@@text:{k}@@")
    for k, on in values.items():
        if k == "sent":
            ctx[k] = bool(on)
        else:
            ctx[k] = Text(f"@@text:{k}@@") if on else ""
    html = env.get_template(template).render(**ctx)
    left = re.findall(r"\{\{.*?\}\}|\{%.*?%\}", html)
    if left:
        raise SystemExit(f"{template}: Jinja left over: {left[:3]}")
    return localize(html)


def variant_key(signed: bool, values: dict) -> str:
    return "|".join([f"signed={int(signed)}"] + [f"{k}={int(bool(v))}" for k, v in sorted(values.items())])


for template, cfg in PAGES.items():
    cases = cfg.get("vars") or [{}]
    variants = {}
    for signed, values in itertools.product(cfg["signed"], cases):
        variants[variant_key(signed, values)] = render(template, cfg["path"], signed, values, cfg.get("texts", []))
    stem = Path(template).stem
    name = "".join(w.capitalize() for w in re.split(r"[_-]", stem))
    markers = sorted(set(re.findall(r"@@(text|num|numc):([\w. ]+)@@", "".join(variants.values()))))
    (OUT / f"{name}.ts").write_text(
        f"// Generated by tools/port_pages.py from the old templates/{template}. DO NOT EDIT BY HAND.\n"
        f"// The old page's HTML, unchanged, for each case it can be in; markers are filled by fill.ts.\n"
        f"export const TEMPLATE = {json.dumps(template)};\n"
        f"export const VARS = {json.dumps(sorted(cases[0].keys()))};\n"
        f"export const VARIANTS: Record<string, string> = {json.dumps(variants, ensure_ascii=False, indent=0)};\n",
        encoding="utf-8")
    print(f"{template}: {len(variants)} case(s), {sum(map(len, variants.values()))//1024} KB, markers {[m[1] for m in markers][:8]}")

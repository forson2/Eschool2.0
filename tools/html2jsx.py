"""Converts the old Jinja/HTML markup into JSX without changing what the browser builds.

    python tools/html2jsx.py input.html > output.jsx-fragment

Renames attributes React needs renamed (class -> className, stroke-width -> strokeWidth, ...),
turns style="" into style objects, keeps text and whitespace exactly, and escapes { } for JSX.
Jinja tags must be replaced by the caller before converting (they are left as text otherwise).
"""
import json
import re
import sys
from html import unescape
from html.parser import HTMLParser

NO_TEXT = {"select", "table", "thead", "tbody", "tfoot", "tr", "colgroup", "optgroup"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

RENAME = {
    "class": "className", "for": "htmlFor", "tabindex": "tabIndex", "readonly": "readOnly",
    "maxlength": "maxLength", "minlength": "minLength", "autocomplete": "autoComplete",
    "autofocus": "autoFocus", "novalidate": "noValidate", "crossorigin": "crossOrigin",
    "colspan": "colSpan", "rowspan": "rowSpan", "enctype": "encType", "accept-charset": "acceptCharset",
    "http-equiv": "httpEquiv", "srcset": "srcSet", "spellcheck": "spellCheck", "contenteditable": "contentEditable",
    "inputmode": "inputMode", "defaultvalue": "defaultValue", "defaultchecked": "defaultChecked", "enterkeyhint": "enterKeyHint", "datetime": "dateTime",
    # SVG
    "viewbox": "viewBox", "preserveaspectratio": "preserveAspectRatio", "gradientunits": "gradientUnits",
    "gradienttransform": "gradientTransform", "patternunits": "patternUnits", "stddeviation": "stdDeviation",
    "xlink:href": "xlinkHref", "xmlns:xlink": "xmlnsXlink", "xml:space": "xmlSpace",
}
for a in ("stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset",
          "stroke-opacity", "stroke-miterlimit", "fill-opacity", "fill-rule", "clip-rule", "clip-path",
          "stop-color", "stop-opacity", "font-family", "font-size", "font-weight", "text-anchor",
          "letter-spacing", "dominant-baseline", "flood-color", "flood-opacity", "color-interpolation-filters",
          "shape-rendering", "vector-effect", "marker-end", "marker-start", "paint-order"):
    RENAME[a] = re.sub(r"-(\w)", lambda m: m.group(1).upper(), a)

BOOLEAN = {"required", "disabled", "checked", "selected", "hidden", "multiple", "autofocus", "novalidate",
           "readonly", "open", "defer", "async", "playsinline", "muted", "loop", "controls"}
# React wants defaultValue / defaultChecked / defaultSelected on uncontrolled form fields
FORM_DEFAULTS = {("input", "value"): "defaultValue", ("textarea", "value"): "defaultValue",
                 ("input", "checked"): "defaultChecked"}


def style_obj(css: str) -> str:
    out = {}
    for part in css.split(";"):
        if ":" not in part:
            continue
        k, v = part.split(":", 1)
        k, v = k.strip(), v.strip()
        if not k:
            continue
        if not k.startswith("--"):
            k = re.sub(r"-(\w)", lambda m: m.group(1).upper(), k)
            if k.startswith("Ms"):
                k = "ms" + k[2:]
        out[k] = v
    return "{" + json.dumps(out, ensure_ascii=False) + "}"


TOKEN = re.compile(r"@@(\w+):([^@]*)@@")


def js_string(v: str) -> str:
    """A JS string literal; @@kind:key@@ markers become T("kind", "key") calls."""
    lit = json.dumps(v, ensure_ascii=False)
    if "@@" not in v:
        return lit
    return TOKEN.sub(lambda m: '" + T(' + json.dumps(m.group(1)) + ", " + json.dumps(m.group(2)) + ') + "', lit)


def text_jsx(s: str) -> str:
    """Text exactly as the browser would show it. Braces and < > are escaped for JSX."""
    if not s:
        return ""
    if s.strip() == "":
        # keep the whitespace node the browser sees (it affects inline layout)
        return "{" + json.dumps(" " if "\n" not in s else s) + "}" if s else ""
    return "{" + js_string(unescape(s)) + "}"


class Conv(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.out = []
        self.stack = []
        self._buf = ""

    def flush(self):
        if self._buf and self._buf.strip() == "" and self.stack and self.stack[-1] in NO_TEXT:
            self._buf = ""
        if self._buf:
            self.out.append(text_jsx(self._buf))
            self._buf = ""

    def attrs(self, tag, attrs):
        parts = []
        for k, v in attrs:
            lk = k.lower()
            if lk == "style":
                parts.append(f"style={style_obj(v or '')}")
                continue
            name = FORM_DEFAULTS.get((tag, lk)) or RENAME.get(lk, k if (lk.startswith(("data-", "aria-")) or ":" in k) else lk)
            if tag == "option" and lk == "selected":
                continue  # set on <select defaultValue> by the caller
            if v is None:
                if lk in BOOLEAN or name in ("defaultChecked",):
                    parts.append(name)
                else:
                    parts.append(f'{name}=""')
                continue
            v = unescape(v)
            if name.startswith("{") or v.startswith("{") and v.endswith("}") and "JSX:" in v:
                parts.append(f"{name}={v}")
            elif v.startswith("JSX:"):
                parts.append(f"{name}={{{v[4:]}}}")
            elif "@@" in v:
                parts.append(f"{name}={{{js_string(v)}}}")
            else:
                parts.append(f"{name}={json.dumps(v, ensure_ascii=False)}")
        return (" " + " ".join(parts)) if parts else ""

    def handle_starttag(self, tag, attrs):
        self.flush()
        if tag in ("script", "style"):
            raise ValueError(f"<{tag}> must be removed before converting")
        self.out.append(f"<{tag}{self.attrs(tag, attrs)}" + (" />" if tag in VOID else ">"))
        if tag not in VOID:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.flush()
        self.out.append(f"<{tag}{self.attrs(tag, attrs)} />")

    def handle_endtag(self, tag):
        self.flush()
        if tag in VOID:
            return
        while self.stack:
            top = self.stack.pop()
            self.out.append(f"</{top}>")
            if top == tag:
                break

    def handle_data(self, data):
        self._buf += data

    def handle_entityref(self, name):
        self._buf += f"&{name};"

    def handle_charref(self, name):
        self._buf += f"&#{name};"

    def handle_comment(self, data):
        self.flush()
        if data.startswith("JSX:"):          # {/* ... */} or raw JSX the caller wants placed here
            self.out.append(data[4:])
        # other comments are dropped (the browser doesn't show them)


def convert(html: str) -> str:
    c = Conv()
    c.feed(html)
    c.close()
    c.flush()
    return "".join(c.out)


if __name__ == "__main__":
    print(convert(open(sys.argv[1], encoding="utf-8").read()))

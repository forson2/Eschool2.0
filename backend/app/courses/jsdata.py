"""Reads the old course files (static/courses/<country>/<file>.js) as data, without running them.

A course file is one statement, `(window.ESCHOOL_COURSES = window.ESCHOOL_COURSES || []).push({...});`,
whose argument is a plain JavaScript object: unquoted keys, '...' "..." and `...` strings, comments,
trailing commas, numbers, true/false/null, and strings joined with +. That is all this reader accepts;
anything else is an error naming the file and position, so a course file never half-loads.
"""
from __future__ import annotations

import re

_TOKEN = re.compile(r"""
    (?P<ws>\s+|//[^\n]*|/\*.*?\*/)
  | (?P<str>'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)
  | (?P<num>-?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?))
  | (?P<name>[A-Za-z_$][\w$]*)
  | (?P<punct>[{}\[\](),:+;.=|])
""", re.S | re.X)

_ESC = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}


class CourseFileError(ValueError):
    pass


def _unquote(s: str) -> str:
    body, out, i = s[1:-1], [], 0
    while i < len(body):
        ch = body[i]
        if ch != "\\":
            out.append(ch)
            i += 1
            continue
        nxt = body[i + 1] if i + 1 < len(body) else ""
        if nxt in _ESC and not (nxt == "0" and body[i + 2:i + 3].isdigit()):
            out.append(_ESC[nxt])
            i += 2
        elif nxt == "x":
            out.append(chr(int(body[i + 2:i + 4], 16)))
            i += 4
        elif nxt == "u":
            if body[i + 2:i + 3] == "{":
                end = body.index("}", i)
                out.append(chr(int(body[i + 3:end], 16)))
                i = end + 1
            else:
                code = int(body[i + 2:i + 6], 16)
                i += 6
                if 0xD800 <= code < 0xDC00 and body[i:i + 2] == "\\u":   # a surrogate pair
                    low = int(body[i + 2:i + 6], 16)
                    code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00)
                    i += 6
                out.append(chr(code))
        elif nxt in "\r\n":            # a line continuation
            i += 2 + (nxt == "\r" and body[i + 2:i + 3] == "\n")
        else:
            out.append(nxt)
            i += 2
    text = "".join(out)
    return text.replace("\r\n", "\n") if s[0] == "`" else text


def _tokens(text: str):
    pos, n = 0, len(text)
    while pos < n:
        m = _TOKEN.match(text, pos)
        if not m:
            raise CourseFileError(f"unexpected text at {pos}: {text[pos:pos + 40]!r}")
        pos = m.end()
        kind = m.lastgroup
        if kind != "ws":
            yield kind, m.group(), m.start()


class _Parser:
    def __init__(self, text: str):
        self.toks = list(_tokens(text))
        self.i = 0

    def peek(self):
        return self.toks[self.i] if self.i < len(self.toks) else ("eof", "", -1)

    def take(self, value=None):
        tok = self.peek()
        if value is not None and tok[1] != value:
            raise CourseFileError(f"expected {value!r} at {tok[2]}, found {tok[1]!r}")
        self.i += 1
        return tok

    def value(self):
        kind, val, at = self.peek()
        if val == "{":
            return self.obj()
        if val == "[":
            return self.arr()
        if kind == "str":
            parts = [_unquote(self.take()[1])]
            while self.peek()[1] == "+" and self.toks[self.i + 1][0] == "str":
                self.take("+")
                parts.append(_unquote(self.take()[1]))
            return "".join(parts)
        if kind == "num":
            self.take()
            if val.lower().startswith(("0x", "-0x")):
                return int(val, 16)
            return float(val) if re.search(r"[.eE]", val) else int(val)
        if kind == "name" and val in ("true", "false", "null", "undefined"):
            self.take()
            return {"true": True, "false": False}.get(val)
        raise CourseFileError(f"unexpected {val!r} at {at}")

    def obj(self):
        self.take("{")
        out = {}
        while self.peek()[1] != "}":
            kind, key, at = self.take()
            if kind == "str":
                key = _unquote(key)
            elif kind not in ("name", "num"):
                raise CourseFileError(f"bad key {key!r} at {at}")
            self.take(":")
            out[key] = self.value()
            if self.peek()[1] == ",":
                self.take(",")
            elif self.peek()[1] != "}":
                raise CourseFileError(f"expected , or }} at {self.peek()[2]}")
        self.take("}")
        return out

    def arr(self):
        self.take("[")
        out = []
        while self.peek()[1] != "]":
            out.append(self.value())
            if self.peek()[1] == ",":
                self.take(",")
            elif self.peek()[1] != "]":
                raise CourseFileError(f"expected , or ] at {self.peek()[2]}")
        self.take("]")
        return out


_PUSH = re.compile(r"\(\s*window\.ESCHOOL_COURSES\s*=\s*window\.ESCHOOL_COURSES\s*\|\|\s*\[\s*\]\s*\)\s*\.push\s*\(")


def parse_course_file(text: str) -> list[dict]:
    """The course objects one file adds (usually one)."""
    out = []
    for m in _PUSH.finditer(text):
        p = _Parser(text[m.end():])
        while True:
            out.append(p.value())
            if p.peek()[1] == ",":
                p.take(",")
                if p.peek()[1] == ")":
                    break
                continue
            break
        p.take(")")
    if not out:
        raise CourseFileError("no ESCHOOL_COURSES.push(...) found")
    return out

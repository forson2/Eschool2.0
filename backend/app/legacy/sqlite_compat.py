"""A stand-in for Python's `sqlite3` module that runs the old app's SQL on PostgreSQL.

The old endpoints were written for SQLite (`sqlite3.connect('users.db')`, `?` parameters,
`INSERT OR IGNORE`, `datetime('now', '-7 days')`, `cursor.lastrowid`, `PRAGMA table_info`...).
Code ported from the old app imports this module as `sqlite3`, so it runs unchanged and gives
the same answers:

- every `?` value is sent the way SQLite treats it: loosely typed (a number can be compared with
  text and the other way round), so `WHERE id = ?` works with 5 or '5', as before
- SQLite-only SQL is rewritten: INSERT OR IGNORE / OR REPLACE, datetime() and friends, LIKE (which
  ignores upper/lower case in SQLite), IS ?, LIMIT -1, CURRENT_TIMESTAMP, max(a, b) / min(a, b)
- after an error the connection keeps working, like SQLite (each statement runs in a savepoint)
- the tables are made by Alembic; CREATE TABLE IF NOT EXISTS / ALTER TABLE ADD COLUMN / PRAGMA
  table_info in the old code are answered from the real PostgreSQL tables

Tested against real SQLite in tests/test_sqlite_compat.py.
"""
from __future__ import annotations

import atexit
import datetime as _dt
import re
import threading
from decimal import Decimal
from functools import lru_cache

import psycopg
from psycopg import errors as pg_errors
from psycopg_pool import ConnectionPool

from app.core.config import get_settings

# ------------------------------------------------------------------ exceptions (same names as sqlite3)


class Error(Exception):
    pass


class DatabaseError(Error):
    pass


class OperationalError(DatabaseError):
    pass


class IntegrityError(DatabaseError):
    pass


class ProgrammingError(DatabaseError):
    pass


Warning = Warning  # noqa: A001  (sqlite3 has it too)
PARSE_DECLTYPES = 1
PARSE_COLNAMES = 2

# ------------------------------------------------------------------ rows


class Row(tuple):
    """Like sqlite3.Row: row[0], row['name'] (any case), row.keys(), dict(row)."""

    _names: tuple[str, ...] = ()

    def __new__(cls, names, values):
        r = super().__new__(cls, values)
        r._names = names
        return r

    def keys(self):
        return list(self._names)

    def __getitem__(self, key):
        if isinstance(key, str):
            low = key.lower()
            for i, n in enumerate(self._names):
                if n.lower() == low:
                    return tuple.__getitem__(self, i)
            raise IndexError("No item with that key")
        return tuple.__getitem__(self, key)


# ------------------------------------------------------------------ connection pool

_pool: ConnectionPool | None = None
_pool_lock = threading.Lock()


def _dsn() -> str:
    url = get_settings().database_url
    return re.sub(r"^postgresql\+psycopg://", "postgresql://", url)


def pool() -> ConnectionPool:
    global _pool
    with _pool_lock:
        if _pool is None:
            _pool = ConnectionPool(
                _dsn(), min_size=1, max_size=20, open=True,
                kwargs={"autocommit": False, "options": "-c TimeZone=UTC"},
            )
    return _pool


atexit.register(lambda: reset_pool())


def reset_pool() -> None:
    """For tests that change DATABASE_URL."""
    global _pool
    with _pool_lock:
        if _pool is not None:
            _pool.close()
        _pool = None
    _schema.cache_clear()
    _names.cache_clear() if '_names' in globals() else None


# ------------------------------------------------------------------ schema facts (cached)


@lru_cache(maxsize=1)
def _schema() -> dict:
    """{table: {"cols": [(name, type, notnull, default)], "pk": [cols], "serial": col|None, "uniques": [[cols]]}}"""
    with pool().connection() as c:
        cols = c.execute("""
            SELECT table_name, column_name, data_type, is_nullable, column_default
            FROM information_schema.columns WHERE table_schema = 'public'
            ORDER BY table_name, ordinal_position""").fetchall()
        cons = c.execute("""
            SELECT t.relname, i.indisprimary, array_agg(a.attname ORDER BY k.ord)
            FROM pg_index i
            JOIN pg_class t ON t.oid = i.indrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = 'public'
            JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) ON true
            JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
            WHERE i.indisunique AND i.indpred IS NULL AND i.indexprs IS NULL
            GROUP BY t.relname, i.indexrelid, i.indisprimary""").fetchall()
        idx = {r[0] for r in c.execute("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'").fetchall()}
        c.rollback()
    out: dict = {}
    for t, col, typ, nullable, dflt in cols:
        e = out.setdefault(t, {"cols": [], "pk": [], "serial": None, "uniques": []})
        e["cols"].append((col, typ, nullable == "NO", dflt))
        if dflt and "nextval(" in dflt and col != "rowid":
            e["serial"] = col
    for t, primary, names in cons:
        if t in out:
            names = list(names)
            if primary:
                out[t]["pk"] = names
                out[t]["uniques"].insert(0, names)
            else:
                out[t]["uniques"].append(names)
    out["__indexes__"] = idx
    return out


def _table(name: str) -> dict | None:
    return _schema().get(name.strip('"').lower())


# ------------------------------------------------------------------ SQL rewriting

_WORD = re.compile(r"[A-Za-z_][A-Za-z_0-9]*")
_RENAME = {"datetime": "sqlite_datetime", "date": "sqlite_date", "time": "sqlite_time",
           "strftime": "sqlite_strftime", "julianday": "sqlite_julianday", "round": "sqlite_round",
           "ifnull": "coalesce"}


def _tokens(sql: str):
    """Yields (kind, text): 'str' for '...' literals, 'id' for "..." names, 'code' otherwise."""
    i, n, buf = 0, len(sql), []
    while i < n:
        ch = sql[i]
        if ch in ("'", '"'):
            if buf:
                yield "code", "".join(buf); buf = []
            j = i + 1
            while j < n:
                if sql[j] == ch:
                    if j + 1 < n and sql[j + 1] == ch:
                        j += 2; continue
                    break
                j += 1
            yield ("str" if ch == "'" else "id"), sql[i:j + 1]
            i = j + 1
        elif ch == "-" and sql[i:i + 2] == "--":
            j = sql.find("\n", i)
            j = n if j < 0 else j
            i = j            # comments are dropped
        else:
            buf.append(ch); i += 1
    if buf:
        yield "code", "".join(buf)


def _split_args(s: str, start: int) -> tuple[int, int]:
    """For s[start] == '(' returns (index of matching ')', number of top-level arguments)."""
    depth, args, i, quote = 0, 1, start, None
    while i < len(s):
        ch = s[i]
        if quote:
            if ch == quote:
                quote = None
        elif ch in ("'", '"'):
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return i, args
        elif ch == "," and depth == 1:
            args += 1
        i += 1
    return len(s) - 1, args


PH = "\x00?\x00"


@lru_cache(maxsize=1)
def _names() -> frozenset:
    """Every table and column name: a "..." that isn't one of these is a string in SQLite."""
    s = _schema()
    names = set()
    for t, e in s.items():
        if t.startswith("__"):
            continue
        names.add(t)
        names.update(c for c, *_ in e["cols"])
    names.update({"sqlite_master", "excluded"})
    return frozenset(names)   # a placeholder that can't appear in SQL text


@lru_cache(maxsize=4096)
def translate(sql: str) -> str:
    """SQLite SQL -> PostgreSQL SQL. `?` become PH markers (filled in by _fill)."""
    out = []
    for kind, text in _tokens(sql):
        if kind == "id" and text[1:-1].lower() not in _names():
            out.append("'" + text[1:-1].replace('""', '"').replace("'", "''") + "'")
            continue
        if kind != "code":
            out.append(text)
            continue
        t = text.replace("?", PH)
        t = re.sub(r"\bINSERT\s+OR\s+IGNORE\s+INTO\b", "INSERT INTO", t, flags=re.I)
        t = re.sub(r"\bNOT\s+LIKE\b", "NOT ILIKE", t, flags=re.I)
        t = re.sub(r"(?<!NOT )\bLIKE\b", "ILIKE", t, flags=re.I)
        t = re.sub(r"(?<!I)\bILIKE\b", "ILIKE", t)
        t = re.sub(r"\bIS\s+NOT\s+" + re.escape(PH), "IS DISTINCT FROM " + PH, t, flags=re.I)
        t = re.sub(r"\bIS\s+" + re.escape(PH), "IS NOT DISTINCT FROM " + PH, t, flags=re.I)
        # a IS b / a IS NOT b between two columns (SQLite's null-safe compare)
        t = re.sub(r"\bIS\s+NOT\s+(?!NULL\b|DISTINCT\b|TRUE\b|FALSE\b)(?=[A-Za-z_\"(])", "IS DISTINCT FROM ", t, flags=re.I)
        t = re.sub(r"\bIS\s+(?!NOT\b|NULL\b|DISTINCT\b|TRUE\b|FALSE\b)(?=[A-Za-z_\"(])", "IS NOT DISTINCT FROM ", t, flags=re.I)
        t = re.sub(r"\bCURRENT_TIMESTAMP\b", "sqlite_datetime('now')", t, flags=re.I)
        t = re.sub(r"\bCURRENT_DATE\b", "sqlite_date('now')", t, flags=re.I)
        t = re.sub(r"\bLIMIT\s+-1\b", "LIMIT ALL", t, flags=re.I)
        t = re.sub(r"\blast_insert_rowid\s*\(\s*\)", "lastval()", t, flags=re.I)

        def rename(m):
            w = m.group(1)
            return _RENAME[w.lower()] + "("
        t = re.sub(r"\b(datetime|date|time|strftime|julianday|round|ifnull)\s*\(", rename, t, flags=re.I)
        out.append(t)
    s = "".join(out)
    if re.search(r"\bINSERT\s+OR\s+IGNORE\b", sql, re.I):
        s = _append_before_returning(s, " ON CONFLICT DO NOTHING")
    # scalar max(a, b) / min(a, b) -> greatest / least (one argument = the aggregate)
    s = _scalar_minmax(s)
    s = _qualify_upsert(s)
    return s


def _qualify_upsert(s: str) -> str:
    m = re.search(r'^\s*INSERT\s+INTO\s+"?(\w+)"?', s, re.I)
    u = re.search(r"\bDO\s+UPDATE\s+SET\b", s, re.I)
    if not (m and u):
        return s
    table = m.group(1)
    t = _table(table)
    if not t:
        return s
    cols = {c for c, *_ in t["cols"]}
    head, tail = s[:u.end()], s[u.end():]
    end = re.search(r"\b(WHERE|RETURNING)\b", tail, re.I)
    body, rest = (tail[:end.start()], tail[end.start():]) if end else (tail, "")
    parts = []
    for assign in _split_top(body):
        if "=" not in assign:
            parts.append(assign); continue
        lhs, rhs = assign.split("=", 1)
        rhs = re.sub(r'(?<![.\w"])("?)\b(\w+)\b\1(?!\s*\()',
                     lambda mm: f'"{table}"."{mm.group(2)}"' if mm.group(2).lower() in cols and mm.group(2).lower() != "excluded" else mm.group(0), rhs)
        parts.append(lhs + "=" + rhs)
    return head + " " + ", ".join(p.strip() for p in parts) + " " + rest


def _scalar_minmax(s: str) -> str:
    out, i = [], 0
    for m in re.finditer(r"\b(max|min)\s*\(", s, re.I):
        if m.start() < i:
            continue
        end, args = _split_args(s, m.end() - 1)
        out.append(s[i:m.start()])
        if args >= 2:
            out.append(("greatest" if m.group(1).lower() == "max" else "least") + "(")
        else:
            out.append(s[m.start():m.end()])
        i = m.end()
    out.append(s[i:])
    return "".join(out)


def _append_before_returning(s: str, clause: str) -> str:
    m = re.search(r"\bRETURNING\b", s, re.I)
    s = s.rstrip().rstrip(";")
    if m:
        return s[:m.start()] + clause + " " + s[m.start():]
    return s + clause


def _literal(v) -> str:
    """A Python value as an untyped SQL literal, so PostgreSQL fits it to the column like SQLite does."""
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "'1'" if v else "'0'"
    if isinstance(v, (int, float, Decimal)):
        if isinstance(v, float) and (v != v or v in (float("inf"), float("-inf"))):
            return "NULL"
        return "'" + repr(v) + "'" if isinstance(v, float) else "'" + str(v) + "'"
    if isinstance(v, (bytes, bytearray, memoryview)):
        return "'\\x" + bytes(v).hex() + "'"
    if isinstance(v, _dt.datetime):
        v = v.isoformat(" ")
    elif isinstance(v, (_dt.date, _dt.time)):
        v = v.isoformat()
    if not isinstance(v, str):
        raise ProgrammingError(f"Error binding parameter - probably unsupported type: {type(v).__name__}")
    if "\x00" in v:
        v = v.replace("\x00", "")
    return "'" + v.replace("'", "''") + "'"


def _fill(sql: str, params) -> str:
    parts = sql.split(PH)
    if params is None:
        params = ()
    if isinstance(params, dict):
        raise ProgrammingError("named parameters are not used by the old app")
    params = list(params)
    if len(parts) - 1 != len(params):
        raise ProgrammingError(f"Incorrect number of bindings supplied. The current statement uses {len(parts) - 1}, "
                               f"and there are {len(params)} supplied.")
    out = [parts[0]]
    for p, rest in zip(params, parts[1:]):
        out.append(_literal(p))
        out.append(rest)
    return "".join(out)


def _value(v):
    if isinstance(v, bool):
        return int(v)
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, memoryview):
        return bytes(v)
    return v


_PG_TO_SQLITE_TYPE = {"bigint": "INTEGER", "integer": "INTEGER", "text": "TEXT", "double precision": "REAL",
                      "bytea": "BLOB", "boolean": "INTEGER", "numeric": "REAL"}


def _sqlite_type_to_pg(t: str) -> str:
    t = (t or "").upper()
    if re.match(r"^(INTEGER|INT|BIGINT|BOOLEAN|BOOL)", t):
        return "BIGINT"
    if re.match(r"^(REAL|FLOAT|DOUBLE|NUMERIC)", t):
        return "DOUBLE PRECISION"
    if t.startswith("BLOB"):
        return "BYTEA"
    return "TEXT"


def _map_error(e: Exception) -> Exception:
    msg = str(e).split("\n")[0]
    if isinstance(e, pg_errors.UniqueViolation):
        return IntegrityError("UNIQUE constraint failed: " + msg)
    if isinstance(e, pg_errors.NotNullViolation):
        return IntegrityError("NOT NULL constraint failed: " + msg)
    if isinstance(e, psycopg.IntegrityError):
        return IntegrityError(msg)
    if isinstance(e, (pg_errors.UndefinedColumn,)):
        return OperationalError("no such column: " + msg)
    if isinstance(e, (pg_errors.UndefinedTable,)):
        return OperationalError("no such table: " + msg)
    if isinstance(e, psycopg.ProgrammingError):
        return OperationalError(msg)
    return OperationalError(msg)


# ------------------------------------------------------------------ cursor / connection


class Cursor:
    def __init__(self, conn: "Connection"):
        self.connection = conn
        self._rows: list = []
        self._pos = 0
        self.description = None
        self.rowcount = -1
        self.lastrowid = conn._lastrowid
        self.arraysize = 1

    # results -------------------------------------------------------
    def _set(self, names, rows):
        if names is None:
            self.description = None
            self._rows = []
        else:
            self.description = tuple((n, None, None, None, None, None, None) for n in names)
            rf = self.connection.row_factory
            if rf is Row:
                self._rows = [Row(tuple(names), tuple(_value(v) for v in r)) for r in rows]
            elif rf is not None:
                self._rows = [rf(self, tuple(_value(v) for v in r)) for r in rows]
            else:
                self._rows = [tuple(_value(v) for v in r) for r in rows]
        self._pos = 0

    def fetchone(self):
        if self._pos < len(self._rows):
            r = self._rows[self._pos]; self._pos += 1
            return r
        return None

    def fetchall(self):
        r = self._rows[self._pos:]; self._pos = len(self._rows)
        return r

    def fetchmany(self, size=None):
        size = size or self.arraysize
        r = self._rows[self._pos:self._pos + size]; self._pos += len(r)
        return r

    def __iter__(self):
        while True:
            r = self.fetchone()
            if r is None:
                return
            yield r

    def close(self):
        pass

    # running -------------------------------------------------------
    def execute(self, sql, params=()):
        self.connection._run(self, sql, params)
        return self

    def executemany(self, sql, seq):
        total = 0
        for p in seq:
            self.connection._run(self, sql, p)
            total += max(self.rowcount, 0)
        self.rowcount = total
        return self

    def executescript(self, script):
        for part in [p for p in script.split(";") if p.strip()]:
            self.connection._run(self, part, ())
        return self


class Connection:
    def __init__(self):
        self._pg = pool().getconn()
        self.row_factory = None
        self.isolation_level = ""
        self._lastrowid = 0
        self.total_changes = 0
        self._sp = 0
        self._closed = False

    # sqlite3.Connection API -------------------------------------------------
    def cursor(self):
        return Cursor(self)

    def execute(self, sql, params=()):
        return self.cursor().execute(sql, params)

    def executemany(self, sql, seq):
        return self.cursor().executemany(sql, seq)

    def executescript(self, script):
        return self.cursor().executescript(script)

    def commit(self):
        if not self._closed:
            self._pg.commit()

    def rollback(self):
        if not self._closed:
            self._pg.rollback()

    def close(self):
        if not self._closed:
            self._closed = True
            try:
                self._pg.rollback()       # like SQLite: what wasn't committed is dropped
            finally:
                pool().putconn(self._pg)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        # sqlite3's "with conn:" commits or rolls back, but does not close
        if exc_type is None:
            self.commit()
        else:
            self.rollback()
        return False

    def __del__(self):
        try:
            self.close()
        except Exception:
            pass

    # running statements -----------------------------------------------------
    def _pg_exec(self, cur: Cursor, sql: str, returning_pk: str | None = None):
        """Runs one statement in a savepoint, so an error doesn't spoil the connection (as in SQLite)."""
        if self._closed:
            raise ProgrammingError("Cannot operate on a closed database.")
        pgc = self._pg.cursor()
        for _ in range(8):
            try:
                pgc.execute("SAVEPOINT es_sp")
                pgc.execute(_GROUP_FIXES.get(sql, sql))
                break
            except pg_errors.GroupingError as e:
                pgc.execute("ROLLBACK TO SAVEPOINT es_sp")
                pgc.execute("RELEASE SAVEPOINT es_sp")
                fixed = _fix_grouping(_GROUP_FIXES.get(sql, sql), str(e))
                if not fixed:
                    raise _map_error(e) from None
                _GROUP_FIXES[sql] = fixed
            except pg_errors.UndefinedColumn as e:
                # SQLite lets HAVING use a name given in the SELECT list ("HAVING total > 0"); PostgreSQL doesn't
                pgc.execute("ROLLBACK TO SAVEPOINT es_sp")
                pgc.execute("RELEASE SAVEPOINT es_sp")
                fixed = _fix_having_alias(_GROUP_FIXES.get(sql, sql), str(e))
                if not fixed:
                    raise _map_error(e) from None
                _GROUP_FIXES[sql] = fixed
            except psycopg.Error as e:
                try:
                    pgc.execute("ROLLBACK TO SAVEPOINT es_sp")
                    pgc.execute("RELEASE SAVEPOINT es_sp")
                except psycopg.Error:
                    self._pg.rollback()
                raise _map_error(e) from None
        else:
            raise OperationalError("could not run: " + sql[:80])
        names = [d.name for d in pgc.description] if pgc.description else None
        rows = pgc.fetchall() if names is not None else []
        rowcount = pgc.rowcount
        pgc.execute("RELEASE SAVEPOINT es_sp")
        return names, rows, rowcount

    def _run(self, cur: Cursor, sql: str, params):
        stripped = sql.strip().rstrip(";").strip()
        if not stripped:
            cur._set(None, []); return
        head = stripped[:40].upper()
        if head.startswith("PRAGMA"):
            return self._pragma(cur, stripped)
        if head.startswith(("CREATE TABLE", "CREATE INDEX", "CREATE UNIQUE INDEX", "ALTER TABLE", "DROP INDEX")):
            return self._ddl(cur, stripped, params)
        if head.startswith(("BEGIN", "COMMIT", "END", "ROLLBACK")) and not head.startswith("ROLLBACK TO"):
            if head.startswith(("COMMIT", "END")):
                self.commit()
            elif head.startswith("ROLLBACK"):
                self.rollback()
            cur._set(None, []); return
        if re.match(r"^(INSERT\s+OR\s+REPLACE|REPLACE)\s+INTO\b", stripped, re.I):
            return self._replace(cur, stripped, params)

        pg = _fill(translate(stripped), params)
        is_insert = head.startswith("INSERT")
        pk = None
        if is_insert:
            m = re.match(r'^INSERT\s+(?:OR\s+\w+\s+)?INTO\s+"?(\w+)"?', stripped, re.I)
            t = _table(m.group(1)) if m else None
            pk = t and t["serial"]
            if pk and not re.search(r"\bRETURNING\b", pg, re.I):
                pg = pg.rstrip().rstrip(";") + f' RETURNING "{pk}"'
        names, rows, rowcount = self._pg_exec(cur, pg)
        if is_insert and pk and names == [pk]:
            if rows:
                self._lastrowid = rows[-1][0]
            cur.lastrowid = self._lastrowid
            cur.rowcount = rowcount
            cur._set(None, [])
        else:
            cur.rowcount = rowcount if names is None else -1
            cur._set(names, rows)
        if names is None or is_insert:
            self.total_changes += max(rowcount, 0)

    # INSERT OR REPLACE: delete rows that clash on any unique key, then insert (SQLite's REPLACE)
    def _replace(self, cur: Cursor, sql: str, params):
        m = re.match(r'^(?:INSERT\s+OR\s+REPLACE|REPLACE)\s+INTO\s+"?(\w+)"?\s*\(([^)]*)\)\s*(VALUES\s*\((.*)\)|SELECT\b.*)$',
                     sql, re.I | re.S)
        if not m:
            raise OperationalError("INSERT OR REPLACE form not supported: " + sql[:80])
        table, cols = m.group(1), [c.strip().strip('"').lower() for c in m.group(2).split(",")]
        t = _table(table)
        if t is None:
            raise OperationalError(f"no such table: {table}")
        insert = re.sub(r"^(?:INSERT\s+OR\s+REPLACE|REPLACE)\s+INTO", "INSERT INTO", sql, flags=re.I)
        keys = [k for k in t["uniques"] if all(c.lower() in cols for c in k)]
        if not keys:
            return self._run(cur, insert, params)
        target = keys[0]
        if m.group(4) is not None:
            # the values for each key column, to delete clashing rows on the other unique keys
            values = _split_top(m.group(4))
            for k in keys[1:]:
                cond = " AND ".join(f'"{c}" IS NOT DISTINCT FROM ({values[cols.index(c.lower())]})' for c in k)
                self._run(Cursor(self), f'DELETE FROM "{table}" WHERE {cond}',
                          _params_for(values, params, [cols.index(c.lower()) for c in k]))
        others = [c for c, *_ in t["cols"] if c not in target and c != "rowid"]
        sets = ", ".join(f'"{c}" = EXCLUDED."{c}"' if c in cols else f'"{c}" = DEFAULT' for c in others)
        tr = translate(insert)
        pg = _fill(tr, params) + f' ON CONFLICT ({", ".join(chr(34) + c + chr(34) for c in target)}) ' + (
            f"DO UPDATE SET {sets}" if sets else "DO NOTHING")
        pk = t["serial"]
        if pk:
            pg += f' RETURNING "{pk}"'
        names, rows, rowcount = self._pg_exec(cur, pg)
        if pk and rows:
            self._lastrowid = rows[-1][0]
        cur.lastrowid = self._lastrowid
        cur.rowcount = rowcount
        self.total_changes += max(rowcount, 0)
        cur._set(None, [])

    def _pragma(self, cur: Cursor, sql: str):
        m = re.match(r"^PRAGMA\s+(\w+)\s*(?:\(\s*['\"]?(\w+)['\"]?\s*\)|=\s*(\S+))?", sql, re.I)
        what = (m.group(1) if m else "").lower()
        arg = m.group(2) if m else None
        if what == "table_info" and arg:
            t = _table(arg)
            rows = []
            if t:
                for i, (name, typ, notnull, dflt) in enumerate(t["cols"]):
                    if name == "rowid":
                        continue
                    pk = (t["pk"].index(name) + 1) if name in t["pk"] else 0
                    rows.append((i, name, _PG_TO_SQLITE_TYPE.get(typ, "TEXT"), int(notnull),
                                 None if (dflt is None or "nextval(" in dflt) else dflt, pk))
            return cur._set(["cid", "name", "type", "notnull", "dflt_value", "pk"], rows)
        if what == "index_list" and arg:
            return cur._set(["seq", "name", "unique", "origin", "partial"], [])
        return cur._set(None, [])   # journal_mode, foreign_keys, busy_timeout...: nothing to do

    def _ddl(self, cur: Cursor, sql: str, params):
        up = sql.upper()
        if up.startswith("CREATE TABLE"):
            m = re.match(r'^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?', sql, re.I)
            if m and _table(m.group(1)) is not None:
                if "IF NOT EXISTS" not in up:
                    raise OperationalError(f"table {m.group(1)} already exists")
                return cur._set(None, [])
            raise OperationalError(f"table {m.group(1) if m else '?'} is not in the PostgreSQL schema: add it in a migration")
        if up.startswith("ALTER TABLE"):
            m = re.match(r'^ALTER\s+TABLE\s+"?(\w+)"?\s+ADD\s+(?:COLUMN\s+)?"?(\w+)"?\s*(.*)$', sql, re.I | re.S)
            if not m:
                return cur._set(None, [])
            t = _table(m.group(1))
            if t is None:
                raise OperationalError(f"no such table: {m.group(1)}")
            if any(c == m.group(2).lower() for c, *_ in t["cols"]):
                raise OperationalError(f"duplicate column name: {m.group(2)}")
            raise OperationalError(f"column {m.group(1)}.{m.group(2)} is not in the PostgreSQL schema: add it in a migration")
        if "INDEX" in up.split("(")[0]:
            m = re.search(r'INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?', sql, re.I)
            name = m.group(1).lower() if m else ""
            if up.startswith("DROP"):
                return cur._set(None, [])
            if name in _schema()["__indexes__"]:
                if "IF NOT EXISTS" not in up:
                    raise OperationalError(f"index {name} already exists")
                return cur._set(None, [])
            raise OperationalError(f"index {name} is not in the PostgreSQL schema: add it in a migration")
        return cur._set(None, [])


_GROUP_FIXES: dict[str, str] = {}


def _fix_grouping(sql: str, msg: str) -> str | None:
    """Wraps the column PostgreSQL named in any_value(...) inside the SELECT list."""
    m = re.search(r'column "([^"]+)" must appear in the GROUP BY clause', msg)
    if not m:
        return None
    col = m.group(1)                       # e.g. l.title
    sel = re.search(r"\bSELECT\b", sql, re.I)
    frm = None
    depth = 0
    for i in range(sel.end(), len(sql)):
        ch = sql[i]
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif depth == 0 and re.match(r"\bFROM\b", sql[i:i + 5], re.I) and (i == 0 or not (sql[i - 1].isalnum() or sql[i - 1] == "_")):
            frm = i
            break
    if frm is None:
        return None
    items = _split_top(sql[sel.end():frm])
    bare = col.split(".")[-1]
    changed = False
    out = []
    for it in items:
        expr = it.strip()
        alias = re.search(r"\s+AS\s+(\w+)\s*$", expr, re.I)
        core = expr[:alias.start()] if alias else expr
        if core.replace('"', "") == col or (core.replace('"', "") == bare and "." not in col):
            out.append(f"any_value({core}) AS {alias.group(1) if alias else bare}")
            changed = True
        else:
            out.append(expr)
    if not changed:
        return None
    return sql[:sel.end()] + " " + ", ".join(out) + " " + sql[frm:]


def _fix_having_alias(sql: str, msg: str) -> str | None:
    """HAVING total > 0, where total is "SUM(e.ep) AS total" in the SELECT list -> HAVING (SUM(e.ep)) > 0."""
    m = re.search(r'column "(\w+)" does not exist', msg)
    h = re.search(r"\bHAVING\b", sql, re.I)
    if not (m and h):
        return None
    name = m.group(1)
    sel = re.search(r"\bSELECT\b", sql, re.I)
    frm = re.search(r"\bFROM\b", sql[sel.end():], re.I) if sel else None
    if not frm:
        return None
    expr = None
    for it in _split_top(sql[sel.end():sel.end() + frm.start()]):
        a = re.search(r"^(.*)\s+AS\s+\"?(\w+)\"?\s*$", it.strip(), re.I | re.S)
        if a and a.group(2).lower() == name.lower():
            expr = a.group(1).strip()
    if not expr:
        return None
    end = re.search(r"\b(ORDER\s+BY|LIMIT|OFFSET|WINDOW)\b|\)\s*$", sql[h.end():], re.I)
    stop = h.end() + end.start() if end else len(sql)
    clause = re.sub(rf"(?<![.\w]){re.escape(name)}\b", f"({expr})", sql[h.end():stop])
    if clause == sql[h.end():stop]:
        return None
    return sql[:h.end()] + clause + sql[stop:]


def _split_top(s: str) -> list[str]:
    parts, depth, cur, quote = [], 0, "", None
    for ch in s:
        if quote:
            cur += ch
            if ch == quote:
                quote = None
            continue
        if ch in "'\"":
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur.strip()); cur = ""
        else:
            cur += ch
    parts.append(cur.strip())
    return parts


def _params_for(values: list[str], params, idxs: list[int]) -> list:
    """The ? values used by the chosen VALUES items, in order."""
    params = list(params or ())
    counts = [v.count("?") for v in values]
    starts = [sum(counts[:i]) for i in range(len(values))]
    out = []
    for i in idxs:
        out.extend(params[starts[i]:starts[i] + counts[i]])
    return out


# ------------------------------------------------------------------ module-level API


def database_size() -> int | None:
    """How big the database is in bytes: the old code read the size of the users.db file (the admin overview)."""
    try:
        c = Connection()
        try:
            return int(c.execute("SELECT pg_database_size(current_database())").fetchone()[0])
        finally:
            c.close()
    except (psycopg.Error, Error):
        return None


def connect(database=None, timeout=5.0, *args, **kwargs) -> Connection:
    """Every old `sqlite3.connect('users.db')` gets a PostgreSQL connection from the pool."""
    try:
        return Connection()
    except psycopg.Error as e:
        raise OperationalError(f"unable to open database: {e}") from None

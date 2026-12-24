"""The SQLite stand-in must give the same answers as real SQLite for the kinds of SQL the old app uses."""
import sqlite3 as real

import pytest

from app.legacy import sqlite_compat as compat

SETUP = [
    "CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, n INTEGER DEFAULT 0, at TEXT, UNIQUE(name))",
]

# (statement, params) run in order on both; SELECTs are compared
CASES = [
    ("INSERT INTO t (name, n, at) VALUES (?, ?, ?)", ("Amina", 5, "2026-11-20T22:42:31.732729+00:00")),
    ("INSERT INTO t (name, n, at) VALUES (?, ?, ?)", ("brian", 2, "2026-12-01 08:00:00")),
    ("INSERT OR IGNORE INTO t (name, n) VALUES (?, ?)", ("Amina", 99)),
    ("SELECT id, name, n FROM t ORDER BY id", ()),
    ("SELECT name FROM t WHERE name LIKE ?", ("am%",)),                        # LIKE ignores case
    ("SELECT name FROM t WHERE id = ?", ("1",)),                               # text compared with a number
    ("SELECT name FROM t WHERE n > ?", (3,)),
    ("SELECT COUNT(*), SUM(n), SUM(n > 2), MAX(n) FROM t", ()),
    ("SELECT MAX(n, 3), MIN(n, 3) FROM t ORDER BY id", ()),
    ("SELECT name FROM t WHERE at IS ?", (None,)),
    ("SELECT date(at), datetime(at), strftime('%Y-%m', at), time(at) FROM t ORDER BY id", ()),
    ("SELECT datetime('2026-12-01 08:00:00', '+90 minutes'), date('2026-12-21', '-7 days'), date('2026-12-21', 'start of month')", ()),
    ("SELECT datetime('2026-12-21 10:00:00', '+' || 30 || ' minutes')", ()),
    ("SELECT date('not a date'), julianday('2026-12-21 00:00:00')", ()),
    ("SELECT group_concat(name) FROM (SELECT name FROM t ORDER BY id)", ()),
    ("SELECT instr('hello', 'l'), round(2.345, 2), COALESCE(NULL, 'x')", ()),
    ("SELECT name FROM t ORDER BY id LIMIT -1 OFFSET 1", ()),
    ("SELECT COALESCE(at, \"none\") FROM t WHERE id = 2", ()),                 # "..." used as text
    ("UPDATE t SET n = n + 1 WHERE name = ?", ("brian",)),
    ("INSERT INTO t (name, n) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET n = n + excluded.n", ("brian", 10)),
    ("SELECT name, n FROM t ORDER BY id", ()),
    ("INSERT OR REPLACE INTO t (name, n) VALUES (?, ?)", ("Amina", 7)),
    ("SELECT name, n, at FROM t ORDER BY name", ()),
    ("DELETE FROM t WHERE name = ?", ("brian",)),
    ("SELECT name, n FROM t", ()),
]


@pytest.fixture
def both():
    a = real.connect(":memory:")
    for s in SETUP:
        a.execute(s)
    b = compat.connect()
    raw = b._pg
    raw.execute('DROP TABLE IF EXISTS t')
    raw.execute('CREATE TABLE t (id BIGSERIAL PRIMARY KEY, name TEXT COLLATE "C", n BIGINT DEFAULT 0, at TEXT, UNIQUE(name))')
    raw.commit()
    compat._schema.cache_clear()
    compat._names.cache_clear()
    yield a, b
    raw.rollback()
    raw.execute('DROP TABLE IF EXISTS t')
    raw.commit()
    b.close()
    compat._schema.cache_clear()
    compat._names.cache_clear()


def test_same_answers_as_sqlite(both):
    a, b = both
    for sql, params in CASES:
        ra = a.execute(sql, params)
        rb = b.execute(sql, params)
        if sql.lstrip().upper().startswith("SELECT"):
            got_a = [tuple(r) for r in ra.fetchall()]
            got_b = [tuple(r) for r in rb.fetchall()]
            assert got_b == got_a, sql
        else:
            assert rb.rowcount == ra.rowcount, sql
            # new ids match for plain inserts; after a skipped insert PostgreSQL's counter has moved on
            # (it uses up a number even when nothing is inserted), so later ids can be higher than SQLite's
            if sql.upper().startswith("INSERT INTO") and "ON CONFLICT" not in sql.upper():
                assert rb.lastrowid == ra.lastrowid, sql


def test_rows_and_errors_like_sqlite(both):
    _, b = both
    b.row_factory = compat.Row
    b.execute("INSERT INTO t (name) VALUES (?)", ("Zed",))
    row = b.execute("SELECT id, name FROM t").fetchone()
    assert row["NAME"] == "Zed" and row[1] == "Zed" and dict(row) == {"id": 1, "name": "Zed"}
    with pytest.raises(compat.IntegrityError):
        b.execute("INSERT INTO t (name) VALUES (?)", ("Zed",))
    # the connection still works after an error, like SQLite
    assert b.execute("SELECT COUNT(*) FROM t").fetchone()[0] == 1
    with pytest.raises(compat.OperationalError, match="duplicate column"):
        b.execute("ALTER TABLE t ADD COLUMN name TEXT")
    assert [r[1] for r in b.execute("PRAGMA table_info(t)").fetchall()] == ["id", "name", "n", "at"]
    b.execute("CREATE TABLE IF NOT EXISTS t (id INTEGER)")       # already there: nothing happens


def test_g_dict_is_per_request():
    """g.__dict__ (used by the old code to cache per request) is the request's own store, never shared."""
    from app.legacy import flaskshim
    from app.legacy.flaskshim import g
    seen = []
    for n in (1, 2):
        state = flaskshim._RequestState.__new__(flaskshim._RequestState)
        state.g = __import__("types").SimpleNamespace()
        tok = flaskshim._ctx.set(state)
        try:
            seen.append(g.__dict__.setdefault("cache", n))
        finally:
            flaskshim._ctx.reset(tok)
    assert seen == [1, 2]

"""Copies the old app's data (users.db, SQLite) into PostgreSQL: every table, every row, same ids.

    python -m scripts.migrate_from_sqlite path/to/users.db           # dry run: shows what would be copied
    python -m scripts.migrate_from_sqlite path/to/users.db --apply   # really copies

The PostgreSQL tables have the same names and columns as the old ones (migration 0003), so rows are
copied as they are: passwords keep working, links between rows keep their ids.
- Run it on an EMPTY new database (after `alembic upgrade head`). A table that already has rows is skipped.
- Plain-text passwords (very old accounts) are hashed on the way.
- Emails that differ only in capitals (the old database allowed both): the newer account is renamed to
  <name>+dup<id>@... so both accounts and their data are kept, and it is listed for you to sort out.
- Afterwards each table's id counter continues after the copied ids.
"""
from __future__ import annotations

import argparse
import sqlite3 as real_sqlite3
import sys

import psycopg

from app.core.config import get_settings
from app.core.security import hash_password


def _pg_dsn() -> str:
    return get_settings().database_url.replace("postgresql+psycopg://", "postgresql://")


def migrate(sqlite_path: str, apply: bool) -> int:
    src = real_sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True)
    src.text_factory = lambda b: b.decode("utf-8", "replace")
    pg = psycopg.connect(_pg_dsn(), autocommit=False)
    pg_tables = {r[0]: [] for r in pg.execute(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")}
    for t in pg_tables:
        pg_tables[t] = [r[0] for r in pg.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=%s", (t,))]

    old_tables = [r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    report, skipped, renamed, rehashed = [], [], [], 0
    for table in sorted(old_tables, key=lambda t: (t != "users", t)):
        if table not in pg_tables:
            skipped.append(f"{table}: not in the new database")
            continue
        old_cols = [r[1] for r in src.execute(f'PRAGMA table_info("{table}")')]
        cols = [c for c in old_cols if c in pg_tables[table]]
        extra = [c for c in old_cols if c not in pg_tables[table]]
        rows = src.execute(f'SELECT {", ".join(chr(34) + c + chr(34) for c in cols)} FROM "{table}"').fetchall()
        have = pg.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0]
        if have:
            skipped.append(f"{table}: already has {have} rows")
            continue
        if table == "users":
            rows, rehashed, renamed = _fix_users(cols, rows)
        report.append((table, len(rows), extra))
        if rows:
            marks = ", ".join(["%s"] * len(cols))
            sql = f'INSERT INTO "{table}" ({", ".join(chr(34) + c + chr(34) for c in cols)}) VALUES ({marks})'
            with pg.cursor() as cur:
                cur.executemany(sql, [tuple(_val(v) for v in r) for r in rows])

    # id counters continue after the copied ids
    for table, n, _ in report:
        seq = pg.execute("SELECT pg_get_serial_sequence(%s, c.column_name) FROM information_schema.columns c "
                         "WHERE c.table_schema='public' AND c.table_name=%s AND c.column_default LIKE 'nextval%%' LIMIT 1",
                         (f'"{table}"', table)).fetchone()
        if seq and seq[0] and n:
            col = pg.execute("SELECT column_name FROM information_schema.columns WHERE table_schema='public' "
                             "AND table_name=%s AND column_default LIKE 'nextval%%' LIMIT 1", (table,)).fetchone()[0]
            pg.execute(f"SELECT setval(%s, GREATEST((SELECT MAX(\"{col}\") FROM \"{table}\"), 1))", (seq[0],))

    total = sum(n for _, n, _ in report)
    print(f"Tables to copy: {len(report)}, rows: {total} (plain-text passwords hashed: {rehashed})")
    for table, n, extra in report:
        print(f"  {table:32} {n:7} rows" + (f"   (columns not copied: {', '.join(extra)})" if extra else ""))
    for s in skipped:
        print("Skipped", s)
    for r in renamed:
        print("Renamed", r)
    if apply:
        pg.commit()
        print("Done.")
    else:
        pg.rollback()
        print("Dry run only: nothing was written. Add --apply to copy.")
    pg.close()
    return 0


def _val(v):
    if isinstance(v, str) and "\x00" in v:
        return v.replace("\x00", "")
    return v


def _fix_users(cols, rows):
    i_pw, i_email, i_id = cols.index("password"), cols.index("email"), cols.index("id")
    seen, out, rehashed, renamed = {}, [], 0, []
    for r in sorted(rows, key=lambda r: r[i_id]):
        r = list(r)
        pw = r[i_pw]
        if pw and not str(pw).startswith(("scrypt:", "pbkdf2:")):
            r[i_pw] = hash_password(str(pw))
            rehashed += 1
        if not r[i_pw]:
            r[i_pw] = hash_password(__import__("secrets").token_urlsafe(24))   # NOT NULL; Google-only accounts
        email = (r[i_email] or "").strip()
        low = email.lower()
        if low in seen:
            name, _, domain = email.partition("@")
            new = f"{name}+dup{r[i_id]}@{domain}"
            renamed.append(f"user {r[i_id]}: {email} -> {new} (same email as user {seen[low]})")
            r[i_email] = new
        else:
            seen[low] = r[i_id]
        out.append(tuple(r))
    return out, rehashed, renamed


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("sqlite_path")
    p.add_argument("--apply", action="store_true", help="really write to PostgreSQL")
    a = p.parse_args()
    sys.exit(migrate(a.sqlite_path, a.apply))

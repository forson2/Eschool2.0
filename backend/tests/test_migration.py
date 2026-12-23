"""The SQLite -> PostgreSQL copy, with a made-up old database."""
import sqlite3

from werkzeug.security import generate_password_hash

from scripts.migrate_from_sqlite import migrate
from tests.conftest import STRONG

API = "/api/v1"


def _old_db(path):
    c = sqlite3.connect(path)
    c.execute("""CREATE TABLE users (id INTEGER PRIMARY KEY, firstname TEXT, lastname TEXT, email TEXT, password TEXT,
                 role TEXT, country TEXT, plan TEXT, joined_at TEXT)""")
    c.execute("CREATE TABLE notes_old_only (id INTEGER PRIMARY KEY)")
    c.execute("CREATE TABLE learner_notes (id INTEGER PRIMARY KEY, user_id INTEGER, text TEXT, color TEXT, created_at TEXT, updated_at TEXT)")
    c.executemany("INSERT INTO users VALUES (?,?,?,?,?,?,?,?,?)", [
        (3, "Old", "Teacher", "teach@example.com", generate_password_hash(STRONG), "teacher", "KE", "pro", "2026-08-01T22:16:15Z"),
        (9, "Plain", "Text", "plain@example.com", "OldPass#2024", "student", None, "free", None),
        (12, "Same", "Mail", "TEACH@example.com", generate_password_hash(STRONG), "student", None, "free", None),
    ])
    c.execute("INSERT INTO learner_notes VALUES (5, 9, 'hello', 'yellow', '2026-01-01', '2026-01-01')")
    c.commit()
    c.close()


def test_copy_keeps_everything(tmp_path, client, register, db):
    path = str(tmp_path / "users.db")
    _old_db(path)
    migrate(path, apply=False)  # dry run writes nothing
    assert client.post(f"{API}/auth/login", json={"email": "teach@example.com", "password": STRONG}).status_code == 401

    migrate(path, apply=True)
    r = client.post(f"{API}/auth/login", json={"email": "teach@example.com", "password": STRONG})
    assert r.status_code == 200
    u = r.json()["user"]
    assert (u["id"], u["role"], u["country"], u["plan"]) == (3, "teacher", "KE", "pro")
    # a plain-text password was hashed on the way and still works
    t = client.post(f"{API}/auth/login", json={"email": "plain@example.com", "password": "OldPass#2024"}).json()
    # the learner's note came along with the same id
    notes = client.get("/api/notes", headers={"Authorization": f"Bearer {t['access_token']}"}).json()["notes"]
    assert [n["id"] for n in notes] == [5]
    # the second account with the same email (other capitals) was kept under a new address
    assert client.post(f"{API}/auth/login", json={"email": "TEACH+dup12@example.com", "password": STRONG}).status_code == 200
    # new sign-ups get ids after the copied ones
    assert register(email="new@example.com").json()["user"]["id"] == 13

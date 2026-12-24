"""Resources: Eschool's (admin) files only, search, kinds, grades, sorting, saved, likes and views counted once,
private files, and the file address with its sign-in rule and signed links."""
import os

from sqlalchemy import text

from app.db import engine
from app.legacy.flaskshim import UPLOAD_FOLDER
from tests.conftest import auth_header


def _resource(uid, title, file_name, category="mathematics", difficulty="grade-10", privacy="public", size=1000, kind="pdf", day=1):
    with engine.begin() as c:
        return c.execute(text(
            "INSERT INTO resources (user_id, title, description, category, resource_type, file_name, file_path, file_size, "
            "file_category, file_extension, privacy, difficulty, views, downloads, likes, upload_date) "
            "VALUES (:u, :t, 'About ' || :t, :c, 'notes', :f, :f, :s, :k, :e, :p, :d, 0, 0, 0, :when) RETURNING id"),
            {"u": uid, "t": title, "c": category, "f": file_name, "s": size, "k": kind, "e": file_name.rsplit(".", 1)[-1],
             "p": privacy, "d": difficulty, "when": f"2026-12-{day:02d} 10:00:00"}).scalar()


def test_resources_list_save_like_view_and_files(client, register):
    admin = register(email="eschool@example.com").json()
    teacher = register(email="t@example.com", role="teacher").json()
    with engine.begin() as c:
        c.execute(text("UPDATE users SET role = 'admin' WHERE id = :i"), {"i": admin["user"]["id"]})
    aid, tid = admin["user"]["id"], teacher["user"]["id"]
    algebra = _resource(aid, "Algebra notes", "algebra.pdf", size=5000, day=3)
    cells = _resource(aid, "Cells and tissues", "cells.mp4", category="science", difficulty="grade-9", kind="video", size=900, day=5)
    _resource(aid, "Draft paper", "draft.pdf", privacy="private", day=6)
    _resource(tid, "Teacher upload", "t.pdf", day=7)           # only Eschool's files are listed

    h = auth_header(register(email="learner@example.com", country="KE").json())
    assert client.get("/resources", headers=h, follow_redirects=False).status_code in (301, 302)
    assert client.get("/resourses", headers=h).headers.get("x-eschool-template") == "Learner/resourses.html"

    r = client.get("/api/resources?counts=1", headers=h).json()
    assert r["success"] and [x["title"] for x in r["resources"]] == ["Cells and tissues", "Algebra notes"]
    assert r["counts"] == {"all": 2, "saved": 0} and r["resources"][0]["author"] == "Eschool"
    assert r["resources"][0]["file_url"] == f"/uploads/{aid}/cells.mp4"
    titles = lambda q: [x["title"] for x in client.get("/api/resources?" + q, headers=h).json()["resources"]]  # noqa: E731
    assert titles("type=videos") == ["Cells and tissues"]
    assert titles("search=algebra") == ["Algebra notes"]
    assert titles("search=Mathematics") == ["Algebra notes"]
    assert titles("search=Grade 9") == ["Cells and tissues"]
    assert titles("difficulty=grade-10") == ["Algebra notes"]
    assert titles("sort=largest") == ["Algebra notes", "Cells and tissues"]
    assert titles("sort=oldest") == ["Algebra notes", "Cells and tissues"]
    cats = client.get("/api/resources/categories", headers=h).json()["categories"]
    assert {"value": "science", "count": 1} in cats

    # save, like (once per person), view (once per person)
    s = client.post(f"/api/resources/{algebra}/save", headers=h).json()
    assert s["saved"] and s["saved_total"] == 1
    assert titles("saved=1") == ["Algebra notes"]
    assert client.post(f"/api/resources/{algebra}/like", headers=h).json()["likes"] == 1
    assert client.post(f"/api/resources/{algebra}/like", headers=h).json()["likes"] == 1
    assert client.post(f"/api/resources/{algebra}/view", headers=h).json()["counted"] is True
    v = client.post(f"/api/resources/{algebra}/view", headers=h).json()
    assert v["counted"] is False and v["views"] == 1
    one = client.get(f"/api/resources/{algebra}", headers=h).json()["resource"]
    assert one["liked_by_current_user"] and one["saved_by_current_user"] and one["views"] == 1
    assert titles("sort=popular")[0] == "Algebra notes"
    assert client.delete(f"/api/resources/{algebra}/like", headers=h).json()["likes"] == 0
    assert client.delete(f"/api/resources/{algebra}/save", headers=h).json()["saved"] is False
    b = client.post("/api/resources/saves", json={"ids": [algebra, cells, 9999]}, headers=h).json()
    assert b["saved"] == [algebra, cells] and b["missing"] == [9999] and b["saved_total"] == 2

    # files: videos need a sign-in or a signed link; /static/uploads/<id>/ is closed
    folder = os.path.join(UPLOAD_FOLDER, str(aid))
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "cells.mp4"), "wb") as fh:
        fh.write(b"0123456789" * 100)
    try:
        assert client.get(f"/uploads/{aid}/cells.mp4").status_code == 401
        assert client.get(f"/uploads/{aid}/cells.mp4", headers=h).status_code == 200
        part = client.get(f"/uploads/{aid}/cells.mp4", headers={**h, "Range": "bytes=10-19"})
        assert part.status_code == 206 and part.content == b"0123456789"
        link = client.get(f"/api/v1/files/sign?path=/uploads/{aid}/cells.mp4", headers=h).json()["url"]
        assert client.get(link).status_code == 200
        assert client.get(link.replace("sig=", "sig=0")).status_code == 401
        assert client.get(f"/static/uploads/{aid}/cells.mp4").status_code == 404
        assert client.get(f"/uploads/{aid}/..%2Fx").status_code == 404
        assert client.get("/api/v1/files/sign?path=/etc/passwd", headers=h).status_code == 400
    finally:
        os.remove(os.path.join(folder, "cells.mp4"))

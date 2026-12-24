"""The teacher area on the website (http://localhost:3000, API on 8000): a teacher signs up and adds a to-do on the
dashboard; a parent asks them for lessons for their child; the teacher accepts with a fee on Lesson requests, and the
parent sees it. Every teacher page is opened and must load without a page error.

    python e2e/test_web_teacher.py
"""
import os
import sys
import time

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
from parent_pages import session  # noqa: E402

WEB = os.environ.get("WEB", "http://localhost:3000")
H = {"Origin": WEB, "X-Requested-With": "XMLHttpRequest"}
PAGES = ["teacher-dashboard", "teacher-rankings", "teacher-profile", "teacher-parent", "teacher-schedule", "teacher-live",
         "teacher-messages", "teacher-progress", "teacher-settings", "teacher-support"]


def cookies(s):
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": "/", "httpOnly": True, "secure": False,
             "sameSite": "Lax"} for c in s.cookies]


def main():
    st = int(time.time())
    teacher = session(WEB, f"wt{st}@example.com", "Peter", "teacher")
    kid_email = f"wk{st}@example.com"
    kid = session(WEB, kid_email, "Amina", "learner")
    mum = session(WEB, f"wm{st}@example.com", "Grace", "parent")
    code = kid.post(WEB + "/api/student/link-code", headers=H).json()["code"]
    assert mum.post(WEB + "/api/parent/link", json={"email": kid_email, "code": code.replace("-", ""), "relationship": "mother",
                    "consent": True}, headers=H).json().get("success")

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1440, "height": 900})
        ctx.add_cookies(cookies(teacher))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))

        for page in PAGES:
            r = pg.goto(f"{WEB}/{page}", wait_until="load")
            assert r and r.status == 200, page
            pg.wait_for_timeout(800)
        assert not errs, errs
        print("every teacher page opens: ok")

        # a to-do on the dashboard
        pg.goto(WEB + "/teacher-dashboard", wait_until="load")
        pg.fill("#tdTodoText", "Mark the Grade 7 tests")
        pg.press("#tdTodoText", "Enter")
        expect(pg.locator("#tdTodos")).to_contain_text("Mark the Grade 7 tests", timeout=10000)
        todos = teacher.get(WEB + "/api/teacher/todos", headers=H).json()["todos"]
        assert todos and todos[0]["text"] == "Mark the Grade 7 tests"
        print("to-do added on the dashboard: ok")

        # the parent asks for lessons; the teacher accepts with a fee
        lst = mum.get(WEB + "/api/tutoring/teachers", headers=H).json()
        tid = teacher.get(WEB + "/api/whoami", headers=H).json()["user_id"]
        assert any(x["id"] == tid for x in lst["teachers"]), "the new teacher is on the parent's Teachers page"
        child = lst["children"][0]["id"]
        asked = mum.post(WEB + "/api/tutoring", json={"teacher_id": tid, "child_id": child, "subject": "Mathematics", "sessions_per_week": 2,
                         "preferred_times": "Weekdays after 5 pm", "goals": "End-of-term exam", "message": "Hello"}, headers=H).json()
        assert asked.get("success"), asked
        pg.goto(WEB + "/teacher-parent", wait_until="load")
        card = pg.locator("[data-eng]").first
        expect(card).to_contain_text("Amina", timeout=10000)
        card.locator('[data-open="accept"]').click()
        card.locator('input[name="rate"]').fill("700")
        card.locator('textarea[name="note"]').fill("Happy to help Amina!")
        card.locator('form[data-do="accept"] [type="submit"]').click()
        expect(pg.locator("#ttNote")).to_contain_text("Accepted.", timeout=10000)
        eng = mum.get(WEB + "/api/tutoring", headers=H).json()["engagements"][0]
        assert eng["status"] == "accepted" and eng["rate"] == 700 and eng["teacher_note"] == "Happy to help Amina!", eng
        print("lesson request accepted with a fee; the parent sees it: ok")
        assert not errs, errs
        br.close()
    print("teacher website: ok")


if __name__ == "__main__":
    main()

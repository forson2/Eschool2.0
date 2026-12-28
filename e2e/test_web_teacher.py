"""The teacher area on the website (http://localhost:3000, API on 8000): a teacher signs up and adds a task on the
dashboard (the teacher design's "Dashboard (website)"); a parent asks them for lessons for their child; the teacher
declines one request with a second tap and accepts another with a fee on Requests (the design's "Requests (website)"),
and the parent sees it. Every teacher page is opened and must load without a page error.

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
PAGES = ["teacher-dashboard", "teacher-requests", "teacher-rankings", "teacher-profile", "teacher-parent", "teacher-schedule", "teacher-live",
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

        # a task on the dashboard
        pg.goto(WEB + "/teacher-dashboard", wait_until="load")
        side = pg.get_by_role("complementary", name="Main menu")
        for name in ("Dashboard", "Schedule", "Live classes", "Messages", "Requests", "My learners", "Lessons", "Payments",
                     "Progress", "Rankings", "Badges", "Legends", "Settings", "Help"):
            expect(side.get_by_role("link", name=name, exact=True)).to_be_visible()
        for h in ("Quick actions", "Needs your attention", "My learners", "My tasks", "Earnings", "Recent activity", "Ratings"):
            expect(pg.get_by_role("heading", name=h, exact=True)).to_be_visible(timeout=15000)
        pg.get_by_role("button", name="Add a task").click()
        pg.get_by_role("textbox", name="New task").fill("Mark the Grade 7 tests")
        pg.get_by_role("textbox", name="New task").press("Enter")
        expect(pg.get_by_role("checkbox", name="Mark the Grade 7 tests")).to_be_visible(timeout=10000)
        todos = teacher.get(WEB + "/api/teacher/todos", headers=H).json()["todos"]
        assert todos and todos[0]["text"] == "Mark the Grade 7 tests"
        pg.get_by_role("checkbox", name="Mark the Grade 7 tests").click()
        expect(pg.get_by_role("checkbox", name="Mark the Grade 7 tests")).to_have_attribute("aria-checked", "true")
        assert teacher.get(WEB + "/api/teacher/todos", headers=H).json()["todos"][0]["done"]
        print("task added and ticked on the dashboard: ok")

        # the parent asks twice; the teacher declines one (second tap) and accepts the other with a fee
        lst = mum.get(WEB + "/api/tutoring/teachers", headers=H).json()
        tid = teacher.get(WEB + "/api/whoami", headers=H).json()["user_id"]
        assert any(x["id"] == tid for x in lst["teachers"]), "the new teacher is on the parent's Teachers page"
        child = lst["children"][0]["id"]
        for subj in ("Mathematics", "Physics"):
            asked = mum.post(WEB + "/api/tutoring", json={"teacher_id": tid, "child_id": child, "subject": subj, "sessions_per_week": 2,
                             "preferred_times": "Weekdays after 5 pm", "goals": "End-of-term exam", "message": f"Hello, {subj} please"}, headers=H).json()
            assert asked.get("success"), asked
        pg.goto(WEB + "/teacher-requests", wait_until="load")
        expect(pg.get_by_role("heading", name="Requests", exact=True)).to_be_visible()
        phys = pg.locator("section.card", has_text="Physics please")
        phys.get_by_role("button", name="Decline").click()
        phys.get_by_role("button", name="Yes, decline").click()
        expect(pg.get_by_role("status")).to_contain_text("Request declined", timeout=10000)
        card = pg.locator("section.card", has_text="Mathematics please")
        card.get_by_role("button", name="Accept").click()
        card.get_by_role("textbox", name="Fee per lesson, KES").fill("700")
        expect(card).to_contain_text("KES 595")
        card.get_by_role("textbox", name="Note to the family (optional)").fill("Happy to help Amina!")
        card.get_by_role("button", name="Accept and tell Grace").click()
        expect(pg.get_by_role("status")).to_contain_text("Accepted.", timeout=10000)
        engs = {e["subject"]: e for e in mum.get(WEB + "/api/tutoring", headers=H).json()["engagements"]}
        eng = engs["Mathematics"]
        assert eng["status"] == "accepted" and eng["rate"] == 700 and eng["teacher_note"] == "Happy to help Amina!", eng
        assert engs["Physics"]["status"] == "declined", engs["Physics"]
        expect(pg.get_by_text("No requests waiting")).to_be_visible()
        print("lesson request accepted with a fee; the parent sees it: ok")
        assert not errs, errs
        br.close()
    print("teacher website: ok")


if __name__ == "__main__":
    main()

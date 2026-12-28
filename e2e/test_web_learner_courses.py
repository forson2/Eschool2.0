"""The learner website's Courses pages drawn from the learner design (http://localhost:3000, API on 8000):
Browse (search), a course page, starting a course, the lesson, the module test (hand it in, see the result),
My learning, Quizzes and the Daily Quiz Test. No page may show a page error.

    python e2e/test_web_learner_courses.py
"""
import os
import re
import sys
import time

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
from parent_pages import session  # noqa: E402

WEB = os.environ.get("WEB", "http://localhost:3000")


def cookies(s):
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": c.path or "/", "httpOnly": True, "secure": False,
             "sameSite": "Lax"} for c in s.cookies]


def answer_all(pg, last_label, quiz=False):
    """Answers every question with option A, then hands it in."""
    for _ in range(40):
        pg.keyboard.press("a")
        if quiz:
            pg.get_by_role("button", name="Check answer").click()
        last = pg.get_by_role("button", name=last_label)
        if last.count():
            last.click()
            return
        pg.get_by_role("button", name="Next question").click()
    raise AssertionError("never reached the last question")


def main():
    kid = session(WEB, f"lc{int(time.time())}@example.com", "Baraka", "learner")
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        # Browse and search
        pg.goto(WEB + "/courses", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Courses", exact=True)).to_be_visible(timeout=20000)
        expect(pg.get_by_role("complementary", name="Main menu").get_by_role("link", name="Courses", exact=True)).to_have_attribute("aria-current", "page")
        pg.get_by_role("searchbox", name="Find a course").fill("Kiswahili")
        expect(pg.locator("a.cc").first).to_contain_text("Kiswahili")
        assert pg.locator("a.cc", has_text="Biology").count() == 0
        pg.get_by_role("searchbox", name="Find a course").fill("")
        print("browse: ok")

        # A course page, then start it: the lesson opens
        pg.locator("a.cc", has_text="Mathematics").first.click()
        expect(pg.get_by_role("heading", name="Modules")).to_be_visible()
        expect(pg.get_by_role("heading", name="About this course")).to_be_visible()
        course_url = pg.url
        pg.get_by_role("button", name="Start this course").click()
        expect(pg.get_by_role("status")).to_contain_text("You started")
        expect(pg.get_by_role("link", name="Take the module test")).to_be_visible()
        expect(pg.locator("iframe")).to_have_count(1)
        assert "m=0" in pg.url
        print("course and lesson: ok")

        # The module test: hand it in, see the result
        pg.get_by_role("link", name="Take the module test").click()
        expect(pg.get_by_role("heading", name=re.compile(r"Module 1 test"))).to_be_visible()
        answer_all(pg, "Hand in the test")
        expect(pg.get_by_role("heading", name=re.compile(r"You passed!|All correct!|Not passed this time"))).to_be_visible(timeout=15000)
        print("module test: ok")

        # Back on the course page the course is started; My learning lists it
        pg.goto(course_url, wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Modules")).to_be_visible()
        pg.goto(WEB + "/courses?tab=mine", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="In progress")).to_be_visible()
        expect(pg.locator("main")).to_contain_text("Mathematics")
        print("my learning: ok")

        # Quizzes and the Daily Quiz Test
        pg.goto(WEB + "/courses?tab=quizzes", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Quizzes by subject")).to_be_visible()
        pg.goto(WEB + "/courses?quiz=daily", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Daily Quiz")).to_be_visible()
        answer_all(pg, "See my result", quiz=True)
        expect(pg.get_by_role("heading", name=re.compile(r"You passed!|All correct!|Not passed this time"))).to_be_visible(timeout=15000)
        print("daily quiz: ok")

        # The old page still opens
        pg.goto(WEB + "/courses?old=1", wait_until="networkidle")
        assert pg.locator("a.cc").count() == 0
        assert not errs, errs
        br.close()
    print("learner courses: all ok")


if __name__ == "__main__":
    main()

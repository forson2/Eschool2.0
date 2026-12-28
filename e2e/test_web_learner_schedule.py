"""The learner website's Schedule from the learner design (http://localhost:3000, API on 8000): add an event with
the form, see it on the week and in the list, change it, mark it done, delete it with a second tap; mark a day
and remove it with a second tap; add a study plan. No page may show a page error.

    python e2e/test_web_learner_schedule.py
"""
import os
import sys
import time

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
from parent_pages import session  # noqa: E402

WEB = os.environ.get("WEB", "http://localhost:3000")
H = {"Origin": WEB, "X-Requested-With": "XMLHttpRequest"}


def cookies(s):
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": c.path or "/", "httpOnly": True, "secure": False,
             "sameSite": "Lax"} for c in s.cookies]


TODAY = time.gmtime(time.time() + 3 * 3600)
RANGE = time.strftime("%Y-%m-%d", time.gmtime(time.time() + 3 * 3600 - 7 * 86400)) + "&to=" + time.strftime("%Y-%m-%d", time.gmtime(time.time() + 3 * 3600 + 7 * 86400))


def main():
    kid = session(WEB, f"ls{int(time.time())}@example.com", "Baraka", "learner")
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        pg.goto(WEB + "/schedule", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Schedule", exact=True)).to_be_visible(timeout=20000)
        expect(pg.get_by_role("complementary", name="Main menu").get_by_role("link", name="Schedule", exact=True)).to_have_attribute("aria-current", "page")

        # add an event
        pg.get_by_role("link", name="Add event").click()
        expect(pg.get_by_role("heading", name="Add to schedule")).to_be_visible()
        pg.get_by_label("Title").fill("Chemistry revision")
        pg.get_by_role("button", name="Exam", exact=True).click()
        pg.get_by_label("Start").fill("23:00")
        pg.get_by_role("button", name="Save event").click()
        expect(pg.get_by_role("status")).to_contain_text("Added to your schedule")
        expect(pg.get_by_role("button", name="Chemistry revision, 11:00 pm")).to_be_visible()
        ev = [i for i in kid.get(WEB + f"/api/teacher/schedule?from={RANGE}", headers=H).json()["items"] if i["title"] == "Chemistry revision"]
        assert ev and ev[0]["kind"] == "exam", ev
        print("add event: ok")

        # the list, then change it, mark it done
        pg.get_by_role("button", name="List", exact=True).click()
        expect(pg.get_by_label("Timetable").locator("li", has_text="Chemistry revision")).to_contain_text("Exam")
        pg.get_by_role("button", name="Week", exact=True).click()
        pg.locator("main aside").get_by_role("button", name="Done").first.click()
        expect(pg.get_by_role("status")).to_contain_text("Marked as done")
        pg.locator("main aside").get_by_role("link", name="Edit").first.click()
        expect(pg.get_by_role("heading", name="Change event")).to_be_visible()
        pg.get_by_label("Title").fill("Chemistry mock")
        pg.get_by_role("button", name="Save changes").click()
        expect(pg.get_by_role("status")).to_contain_text("Event saved")
        expect(pg.get_by_role("button", name="Chemistry mock, 11:00 pm")).to_be_visible()
        print("change and done: ok")

        # delete it with a second tap
        pg.locator("main aside").get_by_role("link", name="Edit").first.click()
        pg.get_by_role("button", name="Delete event").click()
        pg.get_by_role("button", name="Tap again to delete").click()
        expect(pg.get_by_role("heading", name="Schedule", exact=True)).to_be_visible()
        expect(pg.get_by_role("button", name="Chemistry mock, 11:00 pm")).to_have_count(0)
        print("delete: ok")

        # mark a day, then remove it with a second tap
        pg.get_by_role("link", name="Mark a day").click()
        pg.get_by_role("button", name="Exam day").click()
        pg.get_by_role("button", name="Mark this day").click()
        expect(pg.get_by_role("status")).to_contain_text("Day marked")
        expect(pg.locator("main aside")).to_contain_text("Exam day")
        pg.locator("main aside").get_by_role("button", name="Remove").click()
        pg.locator("main aside").get_by_role("button", name="Tap again to remove").click()
        expect(pg.get_by_role("status")).to_contain_text("Removed")
        assert not [m for m in kid.get(WEB + f"/api/teacher/schedule?from={RANGE}", headers=H).json()["marks"] if m["label"] == "Exam day"]
        print("mark a day: ok")

        # a study plan
        pg.get_by_role("button", name="New plan").click()
        pg.get_by_label("Plan name").fill("Exam revision")
        pg.get_by_role("button", name="Save plan").click()
        expect(pg.get_by_role("status")).to_contain_text("Plan added")
        expect(pg.locator("main aside")).to_contain_text("Exam revision")
        print("plan: ok")

        # next week and back; the old page still opens
        pg.get_by_role("button", name="Next week").click()
        pg.get_by_role("button", name="This week").click()
        pg.goto(WEB + "/schedule?old=1", wait_until="networkidle")
        assert pg.locator(".wkg").count() == 0
        assert not errs, errs
        br.close()
    print("learner schedule: all ok")


if __name__ == "__main__":
    main()

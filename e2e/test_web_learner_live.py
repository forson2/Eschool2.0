"""The learner website's Live classes from the learner design (http://localhost:3000, API on 8000; DATABASE for
psql): a teacher schedules a class; the learner (on Basic) sees it at the top and in Upcoming, turns on a reminder,
opens the class (topics, ask before class goes to the teacher in Messages, the calendar file), sees My reminders,
and the rating page refuses a class they didn't join. No page may show a page error.

    python e2e/test_web_learner_live.py
"""
import os
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
from parent_pages import session  # noqa: E402

WEB = os.environ.get("WEB", "http://localhost:3000")
DB = os.environ.get("DATABASE", "postgresql://eschool:eschool@localhost:5432/eschool")
H = {"Origin": WEB, "X-Requested-With": "XMLHttpRequest"}


def cookies(s):
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": c.path or "/", "httpOnly": True, "secure": False,
             "sameSite": "Lax"} for c in s.cookies]


def main():
    st = int(time.time())
    teacher = session(WEB, f"lvt{st}@example.com", "Wairimu", "teacher")
    kid = session(WEB, f"lvk{st}@example.com", "Baraka", "learner")
    kid_id = kid.get(WEB + "/api/whoami", headers=H).json()["user_id"]
    t_id = teacher.get(WEB + "/api/whoami", headers=H).json()["user_id"]
    start = (datetime.now(timezone.utc) + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    title = f"Chemical bonding {st}"
    made = teacher.post(WEB + "/api/live-classes", headers=H, json={
        "title": title, "subject": "chemistry", "grade": "Grade 10", "duration": 60, "start": start,
        "description": "Sharing and giving away electrons.", "topics": ["Ionic bonds", "Covalent bonds"]}).json()
    cid = made["live_class"]["id"]
    end = (datetime.now(timezone.utc) + timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    subprocess.run(["psql", DB, "-qc", f"UPDATE users SET plan = 'basic', plan_started_at = now(), plan_expires_at = '{end}' WHERE id = {kid_id}"], check=True)
    old = [c for c in kid.get(WEB + "/api/live-classes", headers=H).json()["live_classes"] if c["state"] == "ended"]

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi", accept_downloads=True)
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        pg.goto(WEB + "/live", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Live classes", exact=True)).to_be_visible(timeout=20000)
        row = pg.locator("main li", has_text=title)
        expect(row).to_be_visible()
        row.get_by_role("button", name="Remind me").click()
        expect(pg.get_by_role("status")).to_contain_text("Reminder on")
        assert [c for c in kid.get(WEB + "/api/live-classes", headers=H).json()["live_classes"] if c["id"] == cid][0]["reminded"]
        pg.get_by_role("button", name="My reminders").click()
        expect(pg.locator("main li", has_text=title)).to_be_visible()
        print("list and reminder: ok")

        pg.locator("main li", has_text=title).get_by_role("link").first.click()
        expect(pg.get_by_role("heading", name=title)).to_be_visible()
        expect(pg.get_by_text("Covalent bonds")).to_be_visible()
        expect(pg.get_by_role("heading", name="Starts in")).to_be_visible()
        pg.get_by_label("Your question").fill("How do I draw dot and cross diagrams?")
        pg.get_by_role("button", name="Send question").click()
        expect(pg.get_by_role("status")).to_contain_text("Sent to")
        conv = kid.get(WEB + f"/messages/conversation/{t_id}", headers=H).json()
        assert "dot and cross" in conv[-1]["text"], conv[-1]
        with pg.expect_download() as dl:
            pg.get_by_role("button", name="Calendar file").click()
        assert dl.value.suggested_filename.endswith(".ics")
        print("class details: ok")

        if old:
            pg.goto(WEB + f"/live?rate={old[0]['id']}", wait_until="networkidle")
            expect(pg.get_by_role("heading", name="How was this class?")).to_be_visible(timeout=20000)
            pg.get_by_role("radio", name="8").click()
            pg.get_by_role("button", name="Clear steps").click()
            pg.get_by_role("button", name="Send rating").click()
            expect(pg.get_by_role("alert")).to_contain_text("You can rate a class you joined")
            print("rate page: ok")

        pg.goto(WEB + "/live?old=1", wait_until="networkidle")
        assert pg.locator(".kw-root, #kwRoot").count() == 0
        assert not errs, errs
        br.close()
    teacher.delete(WEB + f"/api/live-classes/{cid}", headers=H)
    print("learner live: all ok")


if __name__ == "__main__":
    main()

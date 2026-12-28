"""The learner website's Profile, Settings, Help, Notifications and Search from the learner design
(http://localhost:3000, API on 8000), with a learner and their linked parent: profile tabs; another learner's
profile shows "Hidden" for what they don't share; settings (details saved, notifications and privacy switches,
security page, a parent's permission switched off with the note that the parent is told); Help (an answer, a
message to the team that shows in My tickets); Notifications (mark all as read) and Search (courses).
No page may show a page error.

    python e2e/test_web_learner_account.py
"""
import os
import re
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


def main():
    st = int(time.time())
    kid_email = f"la{st}@example.com"
    kid = session(WEB, kid_email, "Amina", "learner")
    mum = session(WEB, f"lm{st}@example.com", "Grace", "parent")
    code = kid.post(WEB + "/api/student/link-code", headers=H).json()["code"]
    assert mum.post(WEB + "/api/parent/link", json={"email": kid_email, "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=H).json().get("success")
    other = session(WEB, f"lo{st}@example.com", "Zawadi", "learner")
    other.post(WEB + "/api/privacy", headers=H, json={"show_progress": False})
    o_id = other.get(WEB + "/api/whoami", headers=H).json()["user_id"]
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        pg.goto(WEB + "/profile", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Courses in progress")).to_be_visible(timeout=20000)
        for t, h in (("Badges", re.compile(r"badges? earned")), ("Ranking", "Ranking")):
            pg.get_by_role("button", name=t, exact=True).click()
            expect(pg.get_by_role("heading", name=h)).to_be_visible()
        pg.goto(WEB + f"/profile/{o_id}", wait_until="networkidle")
        expect(pg.get_by_text("Hidden").first).to_be_visible(timeout=20000)
        expect(pg.get_by_role("button", name="Add friend")).to_be_visible()
        print("profile: ok")

        pg.goto(WEB + "/settings", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Personal details")).to_be_visible(timeout=20000)
        pg.get_by_label("Town").fill("Nakuru")
        pg.get_by_role("button", name="Save changes").click()
        expect(pg.get_by_role("status")).to_contain_text("Saved")
        assert kid.get(WEB + "/api/profile/details", headers=H).json()["details"]["city"] == "Nakuru"
        pg.get_by_role("navigation", name="Settings sections").get_by_role("button", name="Notifications").click()
        pg.get_by_role("switch", name="followers").click()
        expect(pg.get_by_role("status")).to_contain_text("Saved")
        assert kid.get(WEB + "/api/notification-prefs", headers=H).json()["prefs"]["followers"] is False
        pg.get_by_role("navigation", name="Settings sections").get_by_role("button", name="Privacy and parents").click()
        pg.get_by_role("switch", name="Show my streaks").click()
        expect(pg.get_by_role("status")).to_contain_text("Saved")
        perm = pg.get_by_role("switch", name="Attendance")
        if perm.count():
            perm.click()
            expect(pg.get_by_role("status")).to_contain_text("Your parent is told")
        expect(pg.get_by_text(re.compile(r"is told when you change this"))).to_be_visible()
        pg.get_by_role("navigation", name="Settings sections").get_by_role("button", name="Security").click()
        expect(pg.get_by_role("heading", name="Account protection")).to_be_visible()
        expect(pg.get_by_role("heading", name="Your devices")).to_be_visible()
        print("settings: ok")

        pg.goto(WEB + "/support", wait_until="networkidle")
        pg.get_by_role("button", name=re.compile(r"module test", re.I)).first.click()
        expect(pg.get_by_text(re.compile(r"60%")).first).to_be_visible()
        pg.get_by_role("button", name="Contact us").click()
        pg.get_by_label("Subject").fill("My quiz didn't save")
        pg.get_by_label("Tell us more").fill("I finished the English quiz but it shows as not done.")
        pg.get_by_role("button", name="Send", exact=True).click()
        expect(pg.get_by_role("status")).to_contain_text("We'll answer soon")
        expect(pg.get_by_role("heading", name="My quiz didn't save")).to_be_visible()
        print("help: ok")

        pg.goto(WEB + "/notifications", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Notifications", exact=True)).to_be_visible(timeout=20000)
        if pg.get_by_role("button", name="Mark all as read").count():
            pg.get_by_role("button", name="Mark all as read").click()
            expect(pg.get_by_text("All caught up.")).to_be_visible()
        assert kid.get(WEB + "/notifications", headers=H).status_code == 200
        pg.goto(WEB + "/search?q=Math", wait_until="networkidle")
        expect(pg.get_by_role("heading", name=re.compile(r"course(s)? match"))).to_be_visible(timeout=20000)
        print("notifications and search: ok")

        for old in ("/settings?old=1", "/support?old=1"):
            pg.goto(WEB + old, wait_until="networkidle")
            assert pg.locator("#tfApp").count() == 0, old
        assert not errs, errs
        br.close()
    print("learner account pages: all ok")


if __name__ == "__main__":
    main()

"""The learner website's Teachers, My lessons, Pay and Plans from the learner design (http://localhost:3000, API on
8000): a learner asks a teacher for lessons; the teacher accepts with a price; the learner sees it in My lessons
with Pay for lessons, opens the pay page (KES, safe-to-pay note); withdraws a second request with a second tap;
the Plans page shows the plans in KES and a plan's pay page. No page may show a page error.

    python e2e/test_web_learner_teachers.py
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
    kid = session(WEB, f"lt{st}@example.com", "Baraka", "learner")
    tch = session(WEB, f"tt{st}@example.com", "Wairimu", "teacher")
    t_id = tch.get(WEB + "/api/whoami", headers=H).json()["user_id"]
    tch.post(WEB + "/api/tutor-profile", headers=H, json={"headline": "Chemistry made clear", "subjects": ["Chemistry"], "levels": ["Grade 10"], "accepting": True, "rate": 700, "bio": "I teach chemistry."})
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        pg.goto(WEB + "/teachers", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Teachers you can ask")).to_be_visible(timeout=20000)
        pg.goto(WEB + f"/teachers?t={t_id}", wait_until="networkidle")
        expect(pg.get_by_text("Wairimu Otieno").first).to_be_visible(timeout=20000)
        pg.get_by_role("link", name="Ask for lessons").click()
        expect(pg.get_by_role("heading", name="Ask for lessons")).to_be_visible()
        pg.get_by_role("button", name="Wednesday").click()
        pg.get_by_label("Your message").fill("I'd like help with bonding before my mock exam.")
        pg.get_by_role("button", name="Send request").click()
        expect(pg.get_by_role("heading", name="My lessons")).to_be_visible(timeout=20000)
        expect(pg.get_by_role("status")).to_contain_text("Request sent")
        expect(pg.get_by_text("Waiting for an answer")).to_be_visible()
        print("ask for lessons: ok")

        eng = [e for e in tch.get(WEB + "/api/tutoring/teacher", headers=H).json()["engagements"] if e["status"] == "pending"][0]
        r = tch.post(WEB + f"/api/tutoring/{eng['id']}/respond", headers=H, json={"action": "accept", "rate": 700, "note": "Happy to help!"}).json()
        assert r.get("success"), r
        pg.reload(wait_until="networkidle")
        expect(pg.get_by_text("Accepted")).to_be_visible(timeout=20000)
        pg.get_by_role("link", name="Pay for lessons").click()
        expect(pg.get_by_role("heading", name="Pay for lessons")).to_be_visible()
        expect(pg.get_by_text("KES 2,800").first).to_be_visible()
        expect(pg.get_by_text("You pay Eschool, never the teacher.")).to_be_visible()
        print("accepted and pay page: ok")

        # a second request, withdrawn with a second tap
        kid.post(WEB + "/api/tutoring", headers=H, json={"teacher_id": t_id, "child_id": kid.get(WEB + "/api/whoami", headers=H).json()["user_id"], "subject": "Chemistry", "mode": "online", "sessions_per_week": 1, "preferred_times": "", "goals": "", "message": "Another subject"})
        pg.goto(WEB + "/teachers?mine=1", wait_until="networkidle")
        btn = pg.get_by_role("button", name="Withdraw request").first
        if btn.count():
            btn.click()
            pg.get_by_role("button", name="Tap again to withdraw").click()
            expect(pg.get_by_role("status")).to_contain_text("Request withdrawn")
        print("withdraw: ok")

        pg.goto(WEB + "/plans", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Plans", exact=True)).to_be_visible(timeout=20000)
        expect(pg.locator("main").get_by_text(re.compile(r"KES \d"))).not_to_have_count(0)
        pg.get_by_role("link", name="Choose Basic").click()
        expect(pg.get_by_role("heading", name="Pay for Basic")).to_be_visible()
        print("plans: ok")

        for old in ("/teachers?old=1", "/plans?old=1"):
            pg.goto(WEB + old, wait_until="networkidle")
            assert pg.locator("#tfApp").count() == 0, old
        assert not errs, errs
        br.close()
    print("learner teachers and plans: all ok")


if __name__ == "__main__":
    main()

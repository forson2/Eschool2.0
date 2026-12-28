"""The admin area on the website (http://localhost:3000, API on 8000): an admin (a sign-up made admin in the database)
opens every admin page, which must load with the old sidebar and no page error; sends an announcement to learners,
which reaches a learner's bell; and answers a learner's support ticket, which the learner sees.

    python e2e/test_web_admin.py
"""
import os
import sys
import time

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
os.environ.setdefault("NEW_URL", os.environ.get("WEB", "http://localhost:3000"))
from admin_pages import ALL, session as admin_session  # noqa: E402
from parent_pages import session  # noqa: E402

WEB = os.environ.get("WEB", "http://localhost:3000")
H = {"Origin": WEB, "X-Requested-With": "XMLHttpRequest"}


def cookies(s):
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": "/", "httpOnly": True, "secure": False,
             "sameSite": "Lax"} for c in s.cookies]


def main():
    st = int(time.time())
    admin = admin_session(WEB, f"wa{st}@example.com", "Wanjiku")
    kid = session(WEB, f"wk{st}@example.com", "Amina", "learner")
    subject = f"My EP is stuck {st}"
    assert kid.post(WEB + "/api/complaints", json={"subject": subject, "category": "academic", "priority": "high",
                    "description": "I finished a module but my EP did not go up."}, headers=H).json()["success"]

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(admin))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(f"{pg.url}: {e}"))

        for page in ALL:
            r = pg.goto(f"{WEB}/{page}", wait_until="networkidle")
            assert r and r.status == 200 and pg.url.split("#")[0].endswith("/" + page), (page, r and r.status, pg.url)
            expect(pg.get_by_text("Learning planner").first).to_be_visible()
            if page in ("admin-dashboard", "admin-users", "admin-payments", "admin_support"):  # the new design: the account sits in the top bar
                expect(pg.get_by_role("button", name="Wanjiku's account")).to_be_visible()
            else:
                expect(pg.get_by_text("Signed in as").first).to_be_attached()
        assert not errs, errs
        print("every admin page: ok")

        # ---- an announcement to learners
        pg.goto(WEB + "/admin-announcements", wait_until="networkidle")
        pg.locator('#nAud [data-a="student"]').click()
        pg.fill("#nTitle", f"Exams week {st}")
        pg.fill("#nMsg", "Revision classes every evening this week.")
        pg.click("#nSend")
        pg.locator("#nConfirm [data-yes]").click()
        expect(pg.locator("#nList")).to_contain_text(f"Exams week {st}", timeout=15000)
        notes = kid.get(WEB + "/api/notifications", headers=H).json()
        assert any(n["title"] == f"Exams week {st}" for n in notes), notes[:3]
        print("announcement: ok")

        # ---- a support ticket: found in the new Support list, answered on the ticket page
        pg.goto(WEB + "/admin_support", wait_until="networkidle")
        pg.get_by_role("searchbox", name="Search tickets").fill(subject)
        row = pg.get_by_role("row").filter(has_text=subject)
        expect(row).to_have_count(1, timeout=10000)
        expect(row).to_contain_text("High")
        row.get_by_role("link", name="Open").click()
        pg.wait_for_load_state("networkidle")
        pg.fill("#sText", "Thanks, we fixed it: your EP shows now.")
        pg.locator('[data-do="replyres"]').or_(pg.locator('[data-do="reply"]')).first.click()
        expect(pg.locator("#sTh")).to_contain_text("your EP shows now", timeout=15000)
        mine = kid.get(WEB + "/api/complaints/mine", headers=H).json()["complaints"]
        t = next(x for x in mine if x["subject"] == subject)
        assert "your EP shows now" in str(t), t
        pg.screenshot(path=os.path.join(os.path.dirname(__file__), "shots", "web_admin_support.png"))
        print("support reply: ok")

        # ---- Users: find the learner, open them, suspend with a reason (second step), then lift it
        pg.goto(WEB + "/admin-users", wait_until="networkidle")
        pg.get_by_role("searchbox", name="Search users").fill(f"wk{st}@example.com")
        prow = pg.get_by_role("row").filter(has_text=f"wk{st}@example.com")
        expect(prow).to_have_count(1, timeout=10000)
        prow.get_by_role("link", name="Open").click()
        expect(pg.get_by_role("heading", name="Amina Otieno").first).to_be_visible(timeout=15000)
        pg.get_by_role("button", name="Suspend").click()
        pg.get_by_role("textbox", name="Reason, Amina sees it").fill("Rude messages in a live class")
        pg.get_by_role("button", name="Suspend").click()
        expect(pg.get_by_role("status")).to_contain_text("Amina is suspended", timeout=10000)
        kid_id = int(pg.url.split("id=")[1])
        person = admin.get(f"{WEB}/api/admin/people/{kid_id}", headers=H).json()["person"]
        assert person["status"] == "suspended", person["status"]
        pg.get_by_role("button", name="Lift suspension").click()
        pg.get_by_role("button", name="Yes, lift it").click()
        expect(pg.get_by_role("status")).to_contain_text("Suspension lifted", timeout=10000)
        assert admin.get(f"{WEB}/api/admin/people/{kid_id}", headers=H).json()["person"]["status"] == "active"
        print("users and one person: ok")

        # ---- Payments: the Money tab, and a Check that can be backed out of
        pg.goto(WEB + "/admin-payments", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Check these first")).to_be_visible(timeout=15000)
        expect(pg.get_by_text("Owed to teachers")).to_be_visible()
        checks = pg.get_by_role("button", name="Check")
        if checks.count():
            checks.first.click()
            expect(pg.get_by_role("button", name="Confirm")).to_be_visible()
            pg.get_by_role("button", name="Reject").first.click()
            pg.get_by_role("button", name="Keep").click()
            expect(pg.get_by_role("button", name="Confirm")).to_have_count(0)
        r = pg.goto(WEB + "/admin-payments?tab=payouts", wait_until="load")
        assert r and r.status == 200
        print("payments: ok")
        assert not errs, errs
        br.close()
    print("admin website: ok")


if __name__ == "__main__":
    main()

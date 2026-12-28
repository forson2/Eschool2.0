"""The learner Dashboard on the website (http://localhost:3000, API on 8000), drawn from the learner design's
"Dashboard (website)" screen: a new learner sees the design's menu and cards with no page error, finds a course from
the search box, sees a goal their linked parent set under Goals > Parents, writes, pins and deletes a note, moves the
calendar and opens a day, and sends a friend request from the Friends card.

    python e2e/test_web_learner_dashboard.py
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


def main():
    st = int(time.time())
    kid_email = f"ld{st}@example.com"
    kid = session(WEB, kid_email, "Amani", "learner")
    mum = session(WEB, f"lm{st}@example.com", "Grace", "parent")
    friend = session(WEB, f"lf{st}@example.com", f"Zawadi{st}", "learner")
    code = kid.post(WEB + "/api/student/link-code", headers=H).json()["code"]
    r = mum.post(WEB + "/api/parent/link", json={"email": kid_email, "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=H)
    assert r.json().get("success"), r.text
    kid_id = next(c["id"] for c in mum.get(WEB + "/api/parent/goals", headers=H).json()["children"])
    due = time.strftime("%Y-%m-%d", time.gmtime(time.time() + 3 * 3600 + 3 * 86400))
    r = mum.post(WEB + "/api/parent/goals", json={"child_id": kid_id, "type": "quizzes", "target": 5, "due": due, "reward": "movie night"}, headers=H)
    assert r.json().get("success"), r.text

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 768}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(WEB + "/dashboard", wait_until="networkidle")
        expect(pg.locator("#ldLoad")).to_have_count(0, timeout=20000)

        # the design's menu, groups and cards
        side = pg.get_by_role("complementary", name="Main menu")
        for name in ("Dashboard", "Courses", "Schedule", "Live classes", "Messages", "Resources", "Strategies", "Goals", "Progress",
                     "Career growth", "Friends", "Teachers", "Leaderboard", "Achievements", "Settings", "Help"):
            expect(side.get_by_role("link", name=name, exact=True)).to_be_visible()
        expect(side.get_by_role("link", name="Dashboard", exact=True)).to_have_attribute("aria-current", "page")
        for h in ("Quick actions", "My courses", "Academic strength", "Goals", "Points this week", "Recent activity", "Friends"):
            expect(pg.get_by_role("heading", name=h, exact=True)).to_be_visible()
        expect(pg.get_by_role("heading", name="Pick a course to start")).to_be_visible()
        expect(pg.get_by_role("heading", name="Getting started")).to_be_visible()
        print("menu and cards: ok")

        # search: a course by name, then the class filter
        pg.fill("#ldQ", "kiswahili")
        res = pg.get_by_role("region", name="Search results")
        expect(res.get_by_role("button", name="Kiswahili").first).to_be_visible()
        pg.fill("#ldQ", "zzzz")
        expect(res).to_contain_text("No course has that name")
        pg.keyboard.press("Escape")
        expect(res).to_have_count(0)
        print("course search: ok")

        # goals: the parent's goal, with the parent's name, under Parents; none of my own yet
        goals = pg.locator("#ldGoals")
        expect(goals).to_contain_text("Pass 5 quizzes")
        expect(goals.locator("em.mum")).to_have_text("Grace")
        goals.get_by_role("button", name="Mine").click()
        expect(goals).to_contain_text("You have not set a goal yet")
        goals.get_by_role("button", name="Parents").click()
        expect(goals).to_contain_text("movie night")
        print("goals from a parent: ok")

        # notes: new, write, pin, delete (the same notes as the app)
        pg.get_by_role("button", name="Notes", exact=True).click()
        panel = pg.get_by_role("region", name="Notes")
        panel.get_by_role("button", name="New note").click()
        box = panel.get_by_role("textbox", name="Note").first
        box.fill("Ask about question 4")
        box.blur()
        expect(pg.get_by_role("status")).to_have_text("Note saved")
        notes = kid.get(WEB + "/api/notes", headers=H).json()["notes"]
        assert any("Ask about question 4" in n["body"] and n["context_key"] == "page:/dashboard" for n in notes), notes[:2]
        panel.get_by_role("button", name="Pin note").click()
        expect(panel.get_by_role("button", name="Unpin note")).to_be_visible()
        panel.get_by_role("button", name="Delete note").click()
        panel.get_by_role("button", name="Tap again to delete").click()
        expect(panel).to_contain_text("No notes on this page yet")
        panel.get_by_role("button", name="Close notes").click()
        print("notes: ok")

        # calendar: next month and back, then a day
        cal = pg.locator("#ldCal")
        month = cal.get_by_role("heading").inner_text()
        cal.get_by_role("button", name="Next month").click()
        expect(cal.get_by_role("heading")).not_to_have_text(month)
        cal.get_by_role("button", name="Previous month").click()
        expect(cal.get_by_role("heading")).to_have_text(month)
        cal.locator("[data-a=day]").first.click()
        expect(cal.get_by_role("button", name="Back to calendar")).to_be_visible()
        cal.get_by_role("button", name="Back to calendar").click()
        print("calendar: ok")

        # friends: find a learner and send a request
        fr = pg.locator("#ldFriends")
        fr.get_by_role("searchbox", name="Search learners by name").fill(f"Zawadi{st}")
        fr.get_by_role("button", name=f"Add Zawadi{st} Otieno").click()
        expect(fr).to_contain_text("Requested")
        reqs = friend.get(WEB + "/api/people/follow-stats", headers=H).json()
        assert reqs["friend_requests"] == 1, reqs
        print("friend request: ok")

        # account menu and phone width
        pg.get_by_role("button", name="Amani's account").click()
        expect(pg.get_by_role("dialog", name="Account").get_by_role("link", name="Sign out")).to_be_visible()
        pg.keyboard.press("Escape")
        pg.set_viewport_size({"width": 390, "height": 844})
        pg.get_by_role("button", name="Open menu").click()
        expect(side.get_by_role("link", name="Courses", exact=True)).to_be_visible()
        pg.screenshot(path=os.path.join(os.path.dirname(__file__), "shots", "web_learner_dashboard_phone.png"))
        assert not errs, errs
        br.close()
    print("learner dashboard website: ok")


if __name__ == "__main__":
    main()

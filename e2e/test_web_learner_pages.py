"""The learner website pages drawn from the learner design's website screens (http://localhost:3000, API on 8000):
Progress (its four tabs), Goals (set a goal with the form, see a parent's goal, remove one with a second tap),
Leaderboard (its three tabs), Eschool Points and Achievements (its filter). No page may show a page error.

    python e2e/test_web_learner_pages.py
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
    kid_email = f"lp{st}@example.com"
    kid = session(WEB, kid_email, "Baraka", "learner")
    mum = session(WEB, f"lq{st}@example.com", "Wanjiru", "parent")
    code = kid.post(WEB + "/api/student/link-code", headers=H).json()["code"]
    assert mum.post(WEB + "/api/parent/link", json={"email": kid_email, "code": code.replace("-", ""), "relationship": "mother", "consent": True},
                    headers=H).json().get("success")
    kid_id = mum.get(WEB + "/api/parent/goals", headers=H).json()["children"][0]["id"]
    due = time.strftime("%Y-%m-%d", time.gmtime(time.time() + 3 * 3600 + 4 * 86400))
    assert mum.post(WEB + "/api/parent/goals", json={"child_id": kid_id, "type": "quizzes", "target": 4, "due": due, "reward": "a trip to the park"},
                    headers=H).json().get("success")

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        # Progress and its tabs
        pg.goto(WEB + "/progres", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Progress by subject")).to_be_visible(timeout=20000)
        expect(pg.get_by_role("complementary", name="Main menu").get_by_role("link", name="Progress", exact=True)).to_have_attribute("aria-current", "page")
        for tab, h in (("Courses", "Your courses"), ("Grades", "Grades by subject"), ("Study time", "Minutes a day this week"), ("Overview", "Points this week")):
            pg.get_by_role("button", name=tab, exact=True).click()
            expect(pg.get_by_role("heading", name=h)).to_be_visible()
        pg.get_by_role("link", name="Set a goal").click()
        expect(pg.get_by_role("heading", name="How many points this week?")).to_be_visible()
        pg.get_by_role("button", name="100 EP").click()
        pg.get_by_role("button", name="Lock my goal").click()
        expect(pg.get_by_role("status")).to_contain_text("Weekly goal set to 100 EP")
        expect(pg.get_by_text("Goal locked.")).to_be_visible()
        assert kid.get(WEB + "/api/ep/summary", headers=H).json()["week"]["goal"] == 100
        print("progress: ok")

        # Goals: the parent's goal, then one of my own from the form, then remove it
        pg.goto(WEB + "/goals", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Pass 4 quizzes")).to_be_visible(timeout=20000)
        expect(pg.get_by_text("From Wanjiru")).to_be_visible()
        expect(pg.get_by_text("Reward: a trip to the park")).to_be_visible()
        pg.get_by_role("button", name="Set a goal").first.click()
        pg.get_by_label("What do you want to do?").select_option("modules")
        pg.get_by_label("Target, module tests").fill("3")
        pg.get_by_role("button", name="Wednesday").click()
        pg.get_by_role("button", name="Start goal").click()
        expect(pg.get_by_role("status")).to_contain_text("Goal started")
        expect(pg.get_by_role("heading", name="Pass 3 module tests")).to_be_visible()
        mine = kid.get(WEB + "/api/learner/goals", headers=H).json()["goals"]
        assert any(g["title"] == "Pass 3 module tests" and g["study_days"] == [2] for g in mine), mine
        pg.get_by_role("button", name="Mine").click()
        expect(pg.get_by_text("From Wanjiru")).to_have_count(0)
        pg.get_by_role("button", name="Remove").click()
        pg.get_by_role("button", name="Yes, remove").click()
        expect(pg.get_by_role("status")).to_contain_text("Goal removed")
        expect(pg.get_by_text("No running goals")).to_be_visible()
        print("goals: ok")

        # Leaderboard tabs
        pg.goto(WEB + "/leaderboard", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="How to earn EP")).to_be_visible(timeout=20000)
        pg.get_by_role("button", name="Friends", exact=True).click()
        expect(pg.get_by_text("Add friends to see how you compare.").or_(pg.get_by_text("(you)")).first).to_be_visible()
        pg.get_by_role("button", name="My career").click()
        expect(pg.get_by_role("link", name="Career growth").last).to_be_visible()
        print("leaderboard: ok")

        # Points and Achievements
        pg.goto(WEB + "/points", wait_until="networkidle")
        expect(pg.get_by_text("Ready to spend")).to_be_visible(timeout=20000)
        expect(pg.get_by_role("heading", name="Swap your points")).to_be_visible()
        pg.get_by_role("button", name="Titles").click()
        pg.get_by_role("button", name="Earned").click()
        pg.goto(WEB + "/achievements", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Legendary vault")).to_be_visible(timeout=20000)
        expect(pg.get_by_role("button", name="Eschool Genesis, unlocked")).to_be_visible()
        pg.get_by_role("button", name="Unlocked", exact=True).click()
        expect(pg.locator("button.bdg[aria-label$=', locked']")).to_have_count(0)
        pg.get_by_role("button", name="Eschool Genesis, unlocked").click()
        expect(pg.get_by_role("heading", name="Eschool Genesis", exact=True)).to_be_visible()
        print("points and achievements: ok")

        # the old pages are still there
        r = pg.goto(WEB + "/progres?old=1", wait_until="load")
        assert r and r.status == 200
        assert not errs, errs
        br.close()
    print("learner website pages: ok")


if __name__ == "__main__":
    main()

"""The learner website's Resources, Strategies, study tools and course activities from the learner design
(http://localhost:3000, API on 8000): resources (type tabs, save, the saved tab, a resource page with like),
strategies (For me, All strategies, a strategy: use it and mark it used today, the fit quiz, the focus timer,
community tips: post and delete with a second tap, explain it simply into notes) and the activities (Muddiest
Point saved, a Lucky Dip question). No page may show a page error.

    python e2e/test_web_learner_study.py
"""
import json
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
    email = f"lz{int(time.time())}@example.com"
    kid = session(WEB, email, "Baraka", "learner")
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        # Resources
        pg.goto(WEB + "/resourses", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Resources", exact=True)).to_be_visible(timeout=20000)
        first = pg.locator("section.cc").first
        expect(first).to_be_visible()
        title = first.locator("b").first.inner_text()
        first.get_by_role("button", name=re.compile(r"^Save ")).click()
        expect(pg.get_by_role("status")).to_contain_text("Saved")
        pg.get_by_role("button", name=re.compile(r"^Saved")).click()
        expect(pg.locator("section.cc")).to_have_count(1)
        pg.locator("section.cc").get_by_role("link", name="Open").click()
        expect(pg.get_by_role("heading", name=title)).to_be_visible()
        pg.get_by_role("button", name=re.compile(r"^Like")).click()
        expect(pg.get_by_role("button", name=re.compile(r"^Liked"))).to_be_visible()
        print("resources: ok")

        # Strategies: All, one strategy, use it, mark used
        pg.goto(WEB + "/strategies", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Strategies I am using")).to_be_visible(timeout=20000)
        pg.get_by_role("button", name="All strategies").click()
        pg.get_by_role("link", name=re.compile(r"Active Recall")).click()
        expect(pg.get_by_role("heading", name="Active Recall")).to_be_visible()
        pg.get_by_role("button", name="I'll use this").click()
        expect(pg.get_by_role("status")).to_contain_text("Added to your strategies")
        pg.get_by_role("button", name="I used it today").click()
        expect(pg.get_by_text("Used today")).to_be_visible()
        me = kid.get(WEB + "/api/strategies/me", headers=H).json()
        assert [u for u in me["using"] if u["sid"] == 1 and u["today"]], me["using"]
        print("strategy: ok")

        # the fit quiz
        pg.goto(WEB + "/strategies?quiz=1", wait_until="networkidle")
        for _ in range(5):
            pg.get_by_role("radio").first.click()
            pg.get_by_role("button", name=re.compile(r"^(Next|See what suits me)$")).click()
        expect(pg.get_by_role("heading", name="These suit you")).to_be_visible()
        pg.get_by_role("button", name="Use these three").click()
        expect(pg.get_by_role("heading", name="Strategies I am using")).to_be_visible(timeout=20000)
        print("fit quiz: ok")

        # focus timer page, review page with nothing due
        pg.goto(WEB + "/strategies?timer=1", wait_until="networkidle")
        expect(pg.get_by_role("button", name="Start focus")).to_be_visible(timeout=20000)
        pg.get_by_role("button", name="Start focus").click()
        expect(pg.get_by_role("button", name="Pause")).to_be_visible()
        pg.get_by_role("button", name="Start again").click()
        pg.goto(WEB + "/strategies?review=next", wait_until="networkidle")
        expect(pg.get_by_text("Nothing to review right now")).to_be_visible(timeout=20000)
        print("timer and review: ok")

        # study tools: explain it simply goes to notes
        pg.goto(WEB + "/strategies?tab=tools", wait_until="networkidle")
        pg.get_by_label("Teach it to a younger learner").fill("Atoms share electrons so both get a full outer shell.")
        pg.get_by_role("button", name="Save to my notes").click()
        expect(pg.get_by_role("status")).to_contain_text("Saved to your notes")
        assert any("full outer shell" in n["body"] for n in kid.get(WEB + "/api/notes", headers=H).json()["notes"])
        print("explain it simply: ok")

        # community tips: post, then delete with a second tap
        pg.get_by_role("button", name="Community tips").click()
        tip = f"Teach a friend what you learned, it sticks better number {int(time.time()) % 100000}"
        pg.get_by_label("Your tip").fill(tip)
        pg.get_by_role("button", name="Post my tip").click()
        expect(pg.get_by_role("status")).to_contain_text("Tip posted")
        row = pg.locator("main li", has_text=tip)
        expect(row).to_be_visible()
        row.get_by_role("button", name="Delete").click()
        row.get_by_role("button", name="Tap again to delete").click()
        expect(pg.get_by_role("status")).to_contain_text("Tip deleted")
        print("community tips: ok")

        # activities: the list, Muddiest Point, Lucky Dip
        pg.goto(WEB + "/courses?tab=activities", wait_until="networkidle")
        expect(pg.get_by_role("heading", name="Your recent activities")).to_be_visible(timeout=20000)
        pg.get_by_role("link", name=re.compile(r"Muddiest Point")).click()
        pg.get_by_label("What confuses you?").fill("When do I flip the inequality sign?")
        pg.get_by_role("button", name="Save it").click()
        expect(pg.get_by_role("status")).to_contain_text("Saved")
        items = kid.get(WEB + "/api/storage", headers=H).json()["items"]
        assert json.loads(items[f"activity.muddy.{email}"])[0]["text"].startswith("When do I flip"), items
        pg.goto(WEB + "/courses?game=lucky", wait_until="networkidle")
        pg.get_by_role("button", name="Start").click()
        pg.locator("button.op").first.click()
        expect(pg.get_by_text(re.compile(r"^(Right!|Not quite\.)$"))).to_be_visible()
        print("activities: ok")

        for old in ("/resourses?old=1", "/strategies?old=1"):
            pg.goto(WEB + old, wait_until="networkidle")
            assert pg.locator("#tfApp").count() == 0, old
        assert not errs, errs
        br.close()
    print("learner study pages: all ok")


if __name__ == "__main__":
    main()

"""The learner website's Career growth from the learner design (http://localhost:3000, API on 8000): a new learner
with no career chooses Doctor, sees My career, saves a career in Explore, opens a career page and Compare, answers a
mission (one try), takes the interest test (saved in the account) and opens Insights. No page may show a page error.

    python e2e/test_web_learner_career.py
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
    email = f"lk{int(time.time())}@example.com"
    kid = session(WEB, email, "Baraka", "learner")
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
        ctx.add_cookies(cookies(kid))
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        pg.goto(WEB + "/careerD", wait_until="networkidle")
        expect(pg.get_by_text("Choose your dream career").first).to_be_visible(timeout=20000)
        pg.get_by_role("link", name="Choose my career").click()
        pg.get_by_role("button", name=re.compile(r"^Doctor")).click()
        expect(pg.get_by_role("status")).to_contain_text("Your dream career is now Doctor")
        expect(pg.get_by_role("heading", name="Subjects you need")).to_be_visible()
        assert kid.get(WEB + "/api/career/me", headers=H).json()["career"]["key"] == "doctor"
        print("choose a career: ok")

        pg.get_by_role("button", name="Explore", exact=True).click()
        pg.get_by_role("button", name="Save Nurse").click()
        expect(pg.get_by_role("status")).to_contain_text("Career saved")
        pg.get_by_role("button", name="Saved (1)").click()
        expect(pg.locator("#exGrid section")).to_have_count(1)
        items = kid.get(WEB + "/api/storage", headers=H).json()["items"]
        assert json.loads(items[f"savedCareers_{email}"]) == ["nurse"]
        pg.locator("#exGrid").get_by_role("link", name="View career").click()
        expect(pg.get_by_role("heading", name="Nurse", exact=True)).to_be_visible()
        pg.get_by_role("link", name="Compare").click()
        expect(pg.get_by_role("heading", name="Compare careers")).to_be_visible()
        expect(pg.get_by_label("Career 1")).to_have_value("nurse")
        print("explore, career page, compare: ok")

        pg.goto(WEB + "/careerD?tab=missions", wait_until="networkidle")
        expect(pg.get_by_role("button", name="Lock in my answer")).to_be_disabled(timeout=20000)
        pg.get_by_role("radio").first.click()
        pg.get_by_role("button", name="Lock in my answer").click()
        expect(pg.get_by_role("status")).to_contain_text(re.compile(r"Right!|Not this time"))
        st = kid.get(WEB + "/api/career/me", headers=H).json()["missions"][0]["state"]
        assert st in ("right", "wrong"), st
        print("mission: ok")

        pg.get_by_role("button", name="Interest test").click()
        for _ in range(40):
            pg.get_by_role("radio").first.click()
            done = pg.get_by_role("button", name="See my result")
            if done.count():
                done.click()
                break
            pg.get_by_role("button", name="Next", exact=True).click()
        expect(pg.get_by_text("Your interests point to")).to_be_visible()
        items = kid.get(WEB + "/api/storage", headers=H).json()["items"]
        assert json.loads(items[f"careerTestResult_{email}"])["topField"], items
        assert kid.get(WEB + "/api/career/me", headers=H).json()["test_done"]
        print("interest test: ok")

        pg.get_by_role("button", name="Insights").click()
        expect(pg.get_by_text("Your readiness")).to_be_visible()
        pg.goto(WEB + "/careerD?old=1", wait_until="networkidle")
        assert pg.locator("#exGrid").count() == 0
        assert not errs, errs
        br.close()
    print("learner career: all ok")


if __name__ == "__main__":
    main()

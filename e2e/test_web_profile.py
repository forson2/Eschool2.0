"""(The old profile pages, still at ?old=1; the learner design's Profile is in test_web_learner_account.py.)
Profiles on the website (http://localhost:3000, API on 8000): two learners, a teacher and a parent sign up.
- Amina opens Brian's profile and taps Add friend; Brian sees the request on his own profile and accepts it; both
  now show 1 friend and "Friends".
- Amina opens the teacher's profile; Follow teacher gets the old app's answer (teachers are hired, not followed).
- The teacher opens Amina's profile (the teacher layout), the parent opens their child's profile (the parent layout),
  Amina opens the parent's id (the old "is a parent" note), and the parent's own /profile goes to their settings.
Every page must load without a page error.

    python e2e/test_web_profile.py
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
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": "/", "httpOnly": True, "secure": False, "sameSite": "Lax"} for c in s.cookies]


def main():
    st = int(time.time())
    amina_email = f"pa{st}@example.com"
    amina = session(WEB, amina_email, "Amina", "learner")
    brian = session(WEB, f"pb{st}@example.com", "Brian", "learner")
    teacher = session(WEB, f"pt{st}@example.com", "Peter", "teacher")
    mum = session(WEB, f"pm{st}@example.com", "Grace", "parent")
    code = amina.post(WEB + "/api/student/link-code", headers=H).json()["code"]
    assert mum.post(WEB + "/api/parent/link", json={"email": amina_email, "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=H).json().get("success")
    uid = {n: s.get(WEB + "/api/whoami", headers=H).json()["user_id"] for n, s in [("amina", amina), ("brian", brian), ("teacher", teacher), ("mum", mum)]}

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        errs = []

        def page(s):
            ctx = br.new_context(viewport={"width": 1280, "height": 860})
            ctx.add_cookies(cookies(s))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errs.append(f"{pg.url}: {e}"))
            return pg

        ap, bp, tp, mp = page(amina), page(brian), page(teacher), page(mum)

        # Amina asks Brian to be friends from his profile
        ap.goto(WEB + f"/profile/{uid['brian']}?old=1", wait_until="networkidle")
        expect(ap.get_by_text("Brian Otieno").filter(visible=True).first).to_be_visible()
        ap.locator('#relActions [data-rel="add"]').click()
        expect(ap.locator("#relActions")).to_contain_text("Request sent", timeout=15000)
        ap.screenshot(path="shots/web_profile_request.png")
        print("friend request sent: ok")

        # Brian accepts it from Amina's profile (the request shows there as Accept friend request)
        bp.goto(WEB + f"/profile/{uid['amina']}?old=1", wait_until="networkidle")
        bp.locator('#relActions [data-rel="accept"]').click()
        expect(bp.locator("#relActions")).to_contain_text("Friends", timeout=15000)
        expect(bp.locator(f'[data-friends-count="{uid["amina"]}"]').first).to_have_text("1")
        ap.goto(WEB + "/profile?old=1", wait_until="networkidle")
        expect(ap.locator(f'[data-friends-count="{uid["amina"]}"]').first).to_have_text("1")
        print("friend request accepted, both have 1 friend: ok")

        # Amina taps Follow teacher: the old app answers that teachers are hired on the Teachers page, not followed
        ap.goto(WEB + f"/profile/{uid['teacher']}?old=1", wait_until="networkidle")
        ap.locator('#relActions [data-rel="follow"]').click()
        expect(ap.locator("#relNote")).to_contain_text("Teachers can't be followed", timeout=15000)
        print("a teacher's profile, Follow teacher answered as on the old site: ok")

        # the same page in each viewer's own layout
        tp.goto(WEB + f"/profile/{uid['amina']}?old=1", wait_until="networkidle")
        expect(tp.get_by_text("Amina Otieno").filter(visible=True).first).to_be_visible()
        assert tp.locator('a[href="/teacher-dashboard"]').count() > 0, "the teacher's own menu"
        mp.goto(WEB + f"/profile/{uid['amina']}?old=1", wait_until="networkidle")
        expect(mp.get_by_text("Amina Otieno").filter(visible=True).first).to_be_visible()
        assert mp.locator('a[href="/parent-dashboard"]').count() > 0, "the parent's own menu"
        mp.screenshot(path="shots/web_profile_parent.png")
        ap.goto(WEB + f"/profile/{uid['mum']}?old=1", wait_until="networkidle")
        expect(ap.get_by_text("Grace Otieno is a parent")).to_be_visible()
        mp.goto(WEB + "/profile?old=1", wait_until="networkidle")
        assert "/parent-settings" in mp.url, mp.url
        ap.goto(WEB + f"/profile/{uid['amina']}?old=1", wait_until="networkidle")
        assert ap.url.rstrip("/").endswith("/profile"), ap.url
        print("each viewer's layout, a parent's id, your own id: ok")

        # signed out: to the sign-in page
        out = br.new_page()
        out.goto(WEB + f"/profile/{uid['brian']}?old=1")
        assert "/Login" in out.url, out.url
        assert not errs, errs
        br.close()
    print("website profiles: ok")


if __name__ == "__main__":
    main()

"""The learner website's Messages and Friends from the learner design (http://localhost:3000, API on 8000), with
two learners in two browsers: a friend request is accepted on the Friends page, one learner writes and the other
sees it arrive, chat options (notifications, block with a second tap, unblock, report), the group call picker,
and removing a friend with a second tap. No page may show a page error.

    python e2e/test_web_learner_messages.py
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
    a = session(WEB, f"ma{st}@example.com", "Baraka", "learner")
    b = session(WEB, f"mb{st}@example.com", "Zawadi", "learner")
    a_id = a.get(WEB + "/api/whoami", headers=H).json().get("user_id") or a.get(WEB + "/api/v1/auth/me", headers=H).json().get("id")
    b_id = b.get(WEB + "/api/whoami", headers=H).json().get("user_id") or b.get(WEB + "/api/v1/auth/me", headers=H).json().get("id")
    assert a.post(WEB + f"/api/users/{b_id}/friend", headers=H).json().get("success"), "friend request"

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        errs = []
        pages = []
        for s in (a, b):
            ctx = br.new_context(viewport={"width": 1366, "height": 800}, timezone_id="Africa/Nairobi")
            ctx.add_cookies(cookies(s))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pages.append(pg)
        pa, pb = pages

        # Zawadi accepts on the Friends page
        pb.goto(WEB + "/messages?tab=friends", wait_until="networkidle")
        expect(pb.get_by_role("heading", name="Friends", exact=True)).to_be_visible(timeout=20000)
        expect(pb.get_by_role("complementary", name="Main menu").get_by_role("link", name=re.compile(r"^Friends")).first).to_have_attribute("aria-current", "page")
        pb.get_by_role("button", name="Accept").click()
        expect(pb.get_by_role("status")).to_contain_text("You are now friends")
        expect(pb.get_by_role("heading", name="Your 1 friend")).to_be_visible()
        print("friend request: ok")

        # she writes; Baraka sees it arrive without reloading
        pa.goto(WEB + f"/messages?u={b_id}", wait_until="networkidle")
        expect(pa.get_by_role("textbox", name="Message")).to_be_visible(timeout=20000)
        pb.get_by_role("link", name="Message Baraka Otieno").click()
        expect(pb.get_by_role("textbox", name="Message")).to_be_visible(timeout=20000)
        pb.get_by_role("textbox", name="Message").fill("Habari! Did you finish the maths?")
        pb.get_by_role("button", name="Send").click()
        expect(pb.locator(".bb.me2").last).to_contain_text("Did you finish the maths?")
        expect(pa.locator(".bb").last).to_contain_text("Did you finish the maths?", timeout=15000)
        pa.get_by_role("textbox", name="Message").fill("Yes, all of it")
        pa.get_by_role("textbox", name="Message").press("Enter")
        expect(pb.locator(".bb").last).to_contain_text("Yes, all of it", timeout=15000)
        print("chat: ok")

        # chat options: notifications off, block (second tap), then unblock; report
        pa.get_by_role("link", name="Chat options").click()
        expect(pa.get_by_role("heading", name="Chat with Zawadi")).to_be_visible()
        pa.get_by_role("switch", name="Notifications").click()
        expect(pa.get_by_role("status")).to_contain_text("Notifications off")
        pa.get_by_role("button", name="Block", exact=True).click()
        pa.get_by_role("button", name="Tap again to block").click()
        expect(pa.get_by_role("status")).to_contain_text("Zawadi is blocked")
        pa.goto(WEB + f"/messages?u={b_id}", wait_until="networkidle")
        expect(pa.get_by_text("You blocked this person.")).to_be_visible(timeout=20000)
        pa.get_by_role("link", name="Chat options").click()
        pa.get_by_role("button", name="Unblock").click()
        expect(pa.get_by_role("status")).to_contain_text("Zawadi is unblocked")
        pa.get_by_role("button", name="Report", exact=True).click()
        pa.get_by_role("button", name="Something else").click()
        pa.get_by_role("checkbox").uncheck()
        pa.get_by_role("button", name="Send report").click()
        expect(pa.get_by_role("status")).to_contain_text("Report sent")
        print("chat options: ok")

        # the group call picker lists the friend
        pa.goto(WEB + "/messages?group=1", wait_until="networkidle")
        expect(pa.get_by_role("heading", name="Start a group call")).to_be_visible(timeout=20000)
        pa.get_by_role("checkbox", name="Call Zawadi Otieno").check()
        expect(pa.get_by_role("button", name="Start the call with 1 person")).to_be_enabled()
        print("group call picker: ok")

        # remove the friend with a second tap
        pa.goto(WEB + "/messages?tab=friends", wait_until="networkidle")
        pa.get_by_role("button", name="Remove Zawadi Otieno").click()
        pa.get_by_role("button", name="Remove", exact=True).click()
        expect(pa.get_by_role("status")).to_contain_text("Removed from your friends")
        assert not a.get(WEB + "/api/friends", headers=H).json()["friends"]
        print("remove friend: ok")

        pa.goto(WEB + "/messages?old=1", wait_until="networkidle")
        assert pa.locator(".ml").count() == 0
        assert not errs, errs
        br.close()
    print("learner messages: all ok")


if __name__ == "__main__":
    main()

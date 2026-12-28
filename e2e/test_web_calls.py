"""Calls on the website (http://localhost:3000, API on 8000), with two browsers and fake cameras: a learner and their
parent (linked, so they may call each other). The learner starts a video call from Messages; the parent, on another
page, gets the ringing bar, answers, and both are connected (the picture and sound go straight between the two
browsers); the parent hangs up and the chat shows the call. Then a group call: the learner starts it from Messages, the
parent joins from the bar and both are in it.

    python e2e/test_web_calls.py
"""
import os
import sys
import time

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
from parent_pages import session  # noqa: E402

WEB = os.environ.get("WEB", "http://localhost:3000")
H = {"Origin": WEB, "X-Requested-With": "XMLHttpRequest"}
ARGS = ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"]


def cookies(s):
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": "/", "httpOnly": True, "secure": False, "sameSite": "Lax"} for c in s.cookies]


def main():
    st = int(time.time())
    kid_email = f"ck{st}@example.com"
    kid = session(WEB, kid_email, "Amina", "learner")
    mum = session(WEB, f"cm{st}@example.com", "Grace", "parent")
    code = kid.post(WEB + "/api/student/link-code", headers=H).json()["code"]
    assert mum.post(WEB + "/api/parent/link", json={"email": kid_email, "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=H).json().get("success")
    mum_id = mum.get(WEB + "/api/whoami", headers=H).json()["user_id"]

    with sync_playwright() as p:
        br = p.chromium.launch(args=ARGS)
        kc = br.new_context(viewport={"width": 1280, "height": 860}, permissions=["camera", "microphone"])
        kc.add_cookies(cookies(kid))
        mc = br.new_context(viewport={"width": 1280, "height": 860}, permissions=["camera", "microphone"])
        mc.add_cookies(cookies(mum))
        kp, mp = kc.new_page(), mc.new_page()
        errs = []
        for pg in (kp, mp):
            pg.on("pageerror", lambda e: errs.append(str(e)))

        mp.goto(WEB + "/parent-dashboard", wait_until="networkidle")
        kp.goto(WEB + f"/messages?u={mum_id}", wait_until="networkidle")
        expect(kp.get_by_role("button", name="Video call")).to_be_enabled(timeout=20000)
        kp.get_by_role("button", name="Video call").click()

        # the parent, on the dashboard, gets the ringing bar and answers
        expect(mp.locator(".esc-bar.show")).to_be_visible(timeout=20000)
        mp.locator(".esc-bar .esc-yes").click()
        for pg in (kp, mp):
            expect(pg.locator(".esc-state")).to_have_text("Connected", timeout=30000)
        # the picture really arrives on both sides
        for pg in (kp, mp):
            pg.wait_for_function("() => { const v = document.querySelector('.esc-remote'); return v && v.srcObject && v.videoWidth > 0; }", timeout=30000)
        time.sleep(2)
        kp.screenshot(path="shots/web_call_learner.png")
        mp.locator(".esc-end").click()
        expect(kp.locator(".esc-state")).to_be_hidden(timeout=20000)
        conv = kid.get(WEB + f"/messages/conversation/{mum_id}", headers=H).json()
        assert conv[-1]["kind"] == "call" and "Video call" in conv[-1]["text"], conv[-1]
        print("one-to-one video call: ok")

        # a group call through the same script (EschoolCalls.startGroup, as the Messages page's group call does)
        for pg in (kp, mp):
            pg.wait_for_function("() => !window.EschoolCalls.isActive()", timeout=20000)
        started = kp.evaluate(f"() => window.EschoolCalls.startGroup([{{ id: {mum_id}, name: 'Grace' }}], 'audio', 'Revision group')")
        assert started is True, started
        expect(mp.locator(".esc-bar.show")).to_be_visible(timeout=20000)
        mp.locator(".esc-bar .esc-yes").click()
        for pg in (kp, mp):
            pg.wait_for_function("() => window.EschoolCalls && window.EschoolCalls.inGroup()", timeout=20000)
        kp.wait_for_function("() => document.querySelectorAll('.esg audio').length > 0 && [...document.querySelectorAll('.esg audio')].some(a => a.srcObject)", timeout=30000)
        kp.screenshot(path="shots/web_group_call.png")
        kp.evaluate("() => window.EschoolCalls.end && document.querySelector('.esg-leave').click()")
        mp.locator(".esg-leave").click()
        print("group call: ok")
        assert not errs, errs
        br.close()
    print("website calls: ok")


if __name__ == "__main__":
    main()

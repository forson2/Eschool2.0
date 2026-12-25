"""Calls in the app at phone size, with fake cameras (Expo web on 8082, website on 3000, API on 8000). A learner and
their parent (linked, so they may call each other):
 1. app to app: the learner video-calls from the chat; the parent's app rings on the home screen; they answer and
    both are connected (the timer runs and the picture arrives); the learner mutes, the parent hangs up, and the chat
    shows the call.
 2. website to app: the learner calls from the website's Messages page; the parent answers in the app.
 3. a group call: the learner starts one from Messages (Group call), the parent joins from the ring card, and both are in.
APP_URL, WEB, API_URL. Pictures go to shots/."""
import json
import os
import re
import sys
import time

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
from parent_pages import session  # noqa: E402

APP = os.environ.get("APP_URL", "http://localhost:8082")
WEB = os.environ.get("WEB", "http://localhost:3000")
API = os.environ.get("API_URL", "http://localhost:8000")
PW = "Str0ng!Pass1"
ARGS = ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"]
os.makedirs("shots", exist_ok=True)
st = int(time.time())
H = {"X-Requested-With": "XMLHttpRequest"}


def reg(email, first, role):
    r = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Otieno", "email": email, "password": PW, "role": role, "country": "KE"})
    assert r.status_code in (200, 201), r.text
    return r.json()


def auth(t):
    return {"Authorization": f"Bearer {t['access_token']}", **H}


kid = reg(f"ak{st}@example.com", "Amina", "student")
mum = reg(f"am{st}@example.com", "Grace", "parent")
code = requests.post(API + "/api/student/link-code", headers=auth(kid)).json()["code"]
assert requests.post(API + "/api/parent/link", json={"email": kid["user"]["email"], "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=auth(mum)).json().get("success")
requests.post(API + "/messages/send", json={"receiver_id": mum["user"]["id"], "text": "Hi Mum"}, headers=auth(kid))
kid_id, mum_id = kid["user"]["id"], mum["user"]["id"]


def app_context(br, who):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, permissions=["camera", "microphone"])
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(who['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(who['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(who['user']))}); localStorage.setItem('eschool.gs.seen.{who['user']['id']}', '1'); }}""")
    return ctx


def frame_video_ok(pg):
    """The other person's picture arrived in the call page (one-to-one: the big picture)."""
    return pg.wait_for_function("""() => { const f = document.querySelector("iframe[title='Call']"); const d = f && f.contentDocument;
        const v = d && d.getElementById('remote'); return !!(v && v.srcObject && v.videoWidth > 0); }""", timeout=30000)


with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    kc, mc = app_context(br, kid), app_context(br, mum)
    kp, mp = kc.new_page(), mc.new_page()
    errs = []
    for pg in (kp, mp):
        pg.on("pageerror", lambda e: errs.append(str(e)))

    # ---- 1. app to app, video
    mp.goto(APP + "/")
    kp.goto(APP + f"/chat/{mum_id}")
    expect(kp.get_by_test_id("call-video")).to_be_enabled(timeout=40000)
    expect(mp.get_by_text("Good", exact=False).first).to_be_visible(timeout=40000)
    kp.get_by_test_id("call-video").click()
    expect(kp.get_by_test_id("call-screen")).to_be_visible(timeout=15000)
    expect(mp.get_by_test_id("incoming-call")).to_be_visible(timeout=20000)
    expect(mp.get_by_test_id("incoming-call")).to_contain_text("Video call")
    mp.wait_for_timeout(800)
    mp.screenshot(path="shots/call_01_ringing.png")
    mp.get_by_test_id("call-answer").click()
    for pg in (kp, mp):
        expect(pg.get_by_test_id("call-status").first).to_have_text(re.compile(r"^\d+:\d\d$"), timeout=40000)
        frame_video_ok(pg)
    time.sleep(2)
    kp.screenshot(path="shots/call_02_video.png")
    kp.get_by_test_id("call-mic").click()
    expect(kp.get_by_test_id("call-mic")).to_have_accessible_name("Unmute")
    mp.get_by_test_id("call-end").click()
    expect(kp.get_by_text("Call ended").first).to_be_visible(timeout=20000)
    expect(kp.get_by_test_id("call-screen")).to_be_hidden(timeout=10000)
    conv = requests.get(API + f"/messages/conversation/{mum_id}", headers=auth(kid)).json()
    assert conv[-1]["kind"] == "call" and "Video call" in conv[-1]["text"], conv[-1]
    print("app to app video call: ok")

    # ---- 2. website to app, voice
    ks = session(WEB, kid["user"]["email"], "Amina", "learner")      # signs the same learner in on the website
    wc = br.new_context(viewport={"width": 1280, "height": 860}, permissions=["camera", "microphone"])
    wc.add_cookies([{"name": c.name, "value": c.value, "domain": "localhost", "path": "/", "httpOnly": True, "secure": False, "sameSite": "Lax"} for c in ks.cookies])
    wp = wc.new_page()
    wp.goto(WEB + f"/messages?user={mum_id}", wait_until="networkidle")
    expect(wp.locator("#voiceCallBtn")).to_be_enabled(timeout=20000)
    wp.locator("#voiceCallBtn").click()
    expect(mp.get_by_test_id("incoming-call")).to_contain_text("Voice call", timeout=20000)
    mp.get_by_test_id("call-answer").click()
    expect(wp.locator(".esc-state")).to_have_text("Connected", timeout=40000)
    expect(mp.get_by_test_id("call-status").first).to_have_text(re.compile(r"^\d+:\d\d$"), timeout=40000)
    mp.screenshot(path="shots/call_03_voice_from_web.png")
    wp.locator(".esc-end").click()
    expect(mp.get_by_test_id("call-screen")).to_be_hidden(timeout=20000)
    wc.close()
    print("website to app voice call: ok")

    # ---- 3. group call from Messages
    kp.goto(APP + "/messages")
    kp.get_by_test_id("group-call").click()
    kp.get_by_test_id(f"gc-{mum_id}").click()
    kp.get_by_label("Name of the call (optional)").fill("Revision group")
    kp.get_by_test_id("gc-start").click()
    expect(kp.get_by_test_id("call-screen")).to_be_visible(timeout=15000)
    expect(mp.get_by_test_id("incoming-call")).to_contain_text("group voice call", timeout=20000)
    mp.get_by_test_id("call-answer").click()
    for pg in (kp, mp):
        expect(pg.get_by_text("2 in the call").first).to_be_visible(timeout=30000)
    for name, pg in (("learner", kp), ("parent", mp)):
        try:
            expect(pg.get_by_test_id("call-status").first).to_have_text(re.compile(r"^\d+:\d\d$"), timeout=40000)
        except AssertionError:
            pg.screenshot(path=f"shots/call_fail_{name}.png")
            print(name, "status:", pg.get_by_test_id("call-status").first.inner_text(), "peers:", pg.evaluate("""() => { const f = document.querySelector("iframe[title='Call']"); return f && [...f.contentDocument.querySelectorAll(".tile")].map(t => t.className + ":" + t.querySelector("span").textContent); }"""))
            raise
    kp.screenshot(path="shots/call_04_group.png")
    mp.get_by_test_id("call-end").click()
    expect(mp.get_by_test_id("call-screen")).to_be_hidden(timeout=15000)
    kp.get_by_test_id("call-end").click()
    print("group call: ok")

    assert not errs, errs
    br.close()
print("app calls: ok")

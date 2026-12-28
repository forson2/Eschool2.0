"""The teacher's Progress and live classes in the app at phone size, with a real class: Progress (ranges, the number
plotted); Create Live (plan a class, see it, delete it); Go live now: the studio checks the (fake) camera and microphone, and on
Go live the teacher agrees that live classes are recorded; a learner on Basic watches it in the app
(the picture arrives over WebRTC from the teacher's studio), chats and raises a hand; the teacher answers, lowers the
hand, the recording reaches Eschool, and the teacher ends the class.
APP_URL (Expo web), API_URL, DATABASE (psql URL). Pictures go to shots/."""
import json
import os
import subprocess
import time
from datetime import datetime, timedelta, timezone

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
DB = os.environ.get("DATABASE", "postgresql://eschool:eschool@localhost:5432/eschool")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
word = "".join("abcdefghij"[int(d)] for d in str(stamp)[-6:]).capitalize()


def register(email, first, last, role="student"):
    r = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": last, "email": email,
                                                           "password": "Str0ng!Pass1", "role": role, "country": "KE"})
    assert r.status_code in (200, 201), r.text
    return r.json()


def H(a):
    return {"Authorization": f"Bearer {a['access_token']}", "X-Requested-With": "XMLHttpRequest"}


def sql(q):
    return subprocess.run(["psql", DB, "-tAqc", q], check=True, capture_output=True, text=True).stdout.strip()


def signed_in(br, who, **kw):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi", **kw)
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(who['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(who['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(who['user']))}); localStorage.setItem('eschool.gs.seen.{who['user']['id']}', '1'); }}""")
    return ctx


teacher = register(f"wt{stamp}@example.com", "Grace", "Wanjiru" + word, "teacher")
learner = register(f"wl{stamp}@example.com", "Baraka", "Kamau" + word)
start = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
end = (datetime.now(timezone.utc) + timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
sql(f"UPDATE users SET plan = 'basic', plan_started_at = '{start}', plan_expires_at = '{end}' WHERE id = {learner['user']['id']}")
requests.post(API + "/api/recording/consent", headers=H(learner))
ARGS = ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"]


def menu(pg):
    """Open the side menu (the button at the top left), as the learner app has it."""
    if not pg.get_by_test_id("menu-drawer").is_visible():
        pg.locator('[data-testid^="open-menu"]:visible').first.click()
        pg.wait_for_timeout(600)


with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    tctx = signed_in(br, teacher, permissions=["camera", "microphone"])
    pg = tctx.new_page()
    errs = []
    pg.on("pageerror", lambda x: errs.append(str(x)))

    # ---- Menu: nothing "Soon" any more
    pg.goto(APP + "/")
    menu(pg)
    expect(pg.get_by_test_id("menu-teacher-live")).to_be_visible(timeout=40000)
    expect(pg.get_by_text("Soon", exact=True)).to_have_count(0)

    # ---- Progress
    pg.get_by_test_id("menu-close").click()
    pg.wait_for_timeout(500)
    pg.get_by_role("tab", name="Progress").click()   # Progress is a bottom tab for teachers
    expect(pg.get_by_text("Earnings over time")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("Learners you teach")).to_be_attached()
    pg.screenshot(path="shots/tw_01_progress.png")
    pg.get_by_test_id("kpi-lessons").click()
    expect(pg.get_by_text("Lessons taught over time")).to_be_visible()
    pg.get_by_test_id("range-7").click()
    expect(pg.get_by_text("in 7 days").first).to_be_visible(timeout=15000)
    print("progress: ok")

    # ---- Create Live: plan, see, delete
    pg.goto(APP + "/teacher/live")
    expect(pg.get_by_test_id("go-live-now")).to_be_visible(timeout=30000)
    pg.get_by_test_id("plan-class").click()
    pg.get_by_label("Title").fill(f"Fractions revision {word}")
    pg.get_by_text("Mathematics", exact=True).first.click()
    pg.get_by_text("Grade 6", exact=True).click()
    pg.get_by_label("Topics, one per line (optional)").fill("Adding fractions\nComparing fractions")
    pg.get_by_test_id("plan-save").click()
    expect(pg.get_by_text("Scheduled for", exact=False).first).to_be_visible(timeout=10000)
    mine = requests.get(API + "/api/live-classes?mine=1", headers=H(teacher)).json()["live_classes"]
    planned = next(c for c in mine if c["title"] == f"Fractions revision {word}")
    assert planned["subject"] == "math" and planned["grade"] == "Grade 6" and planned["topics"] == ["Adding fractions", "Comparing fractions"], planned
    expect(pg.get_by_test_id(f"class-{planned['id']}")).to_be_visible(timeout=10000)
    pg.screenshot(path="shots/tw_02_live_list.png")
    pg.get_by_test_id(f"delete-{planned['id']}").click()
    pg.get_by_role("button", name="Delete", exact=True).last.click()
    expect(pg.get_by_text("Class deleted.")).to_be_visible(timeout=10000)
    assert not any(c["id"] == planned["id"] for c in requests.get(API + "/api/live-classes?mine=1", headers=H(teacher)).json()["live_classes"])
    print("plan and delete a class: ok")

    # ---- Go live now: the studio
    pg.get_by_test_id("go-live-now").click()
    pg.get_by_label("Title").fill(f"Halves and quarters {word}")
    pg.get_by_text("Mathematics", exact=True).first.click()
    pg.get_by_test_id("plan-save").click()
    expect(pg.get_by_text("Camera works")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("Microphone works")).to_be_visible()
    expect(pg.get_by_text("Connected to eSchool")).to_be_visible()
    cid = next(c for c in requests.get(API + "/api/live-classes?mine=1", headers=H(teacher)).json()["live_classes"] if c["title"] == f"Halves and quarters {word}")["id"]
    pg.wait_for_timeout(800)
    pg.screenshot(path="shots/tw_03_studio.png")
    pg.get_by_test_id("go-live").click()
    expect(pg.get_by_text("Live classes are recorded")).to_be_visible(timeout=15000)     # the server asks the teacher once
    pg.screenshot(path="shots/tw_03b_consent.png")
    pg.get_by_role("button", name="I understand, continue").click()
    expect(pg.get_by_test_id("live-badge")).to_contain_text("LIVE", timeout=15000)
    expect(pg.get_by_text("REC", exact=True)).to_be_visible(timeout=15000)
    print("studio is live: ok")

    # ---- a learner watches in the app
    lctx = signed_in(br, learner)
    lp = lctx.new_page()
    lp.goto(APP + f"/live/{cid}")
    try:
        lp.get_by_role("checkbox", name="I understand this class is recorded").click(timeout=8000)
        lp.get_by_role("button", name="Join the class").click()
    except Exception:
        pass                                     # already agreed: the class opens straight away
    try:
        lp.wait_for_function("""() => { const f = document.querySelector("iframe[title='Live class']"); const v = f && f.contentDocument && f.contentDocument.querySelector('video');
            return v && v.videoWidth > 0 && !v.paused; }""", timeout=60000)
    except Exception:
        lp.screenshot(path="shots/tw_fail_learner.png")
        pg.screenshot(path="shots/tw_fail_studio.png")
        print("learner frame:", lp.evaluate("""() => { const f = document.querySelector("iframe[title='Live class']"); const v = f && f.contentDocument && f.contentDocument.querySelector('video'); return v ? {w: v.videoWidth, paused: v.paused, src: !!v.srcObject} : 'none'; }"""))
        print("state:", json.dumps(requests.get(API + f"/api/live/{cid}/state", headers=H(teacher)).json())[:600])
        raise
    print("the learner sees the teacher's camera: ok")
    expect(pg.get_by_test_id("watching")).to_have_text("1", timeout=15000)
    lp.screenshot(path="shots/tw_04_learner.png")

    # chat both ways, a raised hand lowered by the teacher
    lp.get_by_label("Chat message").fill(f"Good morning {word}!")
    lp.get_by_role("button", name="Send", exact=True).click()
    expect(pg.get_by_test_id("studio-msg").filter(has_text=f"Good morning {word}!")).to_be_visible(timeout=15000)
    pg.get_by_label("Message to the class").fill("Morning! Let's start with halves.")
    pg.get_by_test_id("studio-send").click()
    expect(lp.get_by_test_id("live-chat")).to_contain_text("Let's start with halves.", timeout=15000)
    lp.get_by_role("button", name="Raise hand").click()
    pg.get_by_test_id("studio-people").click()
    expect(pg.get_by_test_id("studio-person").get_by_role("button", name="Lower hand")).to_be_visible(timeout=15000)
    pg.screenshot(path="shots/tw_05_studio_live.png")
    pg.get_by_role("button", name="Lower hand").click()
    expect(lp.get_by_role("button", name="Raise hand")).to_be_visible(timeout=15000)
    print("chat and hands: ok")

    # the recording reaches Eschool (pieces every 10 seconds)
    for _ in range(30):
        got = sql(f"SELECT COUNT(*) FROM session_recordings WHERE kind = 'live' AND ref_id = {cid}")
        if got and int(got) > 0:
            break
        time.sleep(1)
    assert int(got) > 0, "no recording"
    print("recording started: ok")

    # ---- end the class
    pg.get_by_test_id("end-class").click()
    pg.get_by_role("button", name="End class").last.click()
    expect(pg.get_by_text("Class ended")).to_be_visible(timeout=30000)
    expect(pg.get_by_test_id("studio-summary")).to_contain_text("learners joined")
    expect(lp.get_by_text("This class has ended")).to_be_visible(timeout=20000)
    state = requests.get(API + f"/api/live/{cid}/state", headers=H(teacher)).json()["info"]["state"]
    assert state == "ended", state
    size = sql(f"SELECT COALESCE(SUM(bytes), 0) FROM session_recordings WHERE kind = 'live' AND ref_id = {cid}") or "0"
    print("recording bytes:", size)
    pg.screenshot(path="shots/tw_06_ended.png")
    print("class ended: ok")

    assert not errs, errs
    br.close()
print("teacher app, batch 4: ok")

"""The app's Live classes at phone size, with a real class: a teacher schedules it; the learner (on Basic) sees it
under Upcoming, turns on a reminder, opens it, agrees to the recording note and waits on the countdown; the
teacher goes live from a "studio" (a second browser with a fake camera that answers the app's connection
requests over WebRTC, as the teacher's studio does); the learner sees the teacher's picture, chats, raises a
hand; the teacher ends the class and the learner rates it.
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


def register(email, first, role="student"):
    return requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Kamau", "email": email,
                                                              "password": "Str0ng!Pass1", "role": role, "country": "KE"}).json()


def H(t):
    return {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


# classes left live by an earlier run that stopped half way (so "Live now" is empty, as the test expects)
subprocess.run(["psql", DB, "-qc", "UPDATE live_classes SET state = 'ended' WHERE state = 'live' AND title LIKE 'Fractions made easy %'"], check=True)
teacher = register(f"lt{stamp}@example.com", "Grace", "teacher")
start = (datetime.now(timezone.utc) + timedelta(minutes=3)).strftime("%Y-%m-%dT%H:%M:%SZ")
made = requests.post(API + "/api/live-classes", headers=H(teacher), json={
    "title": f"Fractions made easy {stamp}", "subject": "math", "grade": "Grade 6", "duration": 40, "start": start,
    "description": "Adding and comparing fractions, with lots of examples.", "topics": ["What a fraction is", "Adding fractions"]}).json()
cid = made["live_class"]["id"]
learner = register(f"ll{stamp}@example.com", "Baraka")
end = (datetime.now(timezone.utc) + timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
subprocess.run(["psql", DB, "-qc", f"UPDATE users SET plan = 'basic', plan_started_at = '{start}', plan_expires_at = '{end}' WHERE id = {learner['user']['id']}"], check=True)

# the teacher's studio: camera (fake) -> one connection per learner who asks, over the class's connection messages
STUDIO = """
async ({ cid, token }) => {
  const H = { 'Authorization': 'Bearer ' + token, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json' };
  const post = (u, b) => fetch(u, { method: 'POST', headers: H, body: JSON.stringify(b || {}) }).then(r => r.json());
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: true });
  const pcs = {};
  window.__studio = { sent: 0 };
  async function onReady(from) {
    if (pcs[from]) { try { pcs[from].close(); } catch (e) {} }
    const pc = new RTCPeerConnection({ iceServers: [] });
    pcs[from] = pc;
    stream.getTracks().forEach(t => pc.addTrack(t, stream));
    pc.onicecandidate = e => { if (e.candidate) post(`/api/live/${cid}/signal`, { to: from, kind: 'ice', payload: e.candidate.toJSON() }); };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await post(`/api/live/${cid}/signal`, { to: from, kind: 'offer', payload: { type: offer.type, sdp: offer.sdp } });
    window.__studio.sent++;
  }
  (async function loop() {
    try {
      const d = await fetch(`/api/live/${cid}/state`, { headers: H }).then(r => r.json());
      for (const s of d.signals || []) {
        if (s.kind === 'ready') await onReady(s.from);
        else if (s.kind === 'answer' && pcs[s.from]) await pcs[s.from].setRemoteDescription(s.payload);
        else if (s.kind === 'ice' && pcs[s.from]) await pcs[s.from].addIceCandidate(s.payload).catch(() => {});
      }
    } catch (e) {}
    setTimeout(loop, 700);
  })();
}
"""

ARGS = ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"]

with sync_playwright() as p:
    br = p.chromium.launch(args=ARGS)
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(learner['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(learner['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(learner['user']))}); localStorage.setItem('eschool.gs.seen.{learner['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: print("console:", m.text[:200]) if m.type in ("error", "warning") else None)
    title = f"Fractions made easy {stamp}"

    pg.goto(APP + "/")
    pg.get_by_test_id("open-menu").click()  # the side menu, from the badge picture
    pg.get_by_test_id("menu-live").click()
    expect(pg.get_by_test_id("live-hero")).to_be_visible(timeout=25000)
    # nothing live, so it opens on Upcoming, like the old page
    expect(pg.get_by_role("tab", name="Upcoming")).to_have_attribute("aria-selected", "true", timeout=15000)
    card = pg.get_by_test_id("live-card").filter(has_text=title)
    expect(card).to_be_visible()
    expect(card).to_contain_text("Starts in")
    card.get_by_role("button", name=f"Remind me about {title}").click()
    expect(card.get_by_role("button", name=f"Turn off reminder for {title}")).to_be_visible(timeout=10000)
    pg.wait_for_timeout(800)
    pg.screenshot(path="shots/lv_01_list.png")
    card.get_by_role("button", name=f"Details for {title}").first.click()
    expect(pg.get_by_test_id("live-details")).to_contain_text("What you’ll cover")
    pg.wait_for_timeout(700)
    pg.screenshot(path="shots/lv_02_details.png")

    # open the class: the recording note, then the countdown
    pg.get_by_test_id("live-details").get_by_role("button", name="Open the class").click()
    expect(pg.get_by_text("This live class is recorded")).to_be_visible(timeout=20000)
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/lv_03_consent.png")
    pg.get_by_role("checkbox", name="I understand this class is recorded").click()
    pg.get_by_role("button", name="Join the class").click()
    expect(pg.get_by_test_id("live-countdown")).to_be_visible(timeout=15000)
    expect(pg.get_by_test_id("live-badge")).to_have_text("NOT STARTED")
    pg.wait_for_timeout(800)
    pg.screenshot(path="shots/lv_04_countdown.png")

    # the teacher goes live from the studio
    requests.post(API + "/api/recording/consent", headers=H(teacher))
    assert requests.post(API + f"/api/live/{cid}/start", headers=H(teacher)).json()["success"]
    sctx = br.new_context()
    studio = sctx.new_page()
    studio.goto(API + "/api/v1/health")
    studio.evaluate(STUDIO, {"cid": cid, "token": teacher["access_token"]})

    expect(pg.get_by_test_id("live-badge")).to_contain_text("LIVE", timeout=20000)
    video = pg.frame_locator("iframe[title='Live class']").locator("video")
    try:
        pg.wait_for_function("""() => { const f = document.querySelector("iframe[title='Live class']"); const v = f && f.contentDocument && f.contentDocument.querySelector('video');
        return v && v.videoWidth > 0 && !v.paused; }""", timeout=45000)
    except Exception:
        print("studio:", studio.evaluate("() => window.__studio"))
        print("frame:", pg.evaluate("""() => { const f = document.querySelector("iframe[title='Live class']"); const v = f && f.contentDocument && f.contentDocument.querySelector('video'); return v ? {w: v.videoWidth, paused: v.paused, src: !!v.srcObject, live: typeof f.contentWindow.__live} : 'none'; }"""))
        pg.screenshot(path="shots/lv_fail.png")
        raise
    expect(pg.get_by_text("Connecting to the class…")).to_have_count(0)
    w = video.evaluate("v => v.videoWidth")
    assert w > 0, w
    pg.wait_for_timeout(1500)
    pg.screenshot(path="shots/lv_05_live.png")

    # chat and a raised hand
    pg.get_by_label("Chat message").fill("Good morning, Teacher!")
    pg.get_by_role("button", name="Send", exact=True).click()
    chat = pg.get_by_test_id("live-chat")
    expect(chat).to_contain_text("Good morning, Teacher!", timeout=10000)
    requests.post(API + f"/api/live/{cid}/chat", headers=H(teacher), json={"text": "Morning! Let's start with halves."})
    expect(chat).to_contain_text("Let's start with halves.", timeout=10000)
    expect(chat.get_by_text("Teacher", exact=True)).to_be_visible()
    pg.get_by_role("button", name="Raise hand").click()
    expect(pg.get_by_role("button", name="Lower hand")).to_be_visible(timeout=10000)
    ts = requests.get(API + f"/api/live/{cid}/state", headers=H(teacher)).json()
    assert ts["viewers"] and ts["viewers"][0]["hand"] is True, ts["viewers"]
    pg.wait_for_timeout(600)
    pg.get_by_test_id("live-chat").scroll_into_view_if_needed()
    pg.screenshot(path="shots/lv_06_chat.png")

    # the class ends; the learner rates it
    assert requests.post(API + f"/api/live/{cid}/end", headers=H(teacher)).json()["success"]
    expect(pg.get_by_text("This class has ended")).to_be_visible(timeout=15000)
    rate = pg.get_by_test_id("live-rate")
    expect(rate).to_be_visible(timeout=10000)
    rate.get_by_role("radio", name="8 out of 10").click()
    rate.get_by_label("Comment (optional)").fill("Very clear, thank you")
    rate.get_by_role("button", name="Send rating").click()
    expect(rate).to_contain_text("You rated this class 8/10", timeout=10000)
    assert requests.get(API + f"/api/live/{cid}/state", headers=H(learner)).json()["my_rating"] == {"stars": 4, "comment": "Very clear, thank you"}
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/lv_07_ended.png")

    print("page errors:", errs)
    assert not errs
    print("live classes app flow ok")
    br.close()

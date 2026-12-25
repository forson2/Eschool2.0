"""The app's Activities at phone size: all six, with two learners who are friends (so sharing can be checked);
the page clock is fast-forwarded through the timers. Then the website, as the same learner, shows the same
results in its Activities tab. APP_URL (Expo web), API_URL, WEB_URL. Pictures go to shots/."""
import json
import os
import re
import time

import psycopg
import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
WEB = os.environ.get("WEB_URL", "http://localhost:3000")
DB = os.environ.get("DB_URL", "postgresql://eschool:eschool@localhost:5432/eschool")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())


def register(email, first):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Otieno", "email": email,
                                                            "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
    return t, {"Authorization": f"Bearer {t['access_token']}"}


ta, ha = register(f"ac{stamp}@example.com", "Amina")
tb, hb = register(f"ac{stamp}b@example.com", "Brian")
# Amina asks Brian to be friends; Brian accepts
requests.post(API + f"/api/users/{tb['user']['id']}/friend", headers=ha)
req = next(n for n in requests.get(API + "/api/notifications", headers=hb).json() if n.get("action") == "friend_request")
print("friends:", requests.post(API + f"/api/friend-requests/{req['ref_id']}/respond", json={"action": "accept"}, headers=hb).json().get("success"))


def shot(pg, name):
    pg.wait_for_timeout(600)
    pg.screenshot(path=f"shots/a_{name}.png")


def open_activity(pg, aid):
    pg.goto(APP + f"/activity/{aid}")
    pg.wait_for_timeout(500)
    pg.clock.run_for(4000)   # the opening animation
    pg.wait_for_timeout(1500)


def pick(pg, label, option):
    pg.get_by_role("button", name=f"{label}:", exact=False).first.click()
    pg.get_by_role("button", name=re.compile("^" + re.escape(option) + r"(\s|$)")).first.click()
    pg.wait_for_timeout(300)


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(ta['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(ta['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(ta['user']))}); localStorage.setItem('eschool.gs.seen.{ta['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.clock.install()

    # the Activities tab
    pg.goto(APP + "/courses")
    pg.wait_for_timeout(500)
    pg.clock.run_for(4000)
    pg.wait_for_timeout(2500)
    pg.get_by_role("tab", name="Activities").click()
    expect(pg.get_by_text("Lucky Dip", exact=True)).to_be_visible(timeout=20000)
    shot(pg, "01_tab")

    # 1) Lucky Dip: 10 questions, first option each time; one runs out of time
    open_activity(pg, "lucky")
    pick(pg, "Questions from", "Grade 10 Mathematics")
    shot(pg, "02_lucky_setup")
    pg.get_by_role("button", name="Open the box").click()
    for i in range(10):
        pg.get_by_role("button", name="Pull a question out of the box").click(timeout=15000)
        pg.wait_for_timeout(400)
        if i == 2:
            pg.clock.run_for(21000)   # let the time run out
            pg.wait_for_timeout(300)
            expect(pg.get_by_text("Time's up.", exact=False)).to_be_visible()
        else:
            pg.get_by_test_id("lucky-option").first.click()
        if i == 0:
            shot(pg, "03_lucky_answered")
        pg.get_by_role("button", name="Next question" if i < 9 else "See my score").click()
        pg.wait_for_timeout(300)
    expect(pg.get_by_text("points", exact=False).first).to_be_visible()
    pg.wait_for_timeout(1200)
    shot(pg, "04_lucky_result")

    # 2) Brain Dump: 3 minutes (fast-forwarded), then tick two points and save
    open_activity(pg, "braindump")
    pick(pg, "Course", "Grade 10 Mathematics")
    pg.get_by_role("button", name="Start 3 minutes").click()
    pg.get_by_placeholder("Write everything you remember", exact=False).fill("Rational numbers can be written as fractions\nPrime numbers have two factors\nIrrational numbers like square roots")
    shot(pg, "05_dump_write")
    pg.clock.run_for(181000)
    pg.wait_for_timeout(1500)
    expect(pg.get_by_text("Key points in this module")).to_be_visible(timeout=15000)
    boxes = pg.get_by_role("checkbox")
    boxes.nth(0).click()
    boxes.nth(1).click()
    shot(pg, "06_dump_check")
    pg.get_by_role("button", name="Save result").click()
    expect(pg.get_by_text("Saved. Try again after revising", exact=False)).to_be_visible()

    # 3) Muddiest Point: save one, ask Brian, then sort it out
    open_activity(pg, "muddy")
    pg.get_by_role("button", name="Save my muddiest point").click()
    expect(pg.get_by_text("Write a few words about what confuses you.")).to_be_visible()
    pg.get_by_placeholder("e.g. I don't understand", exact=False).fill("When to use logarithms instead of indices")
    pg.get_by_role("button", name="Save my muddiest point").click()
    pg.get_by_role("button", name="Ask a friend").click()
    pg.get_by_role("button", name="Send to Brian Otieno").click()
    expect(pg.get_by_text("Sent to Brian Otieno.", exact=False)).to_be_visible(timeout=15000)
    shot(pg, "07_muddy")
    pg.get_by_role("button", name="I get it now").click()
    expect(pg.get_by_text("Understood", exact=False)).to_be_visible()

    # 4) 2-Minute Pitch: write, finish, save, send
    open_activity(pg, "pitch")
    expect(pg.get_by_role("button", name="Start 2 minutes")).to_be_enabled(timeout=15000)
    shot(pg, "08_pitch_setup")
    pg.get_by_role("button", name="Start 2 minutes").click()
    pg.get_by_placeholder("Imagine…", exact=False).fill("Imagine buying land without numbers. " + "Numbers help us measure, count and compare things every day. " * 12 + "For example, a farmer uses them to share seeds.")
    pg.get_by_role("button", name="Finish").click()
    shot(pg, "09_pitch_end")
    pg.get_by_role("button", name="Save pitch").click()
    pg.get_by_role("button", name="Send to a friend").click()
    pg.get_by_role("button", name="Send to Brian Otieno").click()
    expect(pg.get_by_text("Sent to Brian Otieno.", exact=False)).to_be_visible(timeout=15000)

    # 5) Learning Charades: 1 turn each, 45 seconds (fast-forwarded)
    open_activity(pg, "charades")
    pick(pg, "Turns per team", "1")
    pick(pg, "Time per turn", "45 seconds")
    pg.get_by_role("button", name="Start the game").click()
    for team in range(2):
        pg.get_by_role("button", name="I’m the actor: show me the topic").click(timeout=15000)
        pg.wait_for_timeout(300)
        for _ in range(2 if team == 0 else 1):
            pg.get_by_role("button", name="Got it!").click()
            pg.wait_for_timeout(150)
        if team == 0:
            shot(pg, "10_charades_acting")
        pg.clock.run_for(46000)
        pg.wait_for_timeout(500)
        pg.get_by_role("button", name="Pass the phone" if team == 0 else "See who won").click()
    expect(pg.get_by_text("Team A wins!")).to_be_visible(timeout=10000)
    shot(pg, "11_charades_end")

    # 6) Think-Pair-Share: think, send to Brian, write together, see the answer
    open_activity(pg, "tps")
    expect(pg.get_by_role("button", name="Start thinking (1 min)")).to_be_enabled(timeout=15000)
    pg.get_by_role("button", name="Start thinking (1 min)").click()
    pg.get_by_placeholder("My idea is…", exact=False).fill("I think it is the second one because of the rule we learnt.")
    pg.get_by_role("button", name="Next: pair up").click()
    pg.get_by_role("button", name="Send to Brian Otieno").click()
    expect(pg.get_by_text("Sent to Brian Otieno.", exact=False)).to_be_visible(timeout=15000)
    shot(pg, "12_tps_pair")
    pg.get_by_role("button", name="Next: share").click()
    pg.get_by_role("button", name="Save and check the answer").click()
    expect(pg.get_by_text("The correct answer")).to_be_visible()
    shot(pg, "13_tps_answer")

    # back on the tab: this week's count and the results list
    pg.goto(APP + "/courses")
    pg.wait_for_timeout(500)
    pg.clock.run_for(4000)
    pg.wait_for_timeout(2500)
    pg.get_by_role("tab", name="Activities").click()
    pg.wait_for_timeout(800)
    pg.mouse.wheel(0, 3000)
    shot(pg, "14_tab_after")

    items = requests.get(API + "/api/storage", headers=ha).json()["items"]
    email = ta["user"]["email"]
    log = json.loads(items[f"activity.log.{email}"])
    print("log:", [x["a"] for x in log])
    print("kept:", {k.split(".")[1] for k in items if k.startswith("activity.")})
    with psycopg.connect(DB) as conn:
        n = conn.execute("SELECT COUNT(*) FROM messages WHERE sender_id = %s AND receiver_id = %s", (ta["user"]["id"], tb["user"]["id"])).fetchone()[0]
    print("messages to Brian:", n)
    ep = requests.get(API + "/api/ep/summary", headers=ha).json()
    print("activity EP items:", sorted({i["kind"] + ":" + str(i.get("course") or i.get("activity") or "") for i in ep["week"]["items"]}))
    print("app errors:", errs)

    # the website, as Amina: the same results in its Activities tab
    s = requests.Session()
    s.post(WEB + "/Login", data={"email": email, "password": "Str0ng!Pass1"})
    wctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Africa/Nairobi")
    wctx.add_cookies([{"name": c.name, "value": c.value, "domain": "localhost", "path": "/"} for c in s.cookies])
    web = wctx.new_page()
    web.goto(WEB + "/courses#activities", wait_until="networkidle")
    web.wait_for_timeout(1200)
    print("website this week:", web.locator("#actStatWeek").inner_text(), "| recent:", " ".join(web.locator("#actRecent").inner_text().split())[:140])
    web.screenshot(path="shots/a_15_website.png")
    br.close()

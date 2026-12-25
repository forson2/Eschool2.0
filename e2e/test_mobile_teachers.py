"""The app's Teachers and Plans at phone size: from the Dashboard's quick actions, find a teacher, read About, ask for
lessons; the teacher accepts with a price; the learner sees it, opens Pay (Eschool's M-Pesa isn't set up here, so it
says so) and withdraws the request. Then Plans: Free is "your plan", Basic and Pro with their prices; buying opens
soon here, with the Points page as the way to get plan days meanwhile.
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
word = "".join("abcdefghij"[int(d)] for d in str(stamp)[-5:])


def register(email, first, last, role="student"):
    return requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": last, "email": email,
                                                              "password": "Str0ng!Pass1", "role": role, "country": "KE"}).json()


teacher = register(f"tt{stamp}@example.com", "Grace", "Wanjiru" + word.capitalize(), "teacher")
th = {"Authorization": f"Bearer {teacher['access_token']}", "X-Requested-With": "XMLHttpRequest"}
tname = f"Grace Wanjiru{word.capitalize()}"
t = register(f"tl{stamp}@example.com", "Jabari", "Otieno")
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    pg.goto(APP + "/")
    pg.get_by_test_id("quick-teachers").click()
    expect(pg.get_by_text("Find a teacher")).to_be_visible(timeout=25000)
    pg.get_by_label("Search teachers by name").fill(tname)
    card = pg.get_by_test_id("teacher-card").filter(has_text=tname)
    expect(card).to_have_count(1, timeout=15000)
    expect(card).to_contain_text("Eschool score")
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/tc_01_list.png")

    card.get_by_role("button", name=f"About {tname}").click()
    panel = pg.get_by_test_id("teacher-panel")
    expect(panel).to_contain_text("Answers requests in about", timeout=15000)
    panel.get_by_role("button", name="Close").last.click()

    card.get_by_role("button", name=f"Ask {tname} for lessons").click()
    panel = pg.get_by_test_id("teacher-panel")
    expect(panel).to_contain_text(f"Ask {tname} for lessons")
    panel.get_by_role("button", name="Send request").click()
    expect(panel).to_contain_text("Say when lessons suit you", timeout=10000)
    panel.get_by_label("When suits you").fill("Weekdays 5–6 pm")
    panel.get_by_label("What you want help with").fill("Fractions before my exam")
    pg.wait_for_timeout(400)
    pg.screenshot(path="shots/tc_02_ask.png")
    panel.get_by_role("button", name="Send request").click()
    eng = pg.get_by_test_id("engagement").filter(has_text=tname)
    expect(eng).to_contain_text("Waiting for the teacher", timeout=15000)

    # the teacher accepts with a price
    e = requests.get(API + "/api/tutoring", headers=h).json()["engagements"][0]
    assert e["preferred_times"] == "Weekdays 5–6 pm" if "preferred_times" in e else True
    assert requests.post(API + f"/api/tutoring/{e['id']}/respond", headers=th, json={"action": "accept", "rate": 600, "note": "See you on Monday!"}).json()["success"]
    pg.reload()
    eng = pg.get_by_test_id("engagement").filter(has_text=tname)
    expect(eng).to_contain_text("Accepted: pay to start", timeout=20000)
    expect(eng).to_contain_text("600")
    expect(eng).to_contain_text("See you on Monday!")
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/tc_03_accepted.png")
    eng.get_by_role("button", name="Pay for lessons").click()
    panel = pg.get_by_test_id("teacher-panel")
    expect(panel).to_contain_text("How many lessons")
    expect(panel).to_contain_text("2,400")             # 4 lessons x 600
    expect(panel).to_contain_text("not set up yet")
    pg.wait_for_timeout(400)
    pg.screenshot(path="shots/tc_04_pay.png")
    panel.get_by_role("button", name="Cancel").click()
    eng.get_by_role("button", name="Withdraw request").click()
    eng.get_by_role("button", name="Sure?").click()
    expect(eng).to_contain_text("Withdrawn", timeout=15000)
    assert requests.get(API + "/api/tutoring", headers=h).json()["engagements"][0]["status"] == "cancelled"

    # plans
    pg.get_by_role("button", name="Plans").first.click()
    expect(pg.get_by_test_id("plans-hero")).to_contain_text("You’re on the Free plan.", timeout=20000)
    expect(pg.get_by_test_id("plan-free")).to_contain_text("Your plan")
    basic = pg.get_by_test_id("plan-basic")
    expect(basic).to_contain_text("Coming soon")
    expect(pg.get_by_test_id("payments")).to_contain_text("No payments yet.")
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/tc_05_plans.png")
    basic.get_by_text("Points page").click()
    expect(pg.get_by_text("Eschool Points", exact=True)).to_be_visible(timeout=20000)

    print("page errors:", errs)
    assert not errs
    print("teachers and plans app flow ok")
    br.close()

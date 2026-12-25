"""The app's Leaderboard and Achievements at phone size. Three learners earn EP (one of them the learner who uses
the app); the app opens both from the Dashboard's Quick Actions. Checks the podium, your own place (and that it
matches the server), the friends and career tabs, finding a learner by name, then the achievements summary, the
"Earned" filter and one achievement's details. APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import re
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())


def learner(first, last, times):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": last, "email": f"lb{stamp}{first.lower()}@example.com",
                                                            "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
    h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}
    for _ in range(times):
        assert requests.post(API + "/api/ep/activity", json={"activity": "lucky"}, headers=h).json()["success"]
    return t, h


me, hm = learner("Amina", "Otieno", 1)
learner(f"Zawadi{stamp % 1000}", "Kamau", 2)
learner(f"Baraka{stamp % 1000}", "Mwangi", 1)
board = requests.get(API + "/api/leaderboard?limit=1", headers=hm).json()
my_rank = board["me"]["rank"]


def shot(pg, name):
    pg.wait_for_timeout(800)
    pg.screenshot(path=f"shots/lb_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(me['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(me['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(me['user']))}); localStorage.setItem('eschool.gs.seen.{me['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/")
    pg.wait_for_timeout(5000)

    # a new learner's Getting started pops up first: "Maybe later" puts it away
    if pg.get_by_test_id("gs-sheet").count():
        pg.get_by_role("button", name="Maybe later").click()
        pg.wait_for_timeout(600)
    pg.get_by_test_id("quick-leaderboard").click()
    expect(pg.get_by_test_id("lb-me")).to_be_visible(timeout=20000)
    expect(pg.get_by_test_id("lb-me")).to_contain_text(f"You're #{my_rank} of {board['total']}")
    expect(pg.get_by_label(re.compile(r"^Top \d")).first).to_be_visible()
    shot(pg, "01_all")
    pg.get_by_label("Find a learner by name").fill(f"Zawadi{stamp % 1000}")
    expect(pg.get_by_label(re.compile(rf"Zawadi{stamp % 1000} K\.?, \d+ EP this month"))).to_be_visible(timeout=10000)
    shot(pg, "02_search")
    pg.get_by_label("Find a learner by name").fill("nobody-called-this")
    expect(pg.get_by_text('No learner called "nobody-called-this"', exact=False)).to_be_visible(timeout=10000)
    pg.get_by_role("button", name="Clear the search").click()
    pg.get_by_role("tab", name="Friends").click()
    # with no friends yet, only you are on it
    expect(pg.get_by_label(re.compile(r": You, \d+ EP this month"))).to_be_visible(timeout=10000)
    shot(pg, "02b_friends")
    pg.get_by_role("tab", name="My career").click()
    expect(pg.get_by_text("Choose your dream career in Settings", exact=False)).to_be_visible(timeout=10000)
    shot(pg, "03_career")
    pg.get_by_role("button", name="Back", exact=True).last.click()
    pg.wait_for_timeout(800)

    # a new learner's Getting started pops up first: "Maybe later" puts it away
    if pg.get_by_test_id("gs-sheet").count():
        pg.get_by_role("button", name="Maybe later").click()
        pg.wait_for_timeout(600)
    pg.get_by_test_id("quick-achievements").click()
    expect(pg.get_by_text(re.compile(r"^\d+ of \d+ unlocked$"))).to_be_visible(timeout=20000)
    total = requests.get(API + "/api/achievements", headers=hm).json()
    expect(pg.get_by_text(f"{total['unlocked_count']} of {total['total']} unlocked")).to_be_visible()
    shot(pg, "04_achievements")
    pg.get_by_role("button", name="Earned", exact=True).click()
    expect(pg.get_by_test_id("achievement")).to_have_count(total["unlocked_count"], timeout=10000)
    pg.get_by_test_id("achievement").first.click()
    expect(pg.get_by_text("Unlocked ", exact=False).last).to_be_visible(timeout=10000)
    shot(pg, "05_detail")

    print("page errors:", errs)
    assert not errs
    print("leaderboard and achievements app flow ok")
    br.close()

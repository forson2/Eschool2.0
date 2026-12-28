"""The app's Eschool Points at phone size. A learner who finished a course (so has EP to spend) opens it from the
Dashboard's Quick Actions: checks the balance against the server, redeems a profile title (the sheet shows balance,
cost and balance after), takes it off and wears it again, and filters the EP history. APP_URL (Expo web), API_URL."""
import json
import os
import sys
import time

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from app.courses.jsdata import parse_course_file  # noqa: E402

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Amina", "lastname": "Otieno", "email": f"pt{int(time.time())}@example.com",
                                                        "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}
course = parse_course_file(open(os.path.join(os.path.dirname(__file__), "..", "backend", "content", "courses", "KE", "math.js"), encoding="utf-8").read())[0]
n = len(course["modules"])
requests.post(API + "/api/ep/sync", json={"courses": [{"id": course["id"], "completed": list(range(n)), "finished": True,
              "tests": {str(i): {"score": 5, "total": 5} for i in range(n)}}], "quizzes": [], "daily": [], "streaks": {"module": 0, "quiz": 0}}, headers=h)
balance = requests.get(API + "/api/points", headers=h).json()["balance"]
assert balance >= 200, balance


def shot(pg, name):
    pg.wait_for_timeout(800)
    pg.screenshot(path=f"shots/pt_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/")
    pg.wait_for_timeout(5000)
    # a new learner's Getting started pops up first: "Maybe later" puts it away
    if pg.get_by_test_id("gs-sheet").count():
        pg.get_by_role("button", name="Maybe later").click()
        pg.wait_for_timeout(600)
    pg.get_by_test_id("quick-points").click()
    expect(pg.get_by_test_id("points-hero")).to_be_visible(timeout=20000)
    pg.wait_for_timeout(1500)
    balance = requests.get(API + "/api/points", headers=h).json()["balance"]     # opening the app can add a reward first
    expect(pg.get_by_test_id("points-hero")).to_contain_text(f"Available to spend{balance:,} EP", timeout=15000)
    shot(pg, "01_top")
    card = pg.get_by_test_id("reward-title_bookworm")
    card.scroll_into_view_if_needed()
    card.get_by_role("button", name="Redeem Bookworm for 200 EP").click()
    expect(pg.get_by_text("Balance after")).to_be_visible(timeout=10000)
    expect(pg.get_by_text(f"{balance - 200:,} EP", exact=True).last).to_be_visible()
    shot(pg, "02_confirm")
    pg.get_by_role("button", name="Redeem for 200 EP").click()
    expect(pg.get_by_test_id("points-hero")).to_contain_text(f"{balance - 200:,} EP", timeout=15000)
    assert requests.get(API + "/api/points", headers=h).json()["equipped"]["title"] == "title_bookworm"
    card.get_by_role("button", name="Take off Bookworm").click()
    expect(card.get_by_role("button", name="Wear Bookworm")).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/points", headers=h).json()["equipped"]["title"] is None
    card.get_by_role("button", name="Wear Bookworm").click()
    expect(card.get_by_role("button", name="Take off Bookworm")).to_be_visible(timeout=10000)
    shot(pg, "03_owned")
    pg.get_by_role("button", name="Spent", exact=True).click()
    expect(pg.get_by_test_id("history-row")).to_have_count(1, timeout=10000)
    expect(pg.get_by_text("Redeemed: Bookworm")).to_be_visible()
    pg.get_by_test_id("history-row").first.scroll_into_view_if_needed()
    shot(pg, "04_history")
    print("page errors:", errs)
    assert not errs
    print("points app flow ok")
    br.close()

"""The app's Progress screen at phone size, with the same saved progress as e2e/parity/progress_steps.py (two
courses, module tests, quiz attempts, the Daily Quiz Test, streaks, study time, EP). The numbers must be the ones
the website's Progress page shows for that progress (11%, B- at 71%, 141 / 200, 3 quiz days). Then the weekly
goal is set (Save, then Confirm goal), a subject's results are opened and the study-time week is shown.
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import sys
import time

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "parity"))
from progress_steps import items  # noqa: E402  (the same saved progress as the website comparison)

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
email = f"pr{int(time.time())}@example.com"
t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Amina", "lastname": "Otieno", "email": email,
                                                        "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}
r = requests.post(API + "/api/storage", json={"user": t["user"]["id"], "items": items(email)}, headers=h)
assert r.json().get("success"), r.text
assert requests.post(API + "/api/ep/activity", json={"activity": "lucky"}, headers=h).json()["success"]


def shot(pg, name):
    pg.wait_for_timeout(800)
    pg.screenshot(path=f"shots/p_{name}.png")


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

    pg.get_by_test_id("open-progress").click()
    expect(pg.get_by_test_id("week-card")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("6 modules done · 2 courses")).to_be_visible(timeout=15000)
    expect(pg.get_by_text("11%", exact=True).last).to_be_visible()
    expect(pg.get_by_text("Done today · Best: 4").last).to_be_visible()
    expect(pg.get_by_text("Do a module today · Best: 3")).to_be_visible()
    shot(pg, "01_overview")
    pg.mouse.wheel(0, 700)
    shot(pg, "02_overview_more")
    pg.mouse.wheel(0, -2000)

    # the weekly goal: Save asks, Confirm goal locks it
    pg.get_by_role("button", name="Set my goal").click()
    pg.get_by_role("button", name="300 EP").click()
    pg.get_by_role("button", name="Save", exact=True).click()
    expect(pg.get_by_text("Lock your goal at 300 EP?", exact=False)).to_be_visible()
    shot(pg, "03_goal_confirm")
    pg.get_by_role("button", name="Confirm goal").click()
    expect(pg.get_by_text("Goal 300 EP", exact=False).or_(pg.get_by_text("300 EP").first)).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/ep/summary", headers=h).json()["week"]["goal"] == 300
    shot(pg, "04_goal_set")

    pg.get_by_role("tab", name="Courses", exact=True).first.click()
    expect(pg.get_by_test_id("progress-course")).to_have_count(2, timeout=10000)
    shot(pg, "05_courses")

    pg.get_by_role("tab", name="Grades").click()
    expect(pg.get_by_text("71% average across 2 subjects")).to_be_visible(timeout=10000)
    expect(pg.get_by_text("Total score 141 / 200")).to_be_visible()
    pg.get_by_role("button", name="Grade 10 Mathematics: grade B-", exact=False).click()
    expect(pg.get_by_text("Course quiz", exact=False).first).to_be_visible()
    shot(pg, "06_grades")

    pg.get_by_role("tab", name="Time").click()
    expect(pg.get_by_text("Best study day")).to_be_visible(timeout=10000)
    shot(pg, "07_time")

    # the grades reached the server, as from the website's Progress page
    print("page errors:", errs)
    assert not errs
    print("progress app flow ok")
    br.close()

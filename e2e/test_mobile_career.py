"""The app's Career growth at phone size: with no dream career it offers to choose one; after choosing Doctor in
Settings it shows readiness, the path, subjects, steps and the badge; a weekly mission is answered (the next one
opens); Explore opens a career and saves it; the interest test is taken and saved (the "test" step is then done).
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
email = f"cg{int(time.time())}@example.com"
t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Amina", "lastname": "Otieno", "email": email,
                                                        "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


def shot(pg, name):
    pg.wait_for_timeout(800)
    pg.screenshot(path=f"shots/cg_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/career")
    expect(pg.get_by_text("What do you want to be?")).to_be_visible(timeout=25000)
    expect(pg.get_by_text("Career of the week")).to_be_visible()
    shot(pg, "01_no_career")

    # choose Doctor (as in Settings), then the page fills in
    requests.post(API + "/api/profile/details", json={"dream_career": "Doctor", "career_area": "science_health"}, headers=h)
    pg.reload()
    expect(pg.get_by_test_id("career-hero")).to_contain_text("Doctor", timeout=25000)
    expect(pg.get_by_text("Your path")).to_be_visible()
    expect(pg.get_by_text("Subjects you need")).to_be_visible()
    shot(pg, "02_mine")

    pg.get_by_role("tab", name="Missions").click()
    expect(pg.get_by_test_id("mission").first).to_be_visible(timeout=10000)
    first = pg.get_by_test_id("mission").first
    first.get_by_role("radio").first.click()
    first.get_by_role("button", name="Check my answer").click()
    expect(first.get_by_role("radio").first).to_be_disabled(timeout=10000)
    st = requests.get(API + "/api/career/me", headers=h).json()
    assert st["missions"][0]["state"] in ("right", "wrong") and st["missions"][1]["state"] == "open", st["missions"][:2]
    shot(pg, "03_missions")

    pg.get_by_role("tab", name="Explore").click()
    pg.get_by_role("button", name="Save Software Engineer").click()
    expect(pg.get_by_role("button", name="Remove Software Engineer from saved")).to_be_visible(timeout=10000)
    saved = requests.get(API + "/api/storage", headers=h).json()["items"].get(f"savedCareers_{email}")
    assert saved and json.loads(saved) == [1], saved
    pg.get_by_test_id("explore-career").first.click()
    expect(pg.get_by_text("Pay (US)")).to_be_visible(timeout=10000)
    shot(pg, "04_explore_detail")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(600)

    pg.get_by_role("tab", name="Test").click()
    pg.get_by_role("button", name="Start the test").click()
    for i in range(15):
        pg.get_by_test_id("test-option").nth(i % 3).click()
        pg.get_by_role("button", name="See my results" if i == 14 else "Next").click()
    expect(pg.get_by_test_id("test-result")).to_be_visible(timeout=15000)
    shot(pg, "05_test_result")
    assert requests.get(API + "/api/career/me", headers=h).json()["test_done"] is True
    assert json.loads(requests.get(API + "/api/storage", headers=h).json()["items"][f"careerTestResult_{email}"])["topField"]
    print("page errors:", errs)
    assert not errs
    print("career app flow ok")
    br.close()

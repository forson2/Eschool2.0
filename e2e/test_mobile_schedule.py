"""The app's Schedule at phone size: add an event for today (it shows on the day and on the Dashboard calendar),
mark it done, add a repeating one and remove one of its days, mark a day, make a study plan and filter by it, and
set a goal from the Dashboard's Getting started step. Each change is read back from the server.
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import time
from datetime import datetime, timedelta, timezone

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
NAI = timezone(timedelta(hours=3))
today = datetime.now(NAI).strftime("%Y-%m-%d")
tomorrow = (datetime.now(NAI) + timedelta(days=1)).strftime("%Y-%m-%d")
t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Amina", "lastname": "Otieno", "email": f"sc{int(time.time())}@example.com",
                                                        "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


def items():
    return requests.get(API + "/api/teacher/schedule", headers=h).json()


def shot(pg, name):
    pg.wait_for_timeout(800)
    pg.screenshot(path=f"shots/sc_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/")
    pg.wait_for_timeout(5000)

    # Getting started pops up by itself the first time; "Maybe later" leaves it as a strip in the quote's place
    expect(pg.get_by_test_id("gs-sheet")).to_be_visible(timeout=20000)
    pg.get_by_role("button", name="Maybe later").click()
    expect(pg.get_by_test_id("gs-sheet")).to_have_count(0, timeout=5000)
    # the strip opens it again; "Set a goal" opens the Schedule's goals
    pg.get_by_test_id("gs-strip").click()
    pg.get_by_test_id("step-goal").click()
    expect(pg.get_by_role("button", name="Set a goal").last).to_be_visible(timeout=20000)
    pg.get_by_role("button", name="Set a goal").last.click()
    pg.get_by_role("checkbox", name="In a month").click()
    pg.get_by_label("How many EP?").fill("150")
    shot(pg, "01_goal_sheet")
    pg.get_by_role("button", name="Set the goal").click()
    expect(pg.get_by_test_id("goal")).to_have_count(1, timeout=15000)
    g = requests.get(API + "/api/learner/goals", headers=h).json()["goals"]
    assert g and g[0]["target"] == 150 and g[0]["type"] == "points", g
    shot(pg, "02_goals")

    # an event today
    pg.get_by_role("tab", name="Calendar").click()
    pg.get_by_test_id("add-event").click()
    pg.get_by_label("What is it?").fill("Maths revision")
    pg.get_by_role("checkbox", name="Study / revision").click()
    pg.get_by_role("checkbox", name="21:00").click()
    pg.get_by_role("checkbox", name="45 min").click()
    shot(pg, "03_event_sheet")
    pg.get_by_role("button", name="Add to my schedule").click()
    expect(pg.get_by_test_id("event").filter(has_text="Maths revision")).to_be_visible(timeout=15000)
    ev = [i for i in items()["items"] if i["title"] == "Maths revision"]
    assert ev and ev[0]["day"] == today and ev[0]["time"] == "21:00" and ev[0]["minutes"] == 45, ev
    pg.get_by_test_id("event").filter(has_text="Maths revision").click()
    pg.get_by_role("button", name="Mark done").click()
    expect(pg.get_by_label("Maths revision, 21:00 – 21:45, Study / revision, done")).to_be_visible(timeout=10000)
    assert [i for i in items()["items"] if i["title"] == "Maths revision"][0]["status"] == "done"
    shot(pg, "04_done")

    # a repeating one, then remove tomorrow's
    pg.get_by_test_id("add-event").click()
    pg.get_by_label("What is it?").fill("Chemistry class")
    pg.get_by_role("checkbox", name="Class", exact=True).click()
    pg.get_by_role("checkbox", name="Every day").click()
    pg.get_by_role("button", name="Add to my schedule").click()
    expect(pg.get_by_test_id("event").filter(has_text="Chemistry class")).to_be_visible(timeout=15000)
    # on a Sunday, tomorrow is in next week's strip
    if not pg.get_by_test_id(f"day-{tomorrow}").count():
        pg.get_by_role("button", name="Next week").click()
    pg.get_by_test_id(f"day-{tomorrow}").click()
    pg.get_by_test_id("event").filter(has_text="Chemistry class").click()
    pg.get_by_role("button", name="Remove this day").first.click()
    pg.get_by_role("button", name="Remove this day").last.click()
    expect(pg.get_by_test_id("event").filter(has_text="Chemistry class")).to_have_count(0, timeout=10000)
    days = {i["day"] for i in items()["items"] if i["title"] == "Chemistry class"}
    assert today in days and tomorrow not in days, days

    # a marked day and a study plan
    pg.get_by_role("button", name="Mark this day").click()
    pg.get_by_label("Name for the day").fill("Sports day")
    pg.get_by_role("button", name="Mark the day").click()
    expect(pg.get_by_text("Sports day")).to_be_visible(timeout=10000)
    assert any(m["label"] == "Sports day" and m["day"] == tomorrow for m in items()["marks"])
    pg.get_by_role("button", name="New study plan").click()
    pg.get_by_label("Plan name").fill("Exam prep")
    pg.get_by_role("button", name="Make the plan").click()
    expect(pg.get_by_role("checkbox", name="Exam prep")).to_be_visible(timeout=10000)
    pg.get_by_role("checkbox", name="Exam prep").click()
    if not pg.get_by_test_id(f"day-{today}").count():
        pg.get_by_role("button", name="Last week").click()
    pg.get_by_test_id(f"day-{today}").click()
    expect(pg.get_by_text("Nothing planned yet", exact=False)).to_be_visible(timeout=10000)   # nothing is in the plan yet
    pg.get_by_role("checkbox", name="Everything").click()
    pg.get_by_role("button", name="Show the month").click()
    shot(pg, "05_month")

    # the Dashboard calendar shows today's events
    pg.goto(APP + "/")
    pg.wait_for_timeout(6000)
    expect(pg.get_by_label(f"{datetime.now(NAI).strftime('%B')} {int(today[8:])}, today, 2 events", exact=False)).to_be_attached(timeout=20000)
    print("page errors:", errs)
    assert not errs
    print("schedule app flow ok")
    br.close()

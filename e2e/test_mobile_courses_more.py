"""More app course checks: a "coming soon" country, finishing a course's last module (the celebration and the
locked "Course completed" button), and that the website shows progress made on the phone."""
import json
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
WEB = os.environ.get("WEB_URL", "http://localhost:3000")
stamp = int(time.time())


def register(email, country):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Brian", "lastname": "Kim", "email": email,
                                                            "password": "Str0ng!Pass1", "role": "student", "country": country}).json()
    return t, {"Authorization": f"Bearer {t['access_token']}"}


def app_page(br, t):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    pg.errs = []
    pg.on("pageerror", lambda e: pg.errs.append(str(e)))
    return pg


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])

    # 1) a country whose courses are coming
    t, h = register(f"us{stamp}@example.com", "US")
    pg = app_page(br, t)
    pg.goto(APP + "/courses")
    pg.wait_for_timeout(3800)
    expect(pg.get_by_text("Courses for United States are coming soon").or_(pg.get_by_text("are coming soon", exact=False)).first).to_be_visible(timeout=20000)
    pg.screenshot(path="shots/c_20_coming.png")
    print("coming soon ok, errors", pg.errs)

    # 2) the last module of English: everything before it done (as if on the website)
    t, h = register(f"fin{stamp}@example.com", "KE")
    eng = requests.get(API + "/api/v1/courses/english", headers=h).json()
    n = len(eng["modules"])
    enr = {"courseId": "english", "progress": round((n - 1) / n * 100), "completed": list(range(n - 1)), "currentModule": n - 1,
           "exercisesCompleted": 0, "quizzesPassed": 0, "quizCompleted": False, "quizFinished": False, "quizPassed": False,
           "quizScore": None, "quizScoreTotal": None, "quizFinishedDate": None, "finished": False}
    key = f"myCoursesData_{t['user']['email']}"
    requests.post(API + "/api/storage", json={"items": {key: json.dumps([enr])}}, headers=h)
    pg = app_page(br, t)
    pg.goto(APP + f"/lesson/english/{n - 1}")
    pg.wait_for_timeout(3800)
    pg.get_by_role("tab", name="Test", exact=False).click()
    for i, q in enumerate(eng["modules"][n - 1]["mcQuestions"]):
        pg.get_by_role("radiogroup").nth(i).get_by_role("radio", name=q["options"][q["correct"]], exact=True).click()
    pg.get_by_role("button", name="Submit answers").click()
    expect(pg.get_by_role("button", name="Finish course")).to_be_visible(timeout=15000)
    pg.get_by_role("button", name="Finish course").click()
    expect(pg.get_by_text("Course complete", exact=True)).to_be_visible(timeout=15000)
    pg.wait_for_timeout(900)
    pg.screenshot(path="shots/c_21_complete.png")
    pg.get_by_role("button", name="Back to the course").click()
    pg.wait_for_timeout(1500)
    pg.screenshot(path="shots/c_22_course_done.png")
    saved = json.loads(requests.get(API + "/api/storage", headers=h).json()["items"][key])[0]
    act = json.loads(requests.get(API + "/api/storage", headers=h).json()["items"][f"recentActivity_{t['user']['email']}"])
    print("finished:", saved["finished"], saved["progress"], len(saved["completed"]) == n, "activity:", act[0]["type"], act[0]["courseName"])
    pg.goto(APP + f"/lesson/english/{n - 1}")
    pg.wait_for_timeout(3800)
    pg.get_by_role("tab", name="Test", exact=False).click()
    expect(pg.get_by_role("button", name="Course completed")).to_be_disabled()
    print("finish button stays locked ok; EP total", requests.get(API + "/api/ep/summary", headers=h).json().get("total"), "errors", pg.errs)

    # 3) the website, signed in as the same learner, shows it in My learning
    s = requests.Session()
    s.post(WEB + "/Login", data={"email": t["user"]["email"], "password": "Str0ng!Pass1"})
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_cookies([{"name": c.name, "value": c.value, "domain": "localhost", "path": "/"} for c in s.cookies])
    web = ctx.new_page()
    web.goto(WEB + "/courses#mylearning", wait_until="networkidle")
    web.wait_for_timeout(1200)
    row = web.locator(".path-item").first.inner_text()
    print("website My learning:", " ".join(row.split())[:160])
    web.screenshot(path="shots/c_23_website.png")
    br.close()

"""The app's quizzes at phone size: the Quizzes tab, today's Daily Quiz Test (3 right, 2 wrong), a course quiz
(all wrong) and its once-a-day lock; then that the website agrees: the same Daily Quiz questions, and both
quizzes shown as done today. APP_URL (Expo web), API_URL, WEB_URL. Pictures go to shots/."""
import json
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
WEB = os.environ.get("WEB_URL", "http://localhost:3000")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())


def register(email):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Amina", "lastname": "Otieno", "email": email,
                                                            "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
    h = {"Authorization": f"Bearer {t['access_token']}"}
    requests.post(API + "/api/profile/details", json={"grade_level": "Grade 10"}, headers=h)
    return t, h


def app_page(br, t):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    pg.errs = []
    pg.on("pageerror", lambda e: pg.errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and "favicon" not in m.text and pg.errs.append(m.text))
    return pg


def web_page(br, email):
    s = requests.Session()
    s.post(WEB + "/Login", data={"email": email, "password": "Str0ng!Pass1"})
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Africa/Nairobi")
    ctx.add_cookies([{"name": c.name, "value": c.value, "domain": "localhost", "path": "/"} for c in s.cookies])
    pg = ctx.new_page()
    pg.goto(WEB + "/courses#quizzes", wait_until="networkidle")
    pg.wait_for_timeout(1500)
    return pg


def answer(pg, q, right):
    """Taps the right answer (or a wrong one) by its text, submits, and goes on."""
    text = q["options"][q["correct"]] if right else next(o for o in q["options"] if o != q["options"][q["correct"]])
    pg.get_by_role("radio", name=text, exact=True).click()
    pg.get_by_role("button", name="Submit answer").click()


def shot(pg, name):
    pg.wait_for_timeout(700)
    pg.screenshot(path=f"shots/q_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    t, h = register(f"qz{stamp}@example.com")
    email = t["user"]["email"]
    pg = app_page(br, t)

    pg.goto(APP + "/courses")
    pg.wait_for_timeout(3800)
    pg.get_by_role("tab", name="Quizzes").click()
    expect(pg.get_by_text("Daily Quiz Test", exact=True)).to_be_visible(timeout=20000)
    shot(pg, "01_tab")

    # today's Daily Quiz Test: 3 right, 2 wrong
    pg.get_by_role("button", name="Daily Quiz Test", exact=False).click()
    expect(pg.get_by_text("QUESTION 1 OF 5")).to_be_visible(timeout=20000)
    daily = requests.get(API + "/api/v1/courses/daily-quiz", headers=h).json()
    by_text = {q["question"]: q for q in daily["questions"]}
    shot(pg, "02_daily_q1")
    pg.get_by_role("button", name="Submit answer").click()
    expect(pg.get_by_text("Choose an answer first.")).to_be_visible()
    app_order = []
    for i in range(5):
        qtext = next(t for t in by_text if pg.get_by_text(t, exact=True).count())
        app_order.append(qtext)
        answer(pg, by_text[qtext], right=i < 3)
        if i == 1:
            shot(pg, "03_daily_wrong" if i >= 3 else "03_daily_feedback")
        try:
            pg.get_by_role("button", name="See results" if i == 4 else "Next question").click(timeout=8000)
        except Exception:
            pg.screenshot(path="shots/q_fail.png")
            print("stuck at daily question", i + 1, [b.inner_text() for b in pg.get_by_role("button").all()][-3:])
            raise
    expect(pg.get_by_text("Congratulations! You passed!")).to_be_visible(timeout=15000)
    expect(pg.get_by_text("Quiz streak: 1 day")).to_be_visible()
    shot(pg, "04_daily_results")
    pg.get_by_role("button", name="Close").click()
    pg.wait_for_timeout(1500)

    # a course quiz: all wrong
    pg.goto(APP + "/course/math")
    pg.wait_for_timeout(3800)
    pg.mouse.wheel(0, 6000)
    shot(pg, "05_course_quiz_card")
    pg.get_by_role("button", name="Grade 10 Mathematics quiz", exact=False).click()
    math = requests.get(API + "/api/v1/courses/math", headers=h).json()
    qs = {q["question"]: q for q in math["quiz_questions"]}
    expect(pg.get_by_text(f"QUESTION 1 OF {len(qs)}")).to_be_visible(timeout=20000)
    for i in range(len(qs)):
        qtext = next(t for t in qs if pg.get_by_text(t, exact=True).count())
        answer(pg, qs[qtext], right=False)
        if i == 0:
            shot(pg, "06_course_wrong")
        pg.get_by_role("button", name="See results" if i == len(qs) - 1 else "Next question").click()
    expect(pg.get_by_text("Quiz finished.")).to_be_visible(timeout=15000)
    shot(pg, "07_course_results")
    pg.goto(APP + "/quiz/math")
    pg.wait_for_timeout(3800)
    expect(pg.get_by_text("Finished today · back tomorrow")).to_be_visible(timeout=15000)
    shot(pg, "08_course_locked")
    pg.goto(APP + "/courses")
    pg.wait_for_timeout(3800)
    pg.get_by_role("tab", name="Quizzes").click()
    pg.wait_for_timeout(800)
    shot(pg, "09_tab_after")

    items = requests.get(API + "/api/storage", headers=h).json()["items"]
    enr = next(e for e in json.loads(items[f"myCoursesData_{email}"]) if e["courseId"] == "math")
    print("course quiz:", {k: enr[k] for k in ("quizFinished", "quizPassed", "quizScore", "quizScoreTotal", "quizFinishedDate")},
          "history:", len(json.loads(items[f"quizHistory_{email}"])))
    print("daily:", items.get(f"dailyQuizData_{email}"), "streak:", items.get(f"quizStreakData_{email}"))
    print("missed:", len(json.loads(items[f"dqMissed_{email}"])), "seen today:", len(list(json.loads(items[f"dqSeen_{email}"]).values())[0]))
    print("app errors:", pg.errs)

    # the website: both quizzes done today
    web = web_page(br, email)
    web.screenshot(path="shots/q_10_website.png", full_page=False)
    daily_card = " ".join(web.locator('.course-card[data-id="daily-quiz"]').inner_text().split())
    math_card = " ".join(web.locator('#quizzesContainer .course-card[data-id="math"]').inner_text().split())
    print("website daily:", "Passed today" in daily_card and "Done today" in daily_card, "| math:", "Not passed today" in math_card and "back tomorrow" in math_card)

    # a second learner: the app opens today's Daily Quiz first, the website then shows the same questions
    t2, h2 = register(f"qz{stamp}b@example.com")
    app_q = [q["question"] for q in requests.get(API + "/api/v1/courses/daily-quiz", headers=h2).json()["questions"]]
    web2 = web_page(br, t2["user"]["email"])
    web_q = web2.evaluate("buildDailyQuizQuestions().map(q => q.question)")
    print("same Daily Quiz on the website:", app_q == web_q)
    br.close()

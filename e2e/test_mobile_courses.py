"""The app's courses at phone size (Expo web on APP_URL, API on API_URL): list, search, grade, a course,
starting it, a lesson, its test (wrong answers first, then a retake), the next module, and that the website
sees the same progress (/api/storage) and the server gave the EP. Pictures go to shots/."""
import json
import re
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)

email = f"co{int(time.time())}@example.com"
r = requests.post(API + "/api/v1/auth/register", json={"firstname": "Amina", "lastname": "Otieno", "email": email,
                                                        "password": "Str0ng!Pass1", "role": "student", "country": "KE"})
tokens = r.json()
H = {"Authorization": f"Bearer {tokens['access_token']}"}
requests.post(API + "/api/profile/details", json={"grade_level": "Grade 10"}, headers=H)
math = requests.get(API + "/api/v1/courses/math", headers=H).json()


def opened(pg):
    pg.wait_for_timeout(3800)   # a fresh page load plays the opening animation first


def shot(pg, name):
    pg.wait_for_timeout(700)
    pg.screenshot(path=f"shots/c_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                         timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(tokens['access_token'])});
        localStorage.setItem('eschool.refresh', {json.dumps(tokens['refresh_token'])});
        localStorage.setItem("eschool.user", {json.dumps(json.dumps(tokens["user"]))}); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and "favicon" not in m.text and errs.append(m.text))

    pg.goto(APP + "/courses")
    opened(pg)
    expect(pg.get_by_text("Pick up where").or_(pg.get_by_text("COURSES", exact=False)).first).to_be_visible(timeout=30000)
    expect(pg.get_by_role("button", name="Grade 10 · yours")).to_be_visible()
    shot(pg, "01_list")
    print("list ok:", pg.get_by_text("Lessons, practice and quizzes for your Grade 10 subjects.").is_visible())

    pg.get_by_label("Search courses").fill("kiswahili")
    shot(pg, "02_search")
    pg.get_by_label("Clear search").click()
    pg.get_by_role("button", name="All grades").click()
    shot(pg, "03_all_grades")
    pg.get_by_role("button", name="Sort: Newest first").click()
    shot(pg, "04_sort")
    pg.get_by_role("button", name="Name A–Z").click()
    pg.get_by_role("tab", name=re.compile("^Mine")).click()
    shot(pg, "05_my_learning_empty")
    pg.get_by_role("tab", name="Browse").click()

    pg.goto(APP + "/course/math")
    opened(pg)
    expect(pg.get_by_role("button", name="Start learning")).to_be_visible(timeout=30000)
    shot(pg, "06_course")
    pg.get_by_role("button", name="Module 3:", exact=False).first.click()
    expect(pg.get_by_text("Start the course to open its modules.")).to_be_visible()
    shot(pg, "07_locked_note")
    pg.get_by_role("button", name="Start learning").click()

    expect(pg.get_by_role("tab", name="Lesson")).to_be_visible(timeout=30000)
    pg.wait_for_timeout(1500)
    shot(pg, "08_lesson")
    pg.get_by_role("button", name="Take the test", exact=False).last.click()
    expect(pg.get_by_text("Module test", exact=True)).to_be_visible()
    shot(pg, "09_test")
    pg.get_by_role("button", name="Submit answers").click()
    expect(pg.get_by_text("Answer all the questions first", exact=False)).to_be_visible()
    shot(pg, "10_not_all")

    # wrong answers everywhere: the first option that isn't right
    qs = math["modules"][0]["mcQuestions"]
    for i, q in enumerate(qs):
        wrong = next(o for o in q["options"] if o != q["options"][q["correct"]])
        pg.get_by_role("radiogroup").nth(i).get_by_role("radio", name=wrong, exact=True).click()
    pg.get_by_role("button", name="Submit answers").click()
    expect(pg.get_by_text("Module test not passed")).to_be_visible(timeout=15000)
    shot(pg, "11_failed")
    pg.get_by_role("button", name="Retake test").click()
    expect(pg.get_by_text("Retaking the test")).to_be_visible()
    for i, q in enumerate(qs):
        pg.get_by_role("radiogroup").nth(i).get_by_role("radio", name=q["options"][q["correct"]], exact=True).click()
    pg.get_by_role("button", name="Submit test").click()
    expect(pg.get_by_text("Module test passed")).to_be_visible(timeout=15000)
    shot(pg, "12_passed")
    pg.get_by_role("button", name="Next module").click()
    expect(pg.get_by_text("MODULE 2 OF", exact=False)).to_be_visible(timeout=15000)
    shot(pg, "13_module2")
    pg.get_by_role("button", name="Close lesson").click()
    pg.wait_for_timeout(1500)
    shot(pg, "14_course_progress")

    pg.goto(APP + "/courses")
    opened(pg)
    expect(pg.get_by_text("PICK UP WHERE YOU LEFT OFF")).to_be_visible(timeout=30000)
    shot(pg, "15_list_resume")
    pg.get_by_role("tab", name=re.compile("^Mine")).click()
    shot(pg, "16_my_learning")
    pg.goto(APP + "/")
    opened(pg)
    pg.mouse.wheel(0, 500)
    shot(pg, "17_home")

    # what the website will see
    items = requests.get(API + "/api/storage", headers=H).json()["items"]
    mine = json.loads(items[f"myCoursesData_{email}"])
    m = next(e for e in mine if e["courseId"] == "math")
    print("saved:", {k: m[k] for k in ("completed", "currentModule", "progress", "exercisesCompleted")}, "test:", m["moduleTests"]["0"])
    print("streak:", items.get(f"moduleStreakData_{email}"), "activity:", json.loads(items[f"recentActivity_{email}"])[0]["type"])
    time.sleep(2)
    print("EP:", requests.get(API + "/api/ep/summary", headers=H).json().get("total"))
    print("errors:", errs)
    br.close()

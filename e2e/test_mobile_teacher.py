"""The teacher side of the app at phone size, against the real API: the tabs and Menu (the old teacher sidebar), the
dashboard (the old sections, a task added and ticked), a parent's lesson request accepted from the dashboard with a fee,
another declined on Lesson requests, "taking new learners" switched off and on, and, once a payment is confirmed,
a lesson booked, its notes written, and stopping teaching that family.
eSchool's payment check is done by its admins, which the app doesn't have yet, so the test marks the payment confirmed
in the database (DATABASE_URL), as the old admin page does.
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import time
from datetime import datetime, timedelta, timezone

import psycopg
import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
DB = os.environ.get("DATABASE_URL", "postgresql://eschool:eschool@localhost:5432/eschool").replace("+psycopg", "")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
word = "".join("abcdefghij"[int(d)] for d in str(stamp)[-6:]).capitalize()


def register(email, first, last, role="student"):
    r = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": last, "email": email,
                                                           "password": "Str0ng!Pass1", "role": role, "country": "KE"})
    assert r.status_code in (200, 201), r.text
    return r.json()


def bearer(a):
    return {"Authorization": f"Bearer {a['access_token']}", "X-Requested-With": "XMLHttpRequest"}


kid = register(f"tk{stamp}@example.com", "Amina", "Otieno" + word)
mum = register(f"tm{stamp}@example.com", "Grace", "Otieno" + word, "parent")
teacher = register(f"tt{stamp}@example.com", "Peter", "Mwangi" + word, "teacher")
kh, mh, th = bearer(kid), bearer(mum), bearer(teacher)
code = requests.post(API + "/api/student/link-code", headers=kh).json()["code"]
assert requests.post(API + "/api/parent/link", json={"email": kid["user"]["email"], "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=mh).json().get("success")
tid, cid = teacher["user"]["id"], kid["user"]["id"]
assert requests.post(API + "/api/tutor-profile", json={"headline": "Maths made simple", "subjects": ["Mathematics", "Science"], "levels": ["Grade 7"],
                     "rate": 700, "accepting": True}, headers=th).json()["success"]
requests.post(API + "/api/teacher/events", json={"title": "Grade 7 maths", "kind": "class", "day": datetime.now(timezone(timedelta(hours=3))).date().isoformat(),
              "start_time": "23:30", "minutes": 25}, headers=th)


def ask(subject):
    r = requests.post(API + "/api/tutoring", json={"teacher_id": tid, "child_id": cid, "subject": subject, "sessions_per_week": 2,
                      "preferred_times": "Weekdays after 5 pm", "goals": "End-of-term exam", "message": "Can you help Amina?"}, headers=mh).json()
    assert r.get("success"), r
    return next(e for e in requests.get(API + "/api/tutoring/teacher", headers=th).json()["engagements"] if e["subject"] == subject and e["status"] == "pending")


def eng(eid):
    return next(e for e in requests.get(API + "/api/tutoring/teacher", headers=th).json()["engagements"] if e["id"] == eid)


first = ask("Mathematics")


def menu(pg):
    """Open the side menu (the button at the top left), as the learner app has it."""
    if not pg.get_by_test_id("menu-drawer").is_visible():
        pg.locator('[data-testid^="open-menu"]:visible').first.click()
        pg.wait_for_timeout(600)


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(teacher['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(teacher['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(teacher['user']))}); localStorage.setItem('eschool.gs.seen.{teacher['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda x: errs.append(str(x)))

    # ---- the dashboard
    pg.goto(APP + "/")
    expect(pg.get_by_text("Your week")).to_be_visible(timeout=40000)
    for t in ("Earned this month", "Lessons this month", "Active learners", "Needs your attention", "My tasks", "Eschool score", "My learners", "Recent activity", "Earnings", "Ratings"):
        expect(pg.get_by_text(t, exact=True).first).to_be_attached()
    expect(pg.get_by_text("Grade 7 maths").first).to_be_visible()
    expect(pg.get_by_text(f"Lesson request: Mathematics for Amina Otieno{word}")).to_be_visible()
    pg.screenshot(path="shots/tt_01_home.png")

    # a task: add it, tick it
    pg.get_by_test_id("todo-text").fill("Mark the Grade 7 tests")
    pg.get_by_test_id("todo-add").click()
    expect(pg.get_by_test_id("todos")).to_contain_text("Mark the Grade 7 tests", timeout=10000)
    todo = requests.get(API + "/api/teacher/todos", headers=th).json()["todos"][0]
    assert todo["text"] == "Mark the Grade 7 tests" and not todo["done"]
    pg.get_by_role("checkbox", name="Done: Mark the Grade 7 tests").click()
    pg.wait_for_timeout(1200)
    assert requests.get(API + "/api/teacher/todos", headers=th).json()["todos"][0]["done"]
    print("dashboard and a task: ok")

    # accept the request from the dashboard with a fee
    pg.get_by_test_id(f"job-req-{first['id']}-Accept…").click()
    expect(pg.get_by_text("Accept request")).to_be_visible(timeout=8000)
    pg.get_by_label("Fee per lesson, KES").fill("650")
    expect(pg.get_by_test_id("fee-split")).to_contain_text("KES 552")  # 650 less Eschool's 15%
    pg.get_by_label("Note to the family (optional)").fill("Happy to help Amina!")
    pg.screenshot(path="shots/tt_02_accept.png")
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("Accepted.", exact=False).first).to_be_visible(timeout=10000)
    e = eng(first["id"])
    assert e["status"] == "accepted" and e["rate"] == 650 and e["teacher_note"] == "Happy to help Amina!", e
    print("request accepted from the dashboard: ok")

    # ---- Lesson requests: decline another, switch "taking new learners"
    second = ask("Science")
    pg.locator("text=Requests").last.click()
    expect(pg.get_by_text("Lesson requests").first).to_be_visible(timeout=15000)
    expect(pg.get_by_test_id(f"req-{second['id']}")).to_be_visible(timeout=15000)
    expect(pg.get_by_text("Accepted, waiting for the parent to pay")).to_be_visible()
    pg.screenshot(path="shots/tt_03_requests.png")
    pg.get_by_test_id(f"decline-{second['id']}").click()
    pg.get_by_label("Reason (optional)").fill("My Science slots are full this term.")
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("Tap again to decline")).to_be_visible(timeout=5000)  # a second tap, no pop-up
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("Declined.", exact=False).first).to_be_visible(timeout=10000)
    assert eng(second["id"])["status"] == "declined"
    expect(pg.get_by_text("Earlier requests")).to_be_visible(timeout=10000)
    pg.get_by_role("switch", name="Taking new private learners").click()
    expect(pg.get_by_text("Not taking new learners", exact=True)).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/tutor-profile", headers=th).json()["profile"]["accepting"] == 0
    pg.get_by_role("switch", name="Taking new private learners").click()
    expect(pg.get_by_text("Taking new learners", exact=True)).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/tutor-profile", headers=th).json()["profile"]["accepting"] == 1
    print("declined, taking new learners off and on: ok")

    # ---- eSchool confirms the parent's payment for 4 lessons (the admin page's step)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    with psycopg.connect(DB, autocommit=True) as db:
        db.execute("UPDATE tutoring SET status = 'active', sessions_paid = 4 WHERE id = %s", (first["id"],))
        db.execute("INSERT INTO tutoring_payments (tutoring_id, parent_id, sessions, amount, reference, status, created_at, decided_at) "
                   "VALUES (%s, %s, 4, 2600, %s, 'confirmed', %s, %s)", (first["id"], mum["user"]["id"], f"T{stamp}", now, now))

    pg.reload()
    expect(pg.get_by_test_id("tab-learners")).to_be_visible(timeout=30000)
    pg.get_by_test_id("tab-learners").click()
    expect(pg.get_by_test_id(f"learner-{first['id']}")).to_contain_text("4 paid lessons left to book", timeout=15000)
    pg.get_by_test_id(f"book-{first['id']}").click()
    expect(pg.get_by_text("Book a lesson").first).to_be_visible(timeout=8000)
    expect(pg.get_by_text("Online link", exact=False)).to_have_count(0)  # lessons only in Eschool calls
    pg.get_by_label("Topic (optional)").fill("Fractions")
    pg.get_by_text("18:00", exact=True).click()
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("Lesson booked for", exact=False).first).to_be_visible(timeout=10000)
    e = eng(first["id"])
    assert e["sessions_booked"] == 1 and e["sessions"][0]["topic"] == "Fractions", e
    sid = e["sessions"][0]["id"]
    print("lesson booked: ok")

    # the lesson time passes: it needs a report
    with psycopg.connect(DB, autocommit=True) as db:
        db.execute("UPDATE tutoring_sessions SET starts_at = %s WHERE id = %s",
                   ((datetime.now(timezone.utc) - timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M:%SZ"), sid))
    pg.reload()
    expect(pg.get_by_test_id("tab-lessons")).to_be_visible(timeout=30000)
    pg.get_by_test_id("tab-lessons").click()
    expect(pg.get_by_text("Needs a report").first).to_be_visible(timeout=15000)
    pg.get_by_test_id(f"record-{sid}").click()
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("Write a short report for the parent (at least 10 characters).")).to_be_visible(timeout=5000)
    pg.get_by_label("What you covered and how Amina did").fill("Covered adding fractions. Strong on the method.")
    pg.get_by_label("Homework (optional)").fill("Exercise 4B")
    pg.screenshot(path="shots/tt_04_report.png")
    pg.get_by_test_id("form-go").click()
    # the server marks a lesson taught by itself, from the Eschool call; the notes are saved and the app says so
    expect(pg.get_by_text("Notes saved. Eschool marks the lesson as taught by itself", exact=False).first).to_be_visible(timeout=10000)
    s = eng(first["id"])["sessions"][0]
    assert s["teacher_notes"] == "Covered adding fractions. Strong on the method." and s["homework"] == "Exercise 4B", s
    expect(pg.get_by_text("Covered adding fractions. Strong on the method.")).to_be_visible(timeout=10000)
    pg.screenshot(path="shots/tt_05_lessons.png")
    print("lesson notes written: ok")

    # payments, then stop teaching
    pg.get_by_test_id("tab-pay").click()
    expect(pg.get_by_text("KES 2,600").first).to_be_visible(timeout=10000)
    pg.get_by_test_id("tab-learners").click()
    pg.get_by_test_id(f"end-{first['id']}").click()
    pg.get_by_test_id("form-go").click()
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("Tell the parent why, in a sentence.")).to_be_visible(timeout=5000)  # a reason is needed
    pg.get_by_label("Reason (needed, the parent sees it)").fill("I'm moving to a full-time job.")
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("Tap again to stop teaching")).to_be_visible(timeout=5000)
    pg.get_by_test_id("form-go").click()
    expect(pg.get_by_text("have ended", exact=False).first).to_be_visible(timeout=10000)
    assert eng(first["id"])["status"] == "ended"
    print("payments and stopping teaching: ok")

    # ---- Menu: the old teacher sidebar, in its order
    menu(pg)
    expect(pg.get_by_test_id("menu-teacher-rankings")).to_be_visible(timeout=15000)
    labels = pg.locator('[data-testid^="menu-"]').evaluate_all("els => els.map(e => e.getAttribute('data-testid'))")
    want = ["menu-dashboard", "menu-teacher-rankings", "menu-teacher-requests", "menu-teacher-schedule", "menu-teacher-live",
            "menu-messages", "menu-teacher-progress", "menu-notifications", "menu-teacher-settings", "menu-teacher-support"]
    assert [x for x in labels if x in want] == want, labels  # the side menu, in the old sidebar's order (Profile is the last tab)
    pg.screenshot(path="shots/tt_06_menu.png")
    menu(pg)
    pg.get_by_test_id("menu-teacher-requests").click()
    expect(pg.get_by_text("Lesson requests").first).to_be_visible(timeout=15000)
    print("menu: ok")

    assert not errs, errs
    br.close()
print("teacher app, batch 1: ok")

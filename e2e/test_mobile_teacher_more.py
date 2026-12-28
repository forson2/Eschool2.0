"""More of the teacher side of the app at phone size, against the real API: Schedule (a class with subject, grade and a
learner it's shared with; "Did these happen?"), Help & Support (the teacher questions, a safety ticket made urgent),
and Settings (private lesson details saved together: fee and availability, taking new learners, an M-Pesa number, privacy, the teacher policies).
The learner becomes the teacher's after a confirmed payment, which the test marks in the database (DATABASE_URL), as the
old admin page does. APP_URL (Expo web), API_URL. Pictures go to shots/."""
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
EAT = timezone(timedelta(hours=3))


def register(email, first, last, role="student"):
    r = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": last, "email": email,
                                                           "password": "Str0ng!Pass1", "role": role, "country": "KE"})
    assert r.status_code in (200, 201), r.text
    return r.json()


def bearer(a):
    return {"Authorization": f"Bearer {a['access_token']}", "X-Requested-With": "XMLHttpRequest"}


kid = register(f"uk{stamp}@example.com", "Amina", "Otieno" + word)
mum = register(f"um{stamp}@example.com", "Grace", "Otieno" + word, "parent")
teacher = register(f"ut{stamp}@example.com", "Peter", "Mwangi" + word, "teacher")
kh, mh, th = bearer(kid), bearer(mum), bearer(teacher)
code = requests.post(API + "/api/student/link-code", headers=kh).json()["code"]
assert requests.post(API + "/api/parent/link", json={"email": kid["user"]["email"], "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=mh).json().get("success")
tid, cid = teacher["user"]["id"], kid["user"]["id"]
assert requests.post(API + "/api/tutor-profile", json={"headline": "Maths made simple", "subjects": ["Mathematics"], "levels": ["Grade 7"], "rate": 700, "accepting": True}, headers=th).json()["success"]
assert requests.post(API + "/api/tutoring", json={"teacher_id": tid, "child_id": cid, "subject": "Mathematics", "sessions_per_week": 1, "preferred_times": "Saturdays", "goals": "Fractions", "message": "Hello"}, headers=mh).json()["success"]
eng = requests.get(API + "/api/tutoring/teacher", headers=th).json()["engagements"][0]
assert requests.post(f"{API}/api/tutoring/{eng['id']}/respond", json={"action": "accept", "rate": 700, "session_minutes": 60}, headers=th).json()["success"]
with psycopg.connect(DB, autocommit=True) as db:
    db.execute("UPDATE tutoring SET status = 'active', sessions_paid = 2 WHERE id = %s", (eng["id"],))
# an event earlier today, over now: "Did these happen?"
now = datetime.now(EAT)
past = (now - timedelta(hours=2)) if now.hour >= 2 else None
if past:
    requests.post(API + "/api/teacher/events", json={"title": "Staff meeting", "kind": "meeting", "day": past.date().isoformat(),
                  "start_time": past.strftime("%H:00"), "minutes": 30}, headers=th)
day = (now + timedelta(days=1)).date().isoformat()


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

    # ---- Menu: no "Soon" on Schedule, Settings, Help & Support
    pg.goto(APP + "/")
    menu(pg)
    expect(pg.get_by_test_id("menu-teacher-schedule")).to_be_visible(timeout=40000)
    for k in ("teacher-schedule", "teacher-settings", "teacher-support"):
        menu(pg)
        expect(pg.get_by_test_id(f"menu-{k}")).not_to_contain_text("Soon")

    # ---- Schedule
    menu(pg)
    pg.get_by_test_id("menu-teacher-schedule").click()
    expect(pg.get_by_test_id("add-event")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("Goals", exact=True)).to_have_count(0)          # a teacher has no goals or plans
    expect(pg.get_by_text("+ Plan")).to_have_count(0)
    if past:
        expect(pg.get_by_test_id("needs")).to_contain_text("Staff meeting", timeout=15000)
        pg.get_by_role("button", name="Mark Staff meeting done").click()
        expect(pg.get_by_text("Marked done")).to_be_visible(timeout=10000)
        items = requests.get(f"{API}/api/teacher/schedule?from={past.date()}&to={past.date()}", headers=th).json()["items"]
        assert next(i for i in items if i["title"] == "Staff meeting")["status"] == "done"
        expect(pg.get_by_test_id("needs")).to_have_count(0, timeout=10000)
        print("did these happen: ok")
    pg.get_by_test_id("add-event").click()
    pg.get_by_label("What is it?").fill("Fractions class")
    pg.get_by_text("Practical / lab", exact=True).click()
    pg.get_by_label("Or type a date").fill(day)
    pg.get_by_label("Online link (optional)").fill("meet.example.com/abc")
    pg.get_by_text("Mathematics", exact=True).first.click()
    pg.get_by_text("Grade 7", exact=True).click()
    pg.get_by_text(f"Amina Otieno{word}", exact=True).last.click()
    pg.get_by_text("Add to my schedule").click()
    expect(pg.get_by_text("Paste a full link starting with https://")).to_be_visible(timeout=5000)
    pg.get_by_label("Online link (optional)").fill("https://meet.example.com/abc")
    pg.screenshot(path="shots/tu_01_event.png")
    pg.get_by_text("Add to my schedule").click()
    expect(pg.get_by_text("The learners you shared it with and their parents have been told.", exact=False)).to_be_visible(timeout=10000)
    ev = next(i for i in requests.get(f"{API}/api/teacher/schedule?from={day}&to={day}", headers=th).json()["items"] if i["title"] == "Fractions class")
    assert ev["kind"] == "practical" and ev["subject"] == "Mathematics" and ev["grade"] == "Grade 7" and ev["shared_with"] == [cid] and ev["link"] == "https://meet.example.com/abc", ev
    kid_sees = requests.get(f"{API}/api/teacher/schedule?from={day}&to={day}", headers=kh).json()["items"]
    assert any(i["title"] == "Fractions class" for i in kid_sees), kid_sees
    pg.get_by_test_id("event").filter(has_text="Fractions class").click()
    expect(pg.get_by_text(f"Shared with: Amina Otieno{word} and their parents")).to_be_visible(timeout=8000)
    expect(pg.get_by_text("Mathematics · Grade 7")).to_be_visible()
    pg.screenshot(path="shots/tu_02_event_open.png")
    pg.mouse.click(195, 30)
    print("schedule: ok")

    # ---- Help & Support
    pg.goto(APP + "/help")
    expect(pg.get_by_test_id("faq")).to_be_visible(timeout=30000)
    expect(pg.get_by_text("Private teaching", exact=True)).to_be_visible()
    pg.get_by_label("Search the questions").fill("payout")
    expect(pg.get_by_text("A payout is missing or the amount looks wrong.")).to_be_visible(timeout=8000)
    pg.get_by_label("Search the questions").fill("requests from parents")
    pg.get_by_role("button", name="Where do I see requests from parents?").click()
    expect(pg.get_by_role("link", name="Lesson requests")).to_be_visible(timeout=8000)
    pg.screenshot(path="shots/tu_03_help.png")
    pg.get_by_role("tab", name="Contact us").click()
    pg.get_by_label("Subject").fill("A learner sent rude messages in my live class")
    pg.get_by_role("button", name="What is it about? Choose a topic").click()
    pg.get_by_text("A learner or safety concern").click()
    expect(pg.get_by_text("If a child is in danger now, call your local emergency number first.", exact=False)).to_be_visible()
    expect(pg.get_by_role("radio", name="Urgent: Safety, a live class now, or money")).to_have_attribute("aria-checked", "true")
    pg.get_by_label("Tell us what happened").fill("In today's Grade 7 class a learner kept posting rude messages in the chat.")
    pg.get_by_role("button", name="Send ticket").click()
    expect(pg.get_by_test_id("ticket").first).to_contain_text("A learner sent rude messages", timeout=15000)
    t = requests.get(API + "/api/complaints/mine", headers=th).json()["complaints"][0]
    assert t["category"] == "safety" and t["priority"] == "urgent", t
    print("help: ok")

    # ---- Settings
    pg.goto(APP + "/teacher/settings")
    expect(pg.get_by_text("Teacher account")).to_be_visible(timeout=30000)
    expect(pg.get_by_text("Profile complete")).to_be_visible()
    pg.screenshot(path="shots/tu_04_settings.png")
    pg.get_by_test_id("row-teaching").click()
    expect(pg.get_by_label("Fee per lesson (KES)")).to_be_visible(timeout=15000)
    expect(pg.get_by_text("1 waiting for you").or_(pg.get_by_text("All answered"))).to_be_visible()
    pg.get_by_label("Fee per lesson (KES)").fill("900")
    expect(pg.get_by_text("Lessons happen online, in an Eschool call, and last 60 minutes.", exact=False)).to_be_visible()
    pg.get_by_label("Usually available (optional)").fill("Weekdays after 4pm")
    pg.get_by_role("button", name="Save changes").click()
    expect(pg.get_by_text("Lesson details saved.", exact=False)).to_be_visible(timeout=10000)
    prof = requests.get(API + "/api/tutor-profile", headers=th).json()["profile"]
    assert prof["rate"] == 900 and prof["availability"] == "Weekdays after 4pm", prof
    assert prof["headline"] == "Maths made simple"           # the rest of the profile is kept
    pg.get_by_role("switch", name="Taking new private learners").click()
    expect(pg.get_by_text("New requests are paused.", exact=False)).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/tutor-profile", headers=th).json()["profile"]["accepting"] == 0
    pg.screenshot(path="shots/tu_05_teaching.png")
    print("private lessons: ok")

    pg.goto(APP + "/teacher/earnings")
    expect(pg.get_by_text("Pay day each month")).to_be_visible(timeout=30000)
    pg.get_by_label("M-Pesa number").fill("0712345678")
    pg.get_by_test_id("save-phone").click()
    expect(pg.get_by_text("Number saved.")).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/teacher/payout-info", headers=th).json()["phone"]
    pg.screenshot(path="shots/tu_06_earnings.png")
    print("earnings: ok")

    pg.goto(APP + "/settings/privacy")
    expect(pg.get_by_text("Who can see your profile")).to_be_visible(timeout=30000)
    pg.get_by_text("Teachers only", exact=True).first.click()
    expect(pg.get_by_text("Only other teachers can see your profile.", exact=False)).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/privacy", headers=th).json()["privacy"]["profile_visibility"] == "teachers"
    pg.get_by_text("Everyone", exact=True).first.click()
    pg.wait_for_timeout(1000)

    pg.goto(APP + "/parent/policies")
    expect(pg.get_by_text("Last updated: 27 October 2026")).to_be_visible(timeout=30000)
    expect(pg.get_by_text("The rules for teaching on Eschool", exact=False)).to_be_visible()
    print("privacy and policies: ok")

    assert not errs, errs
    br.close()
print("teacher app, batch 2: ok")

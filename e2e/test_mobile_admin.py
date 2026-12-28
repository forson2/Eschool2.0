"""The admin app at phone size, doing an admin's real jobs. An admin (a sign-up made admin in the database) sees the old
admin sidebar in Menu, the Overview, and: Users (find a learner, suspend them, so they can't sign in and see why, lift
it, give a plan); Support (answer a ticket and solve it, the learner sees the answer); Messages (a learner's message,
who they are, a reply that reaches them); Announcements (to learners, it reaches their bell); Payments (confirm a
parent's M-Pesa payment, the child gets the plan); Live classes (a report); the Learning planner (write a question,
plan tomorrow's quiz); Resources (add a file from the phone); Reviews; the Activity log (what was done); Settings.
APP_URL (Expo web), API_URL, DATABASE (psql URL). Pictures go to shots/."""
import json
import re
import os
import subprocess
import time
from datetime import datetime, timedelta, timezone

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
DB = os.environ.get("DATABASE", "postgresql://eschool:eschool@localhost:5432/eschool")
PW = "Str0ng!Pass1"
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
word = "".join("abcdefghij"[int(d)] for d in str(stamp)[-6:]).capitalize()


def sql(q):
    return subprocess.run(["psql", DB, "-tAqc", q], check=True, capture_output=True, text=True).stdout.strip()


def register(email, first, last, role="student"):
    r = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": last, "email": email, "password": PW, "role": role, "country": "KE"})
    assert r.status_code in (200, 201), r.text
    return r.json()


def login(email):
    return requests.post(API + "/api/v1/auth/login", json={"email": email, "password": PW})


def H(t):
    return {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


# ---- the people: an admin, a learner who asks for help and writes to Eschool, and a parent who pays for their child
admin_email = f"ad{stamp}@example.com"
register(admin_email, "Wanjiku", "Admin" + word)
sql(f"UPDATE users SET role = 'admin' WHERE email = '{admin_email}'")
admin = login(admin_email).json()
kid_email = f"ak{stamp}@example.com"
kid = register(kid_email, "Baraka", "Kamau" + word)
kid_id = kid["user"]["id"]
mum = register(f"am{stamp}@example.com", "Grace", "Otieno" + word, "parent")
code = requests.post(API + "/api/student/link-code", headers=H(kid)).json()["code"]
assert requests.post(API + "/api/parent/link", json={"email": kid_email, "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=H(mum)).json().get("success")
subject = f"My quiz did not save {word}"
assert requests.post(API + "/api/complaints", json={"subject": subject, "category": "technical", "priority": "high",
                     "description": "I finished the Daily Quiz but it says I didn't take it."}, headers=H(kid)).json()["success"]
assert requests.post(API + "/messages/send", json={"receiver_id": admin["user"]["id"], "text": f"Hello Eschool, can you help me {word}?"}, headers=H(kid)).json()["success"]
ref = f"QK{stamp % 100000000:08d}"
# (paying by M-Pesa code needs the till set up, so the parent's payment is put in as the old form saves it)
now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
sql(f"""INSERT INTO plan_payments (parent_id, student_id, plan, days, amount, method, reference, phone, status, created_at)
        VALUES ({mum['user']['id']}, {kid_id}, 'basic', 30, 500, 'mpesa_code', '{ref}', '0712345678', 'pending', '{now}')""")

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(admin['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(admin['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(admin['user']))}); localStorage.setItem('eschool.gs.seen.{admin['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda x: errs.append(str(x)))

    # ---- Overview and the Menu (the old admin sidebar, in its groups)
    pg.goto(APP + "/")
    expect(pg.get_by_text("Needs your action")).to_be_visible(timeout=40000)
    expect(pg.get_by_test_id("act-payments")).to_contain_text("waiting to be confirmed", timeout=15000)
    pg.screenshot(path="shots/ad_01_overview.png")
    pg.locator('[data-testid^="open-menu"]:visible').first.click()   # the side menu, top left
    for g in ("People", "Money", "Content", "Help desk", "Account"):
        expect(pg.get_by_text(g, exact=True).last).to_be_visible(timeout=15000)
    expect(pg.get_by_text("Soon", exact=True)).to_have_count(0)
    expect(pg.get_by_test_id("menu-admin-support")).to_have_accessible_name(re.compile(r"Support, \d+ waiting"))
    pg.get_by_test_id("menu-close").click()
    pg.wait_for_timeout(500)
    expect(pg.get_by_role("tab", name="Profile")).to_be_visible()
    print("overview and menu: ok")

    # ---- Users: find the learner, suspend, they can't sign in, lift it, give a plan
    pg.get_by_role("tab", name="Users").click()
    pg.get_by_test_id("people-search").fill(kid_email)
    pg.get_by_test_id(f"person-{kid_id}").click()
    expect(pg.get_by_test_id("p-suspend")).to_be_visible(timeout=20000)
    pg.get_by_test_id("p-suspend").click()
    pg.get_by_label("Reason (they see it when they try to sign in)").fill("Rude messages in a live class")
    pg.get_by_test_id("ask-confirm").click()
    expect(pg.get_by_test_id("p-unsuspend")).to_be_visible(timeout=20000)
    r = login(kid_email)
    assert r.status_code == 403 and "Rude messages in a live class" in r.text, r.text
    pg.screenshot(path="shots/ad_02_suspended.png")
    pg.get_by_test_id("p-unsuspend").click()
    pg.get_by_test_id("ask-confirm").click()
    expect(pg.get_by_test_id("p-suspend")).to_be_visible(timeout=20000)
    assert login(kid_email).status_code == 200
    pg.get_by_test_id("p-plan").click()
    pg.get_by_role("checkbox", name="Pro", exact=True).click()
    pg.get_by_test_id("ask-confirm").click()
    try:
        expect(pg.get_by_text("Pro plan").last).to_be_visible(timeout=20000)
    except AssertionError:
        pg.screenshot(path="shots/ad_fail_plan.png")
        print("plan in db:", sql(f"SELECT plan, plan_expires_at FROM users WHERE id = {kid_id}"))
        raise
    assert sql(f"SELECT plan FROM users WHERE id = {kid_id}") == "pro"
    sql(f"UPDATE users SET plan = 'free', plan_expires_at = NULL WHERE id = {kid_id}")    # so the payment below gives the plan
    print("users: ok")

    # ---- Support: answer and solve the ticket
    pg.goto(APP + "/admin/support")
    pg.get_by_test_id("support-search").fill(word)
    pg.get_by_text(subject).first.click()
    expect(pg.get_by_test_id("t-text")).to_be_visible(timeout=20000)
    pg.get_by_test_id("t-text").fill("Thanks Baraka, we fixed it. Your quiz shows now.")
    pg.get_by_test_id("t-replyres").click()
    expect(pg.get_by_test_id("t-reopen")).to_be_visible(timeout=20000)
    mine = requests.get(API + "/api/complaints/mine", headers=H(login(kid_email).json())).json()["complaints"]
    t = next(x for x in mine if x["subject"] == subject)
    assert t["status"] == "resolved" and "Your quiz shows now" in str(t), t
    pg.screenshot(path="shots/ad_03_ticket.png")
    print("support: ok")

    # ---- Messages: the learner's message, who they are, a reply
    pg.goto(APP + "/messages")
    expect(pg.get_by_test_id(f"conv-{kid_id}")).to_be_visible(timeout=25000)
    pg.get_by_test_id(f"conv-{kid_id}").click()
    expect(pg.get_by_text("Open file")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("Saved replies")).to_be_visible()
    pg.get_by_label("Message", exact=True).fill(f"Hi Baraka, yes we can help {word}.")
    pg.get_by_label("Send", exact=True).click()
    time.sleep(2)
    conv = requests.get(API + f"/messages/conversation/{admin['user']['id']}", headers=H(login(kid_email).json())).json()
    assert any(f"yes we can help {word}" in m["text"] for m in conv), conv[-2:]
    pg.screenshot(path="shots/ad_04_chat.png")
    print("messages: ok")

    # ---- Announcements: to learners, it reaches the bell
    pg.goto(APP + "/admin/announcements")
    pg.get_by_role("checkbox", name=re.compile(r"^Learners")).click()
    pg.get_by_test_id("ann-title").fill(f"Exams week {word}")
    pg.get_by_test_id("ann-msg").fill("Revision classes every evening this week.")
    pg.get_by_test_id("ann-send").click()
    pg.get_by_test_id("ask-confirm").click()
    expect(pg.get_by_text(f"Exams week {word}").last).to_be_visible(timeout=20000)
    kh2 = H(login(kid_email).json())
    for _ in range(10):   # the learner's list can take a moment to show it
        notes = requests.get(API + "/api/notifications", headers=kh2).json()
        if any(n["title"] == f"Exams week {word}" for n in notes):
            break
        time.sleep(1.5)
    assert any(n["title"] == f"Exams week {word}" for n in notes), notes[:3]
    print("announcements: ok")

    # ---- Payments: confirm the parent's M-Pesa payment
    pg.goto(APP + "/admin/payments")
    expect(pg.get_by_text(ref).first).to_be_visible(timeout=25000)
    pg.locator(f"[data-testid^='money-plan-']", has_text=ref).locator("[data-testid^='confirm-plan-']").click()
    pg.get_by_test_id("ask-confirm").click()
    expect(pg.get_by_text("has been told").first).to_be_visible(timeout=20000)
    assert sql(f"SELECT status FROM plan_payments WHERE reference = '{ref}'") == "confirmed"
    assert sql(f"SELECT plan FROM users WHERE id = {kid_id}") == "basic"
    print("payments: ok")

    # ---- Live classes and a report
    pg.goto(APP + "/admin/live")
    expect(pg.get_by_text("Classes held")).to_be_visible(timeout=25000)
    first = pg.locator("[data-testid^='class-']").first
    if first.count():
        first.click()
        expect(pg.get_by_text("Who was there")).to_be_visible(timeout=20000)
    print("live classes: ok")

    # ---- Learning planner: write a question, plan tomorrow's quiz
    tomorrow = (datetime.now(timezone.utc) + timedelta(hours=3) + timedelta(days=1)).strftime("%Y-%m-%d")
    pg.goto(APP + "/admin/planner")
    expect(pg.get_by_test_id(f"pday-{tomorrow}")).to_be_visible(timeout=25000)
    pg.get_by_test_id(f"pday-{tomorrow}").click()
    pg.get_by_test_id("pday-plan").click()
    pg.get_by_test_id("plan-write").click()
    pg.get_by_label("Question", exact=True).fill(f"What is half of 10? {word}")
    pg.get_by_label("Answer 1 (correct)").fill("5")
    pg.get_by_label("Answer 2", exact=True).fill("2")
    pg.get_by_label("Answer 3", exact=True).fill("10")
    pg.get_by_role("button", name="Save question").click()
    expect(pg.get_by_text("Questions in this quiz · 1")).to_be_visible(timeout=15000)
    pg.get_by_test_id("plan-save").click()
    time.sleep(2)
    day = requests.get(API + f"/api/admin/planner/day/{tomorrow}", headers=H(admin)).json()
    assert day["quiz"] and day["quiz"]["status"] == "ready" and day["quiz"]["questions"][0]["question"].endswith(word), day
    requests.delete(API + f"/api/admin/planner/day/{tomorrow}", headers=H(admin))
    print("planner: ok")

    # ---- Resources: add a file from the phone
    pg.goto(APP + "/")
    pg.get_by_role("tab", name="Resources").click()   # Resources is a bottom tab for admins
    expect(pg.get_by_test_id("res-upload")).to_be_visible(timeout=25000)
    f = f"/tmp/fractions-{word}.pdf"
    open(f, "wb").write(b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n")
    with pg.expect_file_chooser() as fc:
        pg.get_by_test_id("res-upload").click()
    fc.value.set_files(f)
    expect(pg.get_by_test_id("ask-confirm")).to_be_visible(timeout=15000)
    pg.get_by_label("Title", exact=True).last.fill(f"Fractions notes {word}")
    pg.get_by_test_id("ask-confirm").click()
    expect(pg.get_by_text(f"Fractions notes {word}")).to_be_visible(timeout=25000)
    rid = sql(f"SELECT id FROM resources WHERE title = 'Fractions notes {word}'")
    assert rid, "the resource was not saved"
    requests.post(API + "/api/admin/resources/bulk", json={"ids": [int(rid)], "action": "delete"}, headers=H(admin))
    print("resources: ok")

    # ---- Reviews, the Activity log and Settings
    pg.goto(APP + "/admin/reviews")
    expect(pg.get_by_text("Teacher reviews").first).to_be_visible(timeout=25000)
    pg.goto(APP + "/admin/activity")
    expect(pg.get_by_text("Suspended account").first).to_be_visible(timeout=25000)
    expect(pg.get_by_text("Confirmed").first).to_be_visible()
    pg.screenshot(path="shots/ad_05_activity.png")
    pg.goto(APP + "/admin/settings")
    expect(pg.get_by_text("Admin team")).to_be_visible(timeout=25000)
    expect(pg.get_by_test_id("as-first")).to_have_value("Wanjiku")
    print("reviews, activity, settings: ok")

    assert not errs, errs
    br.close()
print("admin app: ok")

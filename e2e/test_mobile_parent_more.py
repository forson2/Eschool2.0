"""The rest of the parent side of the app at phone size, against the real API: Menu (nothing "soon" any more),
Settings (details, privacy, family, policies), Help & Support (questions, a ticket about a child), Manage learner
(switch a feature off and save, pause and resume, contact rule), and Teachers (find a teacher for the child, request
lessons, the teacher accepts, pay opens, withdraw).
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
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


kid = register(f"qk{stamp}@example.com", "Amina", "Otieno" + word)
mum = register(f"qm{stamp}@example.com", "Grace", "Otieno" + word, "parent")
teacher = register(f"qt{stamp}@example.com", "Peter", "Mwangi" + word, "teacher")
kh, mh, th = bearer(kid), bearer(mum), bearer(teacher)
code = requests.post(API + "/api/student/link-code", headers=kh).json()["code"]
assert requests.post(API + "/api/parent/link", json={"email": kid["user"]["email"], "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=mh).json().get("success")
cid = kid["user"]["id"]
tname = f"Peter Mwangi{word}"


def close_sheet(pg):
    pg.mouse.click(195, 30)
    pg.wait_for_timeout(500)



def menu(pg):
    """Open the side menu (the button at the top left), as the learner app has it."""
    if not pg.get_by_test_id("menu-drawer").is_visible():
        pg.locator('[data-testid^="open-menu"]:visible').first.click()
        pg.wait_for_timeout(600)


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(mum['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(mum['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(mum['user']))}); localStorage.setItem('eschool.gs.seen.{mum['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda x: errs.append(str(x)))

    pg.goto(APP + "/")
    menu(pg)
    expect(pg.get_by_test_id("menu-parent-settings")).to_be_visible(timeout=40000)
    expect(pg.get_by_text("Soon", exact=True)).to_have_count(0)

    # ---- Settings
    menu(pg)
    pg.get_by_test_id("menu-parent-settings").click()
    expect(pg.get_by_text("Profile complete")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("1 child linked")).to_be_visible()
    pg.screenshot(path="shots/pb_01_settings.png")
    pg.get_by_test_id("row-profile").click()
    expect(pg.get_by_label("Phone number (optional)")).to_be_visible(timeout=15000)
    pg.get_by_label("Phone number (optional)").fill("+254712345678")
    pg.get_by_label("Town or city (optional)").fill("Nakuru")
    pg.get_by_role("button", name="Save changes").click()
    expect(pg.get_by_text("Details saved.")).to_be_visible(timeout=10000)
    d = requests.get(API + "/api/profile/details", headers=mh).json()["details"]
    assert d["phone"] == "+254712345678" and d["city"] == "Nakuru", d
    pg.get_by_role("button", name="Back").first.click()
    pg.get_by_test_id("row-privacy").click()
    expect(pg.get_by_text("Who can see your profile")).to_be_visible(timeout=15000)
    pg.get_by_text("Only my children", exact=True).click()
    expect(pg.get_by_text("Saved.")).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/privacy", headers=mh).json()["privacy"]["profile_visibility"] == "private"
    pg.screenshot(path="shots/pb_02_privacy.png")
    pg.get_by_role("button", name="Back").first.click()
    pg.get_by_test_id("row-family").click()
    expect(pg.get_by_text(f"Amina Otieno{word}").last).to_be_visible(timeout=15000)
    expect(pg.get_by_text("Shares 5 of 6 with you")).to_be_visible()
    pg.get_by_role("button", name="Back").first.click()
    pg.get_by_test_id("row-policies").click()
    expect(pg.get_by_text("1. What we collect")).to_be_visible(timeout=10000)
    pg.get_by_role("tab", name="Terms of service").click()
    expect(pg.get_by_text("1. Agreeing to these terms")).to_be_visible()
    pg.get_by_role("button", name="Back").first.click()
    pg.get_by_role("button", name="Back").first.click()

    # ---- Help & Support
    menu(pg)
    pg.get_by_test_id("menu-parent-support").click()
    expect(pg.get_by_text("Need a person?", exact=False)).to_be_visible(timeout=20000)
    pg.get_by_role("tab", name="Questions").click()
    pg.get_by_label("Search questions, e.g. code, M-Pesa, unlink").fill("M-Pesa code")
    expect(pg.get_by_text("I typed the wrong M-Pesa code.")).to_be_visible()
    pg.get_by_role("tab", name="New ticket").click()
    pg.get_by_role("radio", name="Linking my child").click()
    pg.get_by_role("radio", name=f"Amina Otieno{word}").click()
    pg.get_by_label("Subject", exact=True).fill("Second parent can't link")
    pg.get_by_label("Message", exact=True).last.fill("My husband tried to link to our daughter but the code said it expired.")
    pg.screenshot(path="shots/pb_03_ticket.png")
    pg.get_by_role("button", name="Send ticket").click()
    expect(pg.get_by_text("Ticket sent.", exact=False)).to_be_visible(timeout=15000)
    t = requests.get(API + "/api/complaints/mine", headers=mh).json()["complaints"][0]
    assert t["subject"] == "Second parent can't link" and t["category"] == "linking", t
    pg.get_by_role("button", name="Back").first.click()

    # ---- Manage learner
    menu(pg)
    pg.get_by_test_id("menu-parent-controls").click()
    expect(pg.get_by_text("Rules in place")).to_be_visible(timeout=20000)
    pg.get_by_role("tab", name="Features").click()
    pg.get_by_role("switch", name="Following people").click()
    pg.get_by_role("button", name="Save changes").click()
    expect(pg.get_by_text("Saved. Amina has been told", exact=False)).to_be_visible(timeout=10000)
    c = requests.get(API + f"/api/parent/children/{cid}/controls", headers=mh).json()
    assert c["controls"]["features"]["following"] is False, c["controls"]["features"]
    pg.get_by_role("tab", name="Contacts").click()
    pg.get_by_role("radio", name="Only people I approve", exact=False).click()
    pg.get_by_role("button", name="Save changes").click()
    for _ in range(20):
        if requests.get(API + f"/api/parent/children/{cid}/controls", headers=mh).json()["controls"]["contacts"]["mode"] == "approved":
            break
        pg.wait_for_timeout(500)
    else:
        raise AssertionError("the contact rule wasn't saved")
    pg.get_by_role("tab", name="Overview").click()
    pg.get_by_role("button", name="Pause now").click()
    pg.get_by_role("radio", name="For 1 hour").click()
    pg.get_by_label("Message for your child").fill("Dinner time!")
    pg.get_by_role("button", name="Pause now").last.click()
    expect(pg.get_by_text("Eschool is paused for Amina", exact=False)).to_be_visible(timeout=10000)
    c = requests.get(API + f"/api/parent/children/{cid}/controls", headers=mh).json()
    assert c["pause"]["active"] and c["pause"]["message"] == "Dinner time!", c["pause"]
    expect(pg.get_by_text("Eschool is locked for Amina right now.", exact=False)).to_be_visible()
    pg.screenshot(path="shots/pb_04_paused.png")
    pg.get_by_role("button", name="Resume now").first.click()
    expect(pg.get_by_text("Eschool is open again for Amina.")).to_be_visible(timeout=10000)
    assert not requests.get(API + f"/api/parent/children/{cid}/controls", headers=mh).json()["pause"]["active"]
    pg.get_by_role("button", name="Back").first.click()

    # ---- Teachers: find, request, the teacher accepts, pay opens, withdraw
    menu(pg)
    pg.get_by_test_id("menu-parent-teachers").click()
    expect(pg.get_by_text("Finding teachers for")).to_be_visible(timeout=20000)
    pg.get_by_label("Search teachers").fill(tname)
    card = pg.get_by_test_id("teacher-card").filter(has_text=tname)
    expect(card).to_have_count(1, timeout=15000)
    expect(pg.get_by_text("Match for Amina")).to_be_visible()
    pg.screenshot(path="shots/pb_05_find.png")
    pg.get_by_role("button", name="Request", exact=True).click()
    expect(pg.get_by_text(f"Request lessons with {tname}")).to_be_visible(timeout=10000)
    pg.get_by_label("Times that suit you").fill("Weekdays after 5 pm")
    pg.get_by_label("What should your child achieve").fill("Pass the end-of-term maths exam")
    pg.get_by_role("button", name="Send request").click()
    expect(pg.get_by_text(f"{tname} has been asked to teach Amina", exact=False)).to_be_visible(timeout=15000)
    expect(pg.get_by_test_id("engagement").filter(has_text=tname)).to_contain_text("Waiting for teacher", timeout=15000)
    e = requests.get(API + "/api/tutoring", headers=mh).json()["engagements"][0]
    assert e["preferred_times"] == "Weekdays after 5 pm" and e["child"]["id"] == cid, e
    r = requests.post(API + f"/api/tutoring/{e['id']}/respond", headers=th, json={"action": "accept", "rate": 700, "note": "Happy to help Amina!"})
    assert r.json().get("success"), r.text
    pg.reload()
    pg.get_by_role("tab", name="My teachers").click()
    eng = pg.get_by_test_id("engagement").filter(has_text=tname)
    expect(eng).to_contain_text("Accepted · pay to start", timeout=20000)
    expect(pg.get_by_text("Happy to help Amina!", exact=False)).to_be_visible()
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/pb_06_accepted.png")
    pg.get_by_role("button", name="Pay to start").click()
    expect(pg.get_by_text("How many lessons")).to_be_visible(timeout=10000)
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/pb_07_pay.png")
    expect(pg.get_by_text("not set up yet", exact=False)).to_be_visible()
    pg.get_by_role("button", name="Cancel").last.click()
    pg.get_by_role("button", name="Withdraw").click()
    pg.get_by_role("button", name="Withdraw").last.click()
    expect(pg.get_by_text("Request withdrawn.")).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/tutoring", headers=mh).json()["engagements"][0]["status"] == "cancelled"
    pg.get_by_role("tab", name="Lessons").click()
    expect(pg.get_by_text("Timetable")).to_be_visible()
    pg.get_by_role("tab", name="Manage teachers").click()
    expect(pg.get_by_text("No teachers to manage yet")).to_be_visible()

    assert not errs, errs
    br.close()
print("parent app, the rest: ok")

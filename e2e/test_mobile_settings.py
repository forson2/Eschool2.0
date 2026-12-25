"""The app's Settings at phone size. A learner opens Settings from Home, edits her details and career (a bio with
a phone number is refused with the old message), turns a notification off, makes her profile private, gives her mum a
link code (mum links through the server and asks to read messages; the learner allows it in the app), signs out an
old device, changes her password and stays signed in, then signs out. Each change is read back from the server.
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import re
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
PW, NEW_PW = "Str0ng!Pass1", "Fresh!Pass42"
KID, MUM = f"st{stamp}@example.com", f"st{stamp}m@example.com"


def register(email, first, role="student"):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Otieno", "email": email,
                                                            "password": PW, "role": role, "country": "KE"}).json()
    return t, {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


tk, hk = register(KID, "Amina")
tm, hm = register(MUM, "Grace", "parent")
# a second sign-in for the learner (another device), to sign out from the app
other = requests.post(API + "/api/v1/auth/login", json={"email": KID, "password": PW, "client": "mobile", "remember": True}).json()
ho = {"Authorization": f"Bearer {other['access_token']}"}


def shot(pg, name):
    pg.wait_for_timeout(700)
    pg.screenshot(path=f"shots/s_{name}.png")


def back(pg):
    pg.get_by_role("button", name="Back", exact=True).last.click()
    pg.wait_for_timeout(700)


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi", accept_downloads=True)
    ctx.add_init_script(f"""if (window === window.top && !sessionStorage.getItem('seeded')) {{ sessionStorage.setItem('seeded', '1');
      localStorage.setItem('eschool.access', {json.dumps(tk['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(tk['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(tk['user']))}); localStorage.setItem('eschool.gs.seen.{tk['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/")
    pg.wait_for_timeout(5000)

    # the tab bar: Dashboard, Courses, Progress, Messages and Profile; the bell opens notifications
    for name in ("Dashboard", "Courses", "Progress", "Messages", "Profile"):
        expect(pg.get_by_role("tab", name=name, exact=True).last).to_be_visible(timeout=20000)
    assert pg.get_by_role("tab", name=re.compile("^(Notifications|Menu|Friends)")).count() == 0
    pg.get_by_role("button", name=re.compile("^Notifications")).first.click()
    expect(pg.get_by_role("heading", name="Notifications")).to_be_visible(timeout=15000)
    shot(pg, "00_notifications_from_bell")
    back(pg)
    # the side menu (from the badge picture) lists the old sidebar in its order
    pg.get_by_test_id("open-menu").click()
    labels = [pg.get_by_test_id(f"menu-{k}").get_attribute("aria-label") for k in
              ("dashboard", "courses", "schedule", "career", "progress", "resources", "live", "strategies", "messages", "settings", "support")]
    assert labels[0] == "Dashboard" and labels[2] == "Schedule" and labels[3] == "Career growth" and labels[5] == "Resources" and labels[6] == "Live classes" and labels[7] == "Strategies" and labels[-1] == "Help & Support" and not any("coming soon" in (x or "") for x in labels), labels
    shot(pg, "00_menu")
    # a swipe to the left closes it
    box = pg.get_by_test_id("menu-drawer").bounding_box()
    cdp = ctx.new_cdp_session(pg)  # a finger swipe, across a row (the row must not open)
    x0, y = box["width"] - 40, 420
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y}]})
    for k in range(1, 11):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 - k * 28, "y": y}]})
        pg.wait_for_timeout(16)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    expect(pg.get_by_test_id("menu-drawer")).to_have_count(0, timeout=5000)
    # the Profile tab is your profile, with the menu button where Back would be
    pg.get_by_role("tab", name=re.compile("^Profile")).click()
    expect(pg.get_by_test_id("profile-name")).to_contain_text("Amina", timeout=20000)
    shot(pg, "00_profile_tab")

    # side menu (from the Profile tab's menu button) -> Settings
    pg.get_by_test_id("profile-open-menu").click()
    pg.get_by_test_id("menu-settings").click()
    expect(pg.get_by_text("Account protection")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("2 devices signed in")).to_be_visible(timeout=10000)
    expect(pg.get_by_test_id("identity")).to_contain_text("Amina Otieno")
    shot(pg, "01_hub")

    # personal details: a bio with a phone number is refused, then saved without it
    pg.get_by_test_id("row-profile").click()
    expect(pg.get_by_text("Finish your profile")).to_be_visible(timeout=15000)
    shot(pg, "02_profile")
    pg.get_by_label("School name").fill("Moi Girls High School")
    pg.get_by_role("checkbox", name="Form 2").click()
    pg.get_by_label("Bio", exact=True).fill("I love maths. Call me on 0712345678")
    pg.get_by_role("button", name="Save changes").click()
    expect(pg.get_by_text("can’t include phone numbers", exact=False).first).to_be_visible(timeout=10000)
    shot(pg, "03_bio_refused")
    pg.get_by_label("Bio", exact=True).fill("I love maths and want to be a doctor.")
    pg.get_by_role("button", name="Save changes").click()
    expect(pg.get_by_role("alert").filter(has_text="Saved")).to_be_visible(timeout=10000)
    d = requests.get(API + "/api/profile/details", headers=hk).json()["details"]
    assert d["school"] == "Moi Girls High School" and d["grade_level"] == "Form 2" and d["bio"].startswith("I love maths"), d
    back(pg)
    expect(pg.get_by_text("Form 2 · Moi Girls High School")).to_be_visible(timeout=10000)

    # learning & career
    pg.get_by_test_id("row-career").click()
    expect(pg.get_by_text("Favourite subjects · 0 of 5")).to_be_visible(timeout=15000)
    pg.get_by_role("checkbox", name="Doctor").click()
    pg.get_by_role("radio", name="Science & Health").click()
    expect(pg.get_by_text("Biology, Chemistry and Mathematics open the door")).to_be_visible()
    for s in ("Biology", "Chemistry", "Mathematics"):
        pg.get_by_role("checkbox", name=s, exact=True).click()
    expect(pg.get_by_text("Favourite subjects · 3 of 5")).to_be_visible()
    pg.get_by_role("radio", name="Pass my exams well").click()
    shot(pg, "04_career")
    pg.get_by_role("button", name="Save changes").click()
    expect(pg.get_by_role("alert").filter(has_text="Saved")).to_be_visible(timeout=10000)
    d = requests.get(API + "/api/profile/details", headers=hk).json()["details"]
    assert d["dream_career"] == "Doctor" and d["career_area"] == "science_health" and d["fav_subjects"] == "Biology, Chemistry, Mathematics", d
    back(pg)

    # notifications: messages off
    pg.get_by_test_id("row-notifications").click()
    expect(pg.get_by_role("switch", name="Messages")).to_be_visible(timeout=15000)
    pg.get_by_role("switch", name="Messages").click()
    pg.wait_for_timeout(1200)
    assert requests.get(API + "/api/notification-prefs", headers=hk).json()["prefs"]["messages"] is False
    shot(pg, "05_notifications")
    back(pg)
    expect(pg.get_by_text("3 of 4 on")).to_be_visible(timeout=10000)

    # privacy: only me; learners aren't offered "Everyone" for messages
    pg.get_by_test_id("row-privacy").click()
    expect(pg.get_by_role("radio", name="Only me (and my linked parents)")).to_be_visible(timeout=15000)
    assert pg.get_by_role("radio", name="Everyone", exact=True).count() == 0
    pg.get_by_role("radio", name="Only me (and my linked parents)").click()
    expect(pg.get_by_text('Your profile is set to "Only me"', exact=False)).to_be_visible(timeout=10000)
    for _ in range(20):  # the screen updates as soon as you tap; the save reaches the server a moment later
        if requests.get(API + "/api/privacy", headers=hk).json()["privacy"]["profile_visibility"] == "private": break
        time.sleep(0.25)
    else:
        raise AssertionError("profile visibility didn't save")
    shot(pg, "06_privacy")
    back(pg)

    # parents: a code for mum; she links and asks to read messages; Amina allows it
    pg.get_by_test_id("row-parents").click()
    pg.get_by_role("button", name="Make a code").click()
    expect(pg.get_by_test_id("link-code")).to_be_visible(timeout=15000)
    code = pg.get_by_test_id("link-code").inner_text().strip()
    assert re.fullmatch(r"[A-Z0-9]{3}-[A-Z0-9]{3}-[A-Z0-9]{3}", code), code
    shot(pg, "07_code")
    r = requests.post(API + "/api/parent/link", json={"email": KID, "code": code, "relationship": "mother", "consent": True}, headers=hm).json()
    assert r.get("success"), r
    link_id = requests.get(API + "/api/privacy", headers=hk).json()["parents"][0]["link_id"]
    requests.patch(API + f"/api/parent/links/{link_id}/permissions", json={"permissions": {"messages": True}}, headers=hm)
    back(pg)
    expect(pg.get_by_role("button", name=re.compile("Parents & guardians, Grace Otieno, 1 waiting"))).to_be_visible(timeout=15000)
    shot(pg, "08_hub_badge")
    pg.get_by_test_id("row-parents").click()
    expect(pg.get_by_test_id("permission-request")).to_be_visible(timeout=15000)
    shot(pg, "09_parent_asks")
    pg.get_by_role("button", name="Allow").click()
    expect(pg.get_by_test_id("permission-request")).to_have_count(0, timeout=10000)
    perms = requests.get(API + "/api/privacy", headers=hk).json()["parents"][0]["permissions"]
    assert next(x for x in perms if x["key"] == "messages")["allowed"] is True
    expect(pg.get_by_role("switch", name="Who you talk to and your messages")).to_be_checked()
    back(pg)

    # security: sign out the other device, then a new password (this phone stays signed in)
    pg.get_by_test_id("row-security").click()
    expect(pg.get_by_test_id("device")).to_have_count(1, timeout=15000)
    shot(pg, "10_security")
    pg.get_by_test_id("device").get_by_role("button", name="Sign out").click()
    expect(pg.get_by_test_id("device")).to_have_count(0, timeout=10000)
    assert requests.get(API + "/api/v1/auth/me", headers=ho).status_code == 401
    pg.get_by_test_id("row-password").click()
    pg.get_by_label("Current password").fill(PW)
    pg.get_by_label("New password", exact=True).fill(NEW_PW)
    pg.get_by_label("New password again").fill(NEW_PW)
    shot(pg, "11_password")
    pg.get_by_role("button", name="Save new password").click()
    expect(pg.get_by_role("alert").filter(has_text="Password updated")).to_be_visible(timeout=10000)
    expect(pg.get_by_text("Password changed").first).to_be_visible(timeout=10000)
    assert requests.get(API + "/api/v1/auth/me", headers=hk).status_code == 401      # the old token ended
    shot(pg, "12_after_password")
    back(pg)
    expect(pg.get_by_text("1 device signed in")).to_be_visible(timeout=10000)    # still signed in, with new tokens
    # a reload keeps the sign-in too (the new tokens were saved)
    pg.reload()
    pg.wait_for_timeout(5000)
    expect(pg.get_by_text("Account protection")).to_be_visible(timeout=20000)
    assert requests.post(API + "/api/v1/auth/login", json={"email": KID, "password": NEW_PW, "client": "mobile"}).status_code == 200

    # sign out
    pg.get_by_test_id("row-signout").click()
    pg.get_by_role("button", name="Sign out", exact=True).last.click()
    pg.wait_for_url(re.compile(r"/sign-in"), timeout=15000)
    shot(pg, "13_signed_out")

    print("page errors:", errs)
    assert not errs
    print("settings app flow ok")
    br.close()

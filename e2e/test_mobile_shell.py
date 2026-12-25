"""What every old learner page had, in the app at phone size (Expo web on 8082, API on 8000):
- the Notes button: a note written on the Dashboard is saved as it is typed (under the Dashboard, like the website),
  pinned, found in All notes, deleted; Settings can hide the button and show it again;
- reward pop-ups: an activity done elsewhere earns EP, and "+2 EP" pops up in the app by itself;
- Switch account: Brian's account is added with its email and password, the app switches to Brian and back to Amina.
APP_URL, API_URL. Pictures go to shots/."""
import json
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
PW = "Str0ng!Pass1"   # a made-up test password for these new test accounts


def register(email, first):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Otieno", "email": email,
                                                            "password": PW, "role": "student", "country": "KE"}).json()
    assert "access_token" in t, t
    return t, {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


ta, ha = register(f"sh{stamp}a@example.com", "Amina")
b_email = f"sh{stamp}b@example.com"
tb, hb = register(b_email, "Brian")


def shot(pg, name):
    pg.wait_for_timeout(700)
    pg.screenshot(path=f"shots/sh_{name}.png")


def notes():
    return requests.get(API + "/api/notes", headers=ha).json()["notes"]


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top && !localStorage.getItem('eschool.access')) {{ localStorage.setItem('eschool.access', {json.dumps(ta['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(ta['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(ta['user']))}); localStorage.setItem('eschool.gs.seen.{ta['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/")

    # ---- Notes: write one on the Dashboard
    pg.get_by_test_id("notes-fab").click(timeout=40000)
    expect(pg.get_by_text("Notes for Dashboard", exact=True)).to_be_visible(timeout=15000)
    pg.get_by_test_id("notes-new").click()
    pg.get_by_test_id("note-input").fill("Revise indices\nLaws of exponents: a^m x a^n = a^(m+n)")
    expect(pg.get_by_test_id("note-status")).to_have_text("Saved", timeout=15000)
    n = notes()
    assert len(n) == 1 and n[0]["context_key"] == "page:/dashboard" and n[0]["context_label"] == "Dashboard", n
    assert n[0]["title"] == "Revise indices" and "Laws of exponents" in n[0]["preview"], n
    shot(pg, "01_note")
    pg.get_by_test_id("note-pin").click()
    for _ in range(20):
        if notes()[0]["pinned"]:
            break
        time.sleep(0.3)
    assert notes()[0]["pinned"]
    pg.get_by_test_id("note-back").click()
    expect(pg.get_by_test_id(f"note-{n[0]['id']}")).to_contain_text("Revise indices")
    pg.get_by_test_id("notes-tab-all").click()
    expect(pg.get_by_test_id(f"note-{n[0]['id']}")).to_contain_text("Dashboard")
    shot(pg, "02_all_notes")
    pg.get_by_test_id(f"note-{n[0]['id']}").click()
    pg.get_by_test_id("note-delete").click()
    pg.get_by_test_id("note-delete").click()
    expect(pg.get_by_text("No notes yet.")).to_be_visible(timeout=15000)
    assert notes() == []
    pg.keyboard.press("Escape")
    print("notes: written, saved under the Dashboard, pinned, deleted: ok")

    # ---- reward pop-ups: EP earned elsewhere shows up by itself (the app checks after moving screens)
    pg.wait_for_timeout(2500)      # the first check only notes where things are
    assert requests.post(API + "/api/ep/activity", json={"activity": "lucky"}, headers=ha).json().get("success")
    pg.goto(APP + "/settings")
    expect(pg.get_by_test_id("reward-ep")).to_be_visible(timeout=20000)
    expect(pg.get_by_test_id("reward-ep")).to_contain_text("EP")
    shot(pg, "03_reward")
    print("reward pop-up: ok")

    # ---- Settings: hide the Notes button and show it again
    pg.get_by_text("Show the Notes button").click()
    expect(pg.get_by_test_id("notes-fab")).to_have_count(0)
    pg.get_by_text("Show the Notes button").click()
    expect(pg.get_by_test_id("notes-fab")).to_be_visible()
    print("Notes button off and on: ok")

    # ---- Switch account: add Brian, switch to him, switch back
    pg.get_by_test_id("add-account").click()
    pg.get_by_test_id("add-email").fill(b_email)
    pg.get_by_test_id("add-password").fill(PW)
    pg.get_by_test_id("add-submit").click()
    expect(pg.get_by_test_id(f"account-{tb['user']['id']}")).to_be_visible(timeout=15000)
    shot(pg, "04_accounts")
    pg.get_by_test_id(f"account-{tb['user']['id']}").click()
    expect(pg.get_by_text("Brian", exact=False).first).to_be_visible(timeout=30000)
    for _ in range(30):
        u = pg.evaluate("() => JSON.parse(localStorage.getItem('eschool.user') || '{}')")
        if u.get("id") == tb["user"]["id"]:
            break
        pg.wait_for_timeout(300)
    assert u.get("id") == tb["user"]["id"], u
    shot(pg, "05_switched")
    pg.goto(APP + "/settings")
    pg.get_by_test_id(f"account-{ta['user']['id']}").click(timeout=30000)
    for _ in range(30):
        u = pg.evaluate("() => JSON.parse(localStorage.getItem('eschool.user') || '{}')")
        if u.get("id") == ta["user"]["id"]:
            break
        pg.wait_for_timeout(300)
    assert u.get("id") == ta["user"]["id"], u
    print("switch account to Brian and back: ok")

    assert not errs, errs
    br.close()
print("app learner shell: ok")

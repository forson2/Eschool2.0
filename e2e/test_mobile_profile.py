"""Profiles in the app at phone size (Expo web on 8082, API on 8000):
- Amina opens her own profile from the dashboard's Profile button and adds a bio (the server keeps it).
- She opens Brian's profile and taps Add friend; Brian, on his own profile, sees "1 friend request waiting", opens
  it and accepts; now both have 1 friend and Amina's button says Friends. Brian's tabs (Progress, Career,
  Achievements, Leaderboard) open.
- The ⋯ menu blocks and unblocks Brian.
- A learner who keeps their profile private, a parent (no profile) and a teacher (Uploads, Live classes, Ratings)
  each get the old site's page.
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


def register(email, first, role="student"):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Otieno", "email": email,
                                                            "password": "Str0ng!Pass1", "role": role, "country": "KE"}).json()
    assert "access_token" in t, t
    return t, {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


ta, ha = register(f"pf{stamp}a@example.com", "Amina")
tb, hb = register(f"pf{stamp}b@example.com", "Brian")
tc, hc = register(f"pf{stamp}c@example.com", "Cara")
tm, _ = register(f"pf{stamp}m@example.com", "Grace", "parent")
tt, _ = register(f"pf{stamp}t@example.com", "Peter", "teacher")
ids = {k: t["user"]["id"] for k, t in [("a", ta), ("b", tb), ("c", tc), ("m", tm), ("t", tt)]}
assert requests.post(API + "/api/privacy", headers=hc, json={"profile_visibility": "private"}).status_code == 200


def signed_in(br, t):
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    return ctx.new_page()


def shot(pg, name):
    pg.wait_for_timeout(700)
    pg.screenshot(path=f"shots/pf_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    errs = []
    ap, bp = signed_in(br, ta), signed_in(br, tb)
    for pg in (ap, bp):
        pg.on("pageerror", lambda e: errs.append(str(e)))

    # ---- her own profile, from the dashboard's Profile button; a bio
    ap.goto(APP + "/")
    ap.get_by_role("button", name="Profile", exact=True).first.click(timeout=40000)
    expect(ap.get_by_test_id("profile-name")).to_have_text("Amina Otieno", timeout=20000)
    expect(ap.get_by_text("Your newest Legendary badge is always your picture")).to_be_visible()
    ap.get_by_test_id("bio-edit").click()
    ap.get_by_test_id("bio-input").fill("Grade 8 · I love maths")
    ap.get_by_test_id("bio-save").click()
    expect(ap.get_by_test_id("bio-text")).to_have_text("Grade 8 · I love maths", timeout=15000)
    assert requests.get(API + "/api/profile/details", headers=ha).json()["details"]["bio"] == "Grade 8 · I love maths"
    shot(ap, "01_own")
    print("own profile and bio: ok")

    # ---- Add friend on Brian's profile
    ap.goto(APP + f"/profile/{ids['b']}")
    expect(ap.get_by_test_id("profile-name")).to_have_text("Brian Otieno", timeout=30000)
    expect(ap.get_by_text("1 achievements")).to_be_visible(timeout=15000)
    ap.get_by_test_id("rel-add").click()
    expect(ap.get_by_test_id("rel-sent")).to_be_visible(timeout=15000)
    shot(ap, "02_request_sent")
    print("friend request sent: ok")

    # ---- Brian accepts it from his own profile
    bp.goto(APP + "/profile")
    expect(bp.get_by_test_id("requests-banner")).to_be_visible(timeout=30000)
    expect(bp.get_by_text("1 friend request waiting for you")).to_be_visible()
    bp.get_by_test_id("requests-banner").click()
    bp.get_by_test_id(f"fr-accept-{ids['a']}").click()
    expect(bp.get_by_test_id("friends-count")).to_contain_text("1 friend", timeout=15000)
    shot(bp, "03_accepted")
    bp.keyboard.press("Escape")
    print("friend request accepted from the profile: ok")

    ap.goto(APP + f"/profile/{ids['b']}")
    expect(ap.get_by_test_id("rel-friends")).to_be_visible(timeout=30000)
    expect(ap.get_by_test_id("friends-count")).to_contain_text("1 friend")
    for tab, words in [("career", "hasn’t chosen a dream career yet"), ("badges", "Earned"), ("leaders", "Full leaderboard"), ("overview", "hasn’t shared any progress yet")]:
        ap.get_by_test_id(f"ptab-{tab}").click()
        expect(ap.get_by_text(words, exact=False).first).to_be_visible(timeout=15000)
    shot(ap, "04_friend_profile")
    print("a friend's profile and its four tabs: ok")

    # ---- block and unblock from the ⋯ menu
    ap.get_by_test_id("profile-more").click()
    ap.get_by_test_id("profile-block").click()
    for _ in range(20):
        if requests.get(API + f"/messages/user/{ids['a']}", headers=hb).json().get("blocked_by_them") or \
           requests.get(API + f"/messages/user/{ids['b']}", headers=ha).json().get("blocked"):
            break
        time.sleep(0.5)
    assert requests.get(API + f"/messages/user/{ids['b']}", headers=ha).json().get("blocked"), "Brian is blocked"
    ap.get_by_test_id("profile-more").click()
    expect(ap.get_by_test_id("profile-block")).to_have_text("Unblock")
    ap.get_by_test_id("profile-block").click()
    for _ in range(20):
        if not requests.get(API + f"/messages/user/{ids['b']}", headers=ha).json().get("blocked"):
            break
        time.sleep(0.5)
    assert not requests.get(API + f"/messages/user/{ids['b']}", headers=ha).json().get("blocked"), "Brian is unblocked"
    print("block and unblock: ok")

    # ---- private, parent, teacher
    ap.goto(APP + f"/profile/{ids['c']}")
    expect(ap.get_by_text("Cara Otieno's profile is private")).to_be_visible(timeout=30000)
    ap.wait_for_timeout(2500)  # the opening animation after a full page load
    shot(ap, "05_private")
    ap.goto(APP + f"/profile/{ids['m']}")
    expect(ap.get_by_text("Grace Otieno is a parent")).to_be_visible(timeout=30000)
    ap.goto(APP + f"/profile/{ids['t']}")
    expect(ap.get_by_test_id("profile-name")).to_have_text("Peter Otieno", timeout=30000)
    expect(ap.get_by_text("No uploads yet")).to_be_visible(timeout=15000)
    ap.get_by_test_id("ptab-live").click()
    expect(ap.get_by_text("No live classes yet", exact=False)).to_be_visible(timeout=15000)
    ap.get_by_test_id("ptab-ratings").click()
    expect(ap.get_by_text("You can review this teacher after a lesson or a live class with them.")).to_be_visible(timeout=15000)
    shot(ap, "06_teacher")
    print("private, parent and teacher profiles: ok")

    assert not errs, errs
    br.close()
print("app profiles: ok")

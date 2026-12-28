"""The teacher's Rankings and Profile in the app at phone size, against the real API: the rank and score, levels,
Legends, badges and the leaderboard (search, sort); the profile's tabs, editing About (where you're based and when
you're available are kept), and answering a parent's review. A parent can only review after a lesson, so the test
writes the review in the database (DATABASE_URL). APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import time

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


teacher = register(f"vt{stamp}@example.com", "Peter", "Kamau" + word, "teacher")
mum = register(f"vm{stamp}@example.com", "Grace", "Otieno" + word, "parent")
th = bearer(teacher)
tid = teacher["user"]["id"]
assert requests.post(API + "/api/tutor-profile", json={"headline": "Maths made simple", "bio": "Ten years teaching.", "subjects": ["Mathematics"],
                     "levels": ["Grade 7"], "rate": 700, "accepting": True, "location": "Nakuru", "availability": "Weekdays after 4pm"}, headers=th).json()["success"]
requests.get(API + "/api/users/%d/ratings" % tid, headers=th)          # makes the reviews table if it isn't there yet
with psycopg.connect(DB, autocommit=True) as db:
    db.execute("INSERT INTO teacher_ratings (teacher_id, reviewer_id, stars, comment) VALUES (%s, %s, 5, %s)",
               (tid, mum["user"]["id"], "Amina finally understands fractions. Thank you!"))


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

    # ---- Rankings, from Menu
    pg.goto(APP + "/")
    menu(pg)
    expect(pg.get_by_test_id("menu-teacher-rankings")).to_be_visible(timeout=40000)
    for k in ("teacher-rankings",):
        menu(pg)
        expect(pg.get_by_test_id(f"menu-{k}")).not_to_contain_text("Soon")
    menu(pg)
    pg.get_by_test_id("menu-teacher-rankings").click()
    r = requests.get(API + "/api/teacher/rankings", headers=th).json()
    me = r["me"]
    title = "You are the top teacher on Eschool" if me["rank"] == 1 else f"You are #{me['rank']} of {r['total']} teachers"
    expect(pg.get_by_text(title)).to_be_visible(timeout=20000)
    expect(pg.get_by_text("How your score is made")).to_be_visible()
    expect(pg.get_by_test_id("legend-unbreakable")).to_be_attached()
    expect(pg.get_by_test_id("badge-mentor")).to_contain_text("3 more learners")
    expect(pg.get_by_test_id("board-me")).to_be_attached()
    pg.screenshot(path="shots/tv_01_rankings.png")
    pg.get_by_label("Search teachers").fill(f"Kamau{word}")
    expect(pg.get_by_test_id("board-me")).to_contain_text(f"Peter Kamau{word}")
    expect(pg.get_by_text("1 teacher on Eschool")).to_be_visible()
    pg.get_by_text("Lessons taught", exact=True).last.click()
    expect(pg.get_by_test_id("board-me")).to_contain_text("0 lessons")
    print("rankings: ok")

    # ---- Profile
    pg.goto(APP + "/teacher/profile")
    expect(pg.get_by_text(f"Peter Kamau{word}").first).to_be_visible(timeout=30000)
    expect(pg.get_by_text("Maths made simple").first).to_be_visible()
    expect(pg.get_by_text("Profile strength")).to_be_visible()
    pg.screenshot(path="shots/tv_02_profile.png")
    pg.get_by_test_id("edit-profile").click()
    expect(pg.get_by_label("Headline")).to_have_value("Maths made simple", timeout=10000)
    pg.get_by_label("Headline").fill("Maths and Physics teacher · KCSE examiner")
    pg.get_by_text("Physics", exact=True).last.click()
    pg.get_by_text("Grade 8", exact=True).click()
    pg.get_by_label("Qualifications").fill("B.Ed Mathematics, Moi University\nTSC registered")
    pg.get_by_test_id("about-save").click()
    expect(pg.get_by_text("Profile saved.", exact=False)).to_be_visible(timeout=10000)
    prof = requests.get(API + "/api/tutor-profile", headers=th).json()["profile"]
    assert prof["headline"] == "Maths and Physics teacher · KCSE examiner", prof
    assert set(json.loads(prof["subjects"])) == {"Mathematics", "Physics"} and set(json.loads(prof["levels"])) == {"Grade 7", "Grade 8"}, prof
    assert json.loads(prof["qualifications"]) == ["B.Ed Mathematics, Moi University", "TSC registered"], prof
    assert prof["location"] == "Nakuru" and prof["availability"] == "Weekdays after 4pm", prof   # kept
    expect(pg.get_by_text("TSC registered", exact=False)).to_be_visible(timeout=10000)
    print("profile edited: ok")

    pg.get_by_test_id("ptab-badges").click()
    expect(pg.get_by_text("Your profile picture: Eschool Educator")).to_be_visible(timeout=8000)
    expect(pg.get_by_text("Still to earn")).to_be_visible()
    pg.get_by_test_id("ptab-rankings").click()
    expect(pg.get_by_text("Rank by subject")).to_be_visible(timeout=8000)

    # ---- Reviews: answer the parent
    pg.get_by_test_id("ptab-reviews").click()
    rid = requests.get(f"{API}/api/users/{tid}/ratings", headers=th).json()["reviews"][0]["id"]
    expect(pg.get_by_test_id(f"review-{rid}")).to_contain_text("Amina finally understands fractions.", timeout=10000)
    pg.get_by_test_id(f"reply-open-{rid}").click()
    pg.get_by_label(f"Your answer to Grace Otieno{word}").fill("Thank you, Grace! Amina worked hard.")
    pg.get_by_test_id(f"reply-save-{rid}").click()
    expect(pg.get_by_text("Answer saved.", exact=False)).to_be_visible(timeout=10000)
    expect(pg.get_by_test_id(f"review-{rid}")).to_contain_text("Your answer")
    assert requests.get(f"{API}/api/users/{tid}/ratings", headers=th).json()["reviews"][0]["reply"] == "Thank you, Grace! Amina worked hard."
    pg.screenshot(path="shots/tv_03_reviews.png")
    print("review answered: ok")

    assert not errs, errs
    br.close()
print("teacher app, batch 3: ok")

"""The app's Learning Strategies Hub at phone size: For me (a review quiz on a module passed yesterday, the focus
timer, the "which strategies suit you" quiz adding 3 strategies, Surprise me), All strategies (search, a guide with
steps, like and "use this strategy"), Study tools (flashcards from notes, Explain it simply saved as a note), and
Community tips (share, then delete your own).
APP_URL (Expo web), API_URL, DATABASE (psql URL). Pictures go to shots/."""
import json
import os
import subprocess
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
DB = os.environ.get("DATABASE", "postgresql://eschool:eschool@localhost:5432/eschool")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
email = f"sg{stamp}@example.com"
t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Neema", "lastname": "Achieng", "email": email,
                                                        "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
uid = t["user"]["id"]
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}

# pass two Mathematics modules (as the courses page reports them), a day ago, so their first review is due today
course = requests.get(API + "/api/v1/courses/math", headers=h).json()
assert course["modules"][0].get("mcQuestions"), "math module 1 has questions"
requests.post(API + "/api/ep/sync", headers=h, json={"courses": [{"id": "math", "completed": [0, 1], "finished": False,
              "tests": {"0": {"score": 5, "total": 5}, "1": {"score": 5, "total": 5}}}], "quizzes": [], "daily": [], "streaks": {"module": 0, "quiz": 0}})
subprocess.run(["psql", DB, "-qc", f"UPDATE ep_events SET day = to_char(now() - interval '1 day', 'YYYY-MM-DD') WHERE user_id = {uid} AND kind = 'module'"], check=True)
# two notes that make flashcards
for title, body in (("What is a prime number?", "<p>A number with exactly two factors: 1 and itself.</p>"), ("Area of a circle", "<p>π × r²</p>")):
    requests.post(API + "/api/notes", headers=h, json={"title": title, "body": body})


def got_ok(pg):
    """answer every question of the quiz in the window (first option), to the end"""
    for _ in range(10):
        pg.get_by_test_id("quiz-option").first.click()
        nxt = pg.get_by_role("button", name="Next")
        if nxt.count():
            nxt.click()
        else:
            pg.get_by_role("button", name="See my score").click()
            return


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    pg.goto(APP + "/")
    pg.get_by_test_id("open-menu").click()  # the side menu, from the badge picture
    pg.get_by_test_id("menu-strategies").click()
    expect(pg.get_by_test_id("strategies-hero")).to_be_visible(timeout=25000)
    expect(pg.get_by_test_id("review-item")).to_have_count(2, timeout=15000)
    expect(pg.get_by_test_id("review-box")).to_contain_text("2 due")
    pg.wait_for_timeout(1500)
    pg.screenshot(path="shots/sg_01_forme.png")

    # a review quiz on the first module
    pg.get_by_test_id("review-item").first.get_by_role("button").click()
    expect(pg.get_by_test_id("tool-modal")).to_contain_text("Question 1 of", timeout=15000)
    pg.wait_for_timeout(500)
    pg.get_by_test_id("quiz-option").first.click()
    pg.wait_for_timeout(400)
    pg.screenshot(path="shots/sg_02_review.png")
    pg.get_by_role("button", name="Next").click()
    got_ok(pg)
    expect(pg.get_by_test_id("tool-result")).to_be_visible(timeout=15000)
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/sg_03_review_result.png")
    pg.get_by_role("button", name="Done").click()

    # the focus timer runs and stops
    pg.get_by_test_id("timer-box").get_by_role("button", name="Start").click()
    pg.wait_for_timeout(2300)
    left = pg.get_by_test_id("timer-time").inner_text()
    assert left in ("24:58", "24:57", "24:59"), left
    pg.get_by_test_id("timer-box").get_by_role("button", name="Pause").click()
    pg.get_by_test_id("timer-box").scroll_into_view_if_needed()
    pg.screenshot(path="shots/sg_04_timer.png")
    pg.get_by_test_id("timer-box").get_by_role("button", name="Stop").click()
    expect(pg.get_by_test_id("timer-time")).to_have_text("25:00")

    # which strategies suit you -> 3 added to my list
    pg.get_by_role("button", name="Take the 1-minute quiz").click()
    for _ in range(5):
        pg.get_by_test_id("tool-modal").get_by_role("button").nth(1).click()   # (0 is Close)
        pg.wait_for_timeout(150)
    expect(pg.get_by_test_id("fit-result")).to_be_visible()
    pg.get_by_role("button", name="Add all 3 to my strategies").click()
    expect(pg.get_by_test_id("using-card")).to_have_count(3, timeout=15000)
    assert len(requests.get(API + "/api/strategies/me", headers=h).json()["using"]) == 3

    # surprise me
    pg.get_by_test_id("spin-box").get_by_role("button", name="Spin").click()
    expect(pg.get_by_test_id("spin-result")).to_be_visible(timeout=15000)
    expect(pg.get_by_test_id("spin-result")).to_contain_text("Today’s task:")
    pg.get_by_test_id("spin-box").scroll_into_view_if_needed()
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/sg_05_spin.png")

    # all strategies: search, open a guide, tick a step, like, use
    pg.get_by_role("tab", name="All strategies").click()
    expect(pg.get_by_test_id("strategy-card")).to_have_count(10)
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/sg_06_all.png")
    pg.get_by_label("Search strategies").fill("palace")
    expect(pg.get_by_test_id("strategy-card")).to_have_count(1)
    pg.get_by_role("button", name="View guide: Memory Palace").click()
    expect(pg.get_by_text("Choose a place you know very well")).to_be_visible(timeout=15000)
    pg.get_by_role("checkbox", name="Choose a place you know very well").click()
    expect(pg.get_by_test_id("guide-steps")).to_contain_text("1 of 5 done")
    pg.get_by_role("button", name="Like Memory Palace").click()
    expect(pg.get_by_role("button", name="Unlike Memory Palace")).to_be_visible(timeout=10000)
    # the quiz's top 3 (Spaced Repetition, Active Recall, Memory Palace) already has it: take it off, then on again
    expect(pg.get_by_role("button", name="Using it")).to_be_visible(timeout=10000)
    pg.get_by_role("button", name="Using it").click()
    expect(pg.get_by_role("button", name="Use this strategy")).to_be_visible(timeout=10000)
    pg.get_by_role("button", name="Use this strategy").click()
    expect(pg.get_by_role("button", name="Using it")).to_be_visible(timeout=10000)
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/sg_07_guide.png")
    items = requests.get(API + "/api/storage", headers=h).json()["items"]
    assert json.loads(items[f"strategySteps.{email}.4"]) == [0], items.get(f"strategySteps.{email}.4")
    assert 4 in requests.get(API + "/api/strategies/likes", headers=h).json()["liked"]
    pg.get_by_role("button", name="Done").click()

    # study tools: flashcards from notes, then explain it simply
    pg.get_by_role("tab", name="Study tools").click()
    expect(pg.get_by_test_id("flash-box")).to_contain_text("You have 2 notes", timeout=15000)
    pg.get_by_role("button", name="Start flashcards").click()
    for _ in range(2):
        pg.get_by_role("button", name="Show answer").click()
        pg.get_by_role("button", name="Got it").click()
    expect(pg.get_by_test_id("tool-result")).to_have_text("2 / 2", timeout=10000)
    pg.get_by_role("button", name="Done").click()
    pg.get_by_label("Topic").fill("Prime numbers")
    pg.get_by_label("Your explanation").fill("A prime number can only be divided evenly by 1 and by itself, like 7.")
    pg.get_by_label("Where you got stuck").fill("Why 1 is not prime")
    pg.get_by_role("button", name="Save to my notes").click()
    expect(pg.get_by_test_id("flash-box")).to_contain_text("You have 3 notes", timeout=15000)
    titles = [n["title"] for n in requests.get(API + "/api/notes", headers=h).json()["notes"]]
    assert "Explain: Prime numbers" in titles, titles

    # community tips
    pg.get_by_role("tab", name="Community tips").click()
    # no long numbers: the server blocks anything that looks like a phone number
    word = "".join("abcdefghij"[int(d)] for d in str(stamp)[-6:])
    tip = f"I teach my little brother what I learned each evening ({word})."
    pg.get_by_label("Your tip").fill(tip)
    pg.get_by_role("button", name="Share tip").click()
    mine = pg.get_by_test_id("tip").filter(has_text=tip)
    expect(mine).to_be_visible(timeout=15000)
    expect(mine).to_contain_text("Neema A. (you)")
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/sg_08_tips.png")
    mine.get_by_role("button", name="Delete this tip").click()
    mine.get_by_role("button", name="Delete", exact=True).click()
    expect(pg.get_by_test_id("tip").filter(has_text=tip)).to_have_count(0, timeout=10000)

    print("page errors:", errs)
    assert not errs
    print("strategies app flow ok")
    br.close()

"""The parent side of the app at phone size, against the real API.

A parent linked to a learner who has done some work (two courses part-way, test scores):
- the parent's own tabs (Dashboard, Children, Goals, Messages, Menu) and the old parent sidebar in Menu;
- Dashboard: greeting, quick access, the child's numbers and Report;
- My children: Manage access (turning Learning activity off, checked on the API), the plan payment steps;
- Goals: set a goal from the form, change its reward, remove it (it moves to History);
- Learner progress: the report and its tabs;
- Link a child: a second learner found by name, linked with the code they read out;
- Messages: the child as a quick contact, opening the chat.
APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import sys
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


# a learner with some work done, and their parent
kid = register(f"pk{stamp}@example.com", "Amina", "Otieno" + word)
mum = register(f"pm{stamp}@example.com", "Grace", "Otieno" + word, "parent")
kh, mh = bearer(kid), bearer(mum)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__))))
from app.courses.jsdata import parse_course_file  # noqa: E402


def course(name):
    return parse_course_file(open(f"../backend/content/courses/KE/{name}.js", encoding="utf-8").read())[0]


m, e = course("math"), course("english")
sync = {"courses": [
    {"id": m["id"], "completed": list(range(11)), "finished": False, "tests": {str(i): {"score": 4 if i % 3 else 5, "total": 5} for i in range(11)}},
    {"id": e["id"], "completed": list(range(5)), "finished": False, "tests": {str(i): {"score": 3, "total": 5} for i in range(5)}}],
    "quizzes": [], "daily": [], "streaks": {"module": 3, "quiz": 2}}
assert requests.post(API + "/api/ep/sync", json=sync, headers=kh).status_code == 200
code = requests.post(API + "/api/student/link-code", headers=kh).json()["code"]
r = requests.post(API + "/api/parent/link", json={"email": kid["user"]["email"], "code": code.replace("-", ""), "relationship": "mother", "consent": True}, headers=mh)
assert r.json().get("success"), r.text
cid = kid["user"]["id"]
# a second learner, to link from the app
kid2 = register(f"pz{stamp}@example.com", "Zawadi", "Kamau" + word)
k2h = bearer(kid2)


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

    # ---- the parent's tabs and dashboard
    pg.goto(APP + "/")
    expect(pg.get_by_text("Grace", exact=False).first).to_be_visible(timeout=40000)
    for t in ("Dashboard", "Children", "Progress", "Messages", "Profile"):
        expect(pg.get_by_role("tab", name=t)).to_be_visible()
    expect(pg.get_by_role("tab", name="Courses")).to_have_count(0)
    expect(pg.get_by_text("Here is how Amina is doing.", exact=False)).to_be_visible(timeout=20000)
    expect(pg.get_by_test_id(f"kid-{cid}")).to_contain_text("Quiz streak")  # the child card at the top
    for q in ("Set a goal", "Give rewards", "Progress", "Manage learner"):
        expect(pg.get_by_test_id(f"quick-{q}")).to_be_visible()
    expect(pg.get_by_text("Module 5 passed").first).to_be_visible()
    pg.screenshot(path="shots/pa_01_dashboard.png")
    pg.get_by_test_id(f"report-{cid}").click()
    expect(pg.get_by_text("Overall grade").first).to_be_visible(timeout=10000)
    expect(pg.get_by_text("Grade 10 Mathematics").last).to_be_visible()
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/pa_02_report.png")
    pg.mouse.click(195, 30)   # the dimmed area above the sheet closes it
    pg.wait_for_timeout(500)

    # ---- Menu: the old parent sidebar
    menu(pg)
    for label in ("My children", "Link a child", "Learner progress", "Manage learner", "Goals & rewards", "Help & Support"):
        expect(pg.get_by_role("button", name=label, exact=False).first).to_be_visible(timeout=10000)
    pg.get_by_test_id("menu-close").click()
    pg.wait_for_timeout(500)

    # ---- My children: Manage access, and paying for a plan
    pg.get_by_role("tab", name="Children").click()
    card = pg.get_by_test_id(f"child-{cid}")
    expect(card).to_be_visible(timeout=20000)
    expect(pg.get_by_text("Upgrade to Basic or Pro to unlock more of Eschool.")).to_be_visible()
    pg.get_by_role("button", name="Manage access").click()
    sw = pg.get_by_role("switch", name="Learning activity")
    expect(sw).to_be_visible()
    sw.click()
    expect(pg.get_by_text("Access saved.")).to_be_visible(timeout=10000)
    perms = requests.get(API + "/api/parent/children", headers=mh).json()["children"][0]["permissions"]
    assert perms["resources"] is False, perms
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/pa_03_access.png")
    pg.get_by_role("button", name="Upgrade").click()
    expect(pg.get_by_text("Step 1 of 2 · Choose the plan")).to_be_visible(timeout=10000)
    pg.get_by_role("radio", name="Pro", exact=False).first.click()
    pg.get_by_role("button", name="Continue").click()
    expect(pg.get_by_text("Payments aren’t set up on Eschool yet", exact=False)).to_be_visible(timeout=10000)
    pg.screenshot(path="shots/pa_04_pay.png")
    pg.get_by_role("button", name="Back", exact=True).click()
    expect(pg.get_by_text("Step 1 of 2 · Choose the plan")).to_be_visible()
    pg.mouse.click(195, 30)   # the dimmed area above the sheet closes it
    pg.wait_for_timeout(500)

    # ---- Goals: set one, change the reward, remove it
    pg.get_by_role("tab", name="Dashboard").click()
    menu(pg)
    pg.get_by_test_id("menu-goals").click()   # Goals & rewards is in the side menu
    expect(pg.get_by_text("Suggested goals for Amina")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("Pass 3 Grade 10 English module tests")).to_be_visible(timeout=20000)
    pg.get_by_test_id("goals-new").click()
    expect(pg.get_by_text("What is the goal?")).to_be_visible(timeout=10000)
    pg.get_by_role("radio", name="Earn Eschool Points").click()
    pg.get_by_label("Target").fill("200")
    pg.get_by_role("button", name="Movie night").click()
    expect(pg.get_by_text('"Earn 200 EP"', exact=False)).to_be_visible()
    pg.screenshot(path="shots/pa_05_goal_form.png")
    pg.get_by_role("button", name="Set goal").click()
    expect(pg.get_by_text("Goal set. Amina has been told", exact=False)).to_be_visible(timeout=10000)
    goal = pg.get_by_test_id("goal-card").filter(has_text="Earn 200 EP")
    expect(goal).to_be_visible(timeout=10000)
    expect(goal).to_contain_text("Movie night")
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/pa_06_goal.png")
    gs = requests.get(API + "/api/parent/goals", headers=mh).json()["goals"]
    assert gs[0]["title"] == "Earn 200 EP" and gs[0]["reward"] == "Movie night", gs[0]
    goal.get_by_role("button", name="Change").click()
    expect(pg.get_by_text("Change this goal")).to_be_visible(timeout=10000)
    pg.get_by_label("Reward", exact=True).fill("Pizza on Friday")
    pg.get_by_role("button", name="Save changes").click()
    expect(pg.get_by_text("Saved. Amina has been told what changed.")).to_be_visible(timeout=10000)
    expect(goal).to_contain_text("Pizza on Friday", timeout=10000)
    goal.get_by_role("button", name="Remove").click()
    pg.get_by_role("button", name="Remove goal").click()
    expect(pg.get_by_text("Goal removed.")).to_be_visible(timeout=10000)
    pg.get_by_role("tab", name="History").click()
    expect(pg.get_by_text("Earn 200 EP")).to_be_visible(timeout=10000)
    expect(pg.get_by_text("Removed", exact=True).first).to_be_visible()
    assert requests.get(API + "/api/parent/goals", headers=mh).json()["goals"][0]["status"] == "cancelled"

    # ---- Learner progress (from the dashboard's quick access)
    pg.get_by_role("tab", name="Dashboard").click()
    pg.get_by_test_id("quick-Progress").click()
    expect(pg.get_by_text("Keep an eye on it")).to_be_visible(timeout=20000)
    expect(pg.get_by_text("Scoring well in Grade 10 Mathematics", exact=False)).to_be_visible()
    expect(pg.get_by_text("16 / 66")).to_be_visible()
    pg.screenshot(path="shots/pa_07_progress.png")
    pg.get_by_role("tab", name="Courses").click()
    expect(pg.get_by_text("Average 87% · best 100%")).to_be_visible(timeout=10000)
    pg.get_by_role("tab", name="Achievements").click()
    expect(pg.get_by_text("unlocked", exact=False).first).to_be_visible(timeout=10000)
    pg.get_by_role("tab", name="Dashboard").click()

    # ---- Link a child: find the second learner by name, link with the code they read out
    menu(pg)
    pg.get_by_test_id("menu-parent-link").click()
    expect(pg.get_by_text("Add a child")).to_be_visible(timeout=20000)
    pg.get_by_label("Find your child").fill(f"Zawadi Kamau{word}")
    res = pg.get_by_test_id("link-result").filter(has_text=f"Kamau{word}")
    expect(res).to_be_visible(timeout=15000)
    res.click()
    pg.get_by_role("button", name="Continue").click()
    pg.get_by_role("radio", name="Use a link code", exact=False).click()
    pg.get_by_role("button", name="Continue").click()
    expect(pg.get_by_text("We sent a link code to", exact=False)).to_be_visible(timeout=15000)
    # the child reads out the code from their notifications
    notes = requests.get(API + "/api/notifications", headers=k2h).json()
    sent = next(n for n in notes if str(n.get("title", "")).startswith("Link code:"))
    code2 = sent["title"].split(":", 1)[1].strip()
    pg.get_by_label("Student link code").fill(code2)
    pg.get_by_role("button", name="Verify code").click()
    expect(pg.get_by_text("Code verified")).to_be_visible(timeout=15000)
    pg.screenshot(path="shots/pa_08_verified.png")
    pg.get_by_role("button", name="This is my child").click()
    pg.get_by_role("radio", name="Father").click()
    pg.get_by_role("button", name="Review").click()
    expect(pg.get_by_text("Immediate", exact=True)).to_be_visible(timeout=10000)
    pg.get_by_role("checkbox").click()
    pg.get_by_role("button", name="Link Account").click()
    expect(pg.get_by_text("Account linked!")).to_be_visible(timeout=15000)
    pg.screenshot(path="shots/pa_09_linked.png")
    kids = requests.get(API + "/api/parent/children", headers=mh).json()["children"]
    assert {k["first_name"] for k in kids} == {"Amina", "Zawadi"}, kids
    pg.get_by_role("button", name="Go to My children").click()
    expect(pg.get_by_text(f"Zawadi Kamau{word}").filter(visible=True).first).to_be_visible(timeout=20000)

    # ---- Messages: the children are quick contacts
    pg.get_by_role("tab", name="Messages").click()
    expect(pg.get_by_test_id("quick-contact").first).to_be_visible(timeout=20000)
    pg.get_by_role("button", name=f"Message Amina Otieno{word}, Your child").click()
    expect(pg.get_by_text("Say hello! Messages here are private", exact=False)).to_be_visible(timeout=15000)
    pg.get_by_label("Message", exact=True).fill("Well done on your maths, Amina!")
    pg.get_by_role("button", name="Send", exact=True).click()
    expect(pg.get_by_label("You: Well done on your maths, Amina!")).to_be_visible(timeout=15000)
    for _ in range(10):  # the bubble can show a moment before the server has stored it
        got = requests.get(API + f"/messages/conversation/{mum['user']['id']}?limit=20", headers=kh).json()
        if any("Well done on your maths" in (x.get("text") or "") for x in got):
            break
        time.sleep(1)
    assert any("Well done on your maths" in (x.get("text") or "") for x in got), got
    pg.wait_for_timeout(500)
    pg.screenshot(path="shots/pa_10_chat.png")

    assert not errs, errs
    br.close()
print("parent app: ok")

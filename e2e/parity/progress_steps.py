"""progress_steps.py (PHONE=1 for the phone layout): the progress page on the old (5000) and new (3000) site with a
learner who has real progress: two courses (one half done, with module test scores), course quiz attempts, the
Daily Quiz Test, streaks, study time this week and EP. Photographs the page, then sets the weekly EP goal (Save,
then Confirm goal) and opens a subject's results, and photographs again. Prints the differing pixels."""
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone

import numpy as np
import requests
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402
from signed_in import FREEZE, NEW, OLD  # noqa: E402

os.makedirs("/tmp/cmp/prog", exist_ok=True)
PHONE = os.environ.get("PHONE") == "1"
NAI = timezone(timedelta(hours=3))


def day(n=0):
    return (datetime.now(NAI) - timedelta(days=n)).strftime("%Y-%m-%d")


def ms(n=0, hour=10):
    d = datetime.now(NAI).replace(hour=hour, minute=0, second=0, microsecond=0) - timedelta(days=n)
    return int(d.timestamp() * 1000)


def items(email):
    """The same saved progress on both sites (as the courses page would have written it)."""
    monday = datetime.now(NAI).weekday()
    week = {day(i): 600 + 420 * i for i in range(min(monday, 3) + 1)}
    return {
        f"myCoursesData_{email}": json.dumps([
            {"courseId": "math", "progress": 21, "completed": [0, 1, 2, 3, 4, 5], "currentModule": 6, "exercisesCompleted": 18,
             "quizzesPassed": 0, "quizFinished": False, "quizPassed": False, "quizScore": None, "quizScoreTotal": None,
             "moduleTests": {"0": {"score": 4, "total": 5, "date": day(2), "attempts": 1},
                             "1": {"score": 5, "total": 5, "date": day(1), "attempts": 2},
                             "2": {"score": 2, "total": 5, "date": day(0), "attempts": 1}}},
            {"courseId": "english", "progress": 0, "completed": [], "currentModule": 0, "exercisesCompleted": 0, "quizzesPassed": 0,
             "quizFinished": False, "quizPassed": False, "quizScore": None, "quizScoreTotal": None},
        ]),
        f"quizHistory_{email}": json.dumps([
            {"courseId": "math", "timestamp": ms(1), "score": 6, "total": 10, "percentage": 60, "passed": True},
            {"courseId": "math", "timestamp": ms(0, 9), "score": 5, "total": 10, "percentage": 50, "passed": False},
            {"courseId": "math", "timestamp": ms(0, 11), "score": 8, "total": 10, "percentage": 80, "passed": True},
        ]),
        f"quizStreakData_{email}": json.dumps({"currentStreak": 2, "bestStreak": 4, "lastCompletedDate": day(0)}),
        f"moduleStreakData_{email}": json.dumps({"currentStreak": 1, "bestStreak": 3, "lastModuleDate": day(1)}),
        f"dailyQuizHistory_{email}": json.dumps([{"date": day(1), "score": 7, "total": 10, "passed": True}]),
        f"studyTimeData_{email}": json.dumps({"totalSeconds": 9000 + sum(week.values()), "dailySessions": {**week, day(9): 9000},
                                               "totalSessions": 6, "firstVisit": ms(10), "isTracking": False, "sessionStart": None}),
    }


def account(base, email):
    s = requests.Session()
    s.post(base + "/register", data={"firstname": "Amina", "lastname": "Otieno", "email": email, "password": "Str0ng!Pass1",
           "confirm_password": "Str0ng!Pass1", "role": "learner", "country": "KE"})
    s.post(base + "/Login", data={"email": email, "password": "Str0ng!Pass1"})
    h = {"Origin": base, "X-Requested-With": "XMLHttpRequest"}
    me = s.get(base + "/api/storage", headers=h).json()
    r = s.post(base + "/api/storage", json={"user": me.get("user"), "items": items(email)}, headers=h)
    assert r.ok and r.json().get("success"), r.text
    assert s.post(base + "/api/ep/activity", json={"activity": "lucky"}, headers=h).json().get("success")
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": c.path or "/", "httpOnly": True,
             "secure": False, "sameSite": "Lax"} for c in s.cookies]


def compare(pages, name):
    shots = {}
    for side, pg in pages.items():
        pg.add_style_tag(content=FREEZE + " #studyTime,#totalStudyTime,#avgDailyTime,#timezoneNote,.bar-value,#esRewards,.wk-rank{visibility:hidden!important}")
        pg.wait_for_timeout(500)
        out = f"/tmp/cmp/prog/{'p' if PHONE else 'd'}_{name}_{side}.png"
        pg.screenshot(path=out, full_page=True)
        shots[side] = np.asarray(Image.open(out).convert("RGB")).astype(int)
    if shots["old"].shape != shots["new"].shape:
        print(f"{name:14} SIZE old {shots['old'].shape} new {shots['new'].shape}")
        return 1
    d = np.abs(shots["old"] - shots["new"]).max(axis=2)
    Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"/tmp/cmp/prog/{'p' if PHONE else 'd'}_{name}_diff.png")
    print(f"{name:14} differing pixels {(d > 0).sum():7d} (max {d.max()})")
    return int((d > 0).sum())


def main():
    email = f"pg{int(time.time())}{'p' if PHONE else ''}@example.com"
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        pages, errs, texts = {}, {}, {}
        for side, base in (("old", OLD), ("new", NEW)):
            jar = account(base, email)
            vp = {"width": 390, "height": 844} if PHONE else {"width": 1440, "height": 900}
            ctx = br.new_context(viewport=vp, device_scale_factor=1, timezone_id="Africa/Nairobi", locale="en-US", is_mobile=PHONE, has_touch=PHONE)
            install(ctx)
            ctx.add_cookies(jar)
            pg = ctx.new_page()
            errs[side] = []
            pg.on("pageerror", lambda e, s=side: errs[s].append(str(e)))
            pg.goto(base + "/progres", wait_until="networkidle")
            pg.wait_for_timeout(2500)
            pages[side] = pg
        total = compare(pages, "loaded")
        for side, pg in pages.items():
            texts[side] = pg.evaluate("""() => ['overallProgress','overallTrend','totalEPStat','quizDaysPassed','quizStreakCount',
                'quizStreakTrend','moduleStreakCount','moduleStreakTrend','focusedDays','peakHours']
                .map(id => id + '=' + (document.getElementById(id)||{}).textContent)""")
        print("same numbers:", texts["old"] == texts["new"], texts["new"])
        for tab in ("courses", "grades", "time"):
            for pg in pages.values():
                pg.locator(f'.tab-btn[data-tab="{tab}"]').click()
                pg.wait_for_timeout(900)
            total += compare(pages, tab)
        for pg in pages.values():
            pg.locator('.tab-btn[data-tab="grades"]').click()
            pg.get_by_role("button", name="Set my goal").click()
            pg.get_by_role("button", name="300", exact=True).click()
            pg.locator("#goalSaveBtn").click()
            pg.locator("#goalSaveBtn").click()
            pg.wait_for_timeout(1500)
            pg.locator(".gr-toggle").first.click()
            pg.wait_for_timeout(600)
        total += compare(pages, "goal_and_grade")
        print("errors old:", errs["old"], "new:", errs["new"])
        print("TOTAL differing pixels:", total)
        br.close()


if __name__ == "__main__":
    main()

"""courses_steps.py (PHONE=1 for the phone layout): the same clicks on the old (5000) and new (3000) courses page,
photographing the screen after each one: search, grade filter, start a course, the lesson viewer, answering and
submitting a module test, next module, My learning, Quizzes (a course quiz), Activities.
Math.random is the same on both sides (fixed seed), so mixed-up quiz answers come out in the same order.
Afterwards the saved progress and the EP the server gave are compared too. Pictures go to /tmp/cmp/courses."""
import json
import os
import sys
import time

import numpy as np
import requests
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402
from signed_in import FREEZE, NEW, OLD, sign_up  # noqa: E402

os.makedirs("/tmp/cmp/courses", exist_ok=True)
# reward pop-ups come ~1.5 s after a save answers, so their moment depends on server speed: their texts are
# recorded and compared at the end instead of photographed
TOASTS = """new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
  if (n.nodeType === 1 && n.classList.contains('es-rw')) (window.__toasts = window.__toasts || []).push(n.querySelector('.rw-t, div div') ? n.textContent.replace(/\\s+/g, ' ').replace('×', '').trim() : '');
}))).observe(document, { childList: true, subtree: true });"""
NO_TOASTS = ".es-rw{visibility:hidden!important}"
SEED = """(() => { let a = 12345; Math.random = function () { a |= 0; a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();"""


def answer_all(pg, pick):
    """Ticks one answer in every question of the open module test (pick: index of the option, as shown)."""
    pg.evaluate("""pick => document.querySelectorAll('#mcOptions > div').forEach(q => {
        const labels = q.querySelectorAll('label'); const l = labels[Math.min(pick, labels.length - 1)];
        if (l) l.querySelector('input').click(); })""", pick)


def right_answers(pg):
    """Ticks the right answer everywhere (reads the course data the page has)."""
    pg.evaluate("""() => { const c = courses.find(x => x.id === fsCourseId); const m = c.modules[fsCurrentModuleIndex];
        m.mcQuestions.forEach((q, i) => { const el = document.querySelector(`input[name="mc_q_${i}"][value="${q.correct}"]`); if (el) el.click(); }); }""")


def finish_quiz(pg):
    """Answers every question of the course quiz with the first option shown, using the quiz's own buttons."""
    for _ in range(80):
        if not pg.is_visible("#quizModal.active"):
            return
        radio = pg.query_selector('#quizModal input[name="quiz_question"]:not([disabled])')
        if radio:
            radio.scroll_into_view_if_needed()
            radio.check(force=True)
        btn = pg.query_selector("#quizModal button[onclick='submitQuizAnswer()'], #quizModal button[onclick='nextQuizQuestion()']")
        if not btn:
            return   # the result screen
        btn.evaluate("b => b.click()")   # on a phone the notes button can sit over it; same click on both sides
        pg.wait_for_timeout(120)


STEPS = [
    ("open", None),
    ("search kiswahili", lambda pg: (pg.click("#searchCourses"), pg.keyboard.type("kiswahili"))),
    ("all grades", lambda pg: (pg.fill("#searchCourses", ""), pg.dispatch_event("#searchCourses", "input"),
                               pg.select_option("#filterLevel", ""))),
    ("start learning math", lambda pg: pg.click(".course-card[data-id=math] .btn-primary")),
    ("submit with none ticked", lambda pg: pg.click("#fsModalBody .btn-primary:has-text('Submit')")),
    ("half answered", lambda pg: answer_all(pg, 0)),
    ("submitted", lambda pg: pg.click("#fsModalBody .btn-primary:has-text('Submit')")),
    ("retake", lambda pg: pg.click(".mt-retake") if pg.is_visible(".mt-retake") else None),
    ("retake all right", lambda pg: (right_answers(pg), pg.click("#fsModalBody .btn-primary:has-text('Submit')"))),
    ("next module", lambda pg: pg.click("#fsModalBody button:has-text('Next Module')")),
    ("locked module", lambda pg: pg.click(".fs-module-item.locked >> nth=0")),
    ("module 1 again", lambda pg: pg.click(".fs-module-item >> nth=0")),
    ("closed", lambda pg: pg.click("#fsModalBody button:has-text('Close')")),
    ("my learning", lambda pg: pg.click(".tab-btn[data-tab=mylearning]")),
    ("quizzes", lambda pg: pg.click(".tab-btn[data-tab=quizzes]")),
    ("math quiz", lambda pg: pg.click("button[onclick=\"startQuiz('math')\"]")),
    ("math quiz done", finish_quiz),
    ("activities", lambda pg: (pg.is_visible("#quizModal.active") and pg.click("#quizModal button:has-text('Close')"),
                               pg.click(".tab-btn[data-tab=activities]"))),
    ("first activity", lambda pg: pg.click(".act-start >> nth=0")),
]
PHONE = os.environ.get("PHONE") == "1"


def main():
    stamp = int(time.time())
    sides = {side: (base, sign_up(base, f"co{stamp}{'p' if PHONE else ''}@example.com")) for side, base in (("old", OLD), ("new", NEW))}
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        pages, errs = {}, {}
        for side, (base, jar) in sides.items():
            vp = {"width": 390, "height": 844} if PHONE else {"width": 1440, "height": 900}
            ctx = br.new_context(viewport=vp, device_scale_factor=1, timezone_id="Africa/Nairobi", is_mobile=PHONE, has_touch=PHONE)
            install(ctx)
            ctx.add_init_script(SEED)
            ctx.add_init_script(TOASTS)
            ctx.add_cookies(jar)
            pg = ctx.new_page()
            errs[side] = []
            pg.on("pageerror", lambda e, s=side: errs[s].append(str(e)))
            pg.goto(base + "/courses", wait_until="networkidle")
            pages[side] = pg
        total = 0
        for i, (name, act) in enumerate(STEPS):
            shots = {}
            if act:   # the same click on both sides first, then both photos, so timed notes are the same age
                for pg in pages.values():
                    act(pg)
            for pg in pages.values():
                pg.wait_for_timeout(600)
            for pg in pages.values():
                pg.add_style_tag(content=FREEZE + NO_TOASTS)
            for side, pg in pages.items():
                out = f"/tmp/cmp/courses/{'p' if PHONE else 'd'}{i:02d}_{name.replace(' ', '_')}_{side}.png"
                pg.screenshot(path=out)
                shots[side] = np.asarray(Image.open(out).convert("RGB")).astype(int)
            if shots["old"].shape != shots["new"].shape:
                print(f"{i:02d} {name:24} SIZE old {shots['old'].shape} new {shots['new'].shape}")
                total += 1
                continue
            d = np.abs(shots["old"] - shots["new"]).max(axis=2)
            Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"/tmp/cmp/courses/{'p' if PHONE else 'd'}{i:02d}_diff.png")
            total += int((d > 0).sum())
            print(f"{i:02d} {name:24} differing pixels {(d > 0).sum():6d} (max {d.max()})")
        # what was saved: progress (the page's own storage) and the EP the server counted
        saved = {}
        for side, pg in pages.items():
            pg.wait_for_timeout(2500)   # the page sends EP 0.6 s after a save
            data = pg.evaluate("() => { const o = {}; for (const k of Object.keys(localStorage))"
                               " if (/^(myCoursesData|moduleStreakData|quizHistory|recentActivity)_/.test(k)) o[k.split('_')[0]] = localStorage[k]; return o; }")
            for k in ("recentActivity", "quizHistory"):
                if k in data:   # times differ by a few seconds between the two sides
                    data[k] = json.dumps([{x: v for x, v in e.items() if x not in ("timestamp", "date", "at")} for e in json.loads(data[k])])
            cookies = {c["name"]: c["value"] for c in pg.context.cookies()}
            base = OLD if side == "old" else NEW
            ep = requests.get(base + "/api/ep/summary", cookies=cookies).json()
            saved[side] = (data, {k: ep.get(k) for k in ("total", "week", "month", "today") if isinstance(ep, dict)})
        toasts = {side: pg.evaluate("window.__toasts || []") for side, pg in pages.items()}
        print("reward pop-ups the same:", toasts["old"] == toasts["new"], toasts["old"])
        if toasts["old"] != toasts["new"]:
            print("   new:", toasts["new"])
        print("saved progress the same:", saved["old"][0] == saved["new"][0])
        if saved["old"][0] != saved["new"][0]:
            for k in set(saved["old"][0]) | set(saved["new"][0]):
                if saved["old"][0].get(k) != saved["new"][0].get(k):
                    print("  ", k, "\n   old", str(saved["old"][0].get(k))[:400], "\n   new", str(saved["new"][0].get(k))[:400])
        print("EP old", saved["old"][1], " new", saved["new"][1])
        print("errors old:", errs["old"], "\nerrors new:", errs["new"])
        print("TOTAL differing pixels:", total)
        br.close()


main()

"""dash_steps.py (PHONE=1 for the phone layout): the same clicks on the old (5000) and new (3000) learner dashboard, photographing the
screen after each one: notifications, account menu, adding a second account, switching to it, notes.
Prints how many pixels differ after every step and any JavaScript errors. Pictures go to /tmp/cmp/steps."""
import os
import sys
import time

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402
from signed_in import FREEZE, NEW, OLD, sign_up  # noqa: E402

os.makedirs("/tmp/cmp/steps", exist_ok=True)
STEPS = [
    ("open", None),
    ("notifications", lambda pg: pg.click("#notificationBtn")),
    ("account menu", lambda pg: (pg.mouse.click(700, 600), pg.click("#userProfileTrigger"))),
    ("switch list", lambda pg: pg.click("#switchAccountToggle")),
    ("add account form", lambda pg: pg.click("#addAccountBtn")),
    ("wrong password", lambda pg: (pg.click("#accEmail"), pg.keyboard.type(pg.second), pg.click("#accPassword"),
                                                 pg.keyboard.type("nope"), pg.click("#accSubmit"))),
    ("account added", lambda pg: (pg.fill("#accPassword", ""), pg.click("#accPassword"), pg.keyboard.type("Str0ng!Pass1"),
                                               pg.click("#accSubmit"))),
    ("switch list again", lambda pg: (pg.click("#userProfileTrigger"),
                                      pg.is_visible("#accountList.open") or pg.click("#switchAccountToggle"))),
    ("switched", lambda pg: (pg.click("#accountList .account-row[data-current=false]"), pg.wait_for_url("**/dashboard"),
                             pg.wait_for_load_state("networkidle"))),
    ("notes open", lambda pg: pg.click("#ntFab")),
    ("note typed", lambda pg: (pg.click("#ntEdit"), pg.keyboard.type("Revise fractions before Friday"), pg.wait_for_timeout(2500))),
    ("all notes after reload", lambda pg: (pg.reload(wait_until="networkidle"), pg.wait_for_timeout(800),
                                           pg.is_visible("#ntPanel") or pg.click("#ntFab"), pg.click("#ntAllN"))),
    ("search people", lambda pg: (pg.click("#ntClose"), pg.click("#globalSearchInput"), pg.keyboard.type("Ami"))),
]

PHONE_STEPS = [
    ("phone open", None),
    ("phone menu", lambda pg: pg.click("#hamburger")),
    ("phone menu closed", lambda pg: pg.click("#mobileSidebarClose")),
    ("phone notifications", lambda pg: pg.click("#notificationBtn")),
    ("phone notes", lambda pg: (pg.mouse.click(200, 700), pg.click("#ntFab"))),
]
PHONE = os.environ.get("PHONE") == "1"
if PHONE:
    STEPS = PHONE_STEPS


def main():
    stamp = int(time.time())
    sides = {}
    for side, base in (("old", OLD), ("new", NEW)):
        second = f"brian{stamp}@example.com"
        sign_up(base, second, first="Brian", last="Kim")
        sides[side] = (base, sign_up(base, f"amina{stamp}@example.com"), second)
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        pages, errs = {}, {}
        for side, (base, jar, second) in sides.items():
            vp = {"width": 390, "height": 844} if PHONE else {"width": 1440, "height": 900}
            ctx = br.new_context(viewport=vp, device_scale_factor=1, timezone_id="Africa/Nairobi", is_mobile=PHONE, has_touch=PHONE)
            install(ctx)
            ctx.add_cookies(jar)
            pg = ctx.new_page()
            pg.second = second
            errs[side] = []
            pg.on("pageerror", lambda e, s=side: errs[s].append(str(e)))
            pg.goto(base + "/dashboard", wait_until="networkidle")
            pages[side] = pg
        for i, (name, act) in enumerate(STEPS):
            shots = {}
            for side, pg in pages.items():
                if act:
                    act(pg)
                pg.wait_for_timeout(1500)
                pg.add_style_tag(content=FREEZE)
                pg.wait_for_timeout(200)
                out = f"/tmp/cmp/steps/{i:02d}_{name.replace(' ', '_')}_{side}.png"
                pg.screenshot(path=out)
                shots[side] = np.asarray(Image.open(out).convert("RGB")).astype(int)
            d = np.abs(shots["old"] - shots["new"]).max(axis=2)
            Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"/tmp/cmp/steps/{i:02d}_diff.png")
            print(f"{i:02d} {name:18} differing pixels {(d > 0).sum():6d} (max {d.max()})  "
                  f"old url {pages['old'].url.split('/', 3)[-1]}  new url {pages['new'].url.split('/', 3)[-1]}")
        print("errors old:", errs["old"], "\nerrors new:", errs["new"])
        br.close()


main()

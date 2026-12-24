"""learner_pages.py (PHONE=1 for the phone layout): the learner pages moved last (leaderboard, achievements, points,
schedule, career, resources, live classes, strategies, help & support, teachers, plans) on the old (5000) and new
(3000) site, for a new learner on each. Photographs each page after it settles and prints the differing pixels and
any page errors. PAGES=leaderboard,points limits the list."""
import os
import sys
import time

import numpy as np
import requests
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402
from signed_in import FREEZE, NEW, OLD  # noqa: E402

OUT = "/tmp/cmp/lp"
os.makedirs(OUT, exist_ok=True)
PHONE = os.environ.get("PHONE") == "1"
ALL = ["leaderboard", "achievements", "points", "schedule", "careerD", "resourses", "live", "strategies", "support", "teachers", "plans"]
PAGES = [p for p in os.environ.get("PAGES", ",".join(ALL)).split(",") if p]
# parts that change from second to second or from run to run (clocks, countdowns, "x min ago", random picks)
HIDE = ("#esRewards,.wk-rank,.lv-cd,#tmTime,.sh-reel,#spReel,[data-cd],.lb-reset,.lb-countdown,#lbCountdown,#resetIn,"
        ".rs-skel,.sc-skel,.lv-skel,time")


def account(base, email):
    s = requests.Session()
    s.post(base + "/register", data={"firstname": "Amina", "lastname": "Otieno", "email": email, "password": "Str0ng!Pass1",
           "confirm_password": "Str0ng!Pass1", "role": "learner", "country": "KE"})
    s.post(base + "/Login", data={"email": email, "password": "Str0ng!Pass1"})
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": c.path or "/", "httpOnly": True,
             "secure": False, "sameSite": "Lax"} for c in s.cookies]


def main():
    email = f"lp{int(time.time())}{'p' if PHONE else ''}@example.com"
    total = 0
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctxs = {}
        for side, base in (("old", OLD), ("new", NEW)):
            vp = {"width": 390, "height": 844} if PHONE else {"width": 1440, "height": 900}
            ctx = br.new_context(viewport=vp, device_scale_factor=1, timezone_id="Africa/Nairobi", locale="en-US", is_mobile=PHONE, has_touch=PHONE)
            install(ctx)
            ctx.add_cookies(account(base, email))
            ctxs[side] = (ctx, base)
        for page in PAGES:
            shots, errs = {}, {}
            for side, (ctx, base) in ctxs.items():
                pg = ctx.new_page()
                errs[side] = []
                pg.on("pageerror", lambda e, s=side: errs[s].append(str(e)[:160]))
                r = pg.goto(base + "/" + page, wait_until="networkidle")
                pg.wait_for_timeout(2500)
                pg.add_style_tag(content=FREEZE + f" {HIDE}{{visibility:hidden!important}}")
                pg.wait_for_timeout(500)
                out = f"{OUT}/{'p' if PHONE else 'd'}_{page}_{side}.png"
                pg.screenshot(path=out, full_page=True)
                shots[side] = (np.asarray(Image.open(out).convert("RGB")).astype(int), r.status if r else None, pg.url)
                pg.close()
            (a, sa, ua), (b, sb, ub) = shots["old"], shots["new"]
            if a.shape != b.shape:
                print(f"{page:13} SIZE old {a.shape[:2]} new {b.shape[:2]}  status {sa}/{sb}  {ua.split('/')[-1]} | {ub.split('/')[-1]}")
                total += 10**6
            else:
                d = np.abs(a - b).max(axis=2)
                Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"{OUT}/{'p' if PHONE else 'd'}_{page}_diff.png")
                print(f"{page:13} differing pixels {(d > 0).sum():7d}  status {sa}/{sb}")
                total += int((d > 0).sum())
            if errs["old"] or errs["new"]:
                print("   errors old:", errs["old"][:3], "new:", errs["new"][:3])
        print("TOTAL differing pixels:", total)
        br.close()


if __name__ == "__main__":
    main()

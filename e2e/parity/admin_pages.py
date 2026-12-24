"""admin_pages.py (PHONE=1 for the phone layout): the admin area on the old (5000) and new (3000) site, for a new admin
on each (signed up, then made admin in each site's database, then signed in). Photographs each page after it settles
and prints the differing pixels and any page errors. PAGES=admin-users,... limits the list."""
import os
import sys
import time

import numpy as np
import sqlite3
import subprocess

import requests
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402
from signed_in import FREEZE, NEW, OLD  # noqa: E402

OUT = "/tmp/cmp/ap"
os.makedirs(OUT, exist_ok=True)
PHONE = os.environ.get("PHONE") == "1"
ALL = ["admin-dashboard", "admin-users", "admin-payments", "admin_resources", "admin-live", "admin-planner", "admin-reviews",
       "admin_messages", "admin_support", "admin-announcements", "admin-activity", "admin-settings"]
OLD_DB = os.environ.get("OLD_DB", "/tmp/oldapp/users.db")
NEW_DB = os.environ.get("NEW_DB", "postgresql://eschool:eschool@localhost:5432/eschool")
PAGES = [p for p in os.environ.get("PAGES", ",".join(ALL)).split(",") if p]
HIDE = "time,.td-clock,#tdClock,.pd-clock,#clock,.live-dot,.ad-clock,#adClock"


def make_admin(base, email):
    if base == OLD:
        with sqlite3.connect(OLD_DB) as c:
            c.execute("UPDATE users SET role = 'admin' WHERE email = ?", (email,))
    else:
        subprocess.run(["psql", NEW_DB, "-qc", f"UPDATE users SET role = 'admin' WHERE email = '{email}'"], check=True)


def session(base, email, first):
    s = requests.Session()
    s.post(base + "/register", data={"firstname": first, "lastname": "Otieno", "email": email, "password": "Str0ng!Pass1",
           "confirm_password": "Str0ng!Pass1", "role": "student", "grade": "Grade 6", "country": "KE"})
    s.cookies.clear()
    make_admin(base, email)
    s.post(base + "/Login", data={"email": email, "password": "Str0ng!Pass1"})
    return s


def teacher(base, stamp):
    t = session(base, f"ap{stamp}@example.com", "Wanjiku")
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": c.path or "/", "httpOnly": True,
             "secure": False, "sameSite": "Lax"} for c in t.cookies]


def main():
    stamp = f"{int(time.time())}{'p' if PHONE else ''}"
    total = 0
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctxs = {}
        for side, base in (("old", OLD), ("new", NEW)):
            vp = {"width": 390, "height": 844} if PHONE else {"width": 1440, "height": 900}
            ctx = br.new_context(viewport=vp, device_scale_factor=1, timezone_id="Africa/Nairobi", locale="en-US", is_mobile=PHONE, has_touch=PHONE)
            install(ctx)
            ctx.add_cookies(teacher(base, stamp))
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
                print(f"{page:17} SIZE old {a.shape[:2]} new {b.shape[:2]}  status {sa}/{sb}  {ua.split('/')[-1]} | {ub.split('/')[-1]}")
                total += 10**6
            else:
                d = np.abs(a - b).max(axis=2)
                Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"{OUT}/{'p' if PHONE else 'd'}_{page}_diff.png")
                print(f"{page:17} differing pixels {(d > 0).sum():7d}  status {sa}/{sb}")
                total += int((d > 0).sum())
            if errs["old"] or errs["new"]:
                print("   errors old:", errs["old"][:3], "new:", errs["new"][:3])
        print("TOTAL differing pixels:", total)
        br.close()


if __name__ == "__main__":
    main()

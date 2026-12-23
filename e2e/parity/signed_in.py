"""signed_in.py PATH [NAME]: the same new learner signs up on the old (5000) and new (3000) site, and the
page at PATH is photographed on both (desktop and phone, motion paused, outside fonts served locally).
Prints how many pixels differ and any JavaScript errors; pictures go to /tmp/cmp."""
import os
import sys
import time

import numpy as np
import requests
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402

FREEZE = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}"


def settle(pg):
    """Scrolls through the page once (so scroll effects run), then back to the top."""
    h = pg.evaluate("document.documentElement.scrollHeight")
    y = 0
    while y < h:
        pg.evaluate(f"window.scrollTo(0,{y})")
        pg.wait_for_timeout(60)
        y += 500
        h = pg.evaluate("document.documentElement.scrollHeight")
    pg.wait_for_timeout(900)
    pg.evaluate("window.scrollTo(0,0)")
    pg.wait_for_timeout(400)


OLD, NEW = os.environ.get("OLD_URL", "http://localhost:5000"), os.environ.get("NEW_URL", "http://localhost:3000")


def sign_up(base: str, email: str, first: str = "Amina", last: str = "Otieno") -> list[dict]:
    s = requests.Session()
    s.post(base + "/register", data={"firstname": first, "lastname": last, "email": email, "password": "Str0ng!Pass1",
           "confirm_password": "Str0ng!Pass1", "role": "learner", "country": "KE"})
    s.post(base + "/Login", data={"email": email, "password": "Str0ng!Pass1"})
    return [{"name": c.name, "value": c.value, "domain": "localhost", "path": c.path or "/", "httpOnly": True,
             "secure": False, "sameSite": "Lax"} for c in s.cookies]


def main():
    PATH = sys.argv[1]
    NAME = sys.argv[2] if len(sys.argv) > 2 else PATH.strip("/").replace("/", "_")
    stamp = int(time.time())
    jars = {side: sign_up(base, f"cmp{stamp}{side}@example.com") for side, base in (("old", OLD), ("new", NEW))}
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        for vpname, vp in (("desk", {"width": 1440, "height": 900}), ("phone", {"width": 390, "height": 844})):
            shots, errs = {}, {}
            for side, base in (("old", OLD), ("new", NEW)):
                ctx = br.new_context(viewport=vp, device_scale_factor=1, is_mobile=vpname == "phone", has_touch=vpname == "phone",
                                     timezone_id="Africa/Nairobi", locale="en-US")
                install(ctx)
                ctx.add_cookies(jars[side])
                pg = ctx.new_page()
                errs[side] = []
                pg.on("pageerror", lambda e, s=side: errs[s].append(str(e)))
                pg.on("response", lambda r, s=side: r.status >= 400 and errs[s].append(f"{r.status} {r.url}"))
                pg.goto(base + PATH, wait_until="networkidle")
                pg.wait_for_timeout(1500)
                settle(pg)
                pg.add_style_tag(content=FREEZE)
                pg.wait_for_timeout(300)
                out = f"/tmp/cmp/{NAME}_{vpname}_{side}.png"
                pg.screenshot(path=out, full_page=True)
                shots[side] = np.asarray(Image.open(out).convert("RGB")).astype(int)
                ctx.close()
            a, b = shots["old"], shots["new"]
            h, w = max(a.shape[0], b.shape[0]), max(a.shape[1], b.shape[1])
            A = np.full((h, w, 3), 255); A[:a.shape[0], :a.shape[1]] = a
            B = np.full((h, w, 3), 255); B[:b.shape[0], :b.shape[1]] = b
            d = np.abs(A - B).max(axis=2)
            Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"/tmp/cmp/{NAME}_{vpname}_diff.png")
            print(f"{NAME} {vpname}: old {a.shape[1]}x{a.shape[0]} new {b.shape[1]}x{b.shape[0]} "
                  f"differing pixels {(d > 0).sum()} (max {d.max()})  errors old={errs['old']} new={errs['new']}")
        br.close()


if __name__ == "__main__":
    main()

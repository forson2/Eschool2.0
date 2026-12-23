"""settings_steps.py (PHONE=1 for the phone layout): the settings page on the old (5000) and new (3000) site,
the same new learner on both, photographed in each section: Profile, Account (security, devices), Notifications,
Privacy, Appearance, Privacy policy, Terms. Prints the differing pixels per section."""
import os
import sys
import time

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402
from signed_in import FREEZE, NEW, OLD, sign_up  # noqa: E402

os.makedirs("/tmp/cmp/set", exist_ok=True)
PHONE = os.environ.get("PHONE") == "1"
SECTIONS = ["profile", "account", "notifications", "privacy", "appearance", "privacy-policy", "terms"]


def main():
    stamp = int(time.time())
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        pages, errs = {}, {}
        for side, base in (("old", OLD), ("new", NEW)):
            jar = sign_up(base, f"st{stamp}{'p' if PHONE else ''}@example.com")
            vp = {"width": 390, "height": 844} if PHONE else {"width": 1440, "height": 900}
            ctx = br.new_context(viewport=vp, device_scale_factor=1, timezone_id="Africa/Nairobi", is_mobile=PHONE, has_touch=PHONE)
            install(ctx)
            ctx.add_cookies(jar)
            pg = ctx.new_page()
            errs[side] = []
            pg.on("pageerror", lambda e, s=side: errs[s].append(str(e)))
            pg.goto(base + "/settings", wait_until="networkidle")
            pages[side] = pg
        total = 0
        for i, sec in enumerate(SECTIONS):
            for pg in pages.values():
                el = pg.locator(f'[data-section="{sec}"]').first
                if PHONE and not el.is_visible():
                    pg.evaluate('s => document.querySelector(`[data-section="${s}"]`).click()', sec)
                else:
                    el.click()
            for pg in pages.values():
                pg.wait_for_timeout(1200)
                pg.add_style_tag(content=FREEZE)
            shots = {}
            for side, pg in pages.items():
                out = f"/tmp/cmp/set/{'p' if PHONE else 'd'}{i:02d}_{sec}_{side}.png"
                pg.screenshot(path=out, full_page=True)
                shots[side] = np.asarray(Image.open(out).convert("RGB")).astype(int)
            if shots["old"].shape != shots["new"].shape:
                print(f"{i:02d} {sec:15} SIZE old {shots['old'].shape} new {shots['new'].shape}")
                total += 1
                continue
            d = np.abs(shots["old"] - shots["new"]).max(axis=2)
            Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"/tmp/cmp/set/{'p' if PHONE else 'd'}{i:02d}_diff.png")
            total += int((d > 0).sum())
            print(f"{i:02d} {sec:15} differing pixels {(d > 0).sum():7d} (max {d.max()})")
        print("errors old:", errs["old"], "\nerrors new:", errs["new"])
        print("TOTAL differing pixels:", total)
        br.close()


main()

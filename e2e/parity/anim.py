import sys; sys.path.insert(0, __import__("os").path.dirname(__file__))
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from offline_assets import install
JS = """() => document.getAnimations().map(a => {
  const t = a.effect.getTiming(); const el = a.effect.target;
  const who = el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).join('.') : '') : '?';
  return [a.animationName || a.transitionProperty || 'anim', who, a.effect.pseudoElement || '', t.duration, t.delay, t.iterations, t.easing, t.direction, t.fill].join(' ');
}).sort()"""
HOVERS = {"/": [".nbtn-primary", ".nav-links a[href='/aboutus']", ".hero-actions .btn-primary", ".feature-card", ".category-card", ".role-tab:not([aria-selected=true])"],
          "/Login": ["#submitBtn", ".social-btn", ".btn-secondary", ".forgot", ".toggle-visibility"],
          "/register": [".role-option", ".btn-submit", ".existing a.login-btn", ".benefit"]}
with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    for path in ("/", "/Login", "/register"):
        res = {}
        for side, base in (("old", "http://localhost:5000"), ("new", "http://localhost:3000")):
            c = br.new_context(viewport={"width": 1440, "height": 900}); install(c); pg = c.new_page()
            pg.goto(base + path, wait_until="networkidle"); pg.wait_for_timeout(1500)
            res[side] = pg.evaluate(JS)
            for i, sel in enumerate(HOVERS[path]):
                el = pg.locator(sel).first; el.scroll_into_view_if_needed(); el.hover(); pg.wait_for_timeout(1200)
                bb = el.bounding_box(); pad = 30
                clip = {"x": max(0, bb["x"] - pad), "y": max(0, bb["y"] - pad), "width": bb["width"] + 2 * pad, "height": bb["height"] + 2 * pad}
                pg.add_style_tag(content="*,*::before,*::after{animation-play-state:paused!important}")
                pg.screenshot(path=f"/tmp/hv/{path.strip('/') or 'home'}_{i}_{side}.png", clip=clip)
                pg.evaluate("document.querySelectorAll('style').forEach(s => { if (s.textContent.includes('animation-play-state:paused')) s.remove(); })")
                pg.mouse.move(0, 0); pg.wait_for_timeout(400)
            c.close()
        same = res["old"] == res["new"]
        print(f"{path:10} animations old={len(res['old'])} new={len(res['new'])} identical list: {same}")
        if not same:
            print("  only old:", sorted(set(res["old"]) - set(res["new"]))[:6]); print("  only new:", sorted(set(res["new"]) - set(res["old"]))[:6])
        for i, sel in enumerate(HOVERS[path]):
            n = f"{path.strip('/') or 'home'}_{i}"
            a = np.asarray(Image.open(f"/tmp/hv/{n}_old.png").convert("RGB")).astype(int); b = np.asarray(Image.open(f"/tmp/hv/{n}_new.png").convert("RGB")).astype(int)
            d = np.abs(a - b).max(axis=2) if a.shape == b.shape else None
            print(f"   hover {sel:42} " + (f"pixels not identical {(d > 0).sum()} (max {d.max()})" if d is not None else f"SIZE {a.shape} {b.shape}"))
    br.close()

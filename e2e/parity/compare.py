"""compare.py path[:name] ... -> screenshots of old (5000) and new (3000) with motion paused, plus a diff score."""
import sys; sys.path.insert(0, __import__("os").path.dirname(__file__))
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from offline_assets import install
OLD, NEW = __import__("os").environ.get("OLD_URL", "http://localhost:5000"), __import__("os").environ.get("NEW_URL", "http://localhost:3000")
FREEZE = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}"
def settle(pg):
    h = pg.evaluate("document.documentElement.scrollHeight"); y = 0
    while y < h:
        pg.evaluate(f"window.scrollTo(0,{y})"); pg.wait_for_timeout(60); y += 500
        h = pg.evaluate("document.documentElement.scrollHeight")
    pg.wait_for_timeout(900); pg.evaluate("window.scrollTo(0,0)"); pg.wait_for_timeout(400)
def shoot(ctx, url, out):
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url, wait_until="networkidle"); pg.wait_for_timeout(300)
    settle(pg)
    pg.add_style_tag(content=FREEZE); pg.wait_for_timeout(200)
    pg.screenshot(path=out, full_page=True); pg.close()
    return errs
results = []
with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    for vpname, vp in (("desk", {"width": 1440, "height": 900}), ("phone", {"width": 390, "height": 844})):
        for item in sys.argv[1:]:
            path, _, name = item.partition(":"); name = name or (path.strip("/") or "home")
            res = []
            for side, base in (("old", OLD), ("new", NEW)):
                ctx = br.new_context(viewport=vp, device_scale_factor=1, is_mobile=vpname=="phone", has_touch=vpname=="phone", reduced_motion="no-preference")
                install(ctx)
                errs = shoot(ctx, base + path, f"/tmp/cmp/{name}_{vpname}_{side}.png"); ctx.close()
                res.append(errs)
            a = Image.open(f"/tmp/cmp/{name}_{vpname}_old.png").convert("RGB"); b = Image.open(f"/tmp/cmp/{name}_{vpname}_new.png").convert("RGB")
            w, h = max(a.width, b.width), max(a.height, b.height)
            A = Image.new("RGB", (w, h), "white"); A.paste(a); B = Image.new("RGB", (w, h), "white"); B.paste(b)
            diff = ImageChops.difference(A, B).convert("L").point(lambda v: 255 if v > 24 else 0)
            pct = 100 * sum(diff.histogram()[255:]) / (w * h)
            diff.save(f"/tmp/cmp/{name}_{vpname}_diff.png")
            results.append(f"{name:10} {vpname:5} old {a.size} new {b.size}  differing pixels {pct:.2f}%  errors old={res[0][:1]} new={res[1][:1]}")
    br.close()
print("\n".join(results))

"""Same actions on the old (5000) and new (3000) site, screenshot after each, compare pixels."""
import sys; sys.path.insert(0, __import__("os").path.dirname(__file__))
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from offline_assets import install
FREEZE = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}"
SITES = {"old": __import__("os").environ.get("OLD_URL", "http://localhost:5000"), "new": __import__("os").environ.get("NEW_URL", "http://localhost:3000")}

def shot(pg, name, side, full=False):
    pg.add_style_tag(content=FREEZE); pg.wait_for_timeout(250)
    pg.screenshot(path=f"/tmp/st/{name}_{side}.png", full_page=full)

def run(side, br):
    B = SITES[side]; log = []
    def ctx(vp, phone=False):
        c = br.new_context(viewport=vp, is_mobile=phone, has_touch=phone); install(c); return c
    # 1 phone menu open
    c = ctx({"width": 390, "height": 844}, True); pg = c.new_page(); pg.goto(B + "/", wait_until="networkidle")
    pg.click("#menuBtn"); pg.wait_for_timeout(400); shot(pg, "01_phone_menu", side)
    log.append(("menu expanded", pg.get_attribute("#menuBtn", "aria-expanded"), pg.get_attribute("#menuBtn", "aria-label")))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300); log.append(("menu after Esc", pg.get_attribute("#menuBtn", "aria-expanded")))
    c.close()
    # 2 how it works tabs (desk)
    c = ctx({"width": 1440, "height": 900}); pg = c.new_page(); pg.goto(B + "/#how-it-works", wait_until="networkidle")
    pg.click("#tab-parent"); pg.wait_for_timeout(300); pg.locator("#how-it-works").scroll_into_view_if_needed()
    shot(pg, "02_tab_parent", side)
    pg.keyboard.press("ArrowRight"); log.append(("arrow key tab", pg.evaluate("document.activeElement.id"), pg.get_attribute("#tab-teacher", "aria-selected")))
    c.close()
    # 3 login: wrong password keeps email, shows error; eye toggle; remember -> google link
    c = ctx({"width": 1440, "height": 900}); pg = c.new_page(); pg.goto(B + "/Login", wait_until="networkidle")
    pg.fill("#email", "nobody@example.com"); pg.fill("#password", "Wrong!123"); pg.click("#togglePw"); pg.click("label.checkbox")
    log.append(("eye", pg.get_attribute("#password", "type"), pg.get_attribute("#togglePw", "aria-label"), "google href", pg.get_attribute("#googleBtn", "href")))
    pg.wait_for_timeout(900)  # the page scrolls smoothly to the box that was clicked; let it finish
    shot(pg, "03_login_filled", side)
    pg.click("#submitBtn"); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(400)
    log.append(("after wrong pw url", pg.url.replace(B, ""), "email kept", pg.input_value("#email")))
    shot(pg, "04_login_error", side)
    # lowercase /login and google button
    pg.goto(B + "/login?x=1"); log.append(("/login ->", pg.url.replace(B, "")))
    pg.goto(B + "/login/google", wait_until="networkidle"); pg.wait_for_timeout(300); shot(pg, "05_google_msg", side)
    c.close()
    # 4 register checks
    c = ctx({"width": 1440, "height": 900}); pg = c.new_page(); pg.goto(B + "/register", wait_until="networkidle")
    pg.click("#submitBtn"); pg.wait_for_timeout(700)
    log.append(("no role -> url", pg.url.replace(B, ""), "role error shown", pg.is_visible(".role-error")))
    pg.fill("#password", "abc1"); pg.fill("#confirm_password", "abc2"); pg.select_option("#country", "TZ")
    pg.evaluate("window.scrollTo(0,0)"); shot(pg, "06_register_checks", side, full=True)
    log.append(("strength", pg.inner_text("#strengthText"), pg.inner_text("#matchMsg")))
    c.close()
    # 5 register a learner -> welcome steps
    c = ctx({"width": 1440, "height": 900}); pg = c.new_page(); pg.goto(B + "/register", wait_until="networkidle")
    pg.click("label.role-option:has(input[value=learner])")
    pg.fill("#firstname", "Amina"); pg.fill("#lastname", "Otieno"); pg.fill("#email", "amina@example.com"); pg.select_option("#country", "KE")
    pg.fill("#password", "Str0ng!Pass"); pg.fill("#confirm_password", "Str0ng!Pass"); pg.click("label[for=terms]", position={"x": 5, "y": 5})
    pg.evaluate("window.scrollTo(0,0)"); pg.wait_for_timeout(200); shot(pg, "07_register_filled", side, full=True)
    pg.click("#submitBtn"); pg.wait_for_url("**/welcome"); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(500)
    shot(pg, "08_welcome_1", side)
    pg.click("[data-grade='Grade 10']"); pg.click("#wlNext"); pg.wait_for_selector("#step2:not([hidden])"); pg.wait_for_timeout(300)
    shot(pg, "09_welcome_2", side)
    pg.click("[data-career='nurse']"); pg.click("#wlNext"); pg.wait_for_selector("#step3:not([hidden])"); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(600)
    shot(pg, "10_welcome_3", side)
    # signed in: home, /Login and /register send you to your dashboard
    for path in ("/", "/Login", "/register"):
        pg.goto(B + path); log.append((path + " when signed in ->", pg.url.replace(B, "")))
    c.close()
    # 6 duplicate email
    c = ctx({"width": 1440, "height": 900}); pg = c.new_page(); pg.goto(B + "/register", wait_until="networkidle")
    pg.click("label.role-option:has(input[value=teacher])"); pg.fill("#firstname", "Again"); pg.fill("#lastname", "Same")
    pg.fill("#email", "AMINA@example.com"); pg.select_option("#country", "UG"); pg.fill("#password", "Str0ng!Pass"); pg.fill("#confirm_password", "Str0ng!Pass")
    pg.click("#submitBtn"); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(400)
    dup_url = pg.url.replace(B, "")
    print(side, "duplicate email ->", dup_url, "| country kept:", pg.input_value("#country") if pg.query_selector("#country") else "-")
    if side == "new": shot(pg, "11_register_duplicate", side)
    c.close()
    # 7 sign in as the learner (remember me) and sign out
    c = ctx({"width": 1440, "height": 900}); pg = c.new_page(); pg.goto(B + "/Login", wait_until="networkidle")
    pg.fill("#email", "amina@example.com"); pg.fill("#password", "Str0ng!Pass"); pg.click("#submitBtn"); pg.wait_for_load_state("networkidle")
    log.append(("login ok ->", pg.url.replace(B, "")))
    pg.goto(B + "/logout"); pg.wait_for_load_state("networkidle"); log.append(("logout ->", pg.url.replace(B, "")))
    c.close()
    return log

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    logs = {s: run(s, br) for s in ("old", "new")}
    br.close()
for a, b in zip(logs["old"], logs["new"]):
    print(("SAME " if a == b else "DIFF ") + str(a) + ("" if a == b else "   new: " + str(b)))
import glob, os
for f in sorted(glob.glob("/tmp/st/*_old.png")):
    if "duplicate" in f: continue
    n = os.path.basename(f)[:-8]
    a = np.asarray(Image.open(f).convert("RGB")).astype(int); b = np.asarray(Image.open(f"/tmp/st/{n}_new.png").convert("RGB")).astype(int)
    if a.shape != b.shape: print(f"{n:24} SIZE {a.shape} vs {b.shape}"); continue
    d = np.abs(a - b).max(axis=2); print(f"{n:24} pixels not identical: {(d > 0).sum():>7}  biggest difference {d.max()}")

"""Clicks through the website like a person: sign up, the welcome steps, sign out, a wrong password,
sign in, staying signed in, and the pages each role may open. Needs an EMPTY database,
the API on :8000 and the website on :3000."""
import os
import re

from playwright.sync_api import expect, sync_playwright

B = os.environ.get("WEB_URL", "http://localhost:3000")
API = os.environ.get("API_URL", "http://localhost:8000")
launch = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}


def sign_up(pg, role, first, email, password="Str0ng!Pass", country="KE"):
    pg.goto(B + "/register")
    pg.click(f"button[data-role={role}]")
    pg.fill("#firstname", first); pg.fill("#lastname", "Test"); pg.fill("#email", email)
    pg.select_option("#country", country)
    pg.fill("#password", password); pg.fill("#confirm_password", password)
    pg.check("#terms")
    pg.click("#submitBtn")


with sync_playwright() as p:
    br = p.chromium.launch(**launch)
    ctx = br.new_context(viewport={"width": 1280, "height": 860})
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))

    # the sign-up form checks before sending
    pg.goto(B + "/register"); pg.click("#submitBtn")
    expect(pg.locator("#regErr")).to_have_text("Fill in every box.")
    pg.fill("#password", "abc"); expect(pg.locator("#strengthText")).to_contain_text("Too weak")
    print("sign-up checks ok")

    # weak password: the server answers like the old one, and the country stays chosen
    sign_up(pg, "learner", "Amina", "amina@example.com", password="weakpass1", country="TZ")
    pg.wait_for_url(B + "/register")
    expect(pg.get_by_role("alert").first).to_contain_text("Your password needs an uppercase letter and a special character")
    assert pg.input_value("#country") == "TZ"
    print("server message ok")

    # a learner signs up -> the 3 welcome steps -> dashboard
    sign_up(pg, "learner", "Amina", "amina@example.com")
    pg.wait_for_url(B + "/welcome")
    expect(pg.locator("#wlTitle")).to_have_text("Welcome to Eschool, Amina!")
    pg.click("[data-grade='Grade 10']"); pg.click("#wlNext")
    expect(pg.locator("#step2")).to_be_visible()
    pg.click("[data-career='nurse']"); pg.click("#wlNext")
    expect(pg.locator("#step3")).to_be_visible()
    expect(pg.locator(".wl-badge img")).to_have_attribute("src", re.compile(r"^/badge-dp/1\.svg\?v=starter&d=16$"))
    assert pg.evaluate("document.querySelector('.wl-badge img').naturalWidth") > 0, "badge picture did not load"
    pg.click("text=Go to my dashboard"); pg.wait_for_url(B + "/dashboard")
    cookies = {c["name"]: c for c in ctx.cookies()}
    assert cookies["es_at"]["httpOnly"] and cookies["es_rt"]["httpOnly"], "tokens must be httpOnly"
    print("learner sign-up + welcome ok")

    # signed in: the public home, /Login and /register send you home; another role's page too
    for path in ("/", "/Login", "/register", "/teacher-dashboard"):
        pg.goto(B + path); assert pg.url == B + "/dashboard", (path, pg.url)
    # the access token runs out -> renewed quietly
    ctx.clear_cookies(name="es_at"); pg.goto(B + "/welcome"); expect(pg.locator("#wlTitle")).to_be_visible()
    assert "es_at" in {c["name"] for c in ctx.cookies()}
    print("redirects + renewal ok")

    # sign out, then a wrong password keeps the email and shows the old message
    pg.goto(B + "/logout"); pg.wait_for_url(B + "/Login")
    pg.goto(B + "/dashboard"); pg.wait_for_url(B + "/Login")
    pg.fill("#email", "amina@example.com"); pg.fill("#password", "Wrong!1234"); pg.click("#submitBtn")
    pg.wait_for_url(B + "/Login")
    expect(pg.locator(".errt")).to_have_text("Invalid email or password.")
    assert pg.input_value("#email") == "amina@example.com"
    pg.fill("#password", "Str0ng!Pass"); pg.uncheck("#remember"); pg.click("#submitBtn"); pg.wait_for_url(B + "/dashboard")
    assert ctx.cookies()[0].get("expires", -1) != -1 or any(c["name"] == "es_rt" and c["expires"] > 0 for c in ctx.cookies())
    print("sign out + wrong password + remember me ok")

    # signed out on every device (from the API) -> this browser goes back to /Login without a loop
    import json
    import urllib.request
    req = urllib.request.Request(API + "/api/v1/auth/login", data=json.dumps({"email": "amina@example.com", "password": "Str0ng!Pass"}).encode(), headers={"Content-Type": "application/json"})
    tok = json.load(urllib.request.urlopen(req))["access_token"]
    urllib.request.urlopen(urllib.request.Request(API + "/api/v1/auth/logout-all", method="POST", headers={"Authorization": "Bearer " + tok}))
    pg.goto(B + "/dashboard"); pg.wait_for_url(re.compile(r".*/Login$"))
    print("signed out elsewhere ok")

    # a teacher lands on the teacher dashboard; learners' pages send them back
    ctx.clear_cookies()
    sign_up(pg, "teacher", "Peter", "peter@example.com"); pg.wait_for_url(B + "/teacher-dashboard")
    pg.goto(B + "/welcome"); pg.wait_for_url(B + "/teacher-dashboard")
    print("teacher ok")

    print("page errors:", errors)
    assert not errors
    br.close()

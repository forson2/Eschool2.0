import os
import re
from playwright.sync_api import sync_playwright, expect
B = os.environ.get("APP_URL", "http://localhost:8082")
with sync_playwright() as p:
    br = p.chromium.launch(**({"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}))
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(B + "/"); expect(pg.get_by_text("Welcome back").filter(visible=True)).to_be_visible(timeout=15000)
    pg.screenshot(path="shots/m_signin.png"); print("starts at sign-in ok")

    pg.get_by_text("Create an account").filter(visible=True).click(); expect(pg.get_by_text("Create your account").filter(visible=True)).to_be_visible()
    pg.get_by_label("First name").filter(visible=True).fill("Amina"); pg.get_by_label("Last name").filter(visible=True).fill("Otieno")
    pg.get_by_label("Email").filter(visible=True).fill("amina@example.com")
    pg.get_by_label("Password", exact=True).filter(visible=True).fill("weakpass1"); pg.get_by_label("Confirm password").filter(visible=True).fill("weakpass1")
    pg.get_by_role("button", name="Create account").filter(visible=True).click()
    expect(pg.get_by_text("Your password needs").filter(visible=True)).to_be_visible(); print("weak password message ok")
    pg.get_by_role("button", name=re.compile("Country")).filter(visible=True).click(); pg.get_by_label("Search countries").filter(visible=True).fill("tanz")
    pg.get_by_role("button", name="Tanzania").filter(visible=True).click(); expect(pg.get_by_role("button", name=re.compile("Country: Tanzania")).filter(visible=True)).to_be_visible()
    pg.get_by_label("Password", exact=True).filter(visible=True).fill("Str0ng!Pass"); pg.get_by_label("Confirm password").filter(visible=True).fill("Str0ng!Pass")
    pg.screenshot(path="shots/m_register.png")
    pg.get_by_role("button", name="Create account").filter(visible=True).click()
    expect(pg.get_by_text("Welcome to Eschool, Amina").filter(visible=True)).to_be_visible(); print("register -> welcome ok")
    pg.get_by_role("button", name="Go to my dashboard").filter(visible=True).click()
    expect(pg.get_by_text("Live classes").filter(visible=True)).to_be_visible(); pg.screenshot(path="shots/m_home.png"); print("dashboard ok")

    # reopen the app: still signed in
    pg.reload(); expect(pg.get_by_text("Live classes").filter(visible=True)).to_be_visible(timeout=15000); print("stays signed in ok")
    # access token broken -> renews with refresh token by itself
    pg.evaluate("localStorage.setItem('eschool.access', 'broken')"); pg.reload()
    expect(pg.get_by_text("Live classes").filter(visible=True)).to_be_visible(timeout=15000)
    assert pg.evaluate("localStorage.getItem('eschool.access')") != "broken"; print("auto renew ok")

    pg.get_by_role("button", name="Sign out", exact=True).filter(visible=True).click(); expect(pg.get_by_text("Welcome back").filter(visible=True)).to_be_visible(); print("sign out ok")
    pg.get_by_label("Email").filter(visible=True).fill("amina@example.com"); pg.get_by_label("Password").filter(visible=True).fill("Wrong!1234")
    pg.get_by_role("button", name="Sign in").filter(visible=True).click(); expect(pg.get_by_text("Invalid email or password.").filter(visible=True)).to_be_visible()
    pg.screenshot(path="shots/m_error.png")
    pg.get_by_label("Password").filter(visible=True).fill("Str0ng!Pass"); pg.get_by_role("button", name="Sign in").filter(visible=True).click()
    expect(pg.get_by_text("Live classes").filter(visible=True)).to_be_visible(); print("sign in ok")

    # signed out everywhere from the website -> the app notices on next load
    import urllib.request, json
    req = urllib.request.Request(os.environ.get("API_URL", "http://localhost:8000") + "/api/v1/auth/login", data=json.dumps({"email":"amina@example.com","password":"Str0ng!Pass"}).encode(), headers={"Content-Type":"application/json"})
    tok = json.load(urllib.request.urlopen(req))["access_token"]
    urllib.request.urlopen(urllib.request.Request(os.environ.get("API_URL", "http://localhost:8000") + "/api/v1/auth/logout-all", method="POST", headers={"Authorization": "Bearer "+tok}))
    pg.reload(); expect(pg.get_by_text("Welcome back").filter(visible=True)).to_be_visible(timeout=15000); print("signed out elsewhere ok")
    print("errors:", [e for e in errs if "401" not in e and "Failed to load resource" not in e])
    br.close()

"""Google sign-in in the app (signed out, Expo web on 8082), with the stand-in for Google (see test_web_google.py: the
API runs with GOOGLE_CLIENT_ID=e2e-client.apps.googleusercontent.com, GOOGLE_CLIENT_SECRET=x,
GOOGLE_TOKEN_URL=http://localhost:8765/token, and `python e2e/fake_google.py` runs). "Continue with Google" opens the
API's /google/start in a window; Google's part is played here (straight back to the API's callback with a code); the
API sends the window back to the app with a one-time code, and the app is signed in as a new learner.
APP_URL, API_URL."""
import os
import time
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
name = f"baraka{int(time.time())}"

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)

    def google(route):
        resp = route.fetch(max_redirects=0)
        to = resp.headers.get("location", "")
        assert to.startswith("https://accounts.google.com/o/oauth2/v2/auth?"), to
        q = parse_qs(urlparse(to).query)
        assert q["redirect_uri"][0] == API + "/api/v1/auth/google/callback", q["redirect_uri"]
        route.fulfill(status=302, headers={"location": q["redirect_uri"][0] + f"?state={q['state'][0]}&code=good-{name}"})

    ctx.route(API + "/api/v1/auth/google/start**", google)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/")
    expect(pg.get_by_test_id("google-signin")).to_be_visible(timeout=40000)
    with ctx.expect_page() as popup:
        pg.get_by_test_id("google-signin").click()
    popup.value.wait_for_load_state()
    expect(pg.get_by_text(f"Welcome to Eschool, {name.capitalize()}").or_(pg.get_by_text(name.capitalize())).first).to_be_visible(timeout=40000)
    pg.screenshot(path="shots/google_app.png")
    assert not errs, errs
    br.close()
print("app Google sign-in: ok")

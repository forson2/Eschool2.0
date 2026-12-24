"""Google sign-in on the website, with a stand-in for Google: run the API with
GOOGLE_CLIENT_ID=e2e-client.apps.googleusercontent.com GOOGLE_CLIENT_SECRET=x GOOGLE_TOKEN_URL=http://localhost:8765/token
and `python e2e/fake_google.py`. "Continue with Google" on /Login goes to Google (the browser's visit is answered
here, as Google would: back to /login/google/callback with a code and the same state); a new Google email gets a
learner account and lands signed in; a wrong state is refused with the old message.

    python e2e/test_web_google.py
"""
import os
import time
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

WEB = os.environ.get("WEB", "http://localhost:3000")


def main():
    name = f"wanjiru{int(time.time())}"
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 1280, "height": 860})
        seen = {}

        def google(route):
            # the site's own answer (on to Google, with the state cookie), with Google's part played here: straight back
            # to the callback with a code, as Google does once the person picks their account
            resp = route.fetch(max_redirects=0)
            to = resp.headers.get("location", "")
            assert to.startswith("https://accounts.google.com/o/oauth2/v2/auth?"), to
            q = parse_qs(urlparse(to).query)
            seen.update(q)
            headers = dict(resp.headers)
            headers["location"] = q["redirect_uri"][0] + "?" + f"state={q['state'][0]}&code=good-{name}"
            route.fulfill(status=302, headers=headers)

        ctx.route(WEB + "/login/google", google)
        pg = ctx.new_page()
        pg.goto(WEB + "/Login", wait_until="networkidle")
        pg.locator("#googleBtn").click()
        pg.wait_for_url(WEB + "/dashboard", timeout=30000)
        assert seen["redirect_uri"][0] == WEB + "/login/google/callback" and seen["scope"][0] == "openid email profile"
        expect(pg.get_by_text(name.capitalize()).first).to_be_visible(timeout=20000)
        print("new Google account signs in: ok")

        # someone else's answer (a state this browser never made) is refused
        ctx2 = br.new_context()
        pg2 = ctx2.new_page()
        pg2.goto(WEB + f"/login/google/callback?state=forged&code=good-{name}")
        pg2.wait_for_url("**/Login**", timeout=15000)
        expect(pg2.get_by_text("Google sign-in failed. Please try again.")).to_be_visible()
        print("forged answer refused: ok")
        br.close()
    print("website Google sign-in: ok")


if __name__ == "__main__":
    main()

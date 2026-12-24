"""A check of a live Eschool (run it after each launch or update):

    SITE=https://eschool.co.ke API=https://api.eschool.co.ke python e2e/test_production.py

It visits the site like a person: https everywhere, http sent to https, the API docs hidden, a parent account made
through the real sign-up form (cookies only over https, unreadable by page scripts), the dashboard opening without
errors, the app's way of signing in (no browser), and Google sign-in's switch. At the end the test account is deleted
again (parents can delete their own account), so nothing is left behind.
With STRIPE_TEST_SECRET set (only on a rehearsal, never your live secret) a signed Stripe event is sent through the
website too, to check it reaches the payment code. IGNORE_TLS=1 for a rehearsal with local certificates."""
import hashlib
import hmac
import json
import os
import re
import sys
import time

import requests
from playwright.sync_api import expect, sync_playwright

SITE = os.environ.get("SITE", "https://eschool.localhost").rstrip("/")
API = os.environ.get("API", SITE.replace("https://", "https://api.", 1)).rstrip("/")
VERIFY = os.environ.get("IGNORE_TLS") != "1"
if not VERIFY:
    requests.packages.urllib3.disable_warnings()
stamp = int(time.time())
email = f"launch-check-{stamp}@example.com"
PW = f"Ch3ck!{stamp}xyZ"     # made up here for this throwaway account
ok = lambda what: print(f"{what}: ok")  # noqa: E731

# ---- https, redirects, the API
r = requests.get(SITE.replace("https://", "http://", 1) + "/Login", allow_redirects=False, verify=VERIFY, timeout=20)
assert r.status_code in (301, 308) and r.headers["location"].startswith("https://"), (r.status_code, r.headers.get("location"))
assert requests.get(SITE + "/", verify=VERIFY, timeout=20).status_code == 200
assert requests.get(API + "/api/v1/health", verify=VERIFY, timeout=20).json() == {"status": "ok"}
assert requests.get(API + "/docs", verify=VERIFY, timeout=20).status_code == 404, "the API docs must be off in production"
ok("https, http to https, API up, API docs hidden")

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(ignore_https_errors=not VERIFY, viewport={"width": 1280, "height": 860})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    # ---- sign up as a parent through the real form
    pg.goto(SITE + "/register", wait_until="networkidle")
    pg.locator("input[name=role][value=parent]").check(force=True)
    pg.fill("#firstname", "Launch")
    pg.fill("#lastname", "Check")
    pg.fill("#email", email)
    for sel in ("#password", "#confirm_password"):
        pg.fill(sel, PW)
    pg.locator("#country").select_option("KE")
    pg.locator("#terms").check(force=True)
    pg.locator("#submitBtn").click()
    pg.wait_for_url(re.compile(r"/(parent-dashboard|welcome|Login)"), timeout=30000)
    if "/Login" in pg.url:   # the old site asks parents to sign in after signing up
        pg.fill("#email", email)
        pg.fill("#password", PW)
        pg.locator("button[type=submit], input[type=submit]").first.click()
        pg.wait_for_url(re.compile(r"/parent-dashboard"), timeout=30000)
    expect(pg.locator("body")).to_contain_text("Launch", timeout=20000)
    cookies = {c["name"]: c for c in ctx.cookies()}
    access = cookies.get("es_at")
    assert access and access["secure"] and access["httpOnly"], cookies
    loose = [n for n, c in cookies.items() if not c["secure"]]
    assert not loose, f"cookies that would also go over plain http: {loose}"
    ok("sign-up and the parent dashboard; sign-in cookies are https-only and hidden from scripts")

    # ---- a payment provider's event through the website (rehearsal only)
    secret = os.environ.get("STRIPE_TEST_SECRET")
    if secret:
        raw = json.dumps({"type": "ping", "data": {"object": {}}}).encode()
        ts = int(time.time())
        sig = hmac.new(secret.encode(), f"{ts}.".encode() + raw, hashlib.sha256).hexdigest()
        r = requests.post(SITE + "/api/stripe/webhook", data=raw, verify=VERIFY, timeout=20,
                          headers={"Stripe-Signature": f"t={ts},v1={sig}", "Content-Type": "application/json"})
        assert r.json() == {"received": True}, (r.status_code, r.text[:200])
        ok("a signed Stripe event reaches the payment code through the website")

    # ---- the app's way: sign in to the API directly
    t = requests.post(API + "/api/v1/auth/login", json={"email": email, "password": PW, "client": "mobile"}, verify=VERIFY, timeout=20).json()
    h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}
    assert requests.get(API + "/api/v1/auth/me", headers=h, verify=VERIFY, timeout=20).json()["email"] == email
    g = requests.get(API + "/api/v1/auth/google/config", verify=VERIFY, timeout=20).json()
    ok(f"the app's sign-in; Google sign-in is {'on' if g.get('enabled') else 'off (no Google keys yet)'}")

    # ---- leave nothing behind
    d = requests.post(API + "/api/account/delete", json={"confirm": "DELETE"}, headers=h, verify=VERIFY, timeout=20)
    assert d.json().get("success"), d.text[:200]
    gone = requests.post(API + "/api/v1/auth/login", json={"email": email, "password": PW}, verify=VERIFY, timeout=20)
    assert gone.status_code in (400, 401), gone.status_code
    ok("the test account was deleted")
    if errs:
        print("page errors:", errs)
        sys.exit(1)
    br.close()
print(f"live check of {SITE}: ok")

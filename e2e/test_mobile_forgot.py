"""Forgot password in the app (signed out): "Forgot?" on sign-in opens it with the email already typed; sending asks the
old /forgot-password step. Without mail settings the server says so in the old page's words (with MAIL_* set, the
reset email goes out and the app says to check the inbox). APP_URL (Expo web)."""
import os

from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/")
    expect(pg.get_by_text("Welcome").filter(visible=True).first).to_be_visible(timeout=40000)
    pg.get_by_label("Email address").filter(visible=True).fill("someone@example.com")
    pg.get_by_text("Forgot?").filter(visible=True).click()
    expect(pg.get_by_text("Forgot your").filter(visible=True)).to_be_visible(timeout=15000)
    expect(pg.get_by_label("Email address").filter(visible=True)).to_have_value("someone@example.com")
    pg.get_by_label("Email address").filter(visible=True).fill("not an email")
    pg.get_by_text("Send reset link").filter(visible=True).click()
    expect(pg.get_by_text("Please enter a valid email address.").filter(visible=True)).to_be_visible()
    pg.get_by_label("Email address").filter(visible=True).fill("someone@example.com")
    pg.get_by_text("Send reset link").filter(visible=True).click()
    answer = pg.get_by_text("We can't send reset emails right now").or_(pg.get_by_text("a reset link is on its way")).filter(visible=True)
    expect(answer.first).to_be_visible(timeout=15000)
    pg.screenshot(path="shots/forgot.png")
    assert not errs, errs
    br.close()
print("forgot password: ok")

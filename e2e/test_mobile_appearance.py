"""App: Settings > Appearance. Text size and light / dark screen are chosen, saved, and used after the app restarts.

Needs the API and the Expo web app running. APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
stamp = int(time.time())
PW = "Str0ng!Pass1"
t = requests.post(API + "/api/v1/auth/register", json={"firstname": "Amina", "lastname": "Otieno", "email": f"ap{stamp}@example.com",
                                                        "password": PW, "role": "student", "country": "KE"}).json()

with sync_playwright() as p:
    br = p.chromium.launch(**({"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}))
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    # signed in once (later reloads keep what the app saved, including the appearance choice)
    ctx.add_init_script(f"""if (window === window.top && !sessionStorage.getItem('seeded')) {{ sessionStorage.setItem('seeded', '1');
      localStorage.setItem('eschool.access', {json.dumps(t['access_token'])}); localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])});
      localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    pg.goto(APP + "/settings")
    row = pg.get_by_test_id("row-appearance")
    expect(row).to_be_visible(timeout=40000)
    expect(row).to_contain_text("Default text")
    expect(row).to_contain_text("Light screen")
    row.click()
    expect(pg.get_by_test_id("appearance-preview")).to_be_visible(timeout=15000)
    expect(pg.get_by_role("radio", name="Text size: Default")).to_have_attribute("aria-checked", "true")
    expect(pg.get_by_role("radio", name="Screen: Light")).to_have_attribute("aria-checked", "true")
    # the page background is light
    bg = pg.evaluate("getComputedStyle(document.querySelector('[data-testid=appearance-preview]')).backgroundColor")
    print("light preview:", bg)
    pg.screenshot(path="shots/ap_1_light.png")

    # nothing to save until something changes
    expect(pg.get_by_role("button", name="Save changes")).not_to_be_in_viewport()
    pg.get_by_test_id("text-large").click()
    pg.get_by_test_id("screen-dark").click()
    expect(pg.get_by_role("radio", name="Screen: Dark")).to_have_attribute("aria-checked", "true")
    # the preview turns dark straight away
    pg.wait_for_timeout(300)
    assert pg.evaluate("getComputedStyle(document.querySelector('[data-testid=appearance-preview]')).backgroundColor") != bg
    pg.screenshot(path="shots/ap_2_chosen.png")
    print("choices show in the preview: ok")

    # Discard puts them back
    pg.get_by_role("button", name="Discard").click()
    expect(pg.get_by_role("radio", name="Screen: Light")).to_have_attribute("aria-checked", "true")
    expect(pg.get_by_role("radio", name="Text size: Default")).to_have_attribute("aria-checked", "true")
    print("discard: ok")

    # choose again and save: the app restarts with them
    pg.get_by_test_id("text-large").click()
    pg.get_by_test_id("screen-dark").click()
    pg.get_by_role("button", name="Save changes").click()
    pg.wait_for_timeout(2500)
    assert pg.evaluate("localStorage.getItem('eschool.appearance.mode')") == "dark"
    assert pg.evaluate("localStorage.getItem('eschool.appearance.text')") == "large"
    pg.goto(APP + "/settings")
    row = pg.get_by_test_id("row-appearance")
    expect(row).to_be_visible(timeout=40000)
    expect(row).to_contain_text("Large text")
    expect(row).to_contain_text("Dark screen")
    # the screen itself is dark now: the page behind the rows has a dark background
    dark_bg = pg.evaluate("""() => { let el = document.querySelector('[data-testid=row-appearance]');
      while (el) { const c = getComputedStyle(el).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)') return c; el = el.parentElement; } return ''; }""")
    nums = [int(x) for x in dark_bg[dark_bg.index("(") + 1:dark_bg.index(")")].split(",")[:3]]
    assert sum(nums) < 200, dark_bg
    pg.screenshot(path="shots/ap_3_dark.png")
    print("saved and applied after restart: ok", dark_bg)

    # back to the usual look
    row.click()
    expect(pg.get_by_test_id("appearance-preview")).to_be_visible(timeout=15000)
    pg.get_by_test_id("text-default").click()
    pg.get_by_test_id("screen-light").click()
    pg.get_by_role("button", name="Save changes").click()
    pg.wait_for_timeout(2500)
    assert pg.evaluate("localStorage.getItem('eschool.appearance.mode')") == "light"
    print("switched back: ok")

    assert not [e for e in errs if "ResizeObserver" not in e], errs
    br.close()
print("app appearance: ok")

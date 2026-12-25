"""The app's Help & Support at phone size: with no tickets it opens on Questions (search finds the streak answer,
with the real EP numbers); Contact us checks the form, suggests answers from the subject, and a report becomes
Urgent; the ticket is sent and shows in My tickets; the team replies (shown as a new reply); the learner adds more
information and marks it solved.
APP_URL (Expo web), API_URL, DATABASE (psql URL). Pictures go to shots/."""
import json
import os
import subprocess
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
DB = os.environ.get("DATABASE", "postgresql://eschool:eschool@localhost:5432/eschool")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())


def register(email, first):
    return requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Mwangi", "email": email,
                                                              "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()


t = register(f"hp{stamp}@example.com", "Imani")
admin = register(f"ad{stamp}@example.com", "Team")
subprocess.run(["psql", DB, "-qc", f"UPDATE users SET role = 'admin' WHERE id = {admin['user']['id']}"], check=True)
ah = {"Authorization": "Bearer " + requests.post(API + "/api/v1/auth/login", json={"email": f"ad{stamp}@example.com", "password": "Str0ng!Pass1"}).json()["access_token"],
      "X-Requested-With": "XMLHttpRequest"}
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    pg.goto(APP + "/")
    pg.get_by_test_id("open-menu").click()  # the side menu, from the badge picture
    pg.get_by_test_id("menu-support").click()
    expect(pg.get_by_test_id("help-hero")).to_be_visible(timeout=25000)
    # no tickets yet: Questions first
    expect(pg.get_by_test_id("faq")).to_be_visible(timeout=15000)
    pg.get_by_label("Search the questions").fill("streak")
    expect(pg.get_by_text("I lost my streak. Can it be restored?")).to_be_visible()
    pg.get_by_label("Search the questions").fill("earn EP")
    pg.get_by_role("button", name="How do I earn EP (Eschool Points)?").click()
    expect(pg.get_by_text("Every 10 days in a row on the quiz streak:")).to_be_visible(timeout=10000)
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/hp_01_faq.png")

    # contact us: the checks, suggestions, a report made urgent
    pg.get_by_role("tab", name="Contact us").click()
    pg.get_by_role("button", name="Send ticket").click()
    expect(pg.get_by_text("Add a short subject.")).to_be_visible()
    expect(pg.get_by_text("Choose what it’s about.")).to_be_visible()
    pg.get_by_label("Subject").fill("I forgot my password")
    expect(pg.get_by_text("These answers may help:")).to_be_visible()
    expect(pg.get_by_role("link", name="How do I change my password?")).to_be_visible()
    pg.get_by_label("Subject").fill("Someone sent me unkind messages")
    pg.get_by_role("button", name="What is it about? Choose a topic").click()
    pg.get_by_text("Report a person or content").click()
    expect(pg.get_by_role("radio", name="Urgent: I feel unsafe, or lost access")).to_have_attribute("aria-checked", "true")
    pg.get_by_role("radio", name="High: I can’t carry on learning").click()
    pg.get_by_label("Tell us what happened").fill("A learner keeps sending me unkind messages in chat since Monday.")
    pg.wait_for_timeout(400)
    pg.screenshot(path="shots/hp_02_contact.png")
    pg.get_by_role("button", name="Send ticket").click()
    ticket = pg.get_by_test_id("ticket").first
    expect(ticket).to_contain_text("Someone sent me unkind messages", timeout=15000)
    expect(ticket).to_contain_text("Waiting for the team")
    mine = requests.get(API + "/api/complaints/mine", headers=h).json()["complaints"]
    assert mine[0]["category"] == "content" and mine[0]["priority"] == "high", mine[0]
    tid = mine[0]["id"]

    # the team replies; it shows as a new reply until opened
    assert requests.post(API + f"/api/complaints/{tid}/respond", headers=ah, json={"response": "Thank you for telling us. We have blocked that account."}).json()["success"]
    pg.reload()
    ticket = pg.get_by_test_id("ticket").first
    expect(ticket).to_contain_text("New reply", timeout=20000)
    expect(ticket).to_contain_text("Answered")
    if not ticket.get_by_text("We have blocked that account", exact=False).count():
        ticket.get_by_role("button", name=f"Ticket {tid}:", exact=False).click()
    expect(ticket).to_contain_text("We have blocked that account", timeout=10000)
    pg.wait_for_timeout(800)
    pg.screenshot(path="shots/hp_03_reply.png")
    for _ in range(20):          # opening it tells the server a moment later
        if requests.get(API + "/api/complaints/mine", headers=h).json()["complaints"][0]["new_reply"] is False:
            break
        time.sleep(0.3)
    assert requests.get(API + "/api/complaints/mine", headers=h).json()["complaints"][0]["new_reply"] is False

    # add more information, then mark it solved
    ticket.get_by_role("button", name="Add more information").click()
    pg.get_by_label(f"More information for ticket {tid}").fill("Their name was in the chat list.")
    ticket.get_by_role("button", name="Send", exact=True).click()
    expect(ticket).to_contain_text("Their name was in the chat list.", timeout=15000)
    ticket.get_by_role("button", name="My problem is solved").click()
    expect(ticket).to_contain_text("Resolved", timeout=15000)
    assert requests.get(API + "/api/complaints/mine", headers=h).json()["complaints"][0]["status"] == "resolved"
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/hp_04_resolved.png")

    print("page errors:", errs)
    assert not errs
    print("help app flow ok")
    br.close()

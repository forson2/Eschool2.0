"""The app's Messages at phone size: two friends. Amina uses the app (search, open a chat, send, a file, mute,
block, unblock, report); Brian replies through the server, and his reply has to show up by itself. The thread is
then read back as the website reads it. APP_URL (Expo web), API_URL. Pictures go to shots/."""
import json
import os
import re
import time

import requests
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())
tag = "".join(chr(97 + int(d)) for d in str(stamp))


def register(email, first, last):
    t = requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": last, "email": email,
                                                            "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()
    return t, {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}


ta, ha = register(f"ms{stamp}@example.com", "Amina", "O" + tag)
tb, hb = register(f"ms{stamp}b@example.com", "Brian", "K" + tag)
aid, bid = ta["user"]["id"], tb["user"]["id"]
requests.post(API + f"/api/users/{bid}/friend", headers=ha)
req = next(n for n in requests.get(API + "/api/notifications", headers=hb).json() if n.get("action") == "friend_request")
requests.post(API + f"/api/friend-requests/{req['ref_id']}/respond", json={"action": "accept"}, headers=hb)


def shot(pg, name):
    pg.wait_for_timeout(600)
    pg.screenshot(path=f"shots/m_{name}.png")


with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi", accept_downloads=True)
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(ta['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(ta['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(ta['user']))}); localStorage.setItem('eschool.gs.seen.{ta['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(APP + "/messages")
    pg.wait_for_timeout(5500)
    expect(pg.get_by_text("No chats yet")).to_be_visible(timeout=20000)
    shot(pg, "01_empty")

    pg.get_by_label("Search people by name").fill("K" + tag)
    expect(pg.get_by_role("button", name=re.compile("Message Brian"))).to_be_visible(timeout=15000)
    shot(pg, "02_search")
    pg.get_by_role("button", name=re.compile("Message Brian")).click()
    expect(pg.get_by_text("Say hello!", exact=False)).to_be_visible(timeout=15000)
    shot(pg, "03_new_chat")

    pg.get_by_label("Message", exact=True).fill("Habari Brian! Shall we revise indices together?")
    pg.get_by_role("button", name="Send", exact=True).click()
    expect(pg.get_by_text("Habari Brian! Shall we revise indices together?")).to_be_visible()
    # Brian answers (through the server); it must appear without doing anything
    requests.post(API + "/messages/send", json={"receiver_id": aid, "text": "Yes! After lunch?"}, headers=hb)
    expect(pg.get_by_text("Yes! After lunch?")).to_be_visible(timeout=10000)
    shot(pg, "04_reply_arrived")

    # a file through the paperclip
    with pg.expect_file_chooser() as fc:
        pg.get_by_role("button", name="Send a file").click()
    fc.value.set_files({"name": "indices.txt", "mimeType": "text/plain", "buffer": b"a^m x a^n = a^(m+n)"})
    expect(pg.get_by_text("indices.txt")).to_be_visible(timeout=15000)
    with pg.expect_download() as dl:
        pg.get_by_role("button", name=re.compile("File indices.txt")).click()
    print("file downloaded:", dl.value.suggested_filename, open(dl.value.path(), "rb").read() == b"a^m x a^n = a^(m+n)")
    shot(pg, "05_file")

    # mute, block (the box is replaced), unblock
    pg.get_by_role("button", name="Chat options").click()
    shot(pg, "06_menu")
    pg.get_by_role("button", name="Mute notifications").click()
    expect(pg.get_by_text("Muted ·", exact=False)).to_be_visible(timeout=10000)
    pg.get_by_role("button", name="Chat options").click()
    pg.get_by_role("button", name="Block").click()
    expect(pg.get_by_text("You blocked Brian", exact=False)).to_be_visible(timeout=10000)
    shot(pg, "07_blocked")
    print("Brian can't send while blocked:", requests.post(API + "/messages/send", json={"receiver_id": aid, "text": "hi?"}, headers=hb).status_code)
    pg.get_by_role("button", name="Unblock").click()
    expect(pg.get_by_label("Message", exact=True)).to_be_visible(timeout=10000)

    # report (without blocking)
    pg.get_by_role("button", name="Chat options").click()
    pg.get_by_role("button", name="Report").click()
    pg.get_by_role("radio", name="Spam or someone I don’t know").click()
    pg.get_by_role("checkbox", name=re.compile("Also block")).click()
    shot(pg, "08_report")
    pg.get_by_role("button", name="Send report").click()
    expect(pg.get_by_text("Thanks. Eschool will look at this chat.")).to_be_visible(timeout=10000)

    # back to the list: the chat is there
    pg.get_by_role("button", name="Back").click()
    pg.wait_for_timeout(1500)
    shot(pg, "09_list")
    t = requests.get(API + f"/messages/conversation/{bid}", headers=ha).json()
    print("thread as the website reads it:", [(m["kind"], m["text"][:40]) for m in t])
    print("Brian's list:", [(c["name"], c["unread"]) for c in requests.get(API + "/messages/conversations", headers=hb).json()])
    print("app errors:", errs)
    br.close()

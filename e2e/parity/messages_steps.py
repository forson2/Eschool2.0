"""messages_steps.py (PHONE=1 for the phone layout): the same chat on the old (5000) and new (3000) site.
On each site Amina and Brian sign up, become friends, and Brian sends Amina a message. Then Amina's messages
page is photographed after each click: open, the conversation, typing, sending, searching for a person.
Prints the differing pixels per step, JavaScript errors, and whether the saved messages match."""
import os
import sys
import time

import numpy as np
import requests
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from offline_assets import install  # noqa: E402
from signed_in import FREEZE, NEW, OLD, sign_up  # noqa: E402

os.makedirs("/tmp/cmp/msg", exist_ok=True)
PHONE = os.environ.get("PHONE") == "1"


def session_of(base, jar):
    s = requests.Session()
    for c in jar:
        s.cookies.set(c["name"], c["value"])
    s.headers["X-Requested-With"] = "XMLHttpRequest"
    return s


def setup(base, stamp):
    """Amina and Brian, friends, and one message from Brian. Gives Amina's cookies and Brian's id."""
    tag = "".join(chr(97 + int(d)) for d in str(stamp) if d.isdigit())   # a surname only this run has
    a_jar = sign_up(base, f"am{stamp}@example.com", "Amina", "O" + tag)
    b_jar = sign_up(base, f"br{stamp}@example.com", "Brian", "K" + tag)
    a, b = session_of(base, a_jar), session_of(base, b_jar)
    bid = a.get(base + f"/api/people?type=friends&q=K{tag}").json()["people"][0]["id"]
    aid = b.get(base + f"/api/people?type=friends&q=O{tag}").json()["people"][0]["id"]
    a.post(base + f"/api/users/{bid}/friend")
    req = next(n for n in b.get(base + "/api/notifications").json() if n.get("action") == "friend_request")
    b.post(base + f"/api/friend-requests/{req['ref_id']}/respond", json={"action": "accept"})
    r = b.post(base + "/messages/send", json={"receiver_id": aid, "text": "Habari Amina! Did you finish the maths module?"})
    assert r.json().get("success"), r.text
    return a_jar, bid


STEPS = [
    ("open", None),
    ("conversation", lambda pg: pg.locator("#userList .ms-person").first.click()),
    ("typed", lambda pg: (pg.click("#messageInput"), pg.keyboard.type("Yes! Module 2 next."))),
    ("sent", lambda pg: pg.keyboard.press("Enter")),
    ("search", lambda pg: (pg.click("#backBtn") if pg.is_visible("#backBtn") else None, pg.click("#searchUsers"), pg.keyboard.type("Bri"))),
]


def main():
    stamp = int(time.time())
    sides = {side: (base, *setup(base, f"{stamp}{'p' if PHONE else ''}")) for side, base in (("old", OLD), ("new", NEW))}
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        pages, errs = {}, {}
        for side, (base, jar, _) in sides.items():
            vp = {"width": 390, "height": 844} if PHONE else {"width": 1440, "height": 900}
            ctx = br.new_context(viewport=vp, device_scale_factor=1, timezone_id="Africa/Nairobi", is_mobile=PHONE, has_touch=PHONE)
            install(ctx)
            ctx.add_cookies(jar)
            pg = ctx.new_page()
            errs[side] = []
            pg.on("pageerror", lambda e, s=side: errs[s].append(str(e)))
            pg.goto(base + "/messages", wait_until="networkidle")
            pages[side] = pg
        total = 0
        for i, (name, act) in enumerate(STEPS):
            if act:
                for pg in pages.values():
                    act(pg)
            for pg in pages.values():
                pg.wait_for_timeout(900)
            for pg in pages.values():
                pg.add_style_tag(content=FREEZE)
            shots = {}
            for side, pg in pages.items():
                out = f"/tmp/cmp/msg/{'p' if PHONE else 'd'}{i:02d}_{name}_{side}.png"
                pg.screenshot(path=out)
                shots[side] = np.asarray(Image.open(out).convert("RGB")).astype(int)
            if shots["old"].shape != shots["new"].shape:
                print(f"{i:02d} {name:14} SIZE old {shots['old'].shape} new {shots['new'].shape}")
                continue
            d = np.abs(shots["old"] - shots["new"]).max(axis=2)
            Image.fromarray(((d > 0) * 255).astype("uint8")).save(f"/tmp/cmp/msg/{'p' if PHONE else 'd'}{i:02d}_diff.png")
            total += int((d > 0).sum())
            print(f"{i:02d} {name:14} differing pixels {(d > 0).sum():6d} (max {d.max()})")
        # the thread as each server keeps it
        threads = {}
        for side, (base, jar, bid) in sides.items():
            threads[side] = [m["text"] for m in session_of(base, jar).get(base + f"/messages/conversation/{bid}").json()]
        print("saved messages the same:", threads["old"] == threads["new"], threads["new"])
        print("errors old:", errs["old"], "\nerrors new:", errs["new"])
        print("TOTAL differing pixels:", total)
        br.close()


main()

"""The app's Resources at phone size: Eschool's files listed with the old page's counts, kinds, search and Saved;
like and save; a PDF opens page by page (and the view is counted once); a picture opens; a video opens in the player.
Makes its own files (a 2-page PDF, a picture, a short video) in the API's upload folder and its rows in the database.
APP_URL (Expo web), API_URL, DATABASE (psql URL), UPLOADS (the API's upload folder). Pictures go to shots/."""
import json
import re
import os
import subprocess
import time

import requests
from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://localhost:8082")
API = os.environ.get("API_URL", "http://localhost:8000")
DB = os.environ.get("DATABASE", "postgresql://eschool:eschool@localhost:5432/eschool")
UPLOADS = os.environ.get("UPLOADS", os.path.join(os.path.dirname(__file__), "..", "backend", "app", "legacy", "uploads", "static"))
os.makedirs("shots", exist_ok=True)
stamp = int(time.time())


def register(email, first="Amina"):
    return requests.post(API + "/api/v1/auth/register", json={"firstname": first, "lastname": "Otieno", "email": email,
                                                              "password": "Str0ng!Pass1", "role": "student", "country": "KE"}).json()


def sql(q):
    return subprocess.run(["psql", DB, "-tAqc", q], check=True, capture_output=True, text=True).stdout.strip().splitlines()[0] if "RETURNING" in q else subprocess.run(["psql", DB, "-tAqc", q], check=True, capture_output=True, text=True).stdout.strip()


admin = register(f"es{stamp}@example.com", "Eschool")
aid = admin["user"]["id"]
sql(f"UPDATE users SET role = 'admin' WHERE id = {aid}")
folder = os.path.join(UPLOADS, str(aid))
os.makedirs(folder, exist_ok=True)

pages = []
for n, colour in ((1, "#E6F3FF"), (2, "#E3F6EE")):
    im = Image.new("RGB", (620, 877), colour)
    d = ImageDraw.Draw(im)
    d.rectangle((40, 40, 580, 120), fill="#3D6EF5")
    d.text((60, 70), f"Algebra notes - page {n}", fill="white")
    for i in range(14):
        d.line((60, 170 + i * 44, 560, 170 + i * 44), fill="#9AA6C2", width=2)
    pages.append(im)
pages[0].save(os.path.join(folder, f"algebra{stamp}.pdf"), save_all=True, append_images=pages[1:])
pic = Image.new("RGB", (800, 500), "#FFEEE4")
ImageDraw.Draw(pic).ellipse((250, 100, 550, 400), fill="#F2A33A")
pic.save(os.path.join(folder, f"sun{stamp}.png"))
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=15", "-t", "2",
                "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", os.path.join(folder, f"cells{stamp}.mp4")], check=True)


def add(title, fname, cat, diff, kind, day, desc):
    size = os.path.getsize(os.path.join(folder, fname))
    return int(sql(f"""INSERT INTO resources (user_id, title, description, category, resource_type, file_name, file_path, file_size,
        file_category, file_extension, privacy, difficulty, views, downloads, likes, upload_date)
        VALUES ({aid}, '{title}', '{desc}', '{cat}', 'notes', '{fname}', '{fname}', {size}, '{kind}', '{fname.rsplit('.', 1)[1]}',
        'public', '{diff}', 0, 0, 0, to_char(now() AT TIME ZONE 'UTC' - interval '{day} days', 'YYYY-MM-DD HH24:MI:SS')) RETURNING id"""))


pdf_id = add(f"Algebra notes {stamp}", f"algebra{stamp}.pdf", "mathematics", "grade-10", "pdf", 3, "Linear equations, worked examples and practice.")
add(f"The sun and light {stamp}", f"sun{stamp}.png", "science", "grade-6", "image", 2, "A picture of the sun.")
add(f"Cells in motion {stamp}", f"cells{stamp}.mp4", "science", "grade-9", "video", 1, "A short video about cells.")

t = register(f"rs{stamp}@example.com")
h = {"Authorization": f"Bearer {t['access_token']}", "X-Requested-With": "XMLHttpRequest"}
total = requests.get(API + "/api/resources?counts=1", headers=h).json()["counts"]["all"]

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Africa/Nairobi")
    ctx.add_init_script(f"""if (window === window.top) {{ localStorage.setItem('eschool.access', {json.dumps(t['access_token'])});
      localStorage.setItem('eschool.refresh', {json.dumps(t['refresh_token'])}); localStorage.setItem('eschool.user', {json.dumps(json.dumps(t['user']))}); localStorage.setItem('eschool.gs.seen.{t['user']['id']}', '1'); }}""")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: print("console:", m.type, m.text[:300]) if m.type in ("error", "warning") else None)
    pg.on("requestfailed", lambda q: print("failed:", q.url[:120], q.failure))

    # from Menu
    pg.goto(APP + "/")
    pg.get_by_test_id("open-menu").click()  # the side menu, from the badge picture
    pg.get_by_test_id("menu-resources").click()
    expect(pg.get_by_test_id("resources-hero")).to_be_visible(timeout=25000)
    expect(pg.get_by_test_id("resources-hero")).to_contain_text(str(total))
    expect(pg.get_by_test_id("resource-card").first).to_be_visible(timeout=15000)
    pg.wait_for_timeout(900)
    pg.screenshot(path="shots/rs_01_list.png")

    pg.get_by_role("tab", name="Videos").click()
    expect(pg.get_by_text(f"Cells in motion {stamp}")).to_be_visible(timeout=10000)
    expect(pg.get_by_text(f"Algebra notes {stamp}")).to_have_count(0)
    pg.get_by_role("tab", name="All").click()
    pg.get_by_label("Search resources").fill(f"algebra notes {stamp}")
    expect(pg.get_by_test_id("resource-card")).to_have_count(1, timeout=10000)
    pg.get_by_role("button", name=f"Save Algebra notes {stamp}").click()
    expect(pg.get_by_role("button", name=f"Remove Algebra notes {stamp} from saved")).to_be_visible(timeout=10000)
    pg.get_by_role("button", name=f"Like Algebra notes {stamp}").click()
    expect(pg.get_by_role("button", name=f"Unlike Algebra notes {stamp}")).to_be_visible(timeout=10000)
    for _ in range(20):          # the buttons change at once; the server's answer comes a moment later
        r = requests.get(API + f"/api/resources/{pdf_id}", headers=h).json()["resource"]
        if r["likes"] == 1 and r["saved_by_current_user"]:
            break
        time.sleep(0.3)
    assert r["saved_by_current_user"] and r["liked_by_current_user"] and r["likes"] == 1, r
    pg.get_by_role("button", name="Clear filters").click()
    pg.get_by_role("tab", name="Saved").click()
    expect(pg.get_by_test_id("resource-card")).to_have_count(1, timeout=10000)
    pg.wait_for_timeout(600)
    pg.screenshot(path="shots/rs_02_saved.png")

    # the PDF, page by page
    pg.get_by_role("button", name=f"Open Algebra notes {stamp}").click()
    frame = pg.frame_locator("iframe[title^='Algebra notes']")
    expect(frame.locator("#bar")).to_have_text("1 / 2", timeout=30000)
    expect(pg.get_by_text("2 pages")).to_be_visible()
    pg.wait_for_timeout(1500)
    pg.screenshot(path="shots/rs_03_pdf.png")
    expect(pg.get_by_text(re.compile(r"^3 days ago\s+·\s+1 views"))).to_be_visible(timeout=10000)
    assert requests.get(API + f"/api/resources/{pdf_id}", headers=h).json()["resource"]["views"] == 1
    pg.get_by_role("button", name="Back").first.click()

    # a picture and a video
    pg.get_by_role("tab", name="Images").click()
    pg.get_by_role("button", name=f"Open The sun and light {stamp}").click()
    expect(pg.get_by_test_id("resource-viewer").locator("img")).to_be_visible(timeout=15000)
    pg.wait_for_timeout(800)
    pg.screenshot(path="shots/rs_04_image.png")
    pg.get_by_role("button", name="Back").first.click()
    pg.get_by_role("tab", name="Videos").click()
    pg.get_by_role("button", name=f"Open Cells in motion {stamp}").click()
    video = pg.frame_locator("iframe[title^='Cells in motion']").locator("video")
    expect(video).to_be_visible(timeout=20000)
    ok = video.evaluate("v => new Promise(r => { if (v.readyState >= 1) r(v.duration); v.onloadedmetadata = () => r(v.duration); v.onerror = () => r(-1); setTimeout(() => r(-2), 15000); })")
    assert ok and ok > 1.5, ok
    pg.wait_for_timeout(800)
    pg.screenshot(path="shots/rs_05_video.png")

    print("page errors:", errs)
    assert not errs
    print("resources app flow ok")
    br.close()

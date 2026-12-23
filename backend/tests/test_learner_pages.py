"""The values and hooks the website needs for the old Learner pages, and the old account switch."""
import json

from app.legacy import oldapp
from tests.conftest import STRONG, auth_header

PAGE = "<!DOCTYPE html><html><head><title>x</title></head><body><p>hi</p></body></html>"


def test_learner_shell_values(client, register):
    t = register(country="KE").json()
    r = client.get("/api/v1/learner-shell", headers=auth_header(t))
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["firstname"] == "Amina" and s["email"] == "amina@example.com" and s["role"] == "student"
    assert s["country_name"] == "Kenya"
    assert s["avatar_url"] and s["avatar_url"].startswith("/badge-dp/")
    assert s["course_ids"] == oldapp._course_ids("KE") and s["course_ids"]
    q = oldapp.get_daily_quote()
    assert (s["quote_text"], s["quote_author"]) == (q["text"], q["author"])


def test_page_extras_runs_the_old_hooks(client, register):
    t = register(country="KE").json()
    h = auth_header(t)
    client.post("/api/storage", json={"items": {"theme": "dark"}}, headers=h)
    html = client.post("/api/v1/page-extras?path=/dashboard", content=PAGE, headers=h).text
    assert html.startswith("<!DOCTYPE html><html><head><script>window.__ES_SYNC=")
    assert '"theme": "dark"' in html
    assert html.endswith(oldapp.CALLS_SCRIPT_TAG + oldapp.TZ_SCRIPT + "</body></html>")


def test_time_zone_script_stops_after_it_ran(client, register):
    t = register(country="KE").json()
    h = auth_header(t)
    r = client.post("/api/me/timezone", json={"tz": "Africa/Nairobi"}, headers=h)
    assert r.status_code == 200
    sticky = r.cookies.get("es_sticky")
    assert sticky
    html = client.post("/api/v1/page-extras", content=PAGE, headers={**h, "Cookie": f"es_sticky={sticky}"}).text
    assert oldapp.TZ_SCRIPT not in html and oldapp.CALLS_SCRIPT_TAG in html
    # a changed cookie is ignored
    bad = sticky[:-1] + ("0" if sticky[-1] != "0" else "1")
    html = client.post("/api/v1/page-extras", content=PAGE, headers={**h, "Cookie": f"es_sticky={bad}"}).text
    assert oldapp.TZ_SCRIPT in html


def test_add_and_switch_account_gives_tokens_for_the_other_account(client, register):
    a = register(email="amina@example.com").json()
    b = register(email="brian@example.com", firstname="Brian").json()
    h = auth_header(a)
    client.cookies.clear()
    r = client.post("/api/accounts/add", json={"email": "brian@example.com", "password": STRONG}, headers=h)
    assert r.status_code == 200 and r.json()["success"], r.text
    linked = r.headers.get("set-cookie", "")
    assert linked  # the old code keeps the added accounts in its own cookie
    cookie = linked.split(";")[0]
    r = client.get("/api/accounts", headers={**h, "Cookie": cookie})
    ids = [x["id"] for x in r.json()["accounts"]]
    assert b["user"]["id"] in ids and a["user"]["id"] in ids
    r = client.post(f"/api/accounts/switch/{b['user']['id']}", headers={**h, "Cookie": cookie})
    assert r.status_code == 200 and r.json()["success"]
    pair = json.loads(r.headers["X-Eschool-Tokens"])
    me = client.get("/api/v1/auth/me", headers=auth_header(pair)).json()
    assert me["email"] == "brian@example.com"
    # a stranger's account can't be switched to without being added
    c = register(email="cara@example.com").json()
    r = client.post(f"/api/accounts/switch/{c['user']['id']}", headers={**h, "Cookie": cookie})
    assert "X-Eschool-Tokens" not in r.headers

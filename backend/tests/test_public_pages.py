"""The old public-page routes, run on the API: which template they choose and with what values, the
password reset (email link, once, signs out every device) and the contact form."""
from app.legacy import flaskshim, oldapp
from tests.conftest import STRONG, auth_header


def _ctx(r):
    assert r.headers.get("x-eschool-template"), r.text
    return r.headers["x-eschool-template"], r.json()["context"]


def test_pages_choose_their_template(client):
    for path, template in [("/aboutus", "Home/aboutus.html"), ("/services", "Home/services.html"), ("/earn", "Home/earn.html"),
                           ("/contact", "Home/contact.html"), ("/support", "Home/support.html"),
                           ("/forgot-password", "Home/forgot_password.html")]:
        name, ctx = _ctx(client.get(path))
        assert name == template
    _, ctx = _ctx(client.get("/aboutus"))
    assert ctx["home_stats"]["courses"] == oldapp.get_home_stats()["courses"] > 0


def test_forgot_password_messages(client, monkeypatch):
    _, ctx = _ctx(client.post("/forgot-password", data={"email": "not-an-email"}))
    assert ctx == {"email": "not-an-email", "error": "Please enter a valid email address.", "sent": False}
    monkeypatch.setitem(flaskshim.app.config, "MAIL_USERNAME", "")
    _, ctx = _ctx(client.post("/forgot-password", data={"email": "a@example.com"}))
    assert ctx["error"].startswith("We can't send reset emails right now")


def test_reset_link_email_and_new_password(client, register, monkeypatch):
    t = register(email="amina@example.com").json()
    sent = []
    monkeypatch.setitem(flaskshim.app.config, "MAIL_USERNAME", "eschool@example.com")
    monkeypatch.setitem(flaskshim.app.config, "MAIL_PASSWORD", "x")
    monkeypatch.setattr(flaskshim.Mail, "send", lambda self, msg: sent.append(msg))
    oldapp._reset_attempts.clear()

    # unknown emails get the same answer (nobody can find out who has an account)
    _, ctx = _ctx(client.post("/forgot-password", data={"email": "nobody@example.com"}))
    assert ctx["sent"] is True and not sent

    _, ctx = _ctx(client.post("/forgot-password", data={"email": "Amina@Example.com"},
                              headers={"x-forwarded-host": "192.168.1.105:3000", "x-forwarded-proto": "http"}))
    assert ctx["sent"] is True and len(sent) == 1
    msg = sent[0]
    assert msg.recipients == ["amina@example.com"] and msg.subject == "Reset your Eschool password"
    link = next(w for w in msg.body.split() if w.startswith("http"))
    assert link.startswith("http://192.168.1.105:3000/reset-password/")   # back to the address the person used
    path = link.split("3000", 1)[1]

    _, ctx = _ctx(client.get(path))
    assert ctx == {"email": "amina@example.com", "error": "", "invalid": ""}
    _, ctx = _ctx(client.post(path, data={"password": "Another!Pass2", "confirm": "Different!1"}))
    assert ctx["error"] == "The two passwords don't match."
    _, ctx = _ctx(client.post(path, data={"password": STRONG, "confirm": STRONG}))
    assert ctx["error"] == "Choose a password different from your current one."

    r = client.post(path, data={"password": "Another!Pass2", "confirm": "Another!Pass2"}, follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"].startswith("/Login?ok=1&message=Your+password+has+been+changed")
    # every device is signed out, the new password works, the old one doesn't, and the link is used up
    assert client.get("/api/v1/auth/me", headers=auth_header(t)).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": "amina@example.com", "password": STRONG}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": "amina@example.com", "password": "Another!Pass2"}).status_code == 200
    _, ctx = _ctx(client.get(path))
    assert ctx["invalid"] == "This reset link has already been used. Please ask for a new one."
    _, ctx = _ctx(client.get("/reset-password/garbage"))
    assert ctx["invalid"] == "This reset link is not valid. Please ask for a new one."


def test_contact_form(client, monkeypatch):
    r = client.post("/contact", json={"fullName": "A"})
    assert r.status_code == 400 and r.json()["message"] == "Please fill in all required fields"
    sent = []
    monkeypatch.setitem(flaskshim.app.config, "MAIL_USERNAME", "eschool@example.com")
    monkeypatch.setitem(flaskshim.app.config, "MAIL_PASSWORD", "x")
    monkeypatch.setattr(flaskshim.Mail, "send", lambda self, msg: sent.append(msg))
    r = client.post("/contact", json={"fullName": "Neema A", "email": "neema@example.com", "subject": "Courses",
                                      "message": "Hello", "country": "Kenya"})
    assert r.json() == {"message": "Message sent successfully", "success": True}
    assert sent[0].recipients == [oldapp.CONTACT_RECEIVER_EMAIL] and sent[0].reply_to == "neema@example.com"
    assert "Country: Kenya" in sent[0].body


def test_signed_in_people_skip_forgot_password(client, register):
    t = register().json()
    r = client.get("/forgot-password", headers=auth_header(t), follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"] == "/dashboard"

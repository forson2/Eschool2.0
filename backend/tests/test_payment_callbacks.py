"""What payment providers call when money moves: Stripe's events (signed with the webhook secret) and Safaricom's
M-Pesa prompt results (at an address with a secret in it). No real payment: the events are made here, signed the way
Stripe signs them. A Stripe event that says a plan's card payment finished confirms the plan payment."""
import hashlib
import hmac
import json
import time

from sqlalchemy import text

from app.db import engine
from app.legacy import oldapp
from tests.conftest import auth_header

WH = "whsec_test_only"


def _signed(body: dict, secret: str = WH, ts: int | None = None):
    raw = json.dumps(body).encode()
    ts = ts or int(time.time())
    sig = hmac.new(secret.encode(), f"{ts}.".encode() + raw, hashlib.sha256).hexdigest()
    return raw, {"Stripe-Signature": f"t={ts},v1={sig}", "Content-Type": "application/json"}


def test_stripe_webhook(client, register, monkeypatch):
    raw, h = _signed({"type": "ping", "data": {"object": {}}})
    monkeypatch.setitem(oldapp.ONLINE_PAY, "stripe_webhook_secret", "")
    assert client.post("/api/stripe/webhook", content=raw, headers=h).status_code == 503        # not set up
    monkeypatch.setitem(oldapp.ONLINE_PAY, "stripe_webhook_secret", WH)
    bad_raw, bad_h = _signed({"type": "ping"}, secret="whsec_someone_else")
    assert client.post("/api/stripe/webhook", content=bad_raw, headers=bad_h).status_code == 400
    old_raw, old_h = _signed({"type": "ping"}, ts=int(time.time()) - 3600)                        # replayed later
    assert client.post("/api/stripe/webhook", content=old_raw, headers=old_h).status_code == 400
    assert client.post("/api/stripe/webhook", content=raw, headers=h).json() == {"received": True}

    # a plan bought by card: Stripe says the checkout finished, the payment is confirmed
    mum = register(email="mum@example.com", role="parent").json()["user"]["id"]
    kid = register(email="kid@example.com").json()["user"]["id"]
    client.get("/api/learner/plan", headers={**auth_header(register(email="x@example.com").json()), "X-Requested-With": "XMLHttpRequest"})
    with engine.begin() as c:
        pid = c.execute(text("""INSERT INTO plan_payments (parent_id, student_id, plan, days, amount, method, reference, status, created_at)
                                VALUES (:m, :k, 'basic', 30, 500, 'stripe', 'cs_test_123', 'started', '2026-12-24T10:00:00Z') RETURNING id"""),
                        {"m": mum, "k": kid}).scalar()
    ev = {"type": "checkout.session.completed",
          "data": {"object": {"id": "cs_test_123", "payment_status": "paid", "payment_intent": "pi_test_1",
                              "metadata": {"kind": "plan", "payment_id": str(pid)}}}}
    raw, h = _signed(ev)
    assert client.post("/api/stripe/webhook", content=raw, headers=h).json() == {"received": True}
    with engine.begin() as c:
        assert c.execute(text("SELECT status FROM plan_payments WHERE id = :i"), {"i": pid}).scalar() == "confirmed"


def test_mpesa_callback(client, monkeypatch):
    monkeypatch.setitem(oldapp.ONLINE_PAY, "mpesa_callback_secret", "s3cret-path")
    body = {"Body": {"stkCallback": {"CheckoutRequestID": "ws_CO_none", "ResultCode": 1032, "ResultDesc": "Cancelled"}}}
    assert client.post("/api/mpesa/callback/wrong", json=body).status_code == 403
    r = client.post("/api/mpesa/callback/s3cret-path", json=body)
    assert r.status_code == 200 and r.json()["ResultCode"] == 0
    # the payouts' result addresses refuse a wrong secret too
    assert client.post("/api/mpesa/b2c/result/wrong", json={}).status_code == 404
    assert client.post("/api/mpesa/b2c/timeout/wrong", json={}).status_code == 404

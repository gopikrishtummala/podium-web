"""Hosting behaviour: identity from IAP, IAP-required mode, and AI switched off."""
import importlib
import os

import pytest
from fastapi.testclient import TestClient


def make_client(tmp_path, **env):
    os.environ.update({"PODIUM_STORAGE": str(tmp_path), "PODIUM_STATIC": str(tmp_path / "none"), **env})
    from app import config, gemini, store, main
    importlib.reload(config); importlib.reload(gemini); importlib.reload(store); importlib.reload(main)
    return TestClient(main.app), store


@pytest.fixture(autouse=True)
def clean_env():
    keep = dict(os.environ)
    yield
    os.environ.clear(); os.environ.update(keep)


def test_iap_identity_overrides_browser_id(tmp_path):
    c, _ = make_client(tmp_path)
    alice = {"X-Goog-Authenticated-User-Email": "accounts.google.com:Alice@gmail.com"}
    # Alice's browser id is ignored; the account decides whose sessions these are.
    r1 = c.get("/api/sessions", headers={**alice, "X-Podium-User": "u_attacker_chosen_id"})
    r2 = c.get("/api/sessions", headers=alice)
    assert r1.status_code == r2.status_code == 200


def test_iap_user_cannot_read_another_users_session(tmp_path):
    c, store = make_client(tmp_path)
    import hashlib
    bob_uid = "g_" + hashlib.sha256(b"bob@gmail.com").hexdigest()[:40]
    store.save_session(bob_uid, {"id": "sessionAAAA1", "created_at_ms": 1, "meta": {}, "inputs": {}, "summary": {}})
    alice = {"X-Goog-Authenticated-User-Email": "accounts.google.com:alice@gmail.com"}
    # Even passing Bob's id explicitly (header or ?u=) doesn't help.
    assert c.get("/api/sessions/sessionAAAA1", headers={**alice, "X-Podium-User": bob_uid}).status_code == 404
    assert c.get(f"/api/sessions/sessionAAAA1/audio?u={bob_uid}", headers=alice).status_code == 404


def test_require_iap_refuses_direct_calls(tmp_path):
    c, _ = make_client(tmp_path, PODIUM_REQUIRE_IAP="1")
    assert c.get("/api/healthz").status_code == 200
    assert c.get("/api/sessions", headers={"X-Podium-User": "u_1234567890"}).status_code == 401
    assert c.get("/api/sessions", headers={"X-Goog-Authenticated-User-Email": "accounts.google.com:a@b.com"}).status_code == 200


def test_ai_off(tmp_path):
    c, _ = make_client(tmp_path, PODIUM_AI="off", GEMINI_API_KEY="AIzaFAKEFAKEFAKEFAKEFAKEFAKE")
    cfg = c.get("/api/config").json()
    assert cfg["ai_enabled"] is False and cfg["ai_available"] is False
    r = c.post("/api/ai/check", headers={"X-Gemini-Key": "AIzaFAKEFAKEFAKEFAKEFAKEFAKE"})
    assert r.status_code == 503

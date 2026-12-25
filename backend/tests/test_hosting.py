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


def test_ai_cost_and_monthly_cap(tmp_path):
    from types import SimpleNamespace as NS
    c, store = make_client(tmp_path, PODIUM_AI_MONTHLY_USD="0.01", GEMINI_API_KEY="AIzaFAKEFAKEFAKEFAKEFAKEFAKE")
    from app import gemini
    # 1 minute of audio (~1920 tokens) + 300 text tokens in, 500 out.
    u = NS(prompt_token_count=2220, prompt_tokens_details=[NS(modality="MediaModality.AUDIO", token_count=1920)],
           candidates_token_count=500, thoughts_token_count=0)
    cost = gemini.cost_usd(u)
    assert abs(cost - (300 * 1.50 + 1920 * 1.50 + 500 * 9.00) / 1e6) < 1e-12
    assert c.get("/api/config").json()["ai_available"] is True
    store.add_ai_spend(gemini._month(), 0.02)            # over the $0.01 cap
    assert gemini.budget_left() == 0
    assert c.get("/api/config").json()["ai_available"] is False
    with pytest.raises(gemini.GeminiError) as e:
        gemini.check()                                    # refused before any network call
    assert e.value.status == 429


def test_rename_bulk_delete_and_audio_range(tmp_path):
    c, store = make_client(tmp_path)
    uid = "u_1234567890abcdef"
    h = {"X-Podium-User": uid}
    store.store.put(f"users/{uid}/audio/sess0001.webm", b"0123456789", "audio/webm")
    store.save_session(uid, {
        "id": "sess0001", "created_at_ms": 1,
        "meta": {"mode": "topic", "pack": "executive", "title": "Old title"},
        "inputs": {}, "summary": {"title": "Old title"},
        "audio_key": f"users/{uid}/audio/sess0001.webm", "audio_type": "audio/webm",
    })
    r = c.patch("/api/sessions/sess0001", json={"title": "New title"}, headers=h)
    assert r.status_code == 200 and r.json()["title"] == "New title"
    assert store.load_session(uid, "sess0001")["meta"]["title"] == "New title"

    a1 = c.get("/api/sessions/sess0001/audio", headers={**h, "Range": "bytes=2-5"})
    assert a1.status_code == 206
    assert a1.content == b"2345"
    assert a1.headers["content-range"] == "bytes 2-5/10"

    d = c.delete("/api/sessions", headers=h)
    assert d.status_code == 200 and d.json()["deleted"] == 1
    assert c.get("/api/sessions", headers=h).json() == []
    assert store.store.get(f"users/{uid}/audio/sess0001.webm") is None

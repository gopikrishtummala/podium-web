"""Podium web API (FastAPI). Serves the built frontend too, so one Cloud Run service is the whole app.

Identity (v1): an anonymous per-browser id in the X-Podium-User header. It scopes storage, it is
not authentication; Firebase Auth replaces it before a public launch.
"""
from __future__ import annotations

import hashlib
import json
import logging
import secrets
import time
from datetime import datetime, timezone

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from . import analysis as A
from . import audio as AU
from . import gemini, report, store
from .config import settings
from .packs import MODES, PACKS, SAMPLE_SCRIPT

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("podium")

app = FastAPI(title="Podium", version="0.1.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(GZipMiddleware, minimum_size=2048)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"])


IAP_EMAIL = "x-goog-authenticated-user-email"   # "accounts.google.com:friend@gmail.com", set by IAP


@app.middleware("http")
async def identity(request: Request, call_next):
    """Behind IAP, the signed-in Google account is the user: its hashed email replaces the browser's
    anonymous id, so sessions are private to that account and follow it across devices."""
    raw = request.headers.get(IAP_EMAIL)
    path = request.url.path
    if raw:
        email = raw.split(":", 1)[-1].strip().lower()
        uid = "g_" + hashlib.sha256(email.encode()).hexdigest()[:40]
        hs = [(k, v) for k, v in request.scope["headers"] if k not in (b"x-podium-user",)]
        hs.append((b"x-podium-user", uid.encode()))
        request.scope["headers"] = hs
        if "u" in request.query_params:   # the audio route's ?u= must not override the account
            request.scope["query_string"] = b""
    elif settings.require_iap and path.startswith("/api/") and path != "/api/healthz":
        return JSONResponse({"detail": "Sign-in required."}, status_code=401)
    return await call_next(request)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    resp.headers.setdefault("Permissions-Policy", "microphone=(self), camera=()")
    return resp


def _uid(x_podium_user: str | None) -> str:
    if not x_podium_user or not store.valid_uid(x_podium_user):
        raise HTTPException(400, "Missing or invalid X-Podium-User header.")
    return x_podium_user


def _targets(low: int | None, high: int | None) -> tuple[int, int]:
    lo = low or A.TARGET_LOW_WPM
    hi = high or A.TARGET_HIGH_WPM
    if not (60 <= lo < hi <= 260):
        lo, hi = A.TARGET_LOW_WPM, A.TARGET_HIGH_WPM
    return lo, hi


@app.on_event("startup")
def _warm():
    # librosa/numba compile on first use (~seconds); pay it at boot, not on the first upload.
    import numpy as np
    try:
        AU.analyze((np.random.default_rng(0).standard_normal(AU.SR) * 0.05).astype("float32"))
    except Exception as e:
        log.warning("warm-up failed: %s", e)


@app.get("/api/healthz")
def healthz():
    return {"ok": True}


def _user_key(h: str | None) -> str | None:
    if not h or not settings.ai_enabled:
        return None
    k = h.strip()
    if not gemini.valid_key_shape(k):
        raise HTTPException(400, "That doesn't look like a Gemini API key.")
    return k


@app.post("/api/ai/check")
def ai_check(x_gemini_key: str | None = Header(None)):
    """Tests the user's key (or the server's credentials when no key is sent)."""
    ukey = _user_key(x_gemini_key)
    if not gemini.available(ukey):
        raise HTTPException(503, "No Gemini key set.")
    try:
        model = gemini.check(ukey)
    except Exception as e:
        g = gemini.explain(e)
        raise HTTPException(g.status if g.status in (400, 402, 403, 429) else 502, str(g))
    return {"ok": True, "model": model, "source": "user" if ukey else "server"}


@app.get("/api/config")
def config():
    return {
        "packs": PACKS, "modes": MODES, "sample_script": SAMPLE_SCRIPT,
        "ai_enabled": settings.ai_enabled, "ai_available": gemini.server_available(), "ai_source": ("vertex" if settings.use_vertex else "server") if gemini.server_available() else None, "daily_ai_limit": settings.daily_ai_limit,
        "max_seconds": settings.max_seconds,
        "defaults": {"target_low": A.TARGET_LOW_WPM, "target_high": A.TARGET_HIGH_WPM},
    }


_AUDIO_EXT = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3",
              "audio/wav": "wav", "audio/x-wav": "wav", "audio/aac": "aac"}


@app.post("/api/sessions")
def create_session(
    meta: str = Form(...),
    audio: UploadFile | None = File(None),
    browser_words: str | None = Form(None),
    typed_text: str | None = Form(None),
    x_podium_user: str | None = Header(None),
    x_gemini_key: str | None = Header(None),
):
    uid = _uid(x_podium_user)
    ukey = _user_key(x_gemini_key)
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if store.used_today(uid, day, "sessions") >= settings.daily_session_limit:
        raise HTTPException(429, f"Daily practice limit reached ({settings.daily_session_limit} sessions). Come back tomorrow.")
    try:
        m = json.loads(meta)
    except json.JSONDecodeError:
        raise HTTPException(400, "meta must be JSON")
    mode = m.get("mode")
    pack = m.get("pack")
    if mode not in MODES or pack not in PACKS:
        raise HTTPException(400, "Unknown mode or pack.")
    clean_meta = {
        "mode": mode, "pack": pack, "title": str(m.get("title", ""))[:120],
        "script": str(m.get("script") or "")[:20000] or None, "topic": str(m.get("topic") or "")[:600] or None,
        "questions": [str(q)[:400] for q in (m.get("questions") or [])][:12],
        "question_times_ms": [int(x) for x in (m.get("question_times_ms") or [])][:12],
        "target_seconds": int(m.get("target_seconds") or 0) or None,
    }
    low, high = _targets(m.get("target_low"), m.get("target_high"))
    sid = secrets.token_urlsafe(9)
    models: dict = {}
    audio_key = None

    if typed_text is not None and audio is None:
        toks = typed_text.split()
        if len(toks) < 5:
            raise HTTPException(422, "Type at least a few sentences.")
        words = [[w, i * 400, i * 400 + 400] for i, w in enumerate(toks)]
        inputs = {"source": "typed", "words": words, "duration_ms": max(len(toks) * 400, 5000), "pauses": None}
    else:
        if audio is None:
            raise HTTPException(400, "Send audio or typed_text.")
        data = audio.file.read(settings.max_upload_mb * 1024 * 1024 + 1)
        if len(data) > settings.max_upload_mb * 1024 * 1024:
            raise HTTPException(413, "Recording too large.")
        try:
            y = AU.decode(data)
        except Exception as e:
            log.warning("decode failed: %s", e)
            raise HTTPException(422, "Couldn't read that recording. Try again, or use another browser.")
        if len(y) > settings.max_seconds * AU.SR:
            y = y[: settings.max_seconds * AU.SR]
        t0 = time.time()
        ac = AU.analyze(y)
        log.info("acoustics %.1fs for %.1fs audio", time.time() - t0, len(y) / AU.SR)
        words: list = []
        source = "browser"
        if gemini.available(ukey) and ac.speech_ms > 400:
            try:
                hint = clean_meta["script"] or clean_meta["topic"] or " ".join(clean_meta["questions"]) or None
                segs, model = gemini.transcribe(AU.to_wav_bytes(y), hint, key=ukey)
                words = [list(w) for w in AU.place_words(segs, ac.voiced_regions, ac.duration_ms)]
                source = "gemini"
                models["transcribe"] = model
            except Exception as e:
                models["transcribe_error"] = str(gemini.explain(e))
                log.warning("gemini transcription failed, falling back to browser words: %s", models["transcribe_error"])
        if not words and browser_words:
            try:
                bw = json.loads(browser_words)
                words = [[str(w[0]), int(w[1]), int(w[2])] for w in bw if str(w[0]).strip()]
            except Exception:
                words = []
            source = "browser"
        if not words:
            raise HTTPException(422, "We didn't hear any words. Check the microphone and try again.")
        coverage = None
        if source == "browser" and mode != "script":
            exp = ac.speech_ms / 1000 * A.WORDS_PER_SPEECH_SECOND
            coverage = round(min(len(words) / exp, 1.0), 3) if ac.speech_ms >= 3000 else None
        inputs = {
            "source": source, "words": words, "duration_ms": ac.duration_ms, "pauses": [list(p) for p in ac.pauses],
            "speech_ms": ac.speech_ms, "pitch_hz": ac.pitch_hz, "rms_db": ac.rms_db, "frame_ms": AU.FRAME_MS,
            "spectro": ac.spectro, "coverage": coverage,
        }
        if m.get("save_audio", True):
            ctype = (audio.content_type or "audio/webm").split(";")[0]
            audio_key = f"users/{uid}/audio/{sid}.{_AUDIO_EXT.get(ctype, 'webm')}"
            store.store.put(audio_key, data, ctype)

    doc = {"id": sid, "created_at_ms": int(time.time() * 1000), "meta": clean_meta, "inputs": inputs,
           "audio_key": audio_key, "audio_type": (audio.content_type if audio else None), "models": models, "ai": None}
    rep = report.build(doc, low, high)
    doc["summary"] = report.summary(rep)
    store.save_session(uid, doc)
    store.increment(uid, day, "sessions")
    return rep


@app.get("/api/sessions")
def list_sessions(x_podium_user: str | None = Header(None)):
    return store.list_sessions(_uid(x_podium_user))


def _load(uid: str, sid: str) -> dict:
    if not store.valid_sid(sid):
        raise HTTPException(404, "Not found")
    d = store.load_session(uid, sid)
    if not d:
        raise HTTPException(404, "Not found")
    return d


@app.get("/api/sessions/{sid}")
def get_session(sid: str, low: int | None = None, high: int | None = None, x_podium_user: str | None = Header(None)):
    uid = _uid(x_podium_user)
    return report.build(_load(uid, sid), *_targets(low, high))


@app.delete("/api/sessions/{sid}")
def delete_session(sid: str, x_podium_user: str | None = Header(None)):
    uid = _uid(x_podium_user)
    _load(uid, sid)
    store.delete_session(uid, sid)
    return {"ok": True}


@app.get("/api/sessions/{sid}/audio")
def get_audio(sid: str, u: str | None = None, x_podium_user: str | None = Header(None)):
    # <audio src> can't send headers, so the id may come as ?u=.
    uid = _uid(x_podium_user or u)
    d = _load(uid, sid)
    if not d.get("audio_key"):
        raise HTTPException(404, "No audio saved for this session")
    data = store.store.get(d["audio_key"])
    if data is None:
        raise HTTPException(404, "Audio missing")
    ctype = (d.get("audio_type") or "audio/webm").split(";")[0]
    return Response(data, media_type=ctype, headers={"Cache-Control": "private, max-age=3600"})


class CoachRequest(BaseModel):
    tone: str = Field("executive")
    recent_focus: list[str] = Field(default_factory=list)
    low: int | None = None
    high: int | None = None


@app.post("/api/sessions/{sid}/coach")
def ai_coach(sid: str, body: CoachRequest, x_podium_user: str | None = Header(None), x_gemini_key: str | None = Header(None)):
    uid = _uid(x_podium_user)
    ukey = _user_key(x_gemini_key)
    if not gemini.available(ukey):
        raise HTTPException(503, "AI coaching needs a Gemini key. Add yours in Settings.")
    d = _load(uid, sid)
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if not ukey and store.used_today(uid, day, "ai") >= settings.daily_ai_limit:
        raise HTTPException(429, f"Daily AI coaching limit reached ({settings.daily_ai_limit}/day). Your measured coaching is still here.")
    tone = body.tone if body.tone in gemini.TONES else "executive"
    rep = report.build(d, *_targets(body.low, body.high))
    try:
        ai = gemini.coach(rep, PACKS[d["meta"]["pack"]], tone, [n[:240] for n in body.recent_focus[:3]], key=ukey)
    except Exception as e:
        g = gemini.explain(e)
        log.warning("coach failed: %s", g)
        raise HTTPException(g.status if g.status in (400, 402, 403, 429) else 502, str(g))
    if not ukey:
        store.increment(uid, day, "ai")
    d["ai"] = ai
    d.setdefault("summary", {})["has_ai"] = True
    store.save_session(uid, d)
    return ai


# ------------------------------------------------------------------ frontend (built SPA)

@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    root = settings.static_dir
    if path.startswith("api/"):
        return JSONResponse({"detail": "Not found"}, status_code=404)
    if not root.exists():
        return JSONResponse({"detail": "Frontend not built. Run npm run build in frontend/."}, status_code=404)
    f = (root / path).resolve()
    if path and f.is_file() and root.resolve() in f.parents:
        cache = "public, max-age=31536000, immutable" if "/assets/" in f.as_posix() else "no-cache"
        return FileResponse(f, headers={"Cache-Control": cache})
    return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})

"""Podium web API (FastAPI). Serves the built frontend too, so one Cloud Run service is the whole app.

Identity (v1): an anonymous per-browser id in the X-Podium-User header. It scopes storage, it is
not authentication; Firebase Auth replaces it before a public launch.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import secrets
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from . import analysis as A
from . import gemini, report, store
from .config import settings
from .packs import MODES, PACKS, SAMPLE_SCRIPT

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("podium")


def _warmup_audio():
    # Import librosa/numba and compile kernels in the background so /, /api/config, and /api/sessions
    # respond immediately on cold start instead of blocking behind ~10s of audio JIT compilation.
    try:
        import numpy as np
        from . import audio as AU
        AU.analyze((np.random.default_rng(0).standard_normal(AU.SR) * 0.05).astype("float32"))
        log.info("audio warm-up ready")
    except Exception as e:
        log.warning("warm-up failed: %s", e)


@asynccontextmanager
async def _lifespan(_: FastAPI):
    threading.Thread(target=_warmup_audio, daemon=True).start()
    yield


app = FastAPI(title="Podium", version="0.1.0", docs_url="/api/docs", openapi_url="/api/openapi.json", lifespan=_lifespan)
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
def config(request: Request):
    raw = request.headers.get(IAP_EMAIL)
    return {
        "user_email": raw.split(":", 1)[-1] if raw else None,
        "packs": PACKS, "modes": MODES, "sample_script": SAMPLE_SCRIPT,
        "ai_enabled": settings.ai_enabled, "ai_available": gemini.server_available() and gemini.budget_left() > 0, "ai_source": ("vertex" if settings.use_vertex else "server") if gemini.server_available() else None, "daily_ai_limit": settings.daily_ai_limit,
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
        "subtrack": str(m.get("subtrack") or "")[:40] or None,
        "audience": str(m.get("audience") or "")[:60] or None,
    }
    low, high = _targets(m.get("target_low"), m.get("target_high"))
    sid = secrets.token_urlsafe(9)
    models: dict = {}
    audio_key = None
    audio_sha = None

    if typed_text is not None and audio is None:
        toks = typed_text.split()
        if len(toks) < 5:
            raise HTTPException(422, "Type at least a few sentences.")
        words = [[w, i * 400, i * 400 + 400] for i, w in enumerate(toks)]
        inputs = {"source": "typed", "words": words, "duration_ms": max(len(toks) * 400, 5000), "pauses": None}
    else:
        if audio is None:
            raise HTTPException(400, "Send audio or typed_text.")
        from . import audio as AU
        data = audio.file.read(settings.max_upload_mb * 1024 * 1024 + 1)
        if len(data) > settings.max_upload_mb * 1024 * 1024:
            raise HTTPException(413, "Recording too large.")
        audio_sha = hashlib.sha256(data).hexdigest()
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
            cached_tx = store.get_cache("transcribe", audio_sha)
            if cached_tx and cached_tx.get("words"):
                words = cached_tx["words"]
                source = "gemini"
                models["transcribe"] = f"{cached_tx.get('model', 'gemini')} (cached)"
            else:
                try:
                    from concurrent.futures import ThreadPoolExecutor
                    hint = clean_meta["script"] or clean_meta["topic"] or " ".join(clean_meta["questions"]) or None
                    au_chunks = AU.split_chunks(y, ac.pauses, ac.duration_ms)
                    def _tx(item):
                        cs, ce, wav = item
                        segs_c, mod = gemini.transcribe(wav, hint, key=ukey)
                        fixed_c = []
                        for sg in segs_c:
                            s_ms = min(ce, max(cs, cs + sg["start_ms"]))
                            e_ms = min(ce, max(s_ms, cs + sg["end_ms"]))
                            fixed_c.append({"text": sg["text"], "start_ms": s_ms, "end_ms": e_ms})
                        return fixed_c, mod
                    if len(au_chunks) == 1:
                        segs, model = _tx(au_chunks[0])
                    else:
                        with ThreadPoolExecutor(max_workers=min(4, len(au_chunks))) as pool:
                            res = list(pool.map(_tx, au_chunks))
                        segs = [sg for chunk_segs, _ in res for sg in chunk_segs]
                        model = res[0][1] if res else settings.transcribe_model
                    words = [list(w) for w in AU.place_words(segs, ac.voiced_regions, ac.duration_ms)]
                    source = "gemini"
                    models["transcribe"] = model
                    store.put_cache("transcribe", audio_sha, {"words": words, "model": model})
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
           "audio_key": audio_key, "audio_sha256": audio_sha, "audio_type": (audio.content_type if audio else None), "models": models, "ai": None}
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


class RenameRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


@app.patch("/api/sessions/{sid}")
def rename_session(sid: str, body: RenameRequest, x_podium_user: str | None = Header(None)):
    uid = _uid(x_podium_user)
    d = _load(uid, sid)
    title = body.title.strip()[:120]
    if not title:
        raise HTTPException(400, "Title cannot be empty.")
    d.setdefault("meta", {})["title"] = title
    d.setdefault("summary", {})["title"] = title
    store.save_session(uid, d)
    return {"ok": True, "title": title}


@app.delete("/api/sessions/{sid}")
def delete_session(sid: str, x_podium_user: str | None = Header(None)):
    uid = _uid(x_podium_user)
    _load(uid, sid)
    store.delete_session(uid, sid)
    return {"ok": True}


@app.delete("/api/sessions")
def delete_all_sessions(x_podium_user: str | None = Header(None)):
    uid = _uid(x_podium_user)
    deleted = store.delete_all_sessions(uid)
    return {"ok": True, "deleted": deleted}


@app.get("/api/sessions/{sid}/audio")
def get_audio(sid: str, request: Request, u: str | None = None, x_podium_user: str | None = Header(None)):
    # <audio src> can't send headers, so the id may come as ?u=.
    uid = _uid(x_podium_user or u)
    d = _load(uid, sid)
    if not d.get("audio_key"):
        raise HTTPException(404, "No audio saved for this session")
    data = store.store.get(d["audio_key"])
    if data is None:
        raise HTTPException(404, "Audio missing")
    ctype = (d.get("audio_type") or "audio/webm").split(";")[0]
    total = len(data)
    base_headers = {"Cache-Control": "private, max-age=3600", "Accept-Ranges": "bytes"}
    rng = request.headers.get("range")
    if rng:
        m = re.match(r"bytes=(\d*)-(\d*)", rng.strip())
        if m:
            start = int(m.group(1)) if m.group(1) else 0
            end = int(m.group(2)) if m.group(2) else total - 1
            if start >= total or end < start:
                return Response(status_code=416, headers={"Content-Range": f"bytes */{total}"})
            end = min(end, total - 1)
            chunk = data[start : end + 1]
            return Response(
                chunk,
                status_code=206,
                media_type=ctype,
                headers={**base_headers, "Content-Range": f"bytes {start}-{end}/{total}", "Content-Length": str(len(chunk))},
            )
    return Response(data, media_type=ctype, headers={**base_headers, "Content-Length": str(total)})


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
    tone = body.tone if body.tone in gemini.TONES else "executive"
    rep = report.build(d, *_targets(body.low, body.high))
    recent = [n[:240] for n in body.recent_focus[:3]]
    coach_key = hashlib.sha256(json.dumps({
        "audio": d.get("audio_sha256") or "",
        "transcript": rep["transcript"],
        "pack": d["meta"]["pack"],
        "subtrack": d["meta"].get("subtrack") or "",
        "audience": d["meta"].get("audience") or "",
        "tone": tone,
        "recent": recent,
    }, sort_keys=True).encode()).hexdigest()
    cached_ai = store.get_cache("coach", coach_key)
    if cached_ai:
        d["ai"] = cached_ai
        d.setdefault("summary", {})["has_ai"] = True
        store.save_session(uid, d)
        return cached_ai
    if not ukey and store.used_today(uid, day, "ai") >= settings.daily_ai_limit:
        raise HTTPException(429, f"Daily AI coaching limit reached ({settings.daily_ai_limit}/day). Your measured coaching is still here.")
    pack_cfg = PACKS[d["meta"]["pack"]]
    sub = d["meta"].get("subtrack")
    if sub and sub in pack_cfg.get("tracks", {}):
        tr = pack_cfg["tracks"][sub]
        pack_cfg = {**pack_cfg, "label": f"{pack_cfg['label']} · {tr['label']}", "blurb": tr["blurb"], "rubric": tr["rubric"]}
    try:
        ai = gemini.coach(rep, pack_cfg, tone, recent, key=ukey)
    except Exception as e:
        g = gemini.explain(e)
        log.warning("coach failed: %s", g)
        raise HTTPException(g.status if g.status in (400, 402, 403, 429) else 502, str(g))
    if not ukey:
        store.increment(uid, day, "ai")
    store.put_cache("coach", coach_key, ai)
    d["ai"] = ai
    d.setdefault("summary", {})["has_ai"] = True
    store.save_session(uid, d)
    return ai


@app.post("/api/sessions/{sid}/script")
def ai_script(sid: str, body: CoachRequest, x_podium_user: str | None = Header(None), x_gemini_key: str | None = Header(None)):
    uid = _uid(x_podium_user)
    ukey = _user_key(x_gemini_key)
    if not gemini.available(ukey):
        raise HTTPException(503, "AI script generation needs a Gemini key. Add yours in Settings.")
    d = _load(uid, sid)
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    tone = body.tone if body.tone in gemini.TONES else "executive"
    rep = report.build(d, *_targets(body.low, body.high))
    script_key = hashlib.sha256(json.dumps({
        "audio": d.get("audio_sha256") or "",
        "transcript": rep["transcript"],
        "pack": d["meta"]["pack"],
        "subtrack": d["meta"].get("subtrack") or "",
        "audience": d["meta"].get("audience") or "",
        "tone": tone,
    }, sort_keys=True).encode()).hexdigest()
    cached = store.get_cache("script", script_key)
    if cached:
        d["ai_script"] = cached
        store.save_session(uid, d)
        return cached
    if not ukey and store.used_today(uid, day, "ai") >= settings.daily_ai_limit:
        raise HTTPException(429, f"Daily AI limit reached ({settings.daily_ai_limit}/day). Try again tomorrow.")
    pack_cfg = PACKS[d["meta"]["pack"]]
    sub = d["meta"].get("subtrack")
    if sub and sub in pack_cfg.get("tracks", {}):
        tr = pack_cfg["tracks"][sub]
        pack_cfg = {**pack_cfg, "label": f"{pack_cfg['label']} · {tr['label']}", "blurb": tr["blurb"], "rubric": tr["rubric"]}
    try:
        res = gemini.rewrite_script(rep, pack_cfg, tone, key=ukey)
    except Exception as e:
        g = gemini.explain(e)
        log.warning("script rewrite failed: %s", g)
        raise HTTPException(g.status if g.status in (400, 402, 403, 429) else 502, str(g))
    if not ukey:
        store.increment(uid, day, "ai")
    store.put_cache("script", script_key, res)
    d["ai_script"] = res
    store.save_session(uid, d)
    return res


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

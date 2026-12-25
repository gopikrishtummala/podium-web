"""Builds the full report the frontend draws from stored session inputs (SessionAnalyzer.build)."""
from __future__ import annotations

from . import analysis as A
from .packs import MODES


def build(doc: dict, low: int = A.TARGET_LOW_WPM, high: int = A.TARGET_HIGH_WPM) -> dict:
    inp = doc["inputs"]
    meta = doc["meta"]
    typed = inp["source"] == "typed"
    words = [tuple(w) for w in inp["words"]]
    duration = int(inp["duration_ms"])
    if not typed and duration > 0 and words and words[-1][2] > duration + 500:
        scale = duration / max(words[-1][2], 1)
        words = [(w, int(s * scale), max(int(e * scale), int(s * scale) + 1)) for w, s, e in words]
    toks = A.tokenize_timed(words)
    pauses = None if typed or inp.get("pauses") is None else [tuple(p) for p in inp["pauses"]]

    alignment = None
    if meta["mode"] == "script" and meta.get("script"):
        alignment = A.align_script(meta["script"], toks, low, high)

    if toks:
        span_ms = max(toks[-1].end_ms - toks[0].start_ms, 1)
    else:
        span_ms = duration
    wpm_from_anchors = bool(alignment and alignment.get("script_wpm"))
    if typed:
        wpm = 0
    elif wpm_from_anchors:
        wpm = alignment["script_wpm"]
    else:
        wpm = int(len(toks) * 60000 / span_ms) if span_ms >= 5000 else 0

    chs = A.chunks(toks, pauses, low, high)
    fspans = A.filler_spans(toks)
    fcounts = A.count_by_phrase(fspans)
    minutes = max(duration / 60000, 1 / 60)
    fpm = sum(fcounts.values()) / minutes
    w = A.wording(toks, duration if duration > 0 else None)
    l = A.listenability(toks, chs, approximate=pauses is None)
    coverage = inp.get("coverage")
    sc = A.score(wpm, fpm, next(iter(fcounts), None), sum(1 for c in chs if c.pause_before_ms >= A.LONG_PAUSE_MS),
                 w, l, chs, low, high, coverage, wpm_from_anchors)
    pitch = None if typed else A.pitch_stats(inp.get("pitch_hz") or [])
    lsd = None if typed else A.loudness_sd(inp.get("rms_db") or [])
    note = A.confidence_note(typed, wpm, alignment["coverage"] if alignment else None, coverage)
    coach = A.coaching(
        wpm=wpm, typed=typed, low=low, high=high, sub=sc["sub"], fpm=fpm, top_filler=next(iter(fcounts), None),
        mid_ratio=l.mid_clause_pause_ratio, long_pauses=sum(1 for c in chs if c.pause_before_ms >= A.LONG_PAUSE_MS),
        hedge_total=w.hedge_total, hedges_per_100=w.hedges_per_100, top_hedge=next(iter(w.hedge_counts), None),
        pitch=pitch, confidence_note=note,
    )
    paces = [c.wpm for c in chs if c.word_count >= 4]
    pace_sd = None
    if len(paces) >= 3:
        m = sum(paces) / len(paces)
        pace_sd = round((sum((p - m) ** 2 for p in paces) / len(paces)) ** 0.5, 1)

    # Voice-coach extras: melody at phrase ends, last words, notes used, pace variety (guides).
    pe = A.phrase_endings(chs, inp.get("pitch_hz") or [], inp.get("rms_db") or [], inp.get("frame_ms", 32),
                          [tuple(p) for p in inp["pauses"]] if inp.get("pauses") else None) if not typed else None
    notes = None if typed else A.notes_used(inp.get("pitch_hz") or [])
    extra = [] if typed else A.voice_readings(pe, notes, pace_sd)
    coach["readings"] += extra
    if coach["try_next"]["metric"] is None or coach["try_next"]["title"] == "Keep this up":
        tries = [r for r in extra if r["band"] == "try"]
        if tries:
            r = max(tries, key=lambda r: A.VOICE_WEIGHT[r["metric"]] * (100 - r["score"]))
            t, b = A.voice_try_note(r, pe, notes)
            coach["try_next"] = {"metric": r["metric"], "title": t, "body": b}
    coach["also_try"] = []
    for r in sorted([r for r in extra if r["band"] == "try" and r["metric"] != coach["try_next"]["metric"]],
                    key=lambda r: -A.VOICE_WEIGHT[r["metric"]] * (100 - r["score"]))[:1]:
        t, b = A.voice_try_note(r, pe, notes)
        coach["also_try"].append({"metric": r["metric"], "title": t, "body": b})

    # Which question each token answers (Q&A mode).
    qtimes = meta.get("question_times_ms") or []
    qidx = []
    for t in toks:
        k = 0
        for i, qt in enumerate(qtimes):
            if t.start_ms >= qt:
                k = i
        qidx.append(k)

    flags = A.span_dicts(fspans) + A.span_dicts(w.spans)
    return {
        "id": doc["id"], "created_at_ms": doc["created_at_ms"], "meta": meta | {"mode_label": MODES[meta["mode"]]["label"]},
        "typed": typed, "source": inp["source"], "duration_ms": duration, "target_low": low, "target_high": high,
        "transcript": " ".join(w[0] for w in words),
        "tokens": [{"raw": t.raw, "norm": t.norm, "s": t.start_ms, "e": t.end_ms, "es": t.ends_sentence,
                    "ec": t.ends_clause, "q": qidx[i] if qtimes else None} for i, t in enumerate(toks)],
        "chunks": [{"first": c.first, "last": c.last, "start_ms": c.start_ms, "end_ms": c.end_ms,
                    "pause_before_ms": c.pause_before_ms, "wpm": c.wpm, "band": c.band,
                    "ends_clause": c.ends_clause} for c in chs],
        "flags": flags,
        "metrics": {
            "wpm": wpm, "word_count": len(toks), "fillers_per_minute": round(fpm, 2), "filler_counts": fcounts,
            "filler_total": sum(fcounts.values()),
            "hedge_counts": w.hedge_counts, "hedge_total": w.hedge_total, "weak_opener_total": w.weak_opener_total,
            "weak_opener_counts": w.weak_opener_counts, "repeat_total": w.repeat_total,
            "signpost_total": w.signpost_total, "signpost_counts": w.signpost_counts,
            "mean_sentence_length": round(w.mean_sentence_length, 1), "long_sentences": w.long_sentence_count,
            "mattr": round(w.mattr, 3), "elf_mean": round(l.elf_mean, 1), "mean_length_of_run": round(l.mean_length_of_run, 1),
            "phonation_time_ratio": round(l.phonation_time_ratio, 3), "pause_count": l.pause_count,
            "pauses_per_minute": round(l.pauses_per_minute, 1), "mid_clause_pause_ratio": l.mid_clause_pause_ratio,
            "long_pauses": sum(1 for c in chs if c.pause_before_ms >= A.LONG_PAUSE_MS),
            "pace_variation": pace_sd, "loudness_sd": round(lsd, 1) if lsd else None,
            "speech_ms": inp.get("speech_ms"), "pauses_approximate": l.approximate,
        },
        "voice": {"endings": pe, "notes_used": notes} if pe else None,
        "score": sc, "coaching": coach, "pitch": pitch, "coverage": coverage, "alignment": alignment,
        "pace_series": A.pace_series(toks, duration),
        "pitch_hz": inp.get("pitch_hz") or [], "rms_db": inp.get("rms_db") or [], "frame_ms": inp.get("frame_ms", 32),
        "pauses": inp.get("pauses") or [], "spectro": inp.get("spectro") or [], "spectro_step_ms": 128,
        "ai": doc.get("ai"), "ai_script": doc.get("ai_script"), "has_audio": bool(doc.get("audio_key")), "models": doc.get("models", {}),
    }


def summary(rep: dict) -> dict:
    m = rep["metrics"]
    meta = rep["meta"]
    return {
        "mode": meta["mode"], "pack": meta["pack"], "title": meta.get("title") or meta["mode_label"],
        "duration_ms": rep["duration_ms"], "wpm": m["wpm"], "overall": rep["score"]["overall"],
        "ease": rep["score"]["ease"], "fillers_per_minute": m["fillers_per_minute"],
        "liveliness": rep["pitch"]["liveliness"] if rep["pitch"] else None,
        "sub": rep["score"]["sub"], "typed": rep["typed"], "has_ai": bool(rep.get("ai")),
        "focus": rep["coaching"]["try_next"]["title"],
    }

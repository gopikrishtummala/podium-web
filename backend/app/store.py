"""Session storage: one JSON document and one audio clip per session, grouped per user.

Local runs use a folder; Cloud Run uses a GCS bucket (set PODIUM_BUCKET). The layout is the same:
  users/<uid>/sessions/<sid>.json     inputs + summary + AI coaching
  users/<uid>/audio/<sid>.<ext>       the original recording
  users/<uid>/usage/<yyyy-mm-dd>.json daily AI call counter
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from .config import settings

_UID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
_SID = re.compile(r"^[A-Za-z0-9_-]{6,64}$")


def valid_uid(uid: str) -> bool:
    return bool(uid and _UID.match(uid))


def valid_sid(sid: str) -> bool:
    return bool(sid and _SID.match(sid))


class LocalStore:
    def __init__(self, root: Path):
        self.root = root

    def _p(self, key: str) -> Path:
        return self.root / key

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        p = self._p(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(p.suffix + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(p)

    def get(self, key: str) -> bytes | None:
        p = self._p(key)
        return p.read_bytes() if p.exists() else None

    def delete(self, key: str) -> None:
        p = self._p(key)
        if p.exists():
            p.unlink()

    def list(self, prefix: str) -> list[str]:
        d = self._p(prefix)
        if not d.exists():
            return []
        return [f"{prefix}{f.name}" for f in d.iterdir() if f.is_file() and not f.name.endswith(".tmp")]


class GcsStore:
    def __init__(self, bucket: str):
        from google.cloud import storage
        self.bucket = storage.Client().bucket(bucket)

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        self.bucket.blob(key).upload_from_string(data, content_type=content_type)

    def get(self, key: str) -> bytes | None:
        b = self.bucket.blob(key)
        try:
            return b.download_as_bytes()
        except Exception:
            return None

    def delete(self, key: str) -> None:
        try:
            self.bucket.blob(key).delete()
        except Exception:
            pass

    def list(self, prefix: str) -> list[str]:
        return [b.name for b in self.bucket.list_blobs(prefix=prefix)]


store = GcsStore(settings.bucket) if settings.bucket else LocalStore(settings.storage_dir)


def save_session(uid: str, doc: dict) -> None:
    store.put(f"users/{uid}/sessions/{doc['id']}.json", json.dumps(doc, separators=(",", ":")).encode(), "application/json")


def load_session(uid: str, sid: str) -> dict | None:
    raw = store.get(f"users/{uid}/sessions/{sid}.json")
    return json.loads(raw) if raw else None


def list_sessions(uid: str) -> list[dict]:
    from concurrent.futures import ThreadPoolExecutor
    keys = [k for k in store.list(f"users/{uid}/sessions/") if k.endswith(".json")]
    if not keys:
        return []

    def _read(k: str):
        raw = store.get(k)
        if not raw:
            return None
        try:
            d = json.loads(raw)
            return d.get("summary", {}) | {"id": d["id"], "created_at_ms": d["created_at_ms"]}
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=min(8, len(keys))) as pool:
        out = [r for r in pool.map(_read, keys) if r is not None]
    return sorted(out, key=lambda s: -s["created_at_ms"])


def delete_session(uid: str, sid: str) -> None:
    d = load_session(uid, sid)
    if d and d.get("audio_key"):
        store.delete(d["audio_key"])
    store.delete(f"users/{uid}/sessions/{sid}.json")


def delete_all_sessions(uid: str) -> int:
    """Deletes all session JSONs and audio files for [uid]. Returns count deleted."""
    deleted = 0
    for key in store.list(f"users/{uid}/sessions/"):
        if key.endswith(".json"):
            store.delete(key)
            deleted += 1
    for key in store.list(f"users/{uid}/audio/"):
        store.delete(key)
    return deleted


def used_today(uid: str, day: str, kind: str = "ai") -> int:
    raw = store.get(f"users/{uid}/usage/{day}.json")
    return json.loads(raw).get(kind, 0) if raw else 0


def increment(uid: str, day: str, kind: str = "ai") -> None:
    raw = store.get(f"users/{uid}/usage/{day}.json")
    d = json.loads(raw) if raw else {}
    d[kind] = d.get(kind, 0) + 1
    store.put(f"users/{uid}/usage/{day}.json", json.dumps(d).encode(), "application/json")


# ---- Server-paid AI spend, per calendar month (UTC). Read-modify-write: with a handful of users
# a lost update costs a fraction of a cent, so no locking.
def ai_spend(month: str) -> float:
    raw = store.get(f"usage/ai-spend/{month}.json")
    return float(json.loads(raw).get("usd", 0.0)) if raw else 0.0


def add_ai_spend(month: str, usd: float, calls: int = 1) -> float:
    raw = store.get(f"usage/ai-spend/{month}.json")
    d = json.loads(raw) if raw else {}
    d["usd"] = round(float(d.get("usd", 0.0)) + usd, 6)
    d["calls"] = int(d.get("calls", 0)) + calls
    store.put(f"usage/ai-spend/{month}.json", json.dumps(d).encode(), "application/json")
    return d["usd"]


def get_cache(kind: str, key_hash: str) -> dict | None:
    if not re.fullmatch(r"[0-9a-f]{32,64}", key_hash or ""):
        return None
    raw = store.get(f"cache/{kind}/{key_hash}.json")
    try:
        return json.loads(raw) if raw else None
    except Exception:
        return None


def put_cache(kind: str, key_hash: str, doc: dict) -> None:
    if not re.fullmatch(r"[0-9a-f]{32,64}", key_hash or ""):
        return
    store.put(f"cache/{kind}/{key_hash}.json", json.dumps(doc, separators=(",", ":")).encode(), "application/json")

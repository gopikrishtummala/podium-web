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
    out = []
    for key in store.list(f"users/{uid}/sessions/"):
        if not key.endswith(".json"):
            continue
        raw = store.get(key)
        if raw:
            d = json.loads(raw)
            out.append(d.get("summary", {}) | {"id": d["id"], "created_at_ms": d["created_at_ms"]})
    return sorted(out, key=lambda s: -s["created_at_ms"])


def delete_session(uid: str, sid: str) -> None:
    d = load_session(uid, sid)
    if d and d.get("audio_key"):
        store.delete(d["audio_key"])
    store.delete(f"users/{uid}/sessions/{sid}.json")


def used_today(uid: str, day: str, kind: str = "ai") -> int:
    raw = store.get(f"users/{uid}/usage/{day}.json")
    return json.loads(raw).get(kind, 0) if raw else 0


def increment(uid: str, day: str, kind: str = "ai") -> None:
    raw = store.get(f"users/{uid}/usage/{day}.json")
    d = json.loads(raw) if raw else {}
    d[kind] = d.get(kind, 0) + 1
    store.put(f"users/{uid}/usage/{day}.json", json.dumps(d).encode(), "application/json")

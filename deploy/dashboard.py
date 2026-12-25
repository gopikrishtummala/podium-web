"""CLI usage dashboard for Podium (Cloud Run + IAP + GCS, or local storage).

Usage:
  python deploy/dashboard.py
  python deploy/dashboard.py --user alice@gmail.com --limit 20
  python deploy/dashboard.py --local
  python deploy/dashboard.py --json
"""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys


def _uid_for_email(email: str) -> str:
    return "g_" + hashlib.sha256(email.strip().lower().encode()).hexdigest()[:40]


def _gcloud(*args: str) -> str:
    exe = shutil.which("gcloud") or "gcloud"
    res = subprocess.run([exe, *args], capture_output=True, text=True, check=False)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.strip() or f"gcloud {' '.join(args)} failed")
    return res.stdout


def _gcloud_json(*args: str):
    out = _gcloud(*args, "--format=json")
    return json.loads(out) if out.strip() else None


def _fmt_dur(ms: int) -> str:
    s = max(0, round(ms / 1000))
    m, sec = divmod(s, 60)
    h, m = divmod(m, 60)
    return f"{h}h {m:02d}m" if h else f"{m}m {sec:02d}s"


def _fmt_ts(ms: int | None) -> str:
    if not ms:
        return "never"
    dt = datetime.fromtimestamp(ms / 1000, tz=timezone.utc).astimezone()
    return dt.strftime("%Y-%m-%d %H:%M")


def _load_gcs(project: str, region: str, service: str, bucket: str):
    iap_emails: list[str] = []
    try:
        pol = _gcloud_json(
            "iap", "web", "get-iam-policy",
            "--resource-type=cloud-run", f"--service={service}",
            f"--region={region}", f"--project={project}",
        )
        for b in (pol or {}).get("bindings", []):
            if b.get("role") == "roles/iap.httpsResourceAccessor":
                for m in b.get("members", []):
                    if m.startswith("user:"):
                        iap_emails.append(m.split(":", 1)[1].lower())
    except Exception:
        pass

    svc_info = {}
    try:
        svc = _gcloud_json("run", "services", "describe", service, f"--region={region}", f"--project={project}")
        svc_info = {
            "url": svc.get("status", {}).get("url", ""),
            "revision": svc.get("status", {}).get("latestReadyRevisionName", ""),
        }
    except Exception:
        pass

    try:
        raw_list = _gcloud("storage", "ls", f"gs://{bucket}/**", f"--project={project}")
        blobs = [line.strip() for line in raw_list.splitlines() if line.strip() and not line.strip().endswith(":")]
    except Exception:
        blobs = []

    month = datetime.now(timezone.utc).strftime("%Y-%m")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    spend_blob = f"gs://{bucket}/usage/ai-spend/{month}.json"
    session_blobs = [b for b in blobs if "/sessions/" in b and b.endswith(".json")]
    usage_blobs = [b for b in blobs if "/usage/" in b and b.endswith(f"/{today}.json")]

    to_fetch = list(session_blobs) + list(usage_blobs)
    if spend_blob in blobs:
        to_fetch.append(spend_blob)

    fetched: dict[str, dict] = {}
    def _cat(uri: str):
        try:
            return uri, json.loads(_gcloud("storage", "cat", uri, f"--project={project}"))
        except Exception:
            return uri, None

    with ThreadPoolExecutor(max_workers=8) as pool:
        for uri, data in pool.map(_cat, to_fetch):
            if data is not None:
                fetched[uri] = data

    ai_spend = fetched.get(spend_blob, {})
    sessions = []
    for uri in session_blobs:
        doc = fetched.get(uri)
        if not doc:
            continue
        # gs://<bucket>/users/<uid>/sessions/<sid>.json
        parts = uri.split("/")
        uid = parts[parts.index("users") + 1] if "users" in parts else "unknown"
        sessions.append((uid, doc))

    today_usage: dict[str, dict] = {}
    for uri in usage_blobs:
        doc = fetched.get(uri)
        if not doc:
            continue
        parts = uri.split("/")
        uid = parts[parts.index("users") + 1] if "users" in parts else "unknown"
        today_usage[uid] = doc

    return {
        "source": f"gs://{bucket}",
        "project": project,
        "service": svc_info,
        "iap_emails": sorted(set(iap_emails)),
        "ai_spend": ai_spend,
        "month": month,
        "today": today,
        "sessions": sessions,
        "today_usage": today_usage,
    }


def _load_local(root: Path):
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    spend_file = root / "usage" / "ai-spend" / f"{month}.json"
    ai_spend = json.loads(spend_file.read_text(encoding="utf-8")) if spend_file.exists() else {}
    sessions = []
    today_usage: dict[str, dict] = {}
    users_dir = root / "users"
    if users_dir.exists():
        for udir in users_dir.iterdir():
            if not udir.is_dir():
                continue
            uid = udir.name
            sdir = udir / "sessions"
            if sdir.exists():
                for sf in sdir.glob("*.json"):
                    try:
                        sessions.append((uid, json.loads(sf.read_text(encoding="utf-8"))))
                    except Exception:
                        pass
            ufile = udir / "usage" / f"{today}.json"
            if ufile.exists():
                try:
                    today_usage[uid] = json.loads(ufile.read_text(encoding="utf-8"))
                except Exception:
                    pass
    return {
        "source": str(root),
        "project": "local",
        "service": {},
        "iap_emails": [],
        "ai_spend": ai_spend,
        "month": month,
        "today": today,
        "sessions": sessions,
        "today_usage": today_usage,
    }


def _table(headers: list[str], rows: list[list[str]]) -> str:
    widths = [len(h) for h in headers]
    for r in rows:
        for i, c in enumerate(r):
            widths[i] = max(widths[i], len(c))
    fmt = "  ".join(f"{{:<{w}}}" for w in widths)
    sep = "  ".join("-" * w for w in widths)
    lines = [fmt.format(*headers), sep]
    for r in rows:
        lines.append(fmt.format(*r))
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(description="Podium CLI usage dashboard")
    ap.add_argument("--project", default="", help="GCP project ID (defaults to active gcloud project)")
    ap.add_argument("--region", default="us-central1")
    ap.add_argument("--service", default="podium")
    ap.add_argument("--bucket", default="", help="GCS bucket (defaults to <project>-podium-data)")
    ap.add_argument("--limit", type=int, default=12, help="Recent sessions to show")
    ap.add_argument("--user", default="", help="Filter by email or uid")
    ap.add_argument("--local", action="store_true", help="Inspect local ./storage instead of GCS")
    ap.add_argument("--json", action="store_true", help="Output JSON")
    args = ap.parse_args()

    if args.local:
        root = Path(__file__).resolve().parent.parent / "storage"
        data = _load_local(root)
    else:
        project = args.project or _gcloud("config", "get-value", "project").strip()
        if not project:
            print("Error: pass --project <GCP_PROJECT_ID> or set a default gcloud project.", file=sys.stderr)
            return 2
        bucket = args.bucket or f"{project}-podium-data"
        data = _load_gcs(project, args.region, args.service, bucket)

    email_by_uid = {_uid_for_email(e): e for e in data["iap_emails"]}
    all_uids = set(email_by_uid.keys()) | {uid for uid, _ in data["sessions"]} | set(data["today_usage"].keys())

    user_rows = []
    session_list = []
    for uid, doc in data["sessions"]:
        meta = doc.get("meta", {})
        summ = doc.get("summary", {})
        duration_ms = int(doc.get("duration_ms") or summ.get("duration_ms") or 0)
        created = int(doc.get("created_at_ms") or 0)
        overall = summ.get("overall")
        wpm = summ.get("wpm")
        has_ai = bool(doc.get("ai") or summ.get("has_ai"))
        pack = meta.get("pack", "?")
        if meta.get("subtrack"):
            pack = f"{pack}/{meta['subtrack']}"
        session_list.append({
            "uid": uid,
            "user": email_by_uid.get(uid, uid[:14]),
            "created_at_ms": created,
            "pack": pack,
            "mode": meta.get("mode", "?"),
            "title": meta.get("title") or "(untitled)",
            "duration_ms": duration_ms,
            "wpm": wpm,
            "overall": overall,
            "has_ai": has_ai,
        })

    if args.user:
        q = args.user.strip().lower()
        target_uid = _uid_for_email(q) if "@" in q else q
        all_uids = {u for u in all_uids if u == target_uid or email_by_uid.get(u, "").lower() == q}
        session_list = [s for s in session_list if s["uid"] in all_uids]

    for uid in sorted(all_uids, key=lambda u: email_by_uid.get(u, "zzz" + u)):
        usess = [s for s in session_list if s["uid"] == uid]
        total_ms = sum(s["duration_ms"] for s in usess)
        scores = [s["overall"] for s in usess if isinstance(s["overall"], (int, float))]
        avg_score = f"{round(sum(scores) / len(scores))}" if scores else "—"
        last_ms = max((s["created_at_ms"] for s in usess), default=0)
        top_pack = Counter(s["pack"] for s in usess).most_common(1)
        u_today = data["today_usage"].get(uid, {})
        ai_today = u_today.get("ai", 0)
        sess_today = u_today.get("sessions", 0)
        ai_total = sum(1 for s in usess if s["has_ai"])
        user_rows.append({
            "uid": uid,
            "user": email_by_uid.get(uid, uid[:16]),
            "iap": "invited" if uid in email_by_uid else "unlisted",
            "sessions": len(usess),
            "today_sessions": sess_today,
            "speaking_time": _fmt_dur(total_ms),
            "ai_calls": f"{ai_total} (today {ai_today})",
            "avg_score": avg_score,
            "top_pack": top_pack[0][0] if top_pack else "—",
            "last_active": _fmt_ts(last_ms),
        })

    session_list.sort(key=lambda s: s["created_at_ms"], reverse=True)
    ai_spend = data["ai_spend"] or {}

    if args.json:
        print(json.dumps({
            "source": data["source"],
            "service": data["service"],
            "month": data["month"],
            "ai_spend": ai_spend,
            "users": user_rows,
            "recent_sessions": session_list[:args.limit],
        }, indent=2))
        return 0

    print("\n=== PODIUM USAGE DASHBOARD ===")
    print(f"Source   : {data['source']}")
    if data["service"].get("url"):
        print(f"Service  : {data['service']['url']} (rev: {data['service'].get('revision', '?')})")
    usd = float(ai_spend.get("usd", 0.0))
    calls = int(ai_spend.get("calls", 0))
    print(f"AI Spend : ${usd:.4f} USD in {data['month']} ({calls} Gemini calls)")
    print(f"Totals   : {len(user_rows)} users ({len(data['iap_emails'])} IAP invited), {len(session_list)} sessions\n")

    print("USERS")
    if user_rows:
        print(_table(
            ["User", "IAP", "Sessions", "Spoken", "AI Calls", "Avg", "Top Pack", "Last Active"],
            [[u["user"], u["iap"], str(u["sessions"]), u["speaking_time"], u["ai_calls"], u["avg_score"], u["top_pack"], u["last_active"]] for u in user_rows],
        ))
    else:
        print("  (no users)")

    print(f"\nRECENT SESSIONS (showing {min(len(session_list), args.limit)} of {len(session_list)})")
    if session_list:
        print(_table(
            ["When", "User", "Pack", "Mode", "Title", "Dur", "WPM", "Score", "AI"],
            [[
                _fmt_ts(s["created_at_ms"]),
                s["user"],
                s["pack"],
                s["mode"],
                s["title"][:28],
                _fmt_dur(s["duration_ms"]),
                str(s["wpm"] or "—"),
                str(s["overall"] if s["overall"] is not None else "—"),
                "yes" if s["has_ai"] else "no",
            ] for s in session_list[:args.limit]],
        ))
    else:
        print("  (no sessions)")
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())

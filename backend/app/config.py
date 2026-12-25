"""Settings from environment variables (and an optional backend/.env for local runs)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

_ENV = Path(__file__).resolve().parent.parent / ".env"
if _ENV.exists():
    for line in _ENV.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def _list(name: str, default: str) -> list[str]:
    return [x.strip() for x in os.environ.get(name, default).split(",") if x.strip()]


@dataclass
class Settings:
    # PODIUM_AI=off turns every AI feature off: no server key, user keys are ignored, the UI hides AI.
    ai_enabled: bool = os.environ.get("PODIUM_AI", "on").lower() not in ("0", "off", "false", "no")
    # Behind Identity-Aware Proxy: identity comes from IAP's signed-in Google account, and API calls
    # without it are refused.
    require_iap: bool = os.environ.get("PODIUM_REQUIRE_IAP", "") in ("1", "true", "yes")
    gemini_api_key: str = os.environ.get("GEMINI_API_KEY", "")
    # Hard monthly cap on AI paid by this server (users' own keys don't count). Costs are computed
    # from each response's token counts at these per-million-token prices (Gemini 2.5 Flash list
    # prices; check https://cloud.google.com/vertex-ai/generative-ai/pricing and adjust if they change).
    ai_monthly_usd: float = float(os.environ.get("PODIUM_AI_MONTHLY_USD", "10"))
    price_in_text: float = float(os.environ.get("PODIUM_PRICE_IN_TEXT", "1.50"))
    price_in_audio: float = float(os.environ.get("PODIUM_PRICE_IN_AUDIO", "1.50"))
    price_out: float = float(os.environ.get("PODIUM_PRICE_OUT", "9.00"))
    # On Cloud Run, set PODIUM_USE_VERTEX=1 to call Gemini through Vertex AI with the service
    # account instead of an API key.
    use_vertex: bool = os.environ.get("PODIUM_USE_VERTEX", "") in ("1", "true", "yes")
    gcp_project: str = os.environ.get("GOOGLE_CLOUD_PROJECT", "")
    gcp_location: str = os.environ.get("GOOGLE_CLOUD_LOCATION", "us-central1")
    transcribe_model: str = os.environ.get("PODIUM_TRANSCRIBE_MODEL", "gemini-3.5-flash-lite")
    coach_model: str = os.environ.get("PODIUM_COACH_MODEL", "gemini-3.5-flash")
    fallback_models: list[str] = field(default_factory=lambda: _list("PODIUM_FALLBACK_MODELS", "gemini-3.5-flash,gemini-3-flash-preview"))
    # Storage: a GCS bucket on Cloud Run, a local folder otherwise.
    bucket: str = os.environ.get("PODIUM_BUCKET", "")
    storage_dir: Path = Path(os.environ.get("PODIUM_STORAGE", str(Path(__file__).resolve().parent.parent.parent / "storage")))
    static_dir: Path = Path(os.environ.get("PODIUM_STATIC", str(Path(__file__).resolve().parent.parent.parent / "frontend" / "dist")))
    max_upload_mb: int = int(os.environ.get("PODIUM_MAX_UPLOAD_MB", "40"))
    max_seconds: int = int(os.environ.get("PODIUM_MAX_SECONDS", "600"))
    daily_ai_limit: int = int(os.environ.get("PODIUM_DAILY_AI_LIMIT", "30"))
    daily_session_limit: int = int(os.environ.get("PODIUM_DAILY_SESSION_LIMIT", "60"))
    cors_origins: list[str] = field(default_factory=lambda: _list("PODIUM_CORS", "http://localhost:5173"))


settings = Settings()

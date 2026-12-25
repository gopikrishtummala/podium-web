# Podium (web)

An open-source speaking coach and vocal learning tool in the browser.

You speak; Podium measures pace (WPM), pauses, fillers, hedging, signposting, pitch range, and vocal liveliness locally using `librosa` + Web Audio, gives you a plain-language breakdown and interactive voice drills, and optionally pairs with Gemini for verbatim transcription, tailored coaching, and AI-polished practice scripts.

## Features

- **Practice packs & tracks:** Executive presence (BLUF), Explain it back (Feynman), Interview practice (Behavioral, ML & AI, General Software & System Design, Product), Clear speech (prosody & phrasing), and Presentations.
- **Three practice modes:** Read a script (teleprompter with pause marks & coverage), Talk on a topic, and Answer questions aloud.
- **100% local acoustic analysis:** Runs without any API key using `librosa` and browser speech captions.
- **Interactive voice lessons:** Drills for pace, pauses, fillers, hedging, melody (uptalk vs. anchor drop), emphasis (sentence gymnastics), live pitch mirror, and breath control.
- **Optional AI coaching & script polish:** Connect your own Gemini API key in **Settings → Gemini** (stored only in your browser's `localStorage`), or configure server-side Gemini / Vertex AI.

## Run locally

### Prerequisites
- Python 3.12+
- Node.js 20+

### 1. Backend (FastAPI)

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir . --port 8100
```

### 2. Frontend (Preact + Vite)

```powershell
cd frontend
npm install
npm run dev   # http://localhost:5173 (proxies /api to :8100)
```

Sessions and audio are saved locally under `./storage` (gitignored). No cloud account or API key is required to run locally.

## Tests

```powershell
# Backend
cd backend; ..\.venv\Scripts\python.exe -m pytest tests

# Frontend
cd frontend; npx tsc --noEmit; npm run build
```

## Optional: Self-host on Google Cloud Run (private behind IAP)

If you want to host a private instance for yourself or a small group:

1. Create a GCP project at <https://console.cloud.google.com/projectcreate> and enable billing (set a budget alert, or use `deploy/billing-cap.ps1`).
2. Install the [gcloud CLI](https://cloud.google.com/sdk/docs/install) and sign in (`gcloud auth login`, `gcloud components install beta`).
3. Deploy from the repo root:
   ```powershell
   ./deploy/deploy.ps1 -Project YOUR_PROJECT_ID -Friends friend1@gmail.com,friend2@gmail.com
   ```
   Pass `-Ai` to enable Vertex AI Gemini coaching (`GOOGLE_CLOUD_LOCATION` can be set to `global` for Gemini preview models).
4. Configure the OAuth consent screen in **Security → Identity-Aware Proxy** (External audience, or add friends under **Test users**).
5. Manage access and view usage:
   ```powershell
   ./deploy/friends.ps1 -Add carol@gmail.com
   ./deploy/dashboard.ps1
   ```

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PODIUM_AI` | `on` | `off` disables all AI features, including user-supplied keys. |
| `PODIUM_REQUIRE_IAP` | `0` | `1` refuses `/api/*` calls that didn't come through IAP. |
| `PODIUM_BUCKET` | *(local `./storage`)* | GCS bucket for sessions, audio, and caches. |
| `PODIUM_MAX_UPLOAD_MB` | `40` | Max audio upload size (keep `<= 30` on Cloud Run). |
| `PODIUM_DAILY_SESSION_LIMIT` | `60` | Practice sessions per user per day. |
| `PODIUM_DAILY_AI_LIMIT` | `20` | Server-paid AI calls per user per day. |
| `PODIUM_AI_MONTHLY_USD` | `10` | Monthly server-paid AI spend cap. |
| `GEMINI_API_KEY` / `PODIUM_USE_VERTEX` | *(none)* | Optional server-side Gemini / Vertex AI credentials. |

## Documentation

- [Architecture & audio pipeline](docs/architecture.md)
- [Contributing guide](CONTRIBUTING.md)
- [MIT License](LICENSE)

## License

[MIT](LICENSE)

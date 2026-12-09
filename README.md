# Podium (web)

A speaking coach in the browser. You speak; Podium measures pace, pauses, fillers, wording and
vocal liveliness, and teaches the habits behind them. FastAPI backend (audio analysis with librosa)
plus a Preact frontend, shipped as one container.

## Run locally

```powershell
cd backend; ..\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir . --port 8100
cd frontend; npm run dev          # http://localhost:5173, proxies /api to :8100
```

## Host it on Google Cloud for friends (private, no AI)

**What you get:**
- **Cloud Run** runs the container, scaling to zero when nobody's using it.
- **Identity-Aware Proxy (IAP)** sits in front of it. People sign in with their Google account, and only the accounts you list get in; everyone else is refused before reaching the app.
- **A private Cloud Storage bucket** holds sessions and recordings. Each person's sessions are keyed to their signed-in account, so friends can't see each other's.
- **AI is switched off** (`PODIUM_AI=off`): no Gemini calls, and the AI settings are hidden.

### One-time setup

1. **Create a project and turn on billing.**
   - Go to <https://console.cloud.google.com/projectcreate> and create the project.
   - Link a billing account. For a few friends this should sit inside the free tier, but billing must be on.
   - Add a budget alert of about $5 under Billing → Budgets & alerts.
2. **Install the gcloud CLI** from <https://cloud.google.com/sdk/docs/install>, then sign in:
   ```powershell
   gcloud auth login
   gcloud components install beta
   ```
3. **Deploy.** From the repo root:
   ```powershell
   ./deploy/deploy.ps1 -Project YOUR_PROJECT_ID -Friends friend1@gmail.com,friend2@gmail.com
   ```
4. **Let people from outside an organisation sign in.** Friends' Gmail accounts need this; it's a console-only step.
   - Open Security → Identity-Aware Proxy, find the `podium` Cloud Run service and choose to configure its OAuth.
   - Use a **custom OAuth client** (the console can generate one).
   - Under Google Auth Platform → Audience, set **User type: External**.
   - Publish the app: it only asks for basic sign-in scopes, so no Google review is needed.
5. **Send the link** the script printed (`https://podium-….run.app`).

### Managing access

```powershell
./deploy/friends.ps1 -Add carol@gmail.com
./deploy/friends.ps1 -Remove bob@gmail.com
./deploy/friends.ps1                     # list who has access
```

### Updating

Re-run `./deploy/deploy.ps1 -Project YOUR_PROJECT_ID`. It rebuilds and rolls out a new revision.

### Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PODIUM_AI` | `on` | `off` disables every AI feature, including keys users add themselves. |
| `PODIUM_REQUIRE_IAP` | off | `1` refuses API calls that didn't come through IAP. |
| `PODIUM_BUCKET` | (local folder) | Cloud Storage bucket for sessions and audio. |
| `PODIUM_MAX_UPLOAD_MB` | 40 | Keep it at 30 or less on Cloud Run, whose request limit is 32 MiB. |
| `PODIUM_DAILY_SESSION_LIMIT` | 60 | Practice sessions per person per day. |
| `GEMINI_API_KEY` / `PODIUM_USE_VERTEX` | none | Server-side AI, for when you turn AI back on. |

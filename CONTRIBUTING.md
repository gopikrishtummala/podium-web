# Contributing to Podium

Thank you for contributing to Podium! This guide covers local development, project layout, and how to add packs or voice lessons.

## Development setup

1. **Backend** (Python 3.12+):
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\pip install -r backend\requirements.txt
   cd backend
   ..\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir . --reload --port 8100
   ```
2. **Frontend** (Node.js 20+):
   ```powershell
   cd frontend
   npm install
   npm run dev   # http://localhost:5173 (proxies /api to :8100)
   ```

## Checks before opening a PR

```powershell
# Backend tests
cd backend; ..\.venv\Scripts\python.exe -m pytest tests

# Frontend typecheck & production build
cd frontend; npx tsc --noEmit; npm run build
```

## Common contributions

### Add or update a practice pack / interview track
- Edit `PACKS` in `backend/app/packs.py` (topics, questions, rubric, sample scripts, and optional sub-tracks under `tracks`).
- The frontend reads packs dynamically from `/api/config`.

### Add or improve a voice lesson
- Edit `VOICE_LESSONS` and add a lesson component in `frontend/src/views/VoiceLessons.tsx`.
- Reusable speech synthesis (`speak`) and microphone pitch inspection (`MicEngine`) live in `frontend/src/lib/tts.ts` and `frontend/src/lib/audio.ts`.

### Keep credentials and user data out of git
- Never commit `.env`, `storage/`, API keys, GCP project IDs, or personal email addresses.
- Use dummy keys (e.g. `AIzaFAKE...`) in tests.

# Podium Architecture

Podium is a single-container web app: a **FastAPI** backend serving both the REST API (`/api/*`) and the built **Preact + Vite** single-page app (`frontend/dist`).

## Directory layout

```text
podium-web/
├── backend/
│   ├── app/
│   │   ├── main.py        # FastAPI app, routes, IAP identity middleware, background audio warm-up
│   │   ├── audio.py       # librosa decoding, VAD/pauses, pitch (pYIN), chunking, word placement
│   │   ├── analysis.py    # Deterministic WPM, filler/hedge/signpost detection, scoring & coaching
│   │   ├── report.py      # Builds full session reports & summaries
│   │   ├── packs.py       # Practice packs, interview sub-tracks, sample scripts, rubrics
│   │   ├── gemini.py      # Optional Gemini transcription, coaching, and script rewrite
│   │   ├── store.py       # LocalStore (./storage) and GcsStore (GCS bucket) + content cache
│   │   └── config.py      # Environment configuration
│   └── tests/             # pytest suite (IAP isolation, AI caps, range/delete routes)
├── frontend/
│   ├── public/            # PWA manifest, icon, service worker (sw.js)
│   └── src/
│       ├── views/         # Home, Setup, Record, Report, History, Lessons, VoiceLessons, Settings
│       ├── components/    # Charts, Icons, VoiceVisual
│       └── lib/           # API client, local store/settings, Web Audio pitch & TTS helpers
├── deploy/                # Optional Cloud Run + IAP + billing-cap + CLI dashboard scripts
├── Dockerfile             # Multi-stage Node build + Python 3.12 runtime (pre-compiles numba cache)
└── LICENSE                # MIT
```

## Audio & coaching pipeline

1. **Capture (`Record.tsx`):** Records microphone audio via `MediaRecorder` (`webm`/`mp4`/`ogg`) and optionally captures live browser captions (`Web Speech API`) plus live volume/pitch feedback.
2. **Acoustics (`audio.py`):**
   - Decodes audio to 16 kHz mono float32 and computes RMS energy, silences (`pauses`), voiced regions, fundamental frequency (`librosa.pyin`), and a coarse mel-spectrogram.
   - To avoid cold-start delays on `/`, `librosa`/`numba` are warmed up in a background daemon thread after FastAPI starts listening.
3. **Transcription & Alignment (`main.py`, `gemini.py`, `audio.py`):**
   - When Gemini is enabled, recordings over 35s are split at natural silence midpoints (`split_chunks`) into ~25s windows, transcribed in parallel, and mapped onto voiced regions (`place_words`).
   - Otherwise, browser live captions are used at zero API cost.
4. **Deterministic Coaching (`analysis.py`, `report.py`):** Computes overall & sub-scores (`pace`, `pauses`, `fillers`, `wording`, `density`, `signposting`) plus concrete win/next-step notes without requiring an LLM.
5. **Optional AI Coach & Script Polish (`gemini.py`):** Evaluates transcript + acoustics against the active pack/track rubric (`coach`) and can rewrite the user's own content into a break-marked teleprompter script (`rewrite_script`). Results are cached per session and by content SHA-256 (`cache/`).

## Storage & Privacy

- **Local mode:** Stores sessions, audio, and caches under `./storage/users/<uid>/`.
- **Cloud Run + IAP mode:** Derives a pseudonymous `uid` (`g_<sha256(email)[:40]>`) from `X-Goog-Authenticated-User-Email` and stores data in a private Cloud Storage bucket (`PODIUM_BUCKET`).
- **BYOK Gemini:** User-entered API keys stay in browser `localStorage` and are sent only in the `X-Gemini-Key` request header without server persistence.

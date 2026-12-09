# Podium: one container serving the API (FastAPI) and the built web app.
# Built by Cloud Build via `gcloud run deploy --source .`, or locally with `docker build .`.

# ---- 1. Build the frontend -------------------------------------------------------------------
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npx vite build

# ---- 2. Python runtime -----------------------------------------------------------------------
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    NUMBA_CACHE_DIR=/app/.numba PODIUM_STATIC=/app/frontend/dist PODIUM_STORAGE=/tmp/podium
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt
COPY backend/app backend/app
COPY --from=web /web/dist frontend/dist

# Run as a non-root user, and compile librosa's numba kernels at build time so the first
# request after a cold start doesn't wait ~30-50 s for JIT.
RUN useradd --uid 10001 --no-create-home podium && mkdir -p /app/.numba && chown podium /app/.numba
USER podium
RUN python -c "import numpy as np, sys; sys.path.insert(0, 'backend'); from app import audio as AU; AU.analyze((np.random.default_rng(0).standard_normal(AU.SR) * 0.05).astype('float32'))"

EXPOSE 8080
CMD exec uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*' --no-server-header

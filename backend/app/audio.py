"""Audio side of the pipeline: decode whatever the browser recorded, then measure.

- Pauses come from an energy voice-activity detector on the waveform (>= 250 ms), so they are
  precise (plan M1e), unlike gaps between recognised words.
- Pitch uses YIN (librosa) on 32 ms frames; unvoiced frames are 0, matching PitchStats' input.
- A small 24-band log spectrogram is stored for the report's "voiceprint" strip.
"""
from __future__ import annotations

import io
from dataclasses import dataclass

import av
import librosa
import numpy as np

SR = 16000
HOP = 512            # 32 ms at 16 kHz
FRAME_MS = HOP * 1000 // SR
MIN_PAUSE_MS = 250


@dataclass
class Acoustics:
    duration_ms: int
    rms_db: list[float]
    pitch_hz: list[float]
    pauses: list[tuple[int, int]]     # (start_ms, end_ms) silences >= MIN_PAUSE_MS inside speech
    speech_ms: int
    voiced_regions: list[tuple[int, int]]
    spectro: list[list[int]]          # columns of 0..255, 24 bands, every 128 ms
    floor_db: float


def decode(data: bytes) -> np.ndarray:
    """Any container/codec PyAV understands (webm/opus, ogg, mp4/aac, wav) -> mono float32 at 16 kHz."""
    with av.open(io.BytesIO(data)) as c:
        stream = next(s for s in c.streams if s.type == "audio")
        res = av.AudioResampler(format="flt", layout="mono", rate=SR)
        chunks = []
        for frame in c.decode(stream):
            for f in res.resample(frame):
                chunks.append(f.to_ndarray().reshape(-1))
        for f in res.resample(None):
            chunks.append(f.to_ndarray().reshape(-1))
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32)


def to_wav_bytes(y: np.ndarray) -> bytes:
    import soundfile as sf
    buf = io.BytesIO()
    sf.write(buf, y, SR, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def _regions(mask: np.ndarray) -> list[tuple[int, int]]:
    """Runs of True as (first_frame, last_frame_exclusive)."""
    out, start = [], None
    for i, v in enumerate(mask):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append((start, i))
            start = None
    if start is not None:
        out.append((start, len(mask)))
    return out


def analyze(y: np.ndarray) -> Acoustics:
    n = len(y)
    duration_ms = int(n * 1000 / SR)
    if n < SR // 2:
        return Acoustics(duration_ms, [], [], [], 0, [], [], -60.0)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=HOP, center=True)[0]
    db = 20 * np.log10(np.maximum(rms, 1e-6))
    # Adaptive threshold: between the noise floor and typical speech level.
    floor = float(np.percentile(db, 10))
    speech = float(np.percentile(db, 90))
    thr = max(floor + 0.35 * (speech - floor), -55.0)
    voiced = db > thr
    # Smooth: fill tiny gaps (< 96 ms) and drop blips (< 64 ms).
    for s, e in _regions(~voiced):
        if e - s < 3 and s > 0 and e < len(voiced):
            voiced[s:e] = True
    for s, e in _regions(voiced):
        if e - s < 2:
            voiced[s:e] = False
    regions = _regions(voiced)
    voiced_ms = [(s * FRAME_MS, e * FRAME_MS) for s, e in regions]
    pauses: list[tuple[int, int]] = []
    for (a0, a1), (b0, b1) in zip(voiced_ms, voiced_ms[1:]):
        if b0 - a1 >= MIN_PAUSE_MS:
            pauses.append((a1, b0))
    speech_ms = sum(e - s for s, e in voiced_ms)

    # Pitch: YIN over speech range; keep only frames the VAD calls voiced.
    f0 = librosa.yin(y, fmin=65, fmax=420, sr=SR, frame_length=2048, hop_length=HOP, center=True)
    m = min(len(f0), len(voiced))
    pitch = np.where(voiced[:m], f0[:m], 0.0)
    # YIN reports fmax on unvoiced/noisy frames; drop those.
    pitch = np.where((pitch > 66) & (pitch < 415), pitch, 0.0)

    # Coarse log-mel strip for the voiceprint visual.
    mel = librosa.feature.melspectrogram(y=y, sr=SR, n_fft=1024, hop_length=2048, n_mels=24, fmax=6000)
    mdb = librosa.power_to_db(mel, ref=np.max)
    spec = np.clip((mdb + 70) / 70 * 255, 0, 255).astype(np.uint8).T.tolist()

    return Acoustics(
        duration_ms=duration_ms,
        rms_db=[round(float(x), 1) for x in db],
        pitch_hz=[round(float(x), 1) for x in pitch],
        pauses=pauses,
        speech_ms=int(speech_ms),
        voiced_regions=voiced_ms,
        spectro=spec,
        floor_db=round(floor, 1),
    )


def place_words(segments: list[dict], voiced: list[tuple[int, int]], duration_ms: int) -> list[tuple[str, int, int]]:
    """Turn transcript segments [{text, start_ms, end_ms}] into per-word timings.

    Segment times from an LLM are approximate, so words are spread over the *voiced* audio inside
    each segment (weighted by word length), which puts real silences between words where the
    VAD heard them. Falls back to an even spread when a segment has no voiced audio.
    """
    out: list[tuple[str, int, int]] = []
    for seg in segments:
        words = seg["text"].split()
        if not words:
            continue
        s = max(0, int(seg.get("start_ms", 0)))
        e = min(duration_ms, int(seg.get("end_ms", s))) if duration_ms else int(seg.get("end_ms", s))
        if e <= s:
            e = s + 350 * len(words)
        clip = [(max(a, s), min(b, e)) for a, b in voiced if b > s and a < e]
        clip = [(a, b) for a, b in clip if b - a > 0]
        if not clip:
            clip = [(s, e)]
        total = sum(b - a for a, b in clip)
        weights = [max(len(w.strip(".,!?;:\"'")), 2) + 1 for w in words]
        wsum = sum(weights)
        # Map cumulative "speech time" positions back onto the clipped voiced timeline.

        def at(pos: float) -> int:
            acc = 0.0
            for a, b in clip:
                d = b - a
                if pos <= acc + d:
                    return int(a + (pos - acc))
                acc += d
            return clip[-1][1]
        acc_w = 0
        for w, wt in zip(words, weights):
            p0 = total * acc_w / wsum
            acc_w += wt
            p1 = total * acc_w / wsum
            out.append((w, at(p0), max(at(p1), at(p0) + 40)))
    # Keep words monotonic.
    fixed: list[tuple[str, int, int]] = []
    last = 0
    for w, a, b in out:
        a = max(a, last)
        b = max(b, a + 40)
        fixed.append((w, a, b))
        last = b
    return fixed

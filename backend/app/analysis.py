"""Podium's delivery analysis, ported from the Android app's Kotlin core (dev.podium.core.analysis).

Pure Python, no audio: the input is a list of timed words plus (optionally) audio-derived pauses
and a pitch track. All weights and curves are HEURISTIC and documented next to the code; they mirror
SpeechScore.kt / Coaching.kt so the web and phone apps score the same way.

Research notes carried over from the plan (M1e): speech rate is the strongest single predictor of
listener-rated fluency (Suzuki, Kormos & Uchihara 2021); pause placement comes next (Tavakoli 2011;
Kormos & Denes 2004); fillers matter less to listeners than apps usually suggest (Bosker 2013).
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field, asdict
from difflib import SequenceMatcher
from typing import Iterable

TARGET_LOW_WPM = 110
TARGET_HIGH_WPM = 160
RUSHING_MARGIN_WPM = 30
DEFAULT_GAP_MS = 500      # transcript-gap chunking threshold
AUDIO_GAP_MS = 250        # threshold when pauses come from the audio
LONG_PAUSE_MS = 3000
ELF_DENSE = 10
LOW_CONFIDENCE_BELOW = 0.8
WORDS_PER_SPEECH_SECOND = 2.3

# ---------------------------------------------------------------------------------------------
# Tokens
# ---------------------------------------------------------------------------------------------

_ABBREVIATIONS = {"e.g.", "i.e.", "mr.", "mrs.", "ms.", "dr.", "vs.", "st.", "approx."}
_SENT_END = set(".?!")
_CLAUSE_END = set(",;:")


@dataclass
class Token:
    norm: str
    raw: str
    index: int
    sentence_start: bool
    ends_sentence: bool
    ends_clause: bool
    question: bool
    start_ms: int = 0
    end_ms: int = 0


def normalise(word: str) -> str:
    w = word.lower().replace("’", "'")
    w = "".join(c for c in w if c.isalnum() or c == "'")
    return w.strip("'")


def _prepare(text: str) -> str:
    return (text.replace("’", "'").replace("‘", "'")
            .replace("—", " , ").replace("–", " , ").replace(" - ", " , ")
            .replace("...", ". ").replace("…", ". "))


def tokenize_timed(words: Iterable[tuple[str, int, int]]) -> list[Token]:
    """Tokenize (raw word, start_ms, end_ms) items. A raw item may split into several tokens
    ("long-term" -> long, term); they share its time span evenly. Punctuation-only pieces attach
    to the previous token."""
    drafts: list[dict] = []
    for raw_word, s, e in words:
        pieces = [p for p in _prepare(raw_word).split() if p]
        sub: list[str] = []
        for piece in pieces:
            sub.extend([p for p in re.split(r"[-/]", piece) if p] or [piece])
        n = max(1, sum(1 for p in sub if normalise(p)))
        k = 0
        for pi, part in enumerate(sub):
            is_last = pi == len(sub) - 1
            norm = normalise(part)
            last_alnum = max((i for i, c in enumerate(part) if c.isalnum()), default=-1)
            trailing = part[last_alnum + 1:] if last_alnum >= 0 else part
            abbrev = part.lower() in _ABBREVIATIONS
            end_s = not abbrev and any(c in _SENT_END for c in trailing)
            end_c = end_s or any(c in _CLAUSE_END for c in trailing)
            q = "?" in trailing
            if not norm:
                if drafts:
                    prev = drafts[-1]
                    prev["es"] |= end_s
                    prev["ec"] |= end_c or any(c in _CLAUSE_END or c in _SENT_END for c in part)
                    prev["q"] |= q
                continue
            span = max(0, e - s)
            ts = s + span * k // n
            te = s + span * (k + 1) // n
            k += 1
            drafts.append({"norm": norm, "raw": part, "es": end_s, "ec": end_c, "q": q, "s": ts, "e": te})
            _ = is_last
    out = []
    for i, d in enumerate(drafts):
        out.append(Token(
            norm=d["norm"], raw=d["raw"], index=i,
            sentence_start=i == 0 or drafts[i - 1]["es"],
            ends_sentence=d["es"], ends_clause=d["ec"] or d["es"], question=d["q"],
            start_ms=d["s"], end_ms=d["e"],
        ))
    return out


def tokenize(text: str) -> list[Token]:
    """Untimed tokenization (typed text, scripts)."""
    return tokenize_timed((w, 0, 0) for w in _prepare(text).split())


def sentences(tokens: list[Token]) -> list[list[Token]]:
    out, cur = [], []
    for t in tokens:
        cur.append(t)
        if t.ends_sentence:
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


def is_punctuated(tokens: list[Token]) -> bool:
    return any(t.ends_sentence or t.ends_clause for t in tokens[:-1])


STOPWORDS = set("""a an the and or but if then so of to in on at by for with from as is are was were be been
being am it its it's this that these those there their they them we our us you your i me my he she his her
him do does did have has had not no can will would could should what which who when where how why all any
some more most very just than too also into out up about over one i'm we're that's don't dont let's lets
um uh like""".split())

# ---------------------------------------------------------------------------------------------
# Fillers (DeliveryMetrics.kt)
# ---------------------------------------------------------------------------------------------

SINGLE_FILLERS = {"um", "umm", "uh", "uhh", "er", "erm", "like", "basically", "literally", "actually", "so",
                  "right", "okay", "ok", "honestly", "well", "hmm", "mm"}
PHRASE_FILLERS = ["you know", "i mean", "kind of", "sort of", "i guess"]
_LIKE_VERBS = {"would", "looks", "look", "feels", "feel", "i'd", "you'd", "we'd", "seems", "sounds"}
_SO_NOT = {"far", "much", "many", "long"}
_WELL_NOT = {"done", "said", "put", "known", "played", "made", "being", "enough", "worth", "suited", "received",
             "written", "designed", "documented", "established", "over", "under", "above", "below"}
_HONESTLY_VERBS = {"answer", "answered", "answering", "speak", "spoke", "speaking", "talk", "talked", "act",
                   "acted", "deal", "dealt", "live", "lived", "say", "said", "feel", "earned", "won", "report",
                   "reported"}
_RIGHT_FOLLOWERS = {"so", "um", "uh", "okay", "ok", "and"}
_FILLER_KEY = {"umm": "um", "uhh": "uh", "erm": "er", "ok": "okay", "mm": "hmm"}


@dataclass
class Span:
    type: str       # filler | hedge | weak_opener | repeat | long_sentence | signpost
    phrase: str
    i: int          # token index
    n: int          # token count


def filler_spans(toks: list[Token]) -> list[Span]:
    out: list[Span] = []
    for i, tok in enumerate(toks):
        t = tok.norm
        if t not in SINGLE_FILLERS:
            continue
        prev = toks[i - 1].norm if i > 0 else None
        nxt = toks[i + 1].norm if i + 1 < len(toks) else None
        start = tok.sentence_start or (i > 0 and toks[i - 1].ends_clause and t != "so")
        if t == "so":
            ok = tok.sentence_start and nxt not in _SO_NOT
        elif t == "like":
            ok = prev not in _LIKE_VERBS
        elif t in ("okay", "ok"):
            ok = (start or nxt == "so") and prev not in ("is", "it's")
        elif t == "right":
            ok = prev != "all" and (
                (start and (tok.ends_clause or nxt in _RIGHT_FOLLOWERS))
                or (tok.question and i > 0 and toks[i - 1].ends_clause)
                or (not start and nxt == "so" and prev not in {"is", "that's", "the", "turn", "go"}))
        elif t == "well":
            ok = prev != "as" and (start or tok.ends_clause) and (tok.ends_clause or nxt not in _WELL_NOT)
        elif t == "honestly":
            ok = prev not in _HONESTLY_VERBS
        else:
            ok = True
        if ok:
            out.append(Span("filler", _FILLER_KEY.get(t, t), i, 1))
    norms = [t.norm for t in toks]
    for p in PHRASE_FILLERS:
        words = p.split()
        i = 0
        while i + len(words) <= len(norms):
            if norms[i:i + len(words)] == words:
                out.append(Span("filler", p, i, len(words)))
                i += len(words)
            else:
                i += 1
    return sorted(out, key=lambda s: s.i)


def count_by_phrase(spans: list[Span]) -> dict[str, int]:
    c: dict[str, int] = {}
    for s in spans:
        c[s.phrase] = c.get(s.phrase, 0) + 1
    return dict(sorted(c.items(), key=lambda kv: -kv[1]))

# ---------------------------------------------------------------------------------------------
# Wording (WordingMetrics.kt)
# ---------------------------------------------------------------------------------------------

HEDGES = ["i feel like", "i think", "i guess", "kind of", "sort of", "maybe", "just", "probably", "hopefully"]
WEAK_OPENERS = {"so", "basically", "sorry", "um", "umm", "uh"}
SIGNPOSTS = ["the key point", "the main point", "the bottom line", "on the other hand", "to sum up",
             "in summary", "in conclusion", "in short", "for example", "for instance", "as a result",
             "so that", "first of all", "first", "firstly", "second", "secondly", "third", "thirdly", "next",
             "finally", "lastly", "because", "therefore"]
_NOT_REPEATS = {"you know", "i mean", "kind of", "sort of", "i think", "i guess", "i feel"}


def _match_phrases(norms: list[str], phrases: list[str], typ: str) -> tuple[dict[str, int], list[Span]]:
    split = sorted((p.split() for p in phrases), key=len, reverse=True)
    used = [False] * len(norms)
    counts: dict[str, int] = {}
    spans: list[Span] = []
    for p in split:
        i = 0
        while i + len(p) <= len(norms):
            if all(not used[i + k] and norms[i + k] == p[k] for k in range(len(p))):
                for k in range(len(p)):
                    used[i + k] = True
                key = " ".join(p)
                counts[key] = counts.get(key, 0) + 1
                spans.append(Span(typ, key, i, len(p)))
                i += len(p)
            else:
                i += 1
    return dict(sorted(counts.items(), key=lambda kv: -kv[1])), spans


def moving_ttr(norms: list[str], window: int = 50) -> float:
    if not norms:
        return 0.0
    if len(norms) <= window:
        return len(set(norms)) / len(norms)
    n = len(norms) - window + 1
    return sum(len(set(norms[i:i + window])) / window for i in range(n)) / n


@dataclass
class Wording:
    word_count: int
    hedge_counts: dict
    hedge_total: int
    weak_opener_counts: dict
    weak_opener_total: int
    repeat_total: int
    mattr: float
    sentence_count: int
    mean_sentence_length: float
    long_sentence_count: int
    signpost_counts: dict
    signpost_total: int
    signposts_per_minute: float | None
    punctuated: bool
    spans: list[Span] = field(default_factory=list)

    @property
    def hedges_per_100(self) -> float:
        return 0.0 if not self.word_count else self.hedge_total * 100 / self.word_count

    @property
    def repeats_per_100(self) -> float:
        return 0.0 if not self.word_count else self.repeat_total * 100 / self.word_count

    @property
    def weak_opener_share(self) -> float:
        return 0.0 if not self.sentence_count else self.weak_opener_total / self.sentence_count

    @property
    def long_sentence_share(self) -> float:
        return 0.0 if not self.sentence_count else self.long_sentence_count / self.sentence_count


def wording(toks: list[Token], duration_ms: int | None, repeat_window=6, bigram_window=30, long_words=25) -> Wording:
    norms = [t.norm for t in toks]
    hedges, spans = _match_phrases(norms, HEDGES, "hedge")
    signs, sspans = _match_phrases(norms, SIGNPOSTS, "signpost")
    spans += sspans
    sents = sentences(toks)
    openers: dict[str, int] = {}
    for s in sents:
        f = s[0]
        if f.norm in WEAK_OPENERS:
            key = "um" if f.norm == "umm" else f.norm
            openers[key] = openers.get(key, 0) + 1
            spans.append(Span("weak_opener", f.norm, f.index, 1))
    rep_words: dict[str, int] = {}
    for i, w in enumerate(norms):
        immediate = i > 0 and norms[i - 1] == w
        nearby = (not immediate and w not in STOPWORDS and len(w) > 2
                  and w in norms[max(0, i - repeat_window):i])
        if immediate or nearby:
            rep_words[w] = rep_words.get(w, 0) + 1
            spans.append(Span("repeat", w, i, 1))
    rep_bi: dict[str, int] = {}
    last_seen: dict[str, int] = {}
    for i in range(len(norms) - 1):
        a, b = norms[i], norms[i + 1]
        if a == b or (a in STOPWORDS and b in STOPWORDS):
            continue
        bg = f"{a} {b}"
        if bg in _NOT_REPEATS:
            continue
        prev = last_seen.get(bg)
        if prev is not None and 2 <= i - prev <= bigram_window:
            rep_bi[bg] = rep_bi.get(bg, 0) + 1
            spans.append(Span("repeat", bg, i, 2))
        last_seen[bg] = i
    long_count = 0
    for s in sents:
        if len(s) > long_words:
            long_count += 1
            spans.append(Span("long_sentence", "", s[0].index, len(s)))
    minutes = duration_ms / 60000 if duration_ms else None
    sign_total = sum(signs.values())
    lengths = [len(s) for s in sents]
    return Wording(
        word_count=len(norms), hedge_counts=hedges, hedge_total=sum(hedges.values()),
        weak_opener_counts=dict(sorted(openers.items(), key=lambda kv: -kv[1])),
        weak_opener_total=sum(openers.values()),
        repeat_total=sum(rep_words.values()) + sum(rep_bi.values()),
        mattr=moving_ttr(norms), sentence_count=len(sents),
        mean_sentence_length=(sum(lengths) / len(lengths)) if lengths else 0.0,
        long_sentence_count=long_count, signpost_counts=signs, signpost_total=sign_total,
        signposts_per_minute=(sign_total / minutes) if minutes else None,
        punctuated=is_punctuated(toks), spans=sorted(spans, key=lambda s: s.i),
    )

# ---------------------------------------------------------------------------------------------
# Chunks and pace bands (TimedTranscript.kt)
# ---------------------------------------------------------------------------------------------


def pace_band(wpm: int, low: int, high: int) -> str:
    if wpm < low:
        return "slow"
    if wpm <= high:
        return "on_target"
    if wpm <= high + RUSHING_MARGIN_WPM:
        return "fast"
    return "rushing"


@dataclass
class Chunk:
    first: int          # token index
    last: int           # token index (inclusive)
    start_ms: int
    end_ms: int
    pause_before_ms: int
    wpm: int
    ends_sentence: bool
    ends_clause: bool
    band: str = ""

    @property
    def word_count(self) -> int:
        return self.last - self.first + 1


def chunks(toks: list[Token], pauses: list[tuple[int, int]] | None, low: int, high: int,
           threshold: int | None = None) -> list[Chunk]:
    if not toks:
        return []
    th = threshold or (AUDIO_GAP_MS if pauses is not None else DEFAULT_GAP_MS)
    usable = sorted([p for p in (pauses or []) if p[1] - p[0] >= th]) if pauses is not None else None

    def make(a: int, b: int, pause_before: int) -> Chunk:
        s, e = toks[a].start_ms, toks[b].end_ms
        dur = max(e - s, 1000)
        wpm = int((b - a + 1) * 60000 / dur)
        return Chunk(a, b, s, e, pause_before, wpm, toks[b].ends_sentence, toks[b].ends_clause,
                     pace_band(wpm, low, high))

    out: list[Chunk] = []
    first, pause_before = 0, 0
    for i in range(1, len(toks)):
        a, b = toks[i - 1], toks[i]
        if usable is not None:
            gap = sum(p[1] - p[0] for p in usable if a.start_ms <= (p[0] + p[1]) // 2 <= b.start_ms)
        else:
            gap = b.start_ms - a.end_ms
        if gap >= th:
            out.append(make(first, i - 1, pause_before))
            first, pause_before = i, gap
    out.append(make(first, len(toks) - 1, pause_before))
    return out

# ---------------------------------------------------------------------------------------------
# Listenability (Listenability.kt)
# ---------------------------------------------------------------------------------------------


def syllables(word: str) -> int:
    w = "".join(c for c in word.lower() if "a" <= c <= "z")
    if not w:
        digits = sum(c.isdigit() for c in word)
        return min(max(digits, 1), 4) if digits else 0
    if len(w) <= 3:
        return 1

    def vowel(i: int) -> bool:
        return w[i] in "aeiou" or (w[i] == "y" and i > 0)

    count, prev = 0, False
    for i in range(len(w)):
        v = vowel(i)
        if v and not prev:
            count += 1
        prev = v
    if w.endswith("e") and not w.endswith(("le", "ee", "ye")):
        count -= 1
    elif w.endswith("le") and len(w) > 2 and vowel(len(w) - 3):
        count -= 1
    if (w.endswith("es") and len(w) > 3
            and not w.endswith(("ses", "xes", "zes", "ches", "shes", "ges", "ces"))):
        count -= 1
    if w.endswith("ed") and len(w) > 3 and w[-3] not in "td" and not vowel(len(w) - 3):
        count -= 1
    for split in ("ia", "io", "iu", "ua", "uo"):
        idx = w.find(split)
        while idx >= 0:
            after_qg = idx > 0 and split[0] == "u" and w[idx - 1] in "qg"
            ion = split == "io" and w.startswith("n", idx + 2)
            cial = split == "ia" and idx > 0 and w[idx - 1] in "ct" and w.startswith("l", idx + 2)
            if not (after_qg or ion or cial):
                count += 1
            idx = w.find(split, idx + 1)
    if w.endswith("ism"):
        count += 1
    return max(count, 1)


@dataclass
class Listen:
    elf_mean: float
    elf_max: int
    dense_sentences: int
    mean_length_of_run: float
    longest_run_words: int
    phonation_time_ratio: float
    pause_count: int
    pauses_per_minute: float
    mid_clause_pause_ratio: float | None
    approximate: bool


def listenability(toks: list[Token], chs: list[Chunk], approximate: bool) -> Listen:
    punct = is_punctuated(toks)
    if punct or not chs:
        units = [[t.raw for t in s] for s in sentences(toks)]
    else:
        units = [[t.raw for t in toks[c.first:c.last + 1]] for c in chs]
    elf = [sum(max(syllables(w) - 1, 0) for w in u) for u in units if u]
    pauses = chs[1:]
    first = chs[0].start_ms if chs else 0
    last = chs[-1].end_ms if chs else 0
    span = max(last - first, 0)
    paused = min(sum(c.pause_before_ms for c in pauses), span)
    minutes = span / 60000
    mid = sum(1 for a in chs[:-1] if not a.ends_clause)
    return Listen(
        elf_mean=(sum(elf) / len(elf)) if elf else 0.0,
        elf_max=max(elf) if elf else 0,
        dense_sentences=sum(1 for e in elf if e >= ELF_DENSE),
        mean_length_of_run=(sum(c.word_count for c in chs) / len(chs)) if chs else 0.0,
        longest_run_words=max((c.word_count for c in chs), default=0),
        phonation_time_ratio=((span - paused) / span) if span else (1.0 if chs else 0.0),
        pause_count=len(pauses),
        pauses_per_minute=(len(pauses) / minutes) if minutes > 0 else 0.0,
        mid_clause_pause_ratio=None if (not punct or not pauses) else mid / len(pauses),
        approximate=approximate,
    )

# ---------------------------------------------------------------------------------------------
# Pitch (PitchStats.kt)
# ---------------------------------------------------------------------------------------------


def _percentile(xs: list[float], p: float) -> float:
    s = sorted(xs)
    if not s:
        return 0.0
    k = (len(s) - 1) * p / 100
    f, c = math.floor(k), math.ceil(k)
    return s[f] if f == c else s[f] + (s[c] - s[f]) * (k - f)


def liveliness(rng: float) -> int:
    r = max(rng, 0.0)
    if r <= 2:
        v = r * 10
    elif r <= 4:
        v = 20 + (r - 2) * 15
    elif r <= 8:
        v = 50 + (r - 4) * 10
    elif r <= 12:
        v = 90 + (r - 8) * 2.5
    elif r <= 16:
        v = 100
    else:
        v = 100 - (r - 16) * 5
    return int(min(max(v, 0), 100))


def pitch_stats(hz: list[float]) -> dict | None:
    voiced = [h for h in hz if h > 0]
    if len(voiced) < 30:
        return None
    med = _percentile(voiced, 50)
    st = [12 * math.log2(h / med) for h in voiced]
    st = [s for s in st if abs(s) <= 12]
    if len(st) < 30:
        return None
    rng = _percentile(st, 95) - _percentile(st, 5)
    mean = sum(st) / len(st)
    sd = math.sqrt(sum((s - mean) ** 2 for s in st) / len(st))
    label = "flat" if rng < 4 else "steady" if rng < 7 else "lively" if rng <= 12 else "very_lively"
    return {"median_hz": round(med, 1), "range_st": round(rng, 2), "sd_st": round(sd, 2),
            "label": label, "liveliness": liveliness(rng)}


def loudness_sd(rms_db: list[float], floor_db: float = -50) -> float | None:
    loud = [x for x in rms_db if x > floor_db]
    if len(loud) < 30:
        return None
    m = sum(loud) / len(loud)
    return math.sqrt(sum((x - m) ** 2 for x in loud) / len(loud))

# ---------------------------------------------------------------------------------------------
# Scores (SpeechScore.kt)
# ---------------------------------------------------------------------------------------------

W_PACE, W_PAUSES, W_WORDING, W_FILLERS = 0.35, 0.30, 0.20, 0.15


def _clamp(v: float) -> int:
    return int(round(min(max(v, 0.0), 100.0)))


def score(wpm: int, fpm: float, top_filler: str | None, long_pauses: int, w: Wording, l: Listen,
          chs: list[Chunk], low: int, high: int, coverage: float | None, wpm_from_anchors: bool = False) -> dict:
    distance = 0 if wpm <= 0 else (low - wpm if wpm < low else wpm - high if wpm > high else 0)
    words = sum(c.word_count for c in chs)
    rushing = 0.0 if not words else sum(c.word_count for c in chs if c.band == "rushing") / words
    pace = _clamp(100 - 2.5 * distance - 25 * rushing)

    p = 100.0
    mid = l.mid_clause_pause_ratio
    if mid is not None:
        p -= min(max((mid - 0.2) * 100, 0), 40)
    p -= min(max(8.0 * (long_pauses - 1), 0), 30)
    mlr = l.mean_length_of_run
    runs_too_long = l.pause_count > 0 and mlr > 20
    no_pauses = l.pause_count == 0 and l.longest_run_words > 40
    choppy = l.pause_count >= 3 and 0.1 <= mlr <= 3.0
    if runs_too_long or no_pauses or choppy:
        p -= 15
    low_phon = l.pause_count > 0 and l.phonation_time_ratio < 0.6
    if low_phon:
        p -= 15
    pauses_s = _clamp(p)

    fillers = _clamp(100 - 11 * max(fpm - 1, 0))
    low_range = w.word_count >= 50 and w.mattr < 0.55
    wording_s = _clamp(100 - min(6 * w.hedges_per_100, 30) - min(40 * w.weak_opener_share, 15)
                       - min(5 * w.repeats_per_100, 20) - min(40 * w.long_sentence_share, 20)
                       - (10 if low_range else 0))
    density = _clamp(100 - 10 * max(l.elf_mean - ELF_DENSE, 0))
    spm = w.signposts_per_minute
    signposting = 75 if spm is None else _clamp(50 + 50 * min(spm, 1.0))

    low_cov = coverage is not None and coverage < LOW_CONFIDENCE_BELOW
    pace_low = low_cov and not wpm_from_anchors
    wp = 0.0 if pace_low else 1.0
    wf = 0.0 if low_cov else 1.0
    ease = round((0.35 * wp * pace + 0.30 * pauses_s + 0.15 * density + 0.10 * signposting + 0.10 * wf * fillers)
                 / (0.35 * wp + 0.30 + 0.15 + 0.10 + 0.10 * wf))
    overall = round((W_PACE * wp * pace + W_PAUSES * pauses_s + W_WORDING * wording_s + W_FILLERS * wf * fillers)
                    / (W_PACE * wp + W_PAUSES + W_WORDING + W_FILLERS * wf))

    band = f"{low}–{high}"
    c: list[tuple[float, str]] = []
    if not pace_low and 0 < wpm < low:
        c.append((W_PACE * (100 - pace), f"Your pace was {wpm} wpm, below the {band} band. Keep going once you start a thought and save pauses for the ends of sentences."))
    if not pace_low and wpm > high:
        c.append((W_PACE * (100 - pace), f"Your pace was {wpm} wpm, above the {band} band. Slow down and pause at the end of each sentence so listeners can catch up."))
    elif not pace_low and rushing >= 0.25:
        c.append((W_PACE * (100 - pace), f"You rushed in places ({round(rushing * 100)}% of words). Slow down on the important points."))
    if mid is not None and mid > 0.3:
        c.append((W_PAUSES * min((mid - 0.2) * 100, 40), f"{round(mid * 100)}% of your pauses came mid-phrase. Pause at commas and full stops instead, so each pause marks the end of an idea."))
    if long_pauses >= 2:
        c.append((W_PAUSES * min(8.0 * (long_pauses - 1), 30), f"{long_pauses} pauses over 3 seconds. Note your 3–4 key points beforehand so you always know what comes next."))
    if runs_too_long or no_pauses:
        c.append((W_PAUSES * 15, "You often ran 20+ words without a break. Pause briefly after each phrase so listeners can take it in."))
    if choppy:
        c.append((W_PAUSES * 15, "Your speech came in short bursts of a few words. Try to say each phrase in one go."))
    if low_phon:
        c.append((W_PAUSES * 15, "Silence took up over 40% of the time. Plan your next point while you finish the current one."))
    if not low_cov and fpm >= 2:
        top = f', mostly "{top_filler}"' if top_filler else ""
        c.append((W_FILLERS * (100 - fillers), f"About {fpm:.1f} fillers a minute{top}. Replace them with a short silent pause."))
    if w.hedges_per_100 >= 2:
        top = next(iter(w.hedge_counts), None)
        tq = f', mostly "{top}"' if top else ""
        c.append((W_WORDING * min(6 * w.hedges_per_100, 30), f"You hedged {w.hedge_total} times{tq}. Drop it and state the point directly."))
    if w.weak_opener_total >= 2 and w.weak_opener_share >= 0.2:
        top = next(iter(w.weak_opener_counts), "")
        c.append((W_WORDING * min(40 * w.weak_opener_share, 15), f'{w.weak_opener_total} sentences opened with "{top}". Start with the point itself.'))
    if w.repeats_per_100 >= 3:
        c.append((W_WORDING * min(5 * w.repeats_per_100, 20), f"You repeated words or phrases {w.repeat_total} times. Say it once, then move on."))
    if w.long_sentence_count > 0 and w.punctuated:
        s = "" if w.long_sentence_count == 1 else "s"
        c.append((W_WORDING * min(40 * w.long_sentence_share, 20), f"{w.long_sentence_count} sentence{s} ran over 25 words. Split long sentences in two; listeners can't re-read."))
    if l.elf_mean > ELF_DENSE:
        c.append((0.15 * (100 - density), f"Your sentences were dense with long words (ease-of-listening {l.elf_mean:.1f}, aim under {ELF_DENSE}). Use shorter words and sentences."))
    if spm is not None and spm < 0.5 and w.word_count >= 100:
        c.append((0.10 * (100 - signposting), 'Signpost your structure out loud ("First…", "The key point is…", "To sum up…") so listeners know where you are.'))
    tips: list[str] = []
    for _, t in sorted((x for x in c if x[0] > 0.5), key=lambda x: -x[0]):
        if t not in tips:
            tips.append(t)
    tips = tips[:3]
    for f in (f"Your pace sat inside the {band} wpm band. Keep it.",
              "Open with your bottom line, then give the reasons.",
              "Record once more and aim to beat this score."):
        if len(tips) >= 2:
            break
        if f.startswith("Your pace sat") and (distance != 0 or pace_low):
            continue
        if f not in tips:
            tips.append(f)
    return {
        "overall": overall, "ease": ease,
        "sub": {"pace": pace, "pauses": pauses_s, "fillers": fillers, "wording": wording_s,
                "density": density, "signposting": signposting},
        "tips": tips, "pace_low_confidence": pace_low, "fillers_low_confidence": low_cov,
        "rushing_share": round(rushing, 3),
    }

# ---------------------------------------------------------------------------------------------
# Coaching (Coaching.kt): one win, one thing to try next, friendly readings
# ---------------------------------------------------------------------------------------------


def pace_word(wpm: int, low: int, high: int) -> str:
    if wpm < low - 25:
        return "very relaxed"
    if wpm < low:
        return "relaxed"
    if wpm <= high:
        return "comfortable"
    if wpm <= high + 25:
        return "brisk"
    return "very fast"


_WEIGHT = {"pace": 0.35, "pauses": 0.30, "hedges": 0.20, "fillers": 0.15, "liveliness": 0.15}


def coaching(*, wpm, typed, low, high, sub, fpm, top_filler, mid_ratio, long_pauses, hedge_total,
             hedges_per_100, top_hedge, pitch, confidence_note) -> dict:
    partial = confidence_note is not None
    rs: list[dict] = []
    if not typed and wpm > 0:
        in_band = low <= wpm <= high
        far = wpm < low - 15 or wpm > high + 15
        band = "good" if in_band else ("okay" if partial and wpm < low else "try" if far else "okay")
        rs.append({"metric": "pace", "label": "Pace", "value": f"{wpm} wpm · {pace_word(wpm, low, high)}",
                   "reference": f"Most listeners find {low}–{high} comfortable", "band": band})
    if not typed:
        if long_pauses >= 2:
            v, b = f"{long_pauses} long silences", "try"
        elif mid_ratio is None:
            v, b = "pauses measured roughly", "okay"
        elif mid_ratio <= 0.3:
            v, b = "mostly at punctuation", "good"
        elif mid_ratio <= 0.45:
            v, b = "some mid-phrase", "okay"
        else:
            v, b = "often mid-phrase", "try"
        rs.append({"metric": "pauses", "label": "Pauses", "value": v,
                   "reference": "Pauses at commas and full stops sound deliberate", "band": b})
    word = "hardly any" if fpm < 1 else "light" if fpm < 2.5 else "noticeable" if fpm < 5 else "frequent"
    rs.append({"metric": "fillers", "label": "Fillers", "value": f"{fpm:.1f} a minute · {word}",
               "reference": "Under 2 a minute usually goes unnoticed",
               "band": "good" if fpm < 1.5 else "okay" if fpm < 3 else "try"})
    hv = ("no hedges · direct" if hedge_total == 0 else
          f"{hedge_total} hedge{'' if hedge_total == 1 else 's'} · " +
          ("direct" if hedges_per_100 < 1 else "mostly direct" if hedges_per_100 < 2 else "a little soft"))
    rs.append({"metric": "hedges", "label": "Direct wording", "value": hv,
               "reference": "Plain statements sound more confident",
               "band": "good" if hedges_per_100 < 1 else "okay" if hedges_per_100 < 2 else "try"})
    if not typed and pitch:
        word, b = {"flat": ("quite flat", "try"), "steady": ("steady", "okay"),
                   "lively": ("lively", "good"), "very_lively": ("very lively", "okay")}[pitch["label"]]
        rs.append({"metric": "liveliness", "label": "Liveliness", "value": f"{pitch['range_st']:.1f} semitones · {word}",
                   "reference": "A range of about 4–12 semitones sounds engaged", "band": b})

    def sc(m: str) -> int:
        if m == "pace":
            return sub["pace"]
        if m == "pauses":
            return sub["pauses"]
        if m == "fillers":
            return sub["fillers"]
        if m == "hedges":
            return sub["wording"]
        return {"flat": 55, "steady": 75}.get(pitch["label"] if pitch else "", 90)

    def impact(r):
        return _WEIGHT[r["metric"]] * (100 - sc(r["metric"]))

    tries = [r for r in rs if r["band"] == "try"]
    pick = max(tries, key=impact) if tries else None
    if pick is None:
        okays = [r for r in rs if r["band"] == "okay" and not (r["metric"] == "pace" and partial)]
        pick = max(okays, key=impact) if okays else None
    wins = [r for r in rs if r["band"] == "good" and (pick is None or r["metric"] != pick["metric"])]
    win = max(wins, key=lambda r: _WEIGHT[r["metric"]]) if wins else None

    f1 = f"{fpm:.1f}"
    win_notes = {
        "pace": ("Easy-to-follow pace", f"{wpm} words a minute sits right in the comfortable range."),
        "pauses": ("Well-placed pauses", "Your pauses mostly landed at commas and full stops, so each one sounded deliberate."),
        "fillers": ("Clean delivery", "Hardly any \"um\"s or \"like\"s. That sounds confident."),
        "hedges": ("Direct and clear", "You stated your points plainly, without softening them."),
        "liveliness": ("A lively voice", "Your pitch moved enough to keep listeners with you."),
    }

    def try_note(m: str) -> tuple[str, str]:
        if m == "pace":
            if wpm < low:
                return ("Keep each sentence moving", f"You spoke at {wpm} wpm (relaxed). Most listeners find {low}–{high} comfortable. Keep going within a sentence and save the pauses for the full stops.")
            return ("Give listeners a breath", f"You spoke at {wpm} wpm (brisk). Most listeners find {low}–{high} comfortable. A short pause at each full stop slows you down without feeling slow.")
        if m == "pauses":
            if long_pauses >= 2:
                return ("Have the next point ready", f"There were {long_pauses} silences of 3 seconds or more. Jot down 3 key points before you start so the next one is always ready.")
            return ("Pause at the punctuation", f"About {round((mid_ratio or 0) * 100)}% of your pauses came mid-phrase. A pause at a comma or full stop sounds deliberate, while one mid-phrase can sound unsure.")
        if m == "fillers":
            tf = f', mostly "{top_filler}"' if top_filler else ""
            return ("Swap fillers for a breath", f"About {f1} fillers a minute{tf}. A one-second silent pause sounds more confident, and it gives you time to think.")
        if m == "hedges":
            th = f' with words like "{top_hedge}"' if top_hedge else ""
            return ("Say it like you mean it", f"You softened {hedge_total} points{th}. Try stating the point plainly, and keep a hedge only when you're truly unsure.")
        return ("Let your voice move", "Your pitch stayed in a narrow band. Lift one key word in each sentence, hold the note at commas, and save the fall for the end of your point.")

    wt = win_notes[win["metric"]] if win else ("You did the hard part", "You spoke out loud and finished. Every session makes the next one easier.")
    tt = try_note(pick["metric"]) if pick else ("Keep this up", "Everything sat in a comfortable range. Next time, try opening with your bottom line in the first sentence.")
    return {
        "win": {"metric": win["metric"] if win else None, "title": wt[0], "body": wt[1]},
        "try_next": {"metric": pick["metric"] if pick else None, "title": tt[0], "body": tt[1]},
        "readings": rs, "confidence_note": confidence_note,
    }


def confidence_note(typed: bool, wpm: int, script_coverage: float | None, coverage: float | None) -> str | None:
    if typed:
        return None
    if coverage is not None and coverage < 0.85:
        return "We may have missed some words this time, so pace could read low."
    if script_coverage is not None and script_coverage < 0.75:
        return (f"Only {round(script_coverage * 100)}% of the script was matched. If you read all of it, "
                "we probably missed some words, so pace could read low.")
    if 0 < wpm < 70:
        return "Pace came out very low. If you spoke normally, we probably missed some words."
    return None

# ---------------------------------------------------------------------------------------------
# Pace series and script alignment
# ---------------------------------------------------------------------------------------------


def pace_series(toks: list[Token], elapsed_ms: int, window_ms=10000, step_ms=1000) -> list[list[int]]:
    if not toks or elapsed_ms <= 0:
        return []
    ends = [t.end_ms for t in toks]
    out, lo, hi = [], 0, 0
    t = min(window_ms // 2, elapsed_ms)
    while t <= elapsed_ms:
        while hi < len(ends) and ends[hi] <= t:
            hi += 1
        while lo < hi and ends[lo] <= t - window_ms:
            lo += 1
        span = max(min(window_ms, t), 1000)
        out.append([t, int((hi - lo) * 60000 / span)])
        t += step_ms
    return out


def align_script(script: str, toks: list[Token], low: int, high: int) -> dict:
    """Word alignment of what was said against the script: coverage over the stretch read,
    per-sentence status and pace, skipped sentences and ad-libs."""
    stoks = tokenize(script)
    if not stoks:
        return {}
    a = [t.norm for t in stoks]
    b = [t.norm for t in toks]
    sm = SequenceMatcher(None, a, b, autojunk=False)
    matched: dict[int, int] = {}       # script idx -> spoken idx
    adlibs: list[list[int]] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                matched[i1 + k] = j1 + k
        elif tag in ("insert", "replace") and j2 > j1:
            adlibs.append([j1, j2 - j1])
    sents = sentences(stoks)
    out_s = []
    skipped = 0
    for s in sents:
        idx = [t.index for t in s]
        hit = [matched[i] for i in idx if i in matched]
        share = len(hit) / len(idx)
        status = "read" if share >= 0.7 else "partial" if share >= 0.3 else "skipped"
        if status == "skipped":
            skipped += 1
        wpm = None
        if len(hit) >= 4:
            t0, t1 = toks[min(hit)].start_ms, toks[max(hit)].end_ms
            if t1 - t0 > 800:
                wpm = int(len(idx) * 60000 / (t1 - t0))
        out_s.append({"from": idx[0], "to": idx[-1], "text": " ".join(t.raw for t in s), "status": status,
                      "matched": round(share, 2), "wpm": wpm,
                      "band": pace_band(wpm, low, high) if wpm else None})
    if matched:
        lo, hi = min(matched), max(matched)
        coverage = sum(1 for i in matched if lo <= i <= hi) / (hi - lo + 1)
    else:
        coverage = 0.0
    script_wpm = None
    if len(matched) >= 8:
        first_i, last_i = min(matched), max(matched)
        t0, t1 = toks[matched[first_i]].start_ms, toks[matched[last_i]].end_ms
        if t1 - t0 >= 5000:
            script_wpm = round((last_i - first_i + 1) * 60000 / (t1 - t0))
    return {
        "script_tokens": [{"raw": t.raw, "said": t.index in matched} for t in stoks],
        "sentences": out_s, "coverage": round(coverage, 3), "skipped_sentences": skipped,
        "adlibs": adlibs, "script_wpm": script_wpm, "words_read": len(matched), "script_words": len(stoks),
    }


def span_dicts(spans: list[Span]) -> list[dict]:
    return [asdict(s) for s in spans]

# ---------------------------------------------------------------------------------------------
# Melody and phrase endings (voice-coach concepts, e.g. Roger Love: "hold the comma", "land the
# last word", "use more notes"). HEURISTIC and uncalibrated: shown as guides, not scored.
# ---------------------------------------------------------------------------------------------


def _semitones(hz: float, ref: float) -> float:
    return 12 * math.log2(hz / ref)


def notes_used(pitch_hz: list[float], min_share: float = 0.015) -> int | None:
    """Distinct semitone 'notes' the voice spent at least min_share of voiced time on."""
    voiced = [h for h in pitch_hz if h > 0]
    if len(voiced) < 30:
        return None
    med = _percentile(voiced, 50)
    bins: dict[int, int] = {}
    for h in voiced:
        st = _semitones(h, med)
        if abs(st) <= 12:
            k = round(st)
            bins[k] = bins.get(k, 0) + 1
    n = sum(bins.values())
    return sum(1 for c in bins.values() if c / n >= min_share)


def phrase_endings(chs: list[Chunk], pitch_hz: list[float], rms_db: list[float], frame_ms: int,
                   pauses: list[tuple[int, int]] | None) -> dict:
    """For each chunk, the pitch direction over its last ~500 ms of voiced audio and whether the
    volume faded at the end. A chunk 'ends' where the next pause starts (from the audio) when one
    is close, else at its last word."""
    voiced = [h for h in pitch_hz if h > 0]
    if len(voiced) < 30 or not chs:
        return {"ends": [], "comma_falls": 0, "comma_total": 0, "sentence_falls": 0, "sentence_total": 0,
                "trail": 0, "trail_total": 0}
    med = _percentile(voiced, 50)
    pstarts = sorted(p[0] for p in (pauses or []))
    ends = []
    for ci, c in enumerate(chs):
        end = c.end_ms
        near = [p for p in pstarts if abs(p - c.end_ms) <= 450]
        if near:
            end = min(near, key=lambda p: abs(p - c.end_ms))
        start = max(c.start_ms, end - 520)
        f0, f1 = int(start // frame_ms), int(end // frame_ms)
        pts = [(i * frame_ms, _semitones(pitch_hz[i], med)) for i in range(f0, min(f1, len(pitch_hz)))
               if pitch_hz[i] > 0 and abs(_semitones(pitch_hz[i], med)) <= 12]
        direction = None
        if len(pts) >= 5:
            n = len(pts)
            mx = sum(p[0] for p in pts) / n
            my = sum(p[1] for p in pts) / n
            den = sum((p[0] - mx) ** 2 for p in pts) or 1
            slope = sum((p[0] - mx) * (p[1] - my) for p in pts) / den   # semitones per ms
            change = slope * (pts[-1][0] - pts[0][0])
            direction = "falling" if change <= -1.5 else "rising" if change >= 1.5 else "level"
        trail = None
        c0, c1 = int(c.start_ms // frame_ms), int(end // frame_ms)
        body = [rms_db[i] for i in range(c0, min(c1, len(rms_db)))]
        # Peak loudness of roughly the last word vs the phrase body. Using the peak (not the mean)
        # ignores the natural decay into the pause that the pause detector itself keys on.
        tail = [rms_db[i] for i in range(max(c0, int((end - 380) // frame_ms)), min(c1, len(rms_db)))]
        if len(body) >= 12 and len(tail) >= 6:
            trail = (_percentile(body, 60) - _percentile(tail, 85)) >= 8
        kind = "sentence" if c.ends_sentence else "clause" if c.ends_clause else "mid"
        ends.append({"chunk": ci, "kind": kind, "dir": direction, "trail": trail})
    last = len(chs) - 1
    commas = [e for e in ends if e["kind"] == "clause" and e["dir"] and e["chunk"] != last]
    sents = [e for e in ends if e["kind"] == "sentence" and e["dir"]]
    trails = [e for e in ends if e["trail"] is not None]
    return {
        "ends": ends,
        "comma_falls": sum(1 for e in commas if e["dir"] == "falling"), "comma_total": len(commas),
        "sentence_falls": sum(1 for e in sents if e["dir"] == "falling"), "sentence_total": len(sents),
        "trail": sum(1 for e in trails if e["trail"]), "trail_total": len(trails),
    }


def voice_readings(pe: dict, notes: int | None, pace_sd: float | None) -> list[dict]:
    """Extra readings (not part of the score): phrase endings, last words, pace variety."""
    out = []
    if pe["comma_total"] >= 3:
        f, n = pe["comma_falls"], pe["comma_total"]
        share = f / n
        out.append({"metric": "endings", "label": "Phrase endings", "value": f"dropped at {f} of {n} commas",
                    "reference": "Holding or lifting at a comma says “there's more”; a drop says “I'm done”",
                    "band": "try" if share >= 0.7 else "okay" if share >= 0.45 else "good", "guide": True,
                    "score": int(max(0, 100 - 100 * max(0.0, share - 0.3)))})
    if pe["trail_total"] >= 4:
        t, n = pe["trail"], pe["trail_total"]
        share = t / n
        out.append({"metric": "last_word", "label": "Last words", "value": "landed clearly" if t == 0 else f"faded on {t} of {n} phrases",
                    "reference": "The word before a pause is the one listeners hold on to",
                    "band": "try" if share >= 0.4 else "okay" if share >= 0.2 else "good", "guide": True,
                    "score": int(max(0, 100 - 120 * share))})
    if pace_sd is not None:
        word, band = (("very even", "okay") if pace_sd < 12 else ("varied", "good") if pace_sd <= 38 else ("jumpy", "okay"))
        out.append({"metric": "pace_variety", "label": "Pace variety", "value": f"±{pace_sd:.0f} wpm · {word}",
                    "reference": "Speed up for the exciting parts, slow down for the important ones",
                    "band": band, "guide": True, "score": 70 if word == "very even" else 85 if word == "jumpy" else 95})
    if notes is not None:
        out.append({"metric": "notes", "label": "Notes used", "value": f"{notes} notes",
                    "reference": "Many speakers use only a handful; more notes sound more musical and engaged",
                    "band": "try" if notes < 5 else "okay" if notes < 8 else "good", "guide": True,
                    "score": 55 if notes < 5 else 75 if notes < 8 else 92})
    return out


VOICE_WEIGHT = {"endings": 0.12, "last_word": 0.12, "notes": 0.10, "pace_variety": 0.06}


def voice_try_note(r: dict, pe: dict, notes: int | None) -> tuple[str, str]:
    m = r["metric"]
    if m == "endings":
        return ("Hold the comma", f"Your voice dropped at {pe['comma_falls']} of {pe['comma_total']} commas. A drop tells listeners "
                "you've finished, which invites interruptions and can sound flat. At a comma, hold the note or lift it a "
                "little, then pause; save the full drop for the end of your point.")
    if m == "last_word":
        return ("Land the last word", f"Your volume faded at the end of {pe['trail']} phrases, usually a sign of running out "
                "of air. Breathe before the phrase, keep the air going to the final word, then stop and let the silence work.")
    if m == "notes":
        return ("Use more notes", f"You spoke on about {notes} notes. Try the stair drill: say a line walking up in pitch, then "
                "walking down. It feels silly at first, and that's how your ear learns more range.")
    return ("Mix up your pace", "Your pace stayed very even. Move a little faster through exciting or familiar parts and slow "
            "down for the key point, then pause after it.")

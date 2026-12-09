/**
 * Live captions from the browser's speech recognizer (Chrome, Edge, Safari). Used for the live
 * pace needle, filler counter, teleprompter follow and as a fallback transcript when the server
 * can't transcribe. Note: in Chrome this recognition runs on Google's servers.
 *
 * Word timing follows the Android TimedTranscript: words added in an update are spread over the
 * time since the previous update, but no earlier than 300 ms per word before it arrived.
 */
type Rec = any // eslint-disable-line @typescript-eslint/no-explicit-any

export interface TimedWord { raw: string; s: number; e: number }

export const speechSupported = () => !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'er', 'erm', 'like', 'basically', 'literally', 'actually', 'hmm'])

export function liveFillerCount(text: string): number {
  const toks = text.toLowerCase().replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean)
  let n = 0
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]
    if (t === 'like' && i > 0 && ['would', 'looks', 'look', 'feels', 'feel', 'seems', 'sounds', "i'd", "you'd", "we'd"].includes(toks[i - 1])) continue
    if (FILLERS.has(t)) n++
    else if ((t === 'you' && toks[i + 1] === 'know') || (t === 'i' && toks[i + 1] === 'mean')) n++
  }
  return n
}

export class LiveSpeech {
  private rec: Rec | null = null
  private running = false
  private committed = ''
  private interim = ''
  words: TimedWord[] = []
  private lastGrowth = 0
  /** Arrival times of words, for the rolling pace. */
  private arrivals: number[] = []
  onText?: (full: string, latest: string) => void
  onError?: (msg: string) => void

  constructor(private clock: () => number, private lang = navigator.language || 'en-US') {}

  start() {
    const C = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!C) return false
    this.running = true
    this.spawn(C)
    return true
  }

  private spawn(C: any) {
    const r: Rec = new C()
    r.continuous = true
    r.interimResults = true
    r.lang = this.lang
    r.onresult = (e: any) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) this.committed = (this.committed + ' ' + res[0].transcript).trim()
        else interim += res[0].transcript
      }
      this.interim = interim.trim()
      this.update()
    }
    r.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.running = false; this.onError?.('Live captions are blocked in this browser.') }
    }
    r.onend = () => {
      // Recognition stops after silences; keep it going for the whole take.
      if (this.running) {
        this.committed = this.full
        this.interim = ''
        try { this.spawn(C) } catch { /* ignore */ }
      }
    }
    try { r.start() } catch { /* already started */ }
    this.rec = r
  }

  get full(): string { return (this.committed + ' ' + this.interim).trim() }

  private update() {
    const now = this.clock()
    const toks = this.full.split(/\s+/).filter(Boolean)
    const old = this.words.length
    for (let i = 0; i < Math.min(old, toks.length); i++) this.words[i].raw = toks[i]
    if (toks.length < old) { this.words.length = toks.length; this.onText?.(this.full, ''); return }
    const added = toks.length - old
    if (added > 0) {
      const prevEnd = Math.max(this.lastGrowth, this.words[old - 1]?.e ?? 0)
      const spanStart = Math.max(prevEnd, now - added * 300)
      const span = Math.max(0, now - spanStart)
      for (let j = 0; j < added; j++) {
        this.words.push({ raw: toks[old + j], s: spanStart + (span * j) / added, e: spanStart + (span * (j + 1)) / added })
        this.arrivals.push(now)
      }
      this.lastGrowth = now
    }
    this.onText?.(this.full, toks.slice(-6).join(' '))
  }

  /** Words per minute over the last 15 s (0 until 5 s of speech). */
  rollingWpm(): number {
    const now = this.clock()
    if (now < 5000) return 0
    const win = Math.min(15000, now)
    const n = this.arrivals.filter(t => t > now - win).length
    return Math.round((n * 60000) / win)
  }

  stop() {
    this.running = false
    try { this.rec?.stop() } catch { /* ignore */ }
    this.rec = null
  }
}

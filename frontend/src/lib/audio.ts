/**
 * Microphone engine: records the take (MediaRecorder) and, every animation frame, exposes a
 * smoothed level, 6 log-spaced energy bands and a pitch estimate for the live visuals.
 */
export interface AudioFrame { level: number; bands: number[]; pitchHz: number; voiced: boolean }

const SILENT: AudioFrame = { level: 0, bands: [0, 0, 0, 0, 0, 0], pitchHz: 0, voiced: false }

function pickMime(): string {
  const prefs = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']
  return prefs.find(m => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? ''
}

export class MicEngine {
  private stream?: MediaStream
  private ctx?: AudioContext
  private analyser?: AnalyserNode
  private rec?: MediaRecorder
  private chunks: Blob[] = []
  private time = new Float32Array(2048)
  private freq = new Float32Array(1024)
  private startedAt = 0
  private pausedTotal = 0
  private pausedAt = 0
  silenceMs = 0
  private lastVoiceAt = 0
  latest: AudioFrame = SILENT
  mime = ''

  async open(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    this.ctx = new AudioContext()
    const src = this.ctx.createMediaStreamSource(this.stream)
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.6
    src.connect(this.analyser)
  }

  get isOpen() { return !!this.stream }

  startRecording() {
    if (!this.stream) throw new Error('Microphone not open')
    this.mime = pickMime()
    this.rec = new MediaRecorder(this.stream, this.mime ? { mimeType: this.mime, audioBitsPerSecond: 48000 } : undefined)
    this.chunks = []
    this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data) }
    this.rec.start(1000)
    this.startedAt = performance.now()
    this.pausedTotal = 0
    this.lastVoiceAt = this.startedAt
  }

  get recording() { return this.rec?.state === 'recording' }
  get paused() { return this.rec?.state === 'paused' }

  pause() { if (this.rec?.state === 'recording') { this.rec.pause(); this.pausedAt = performance.now() } }
  resume() { if (this.rec?.state === 'paused') { this.rec.resume(); this.pausedTotal += performance.now() - this.pausedAt } }

  /** Recording time in ms, excluding paused stretches. */
  elapsed(): number {
    if (!this.startedAt) return 0
    const now = this.paused ? this.pausedAt : performance.now()
    return Math.max(0, now - this.startedAt - this.pausedTotal)
  }

  async stop(): Promise<Blob> {
    const rec = this.rec
    if (!rec) return new Blob()
    const done = new Promise<void>(res => { rec.onstop = () => res() })
    if (rec.state !== 'inactive') rec.stop()
    await done
    return new Blob(this.chunks, { type: (this.mime || rec.mimeType || 'audio/webm').split(';')[0] })
  }

  close() {
    try { if (this.rec && this.rec.state !== 'inactive') this.rec.stop() } catch { /* ignore */ }
    this.stream?.getTracks().forEach(t => t.stop())
    this.ctx?.close().catch(() => {})
    this.stream = undefined; this.ctx = undefined; this.analyser = undefined
    this.latest = SILENT
  }

  /** Call once per animation frame. */
  sample(): AudioFrame {
    const a = this.analyser
    if (!a || !this.ctx) return (this.latest = SILENT)
    a.getFloatTimeDomainData(this.time)
    let sum = 0
    for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i]
    const rms = Math.sqrt(sum / this.time.length)
    const db = 20 * Math.log10(Math.max(rms, 1e-6))
    const level = Math.min(1, Math.max(0, (db + 58) / 46))

    a.getFloatFrequencyData(this.freq)
    const sr = this.ctx.sampleRate
    const binHz = sr / a.fftSize
    const edges = [80, 180, 350, 700, 1400, 2800, 6000]
    const bands: number[] = []
    for (let b = 0; b < 6; b++) {
      const lo = Math.max(1, Math.floor(edges[b] / binHz)), hi = Math.max(lo + 1, Math.floor(edges[b + 1] / binHz))
      let s = 0
      for (let i = lo; i < hi; i++) s += this.freq[i]
      bands.push(Math.min(1, Math.max(0, (s / (hi - lo) + 95) / 60)))
    }
    const voiced = level > 0.22
    const pitchHz = voiced ? this.pitch(sr) : 0
    const now = performance.now()
    if (voiced) this.lastVoiceAt = now
    this.silenceMs = this.recording ? now - this.lastVoiceAt : 0
    return (this.latest = { level, bands, pitchHz, voiced })
  }

  /** Autocorrelation pitch over 70–400 Hz; 0 when not periodic enough. */
  private pitch(sr: number): number {
    const x = this.time, n = x.length
    const minLag = Math.floor(sr / 400), maxLag = Math.min(Math.floor(sr / 70), n - 1)
    let best = 0, bestLag = 0, energy = 0
    for (let i = 0; i < n; i++) energy += x[i] * x[i]
    if (energy < 1e-4) return 0
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0
      for (let i = 0; i + lag < n; i += 2) c += x[i] * x[i + lag]
      if (c > best) { best = c; bestLag = lag }
    }
    const norm = (best * 2) / energy
    return norm > 0.45 && bestLag ? sr / bestLag : 0
  }
}

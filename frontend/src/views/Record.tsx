import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { VoiceVisual } from '../components/VoiceVisual'
import { IPause, IPlay, ISkip, ISettings, IX } from '../components/Icons'
import { MicEngine } from '../lib/audio'
import { LiveSpeech, liveFillerCount, speechSupported } from '../lib/speech'
import { api } from '../lib/api'
import { navigate } from '../lib/router'
import { setupCell, toast } from '../lib/store'
import { getSettings, setSettings, useSettings } from '../lib/settings'
import { clock } from '../lib/format'
import { refreshSessions } from '../App'

type Phase = 'asking' | 'denied' | 'prep' | 'countdown' | 'live' | 'uploading' | 'error'

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, '')

export function Record() {
  const setup = setupCell.use()
  const s = useSettings()
  const mic = useRef(new MicEngine()).current
  const speech = useRef<LiveSpeech | null>(null)
  const [phase, setPhase] = useState<Phase>('asking')
  const [count, setCount] = useState(3)
  const [prepLeft, setPrepLeft] = useState(setup?.prepSeconds ?? 0)
  const [, tick] = useState(0)
  const [caption, setCaption] = useState({ full: '', latest: '' })
  const [fillers, setFillers] = useState(0)
  const [bump, setBump] = useState(0)
  const [qi, setQi] = useState(0)
  const qTimes = useRef<number[]>([])
  const [error, setError] = useState('')
  const [paused, setPaused] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [scriptPos, setScriptPos] = useState(0)
  const [tuneOpen, setTuneOpen] = useState(false)
  const targetHit = useRef(false)
  const wake = useRef<any>(null)

  useEffect(() => { if (!setup) navigate('/practice/topic', true) }, [setup])

  // Script tokens for the teleprompter.
  const scriptParas = useMemo(() => {
    if (!setup?.script) return [] as { raw: string; n: string; i: number }[][]
    let i = 0
    return setup.script.split(/\n\s*\n/).map(p => p.split(/\s+/).filter(Boolean).map(raw => ({ raw, n: norm(raw), i: i++ })))
  }, [setup?.script])
  const scriptFlat = useMemo(() => scriptParas.flat(), [scriptParas])

  // Open the microphone first; nothing records until the countdown ends.
  useEffect(() => {
    if (!setup) return
    let cancelled = false
    mic.open().then(() => {
      if (cancelled) return
      setPhase(setup.prepSeconds > 0 ? 'prep' : 'countdown')
    }).catch(err => {
      setPhase('denied')
      setError(err?.name === 'NotAllowedError' ? 'Microphone access was blocked.' : 'No microphone was found.')
    })
    return () => { cancelled = true; speech.current?.stop(); mic.close(); speechSynthesis?.cancel(); wake.current?.release?.() }
  }, [])

  // Animation/clock tick while active.
  useEffect(() => {
    if (phase !== 'live' && phase !== 'prep' && phase !== 'countdown') return
    let raf = 0
    const loop = () => { raf = requestAnimationFrame(loop); mic.sample(); tick(t => (t + 1) % 1e6) }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [phase])

  // Prep countdown.
  useEffect(() => {
    if (phase !== 'prep') return
    if (prepLeft <= 0) { setPhase('countdown'); return }
    const t = setTimeout(() => setPrepLeft(p => p - 1), 1000)
    return () => clearTimeout(t)
  }, [phase, prepLeft])

  // 3-2-1.
  useEffect(() => {
    if (phase !== 'countdown') return
    if (count <= 0) { begin(); return }
    const t = setTimeout(() => setCount(c => c - 1), 800)
    return () => clearTimeout(t)
  }, [phase, count])

  // Warn before leaving mid-take.
  useEffect(() => {
    if (phase !== 'live') return
    const f = (e: BeforeUnloadEvent) => { e.preventDefault() }
    addEventListener('beforeunload', f)
    return () => removeEventListener('beforeunload', f)
  }, [phase])

  // Keyboard: Space pause/resume, Enter finish, N next question, Esc cancel.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (phase !== 'live') return
      if (e.code === 'Space') { e.preventDefault(); togglePause() }
      else if (e.key === 'Enter') { e.preventDefault(); finish() }
      else if (e.key.toLowerCase() === 'n' && setup?.mode === 'qa') nextQuestion()
      else if (e.key === 'Escape') cancel()
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })

  function startSpeech() {
    if (!speechSupported()) return
    if (!speech.current) {
      const ls = new LiveSpeech(() => mic.elapsed())
      ls.onText = (full, latest) => {
        setCaption({ full, latest })
        const f = liveFillerCount(full)
        setFillers(prev => { if (f > prev) setBump(b => b + 1); return f })
        if (setup?.mode === 'script') follow(ls)
      }
      speech.current = ls
    }
    speech.current.start()
  }

  /** Teleprompter follow: find the last few heard words just ahead of the current position. */
  function follow(ls: LiveSpeech) {
    const heard = ls.words.slice(-4).map(w => norm(w.raw)).filter(Boolean)
    if (heard.length < 2) return
    setScriptPos(pos => {
      const lo = Math.max(0, pos - 6), hi = Math.min(scriptFlat.length, pos + 40)
      let best = -1, bestScore = 1
      for (let i = lo; i < hi; i++) {
        let sc = 0
        for (let k = 0; k < heard.length; k++) {
          const j = i - (heard.length - 1 - k)
          if (j >= 0 && scriptFlat[j]?.n === heard[k]) sc++
        }
        if (sc > bestScore || (sc === bestScore && sc > 1 && best < 0)) { bestScore = sc; best = i }
      }
      return best >= 0 ? Math.max(pos, best + 1) : pos
    })
  }

  function begin() {
    try { mic.startRecording() } catch { setError('Could not start recording.'); setPhase('error'); return }
    setPhase('live')
    ;(navigator as any).wakeLock?.request?.('screen').then((w: any) => { wake.current = w }).catch(() => {})
    if (setup?.mode === 'qa') askQuestion(0)
    else startSpeech()
  }

  /** Q&A: show (and optionally speak) a question; recording pauses while the question is read. */
  function askQuestion(i: number) {
    setQi(i)
    const q = setup!.questions![i]
    const mark = () => { qTimes.current[i] = Math.round(mic.elapsed()) }
    if (setup!.readQuestionsAloud && 'speechSynthesis' in window) {
      mic.pause(); speech.current?.stop(); setSpeaking(true)
      const u = new SpeechSynthesisUtterance(q)
      u.rate = 1.0
      const done = () => { setSpeaking(false); mic.resume(); mark(); startSpeech() }
      u.onend = done; u.onerror = done
      speechSynthesis.cancel(); speechSynthesis.speak(u)
    } else { mark(); startSpeech() }
  }

  function nextQuestion() {
    if (!setup?.questions || speaking) return
    if (qi + 1 >= setup.questions.length) { finish(); return }
    askQuestion(qi + 1)
  }

  function togglePause() {
    if (mic.paused) { mic.resume(); startSpeech(); setPaused(false) } else { mic.pause(); speech.current?.stop(); setPaused(true) }
  }

  function cancel() {
    if (phase === 'live' && mic.elapsed() > 5000 && !confirm('Discard this take?')) return
    speech.current?.stop(); mic.close(); speechSynthesis?.cancel()
    history.length > 1 ? history.back() : navigate('/')
  }

  async function finish() {
    if (phase !== 'live') return
    const elapsed = mic.elapsed()
    speech.current?.stop(); speechSynthesis?.cancel()
    if (elapsed < 3000) { toast('That was very short. Speak for at least a few seconds.'); mic.close(); history.back(); return }
    setPhase('uploading')
    const blob = await mic.stop()
    mic.close()
    wake.current?.release?.()
    const st = getSettings()
    const f = new FormData()
    f.set('meta', JSON.stringify({
      mode: setup!.mode, pack: setup!.pack, title: setup!.title, script: setup!.script ?? null, topic: setup!.topic ?? null,
      questions: setup!.questions ?? [], question_times_ms: qTimes.current.filter(x => x != null),
      target_seconds: setup!.targetSeconds, target_low: st.targetLow, target_high: st.targetHigh, save_audio: st.saveAudio,
      subtrack: setup!.subtrack ?? null, audience: setup!.audience ?? null,
    }))
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
    f.set('audio', blob, `take.${ext}`)
    const words = speech.current?.words ?? []
    if (words.length) f.set('browser_words', JSON.stringify(words.map(w => [w.raw, Math.round(w.s), Math.round(w.e)])))
    try {
      const r = await api.create(f)
      refreshSessions()
      navigate(`/session/${r.id}?fresh=1`, true)
    } catch (e: any) {
      setError(e.message); setPhase('error')
    }
  }

  if (!setup) return null
  const elapsed = mic.elapsed()
  const target = setup.targetSeconds * 1000
  if (phase === 'live' && target && elapsed > target && !targetHit.current) {
    targetHit.current = true
    navigator.vibrate?.(60)
    toast('Target time reached. Land your last point.')
  }
  const wpm = speech.current?.rollingWpm() ?? 0
  const paceBand = !wpm ? 'muted' : wpm < s.targetLow ? 'pace-slow' : wpm <= s.targetHigh ? 'pace-on_target' : wpm <= s.targetHigh + 30 ? 'pace-fast' : 'pace-rushing'
  const silence = mic.silenceMs
  const frame = () => (phase === 'live' && !paused && !speaking ? mic.latest : null)
  const isScript = setup.mode === 'script'

  return (
    <div class="stage" role="dialog" aria-modal="true" aria-label="Recording">
      <div class="stage-top">
        <button class="btn icon ghost" onClick={cancel} aria-label="Cancel and go back"><IX /></button>
        <div class="row" style={{ '--gap': '10px', justifyContent: 'center' }}>
          {phase === 'live' && (
            <span class={`live-pill ${paused ? 'paused' : ''}`} aria-live="off">
              <span class="rec-dot" />{paused ? 'Paused' : speaking ? 'Listening to question' : 'Recording'} · <span class="num">{clock(elapsed)}</span>
              {target > 0 && <span class="muted num">/ {clock(target)}</span>}
            </span>
          )}
          {isScript && phase === 'live' && s.liveStats && wpm > 0 && <span class="live-pill num" style={{ color: `var(--${paceBand})` }}>{wpm} wpm</span>}
          {isScript && phase === 'live' && <VoiceVisual source={frame} mode={s.visual === 'off' ? 'off' : 'orb'} size={44} />}
        </div>
        <div class="row" style={{ '--gap': '8px' }}>
          {phase === 'live' && (
            <button class="btn icon ghost" onClick={() => setTuneOpen(v => !v)} aria-label="Tune display" aria-expanded={tuneOpen}><ISettings /></button>
          )}
          <span class="small muted" style={{ maxWidth: 180, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{setup.title}</span>
        </div>
      </div>

      {tuneOpen && phase === 'live' && (
        <div class="card tight stack" style={{ position: 'fixed', top: 68, right: 16, zIndex: 80, width: 'min(320px, calc(100vw - 32px))', '--gap': '10px', background: 'var(--card-solid)' }}>
          <div class="row between"><b class="small">Display & cues</b><button class="btn sm ghost" onClick={() => setTuneOpen(false)}>Done</button></div>
          {isScript && <>
            <div class="field"><label class="tiny">Text size · {s.promptSize}px</label>
              <input type="range" min={22} max={56} value={s.promptSize} onInput={e => setSettings({ promptSize: +(e.target as HTMLInputElement).value })} />
            </div>
            <label class="row between small" style={{ cursor: 'pointer' }}><span>Pause marks (| / ‖)</span><span class="switch"><input type="checkbox" checked={s.pauseMarks} onChange={e => setSettings({ pauseMarks: (e.target as HTMLInputElement).checked })} /><span /></span></label>
            <div class="row between small"><span>Margins</span><div class="seg">
              <button aria-pressed={s.promptMargin === 'narrow'} onClick={() => setSettings({ promptMargin: 'narrow' })}>Narrow</button>
              <button aria-pressed={s.promptMargin === 'standard'} onClick={() => setSettings({ promptMargin: 'standard' })}>Standard</button>
            </div></div>
            <button class="btn sm" onClick={() => { setScriptPos(0); setTuneOpen(false) }}>Jump to start</button>
          </>}
          <label class="row between small" style={{ cursor: 'pointer' }}><span>Live pace & fillers</span><span class="switch"><input type="checkbox" checked={s.liveStats} onChange={e => setSettings({ liveStats: (e.target as HTMLInputElement).checked })} /><span /></span></label>
          {!isScript && <label class="row between small" style={{ cursor: 'pointer' }}><span>Live captions</span><span class="switch"><input type="checkbox" checked={s.liveTranscript} onChange={e => setSettings({ liveTranscript: (e.target as HTMLInputElement).checked })} /><span /></span></label>}
        </div>
      )}

      <div class="stage-mid">
        {phase === 'asking' && <div class="stack" style={{ alignItems: 'center', textAlign: 'center' }}><div class="spinner" /><p class="muted">Allow microphone access to begin.</p></div>}
        {phase === 'denied' && (
          <div class="stack card" style={{ maxWidth: 460, textAlign: 'center', alignItems: 'center' }}>
            <h2>{error}</h2>
            <p class="muted small">Click the microphone or lock icon in your browser's address bar, allow the microphone for this site, then reload. Or type your answer instead.</p>
            <div class="row"><button class="btn primary" onClick={() => location.reload()}>Reload</button><button class="btn ghost" onClick={() => history.back()}>Back</button></div>
          </div>
        )}
        {phase === 'prep' && (
          <div class="stack" style={{ alignItems: 'center', textAlign: 'center', maxWidth: 720 }}>
            <span class="eyebrow">Prepare · {prepLeft}s</span>
            <p class="display" style={{ fontSize: 'clamp(24px,3.2vw,34px)', lineHeight: 1.3 }}>{setup.topic}</p>
            <p class="muted">Jot down your bottom line and three points. Start when you're ready.</p>
            <button class="btn primary lg" onClick={() => setPhase('countdown')}>I'm ready</button>
          </div>
        )}
        {phase === 'countdown' && <div class="countdown num" key={count} aria-live="assertive">{count > 0 ? count : ''}</div>}
        {phase === 'live' && isScript && (
          <Prompter paras={scriptParas} pos={scriptPos} marks={s.pauseMarks} size={s.promptSize} margin={s.promptMargin}
            onJump={i => setScriptPos(i)}
            autoAdvance={!speechSupported() || (elapsed > 5000 && !(speech.current?.words.length))} onAdvance={() => { if (mic.latest.voiced) setScriptPos(p => Math.min(scriptFlat.length, p + 1)) }} />
        )}
        {phase === 'live' && !isScript && (
          <div class="stack" style={{ alignItems: 'center', '--gap': '18px', width: '100%' }}>
            {setup.mode === 'topic' && <p class="muted" style={{ maxWidth: 680, textAlign: 'center' }}>{setup.topic}</p>}
            {setup.mode === 'qa' && (
              <div class="qcard" aria-live="polite">
                <span class="eyebrow">Question {qi + 1} of {setup.questions!.length}</span>
                <p class="q" style={{ marginTop: 8 }}>{setup.questions![qi]}</p>
              </div>
            )}
            <VoiceVisual source={frame} mode={s.visual === 'off' ? 'orb' : s.visual} size={Math.max(120, Math.min(300, innerWidth * 0.7, innerHeight * 0.36))} />
            {s.liveTranscript && speechSupported() && (
              <p class="caption" aria-live="off">{caption.full.length > 160 ? '…' + caption.full.slice(-160) : caption.full || <span class="muted">Start speaking…</span>}</p>
            )}
          </div>
        )}
        {phase === 'uploading' && (
          <div class="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
            <VoiceVisual mode="blob" size={220} />
            <h2>Listening back…</h2>
            <p class="muted small">Measuring pace, pauses, fillers and liveliness.</p>
          </div>
        )}
        {phase === 'error' && (
          <div class="stack card" style={{ maxWidth: 460, textAlign: 'center', alignItems: 'center' }}>
            <h2>That didn't work</h2><p class="muted">{error}</p>
            <div class="row"><button class="btn primary" onClick={() => location.reload()}>Try again</button><a class="btn ghost" href="/">Home</a></div>
          </div>
        )}
      </div>

      {phase === 'live' && (
        <div class="stack" style={{ alignItems: 'center', '--gap': '14px' }}>
          {s.liveStats && !isScript && (
            <div class="live-stats" aria-hidden="true">
              <div class="live-stat"><b style={{ color: `var(--${paceBand})` }}>{wpm || '—'}</b><span>wpm now</span></div>
              <div class="live-stat"><b key={bump} class={bump ? 'bump' : ''}>{speechSupported() ? fillers : '—'}</b><span>fillers</span></div>
              <div class="live-stat"><b style={{ color: silence > 3000 ? 'var(--band-try)' : silence > 1200 ? 'var(--band-okay)' : undefined }}>{silence > 700 && !paused ? `${(silence / 1000).toFixed(1)}s` : '·'}</b><span>pause</span></div>
            </div>
          )}
          <div class="stage-bottom">
            <button class="btn icon" onClick={togglePause} aria-label={paused ? 'Resume' : 'Pause'} disabled={speaking}>{paused ? <IPlay /> : <IPause />}</button>
            <button class="rec-btn" onClick={finish} aria-label="Finish and analyse"><span class="sq" /></button>
            {setup.mode === 'qa'
              ? <button class="btn icon" onClick={nextQuestion} aria-label="Next question" disabled={speaking}><ISkip /></button>
              : <span style={{ width: 44 }} />}
          </div>
        </div>
      )}
    </div>
  )
}

function Prompter({ paras, pos, marks, size, margin, autoAdvance, onAdvance, onJump }: {
  paras: { raw: string; n: string; i: number }[][]; pos: number; marks: boolean; size: number; margin: 'narrow' | 'standard'
  autoAdvance: boolean; onAdvance: () => void; onJump?: (i: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [y, setY] = useState(0)
  // Keep the current word on the eye line (upper third).
  useEffect(() => {
    const el = inner.current?.querySelector<HTMLElement>(`[data-i="${Math.max(0, pos - 1)}"]`)
    if (!el || !box.current) return
    const target = box.current.clientHeight * 0.32
    setY(Math.max(0, el.offsetTop - target))
  }, [pos])
  // Without live captions, advance at ~140 wpm while the voice is active.
  useEffect(() => {
    if (!autoAdvance) return
    const t = setInterval(onAdvance, 60000 / 140)
    return () => clearInterval(t)
  }, [autoAdvance])
  return (
    <div class="prompter" ref={box} style={{ '--ps': `${size}px`, '--pm': margin === 'narrow' ? '6vw' : '14vw' }}>
      <div class="eyeline" style={{ top: '34%' }} />
      <div class="prompter-inner" ref={inner} style={{ transform: `translateY(${-y}px)` }}>
        {paras.map(p => (
          <p>{p.map(w => {
            const mark = marks && /[.!?]["')\]]?$/.test(w.raw) ? ' ‖' : marks && /[,;:]$/.test(w.raw) ? ' |' : ''
            return <>
              <span data-i={w.i} class={`pw ${w.i < pos - 1 ? 'read' : w.i === pos - 1 ? 'cur' : ''}`}
                style={{ cursor: 'pointer' }} onClick={() => onJump?.(w.i)}>{w.raw}</span>
              {mark && <span class="pmark" aria-hidden="true">{mark}</span>}{' '}
            </>
          })}</p>
        ))}
      </div>
    </div>
  )
}

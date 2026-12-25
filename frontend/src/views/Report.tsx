import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { MiniRing, Ring, useCanvas } from '../components/Charts'
import { IArrow, IBack, IPause, IPlay, IRedo, IShare, ISpark, ITrash } from '../components/Icons'
import { api } from '../lib/api'
import { navigate } from '../lib/router'
import { configCell, sessionsCell, setSetup, toast, useAiReady } from '../lib/store'
import { useSettings, type Tone } from '../lib/settings'
import { bandColor, clock, cx, dateLabel, paceColor, scoreWord } from '../lib/format'
import { refreshSessions } from '../App'
import type { AiCoaching, Pack, Report } from '../lib/types'

const LESSON_FOR: Record<string, string> = { pace: 'pace', pauses: 'pauses', fillers: 'fillers', hedges: 'hedges', liveliness: 'liveliness',
  endings: 'melody', last_word: 'last-word', notes: 'range', pace_variety: 'pace-mix' }

export function ReportView({ id }: { id: string }) {
  const s = useSettings()
  const cfg = configCell.use()!
  const [rep, setRep] = useState<Report | null>(null)
  const [err, setErr] = useState('')
  const [editingTitle, setEditingTitle] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const seekToRef = useRef<((ms: number) => void) | null>(null)
  const fresh = new URLSearchParams(location.search).has('fresh')

  useEffect(() => {
    setRep(null)
    api.session(id, s.targetLow, s.targetHigh).then(setRep).catch(e => setErr(e.message))
  }, [id, s.targetLow, s.targetHigh])

  if (err) return <div class="page"><div class="empty"><h2>Couldn't open this session</h2><p>{err}</p><div class="sp-16" /><a class="btn" href="/history">All sessions</a></div></div>
  if (!rep) return <div class="page"><div class="sp-24" /><div class="grid g2"><div class="shimmer" style={{ height: 260 }} /><div class="shimmer" style={{ height: 260 }} /></div></div>

  const pack = cfg.packs[rep.meta.pack]
  const subtrack = rep.meta.subtrack && pack?.tracks ? pack.tracks[rep.meta.subtrack] : undefined
  const sc = rep.score
  const minis = [
    { k: 'Pace', v: sc.sub.pace, low: sc.pace_low_confidence, hide: rep.typed },
    { k: 'Pauses', v: sc.sub.pauses, hide: rep.typed },
    { k: 'Fillers', v: sc.sub.fillers, low: sc.fillers_low_confidence },
    { k: 'Wording', v: sc.sub.wording },
  ].filter(m => !m.hide)

  async function remove() {
    if (!confirm('Delete this session and its recording? This can’t be undone.')) return
    await api.remove(rep!.id).catch(() => {})
    sessionsCell.set((sessionsCell.get() ?? []).filter(x => x.id !== rep!.id))
    navigate('/history', true)
  }

  async function saveTitle() {
    const next = draftTitle.trim()
    setEditingTitle(false)
    if (!next || next === rep!.meta.title) return
    try {
      const res = await api.rename(rep!.id, next)
      setRep({ ...rep!, meta: { ...rep!.meta, title: res.title } })
      refreshSessions()
      toast('Renamed')
    } catch (e: any) { toast(e.message) }
  }

  function again() {
    const m = rep!.meta
    setSetup({ mode: m.mode, pack: m.pack, title: m.title, script: m.script ?? undefined, topic: m.topic ?? undefined, questions: m.questions,
      targetSeconds: m.target_seconds ?? 120, prepSeconds: m.mode === 'topic' ? 15 : 0, readQuestionsAloud: true })
    navigate('/record')
  }

  async function share() {
    const text = `Podium · ${rep!.meta.title}\n${scoreWord(sc.overall)} (${sc.overall}/100)${rep!.metrics.wpm ? ` · ${rep!.metrics.wpm} wpm` : ''} · ${rep!.metrics.fillers_per_minute.toFixed(1)} fillers/min\nWin: ${rep!.coaching.win.title}\nNext: ${rep!.coaching.try_next.title}`
    if (navigator.share) navigator.share({ title: 'My Podium session', text }).catch(() => {})
    else { await navigator.clipboard.writeText(text); toast('Summary copied to the clipboard.') }
  }

  return (
    <div class="page">
      <div class="row between">
        <a class="btn ghost sm" href="/history" style={{ marginLeft: -12 }}><IBack />Progress</a>
        <div class="row" style={{ '--gap': '6px' }}>
          <button class="btn sm" onClick={again}><IRedo />Practise again</button>
          <button class="btn sm icon ghost" onClick={share} aria-label="Share summary"><IShare /></button>
          <button class="btn sm icon ghost danger" onClick={remove} aria-label="Delete session"><ITrash /></button>
        </div>
      </div>
      <div class="sp-8" />
      <header class="stack" style={{ '--gap': '6px', marginBottom: 24 }}>
        <span class="eyebrow">{pack?.label}{subtrack ? ` · ${subtrack.label}` : ''}{rep.meta.audience ? ` · ${rep.meta.audience}` : ''} · {rep.meta.mode_label}</span>
        {editingTitle ? (
          <div class="row" style={{ '--gap': '8px' }}>
            <input class="input" style={{ maxWidth: 480, fontSize: 22, fontWeight: 650 }} value={draftTitle} autoFocus maxLength={120}
              onInput={e => setDraftTitle((e.target as HTMLInputElement).value)}
              onKeyDown={e => { if (e.key === 'Enter') saveTitle(); else if (e.key === 'Escape') setEditingTitle(false) }} />
            <button class="btn sm primary" onClick={saveTitle}>Save</button>
            <button class="btn sm ghost" onClick={() => setEditingTitle(false)}>Cancel</button>
          </div>
        ) : (
          <h1 style={{ cursor: 'pointer' }} title="Click to rename" onClick={() => { setDraftTitle(rep.meta.title); setEditingTitle(true) }}>{rep.meta.title}</h1>
        )}
        <p class="small muted">{dateLabel(rep.created_at_ms)} · {clock(rep.duration_ms)} · {rep.metrics.word_count} words
          {rep.source === 'browser' && ' · transcript from live captions (approximate)'}{rep.source === 'gemini' && ' · transcribed by Gemini'}{rep.typed && ' · typed'}</p>
        {rep.models?.transcribe_error && <div class="banner">Gemini couldn’t transcribe this one, so live captions were used: {rep.models.transcribe_error} <a href="/settings#ai">Gemini settings</a></div>}
      </header>

      <section class="grid g2" style={{ alignItems: 'stretch' }}>
        <div class="card stack" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Ring value={sc.overall} size={176} stroke={14} showNumber={s.showNumbers} label="Overall" sub={s.showNumbers ? scoreWord(sc.overall) : `${sc.overall}/100`} />
          <p class="small muted">Ease of following: <b style={{ color: 'var(--text)' }}>{s.showNumbers ? sc.ease : scoreWord(sc.ease).toLowerCase()}</b></p>
          <div class="minis" style={{ width: '100%' }}>
            {minis.map(m => (
              <div class="mini" title={m.low ? 'Low confidence: we may have missed words' : undefined}>
                <MiniRing value={m.v} color={m.v >= 75 ? 'var(--band-good)' : m.v >= 55 ? 'var(--band-okay)' : 'var(--band-try)'} />
                <div><div class="small" style={{ fontWeight: 600 }}>{m.k}{m.low ? '*' : ''}</div><div class="tiny muted num">{m.v}</div></div>
              </div>
            ))}
          </div>
        </div>
        <div class="stack">
          <NoteCard tone="good" eyebrow="What worked" note={rep.coaching.win} />
          <NoteCard tone="try" eyebrow="Try next time" note={rep.coaching.try_next} />
          {rep.coaching.also_try?.map(n => <NoteCard tone="try" eyebrow="Also worth a go" note={n} />)}
          {rep.coaching.confidence_note && <div class="banner">{rep.coaching.confidence_note}</div>}
        </div>
      </section>

      <div class="sp-24" />
      {pack && <PackLens rep={rep} pack={pack} />}

      <div class="sp-24" />
      <AiPanel rep={rep} setRep={setRep} fresh={fresh} onSeek={ms => seekToRef.current?.(ms)} />

      <div class="sp-24" />
      <Playback rep={rep} registerSeek={fn => { seekToRef.current = fn }} />

      <div class="sp-24" />
      <section class="grid g2" style={{ alignItems: 'start' }}>
        <div class="card stack">
          <h2>The numbers, in plain words</h2>
          <div>
            {rep.coaching.readings.map(r => (
              <div class="reading">
                <span class="dot" style={{ background: bandColor(r.band) }} aria-label={r.band} />
                <div><div style={{ fontWeight: 600 }}>{r.label} <span class="muted" style={{ fontWeight: 400 }}>· {r.value}</span>{r.guide && <span class="tag" title="A guide from voice coaching. It isn't part of your score.">guide</span>}</div><div class="small muted">{r.reference}</div></div>
                {LESSON_FOR[r.metric] && <a class="small" href={`/learn/${LESSON_FOR[r.metric]}`}>Lesson</a>}
              </div>
            ))}
          </div>
        </div>
        <div class="card stack">
          <h2>Tips</h2>
          <ol class="stack" style={{ margin: 0, paddingLeft: 20, '--gap': '10px' }}>{sc.tips.map(t => <li>{t}</li>)}</ol>
          <div class="divider" />
          <Details rep={rep} />
        </div>
      </section>
    </div>
  )
}

function NoteCard({ note, eyebrow, tone }: { note: Report['coaching']['win']; eyebrow: string; tone: 'good' | 'try' }) {
  return (
    <div class="card note-card stack" style={{ '--c': tone === 'good' ? 'var(--band-good)' : 'var(--band-okay)', '--gap': '8px', flex: 1 }}>
      <span class="eyebrow">{eyebrow}</span>
      <h2 class="display" style={{ fontSize: 24 }}>{note.title}</h2>
      <p class="muted">{note.body}</p>
      {note.metric && LESSON_FOR[note.metric] && <a class="small row" style={{ '--gap': '4px' }} href={`/learn/${LESSON_FOR[note.metric]}`}>60-second lesson <IArrow /></a>}
    </div>
  )
}

// ------------------------------------------------------------------------------------- AI coach

function AiPanel({ rep, setRep, fresh, onSeek }: { rep: Report; setRep: (r: Report) => void; fresh: boolean; onSeek?: (ms: number) => void }) {
  const aiReady = useAiReady()
  const s = useSettings()
  const sessions = sessionsCell.use()
  const [busy, setBusy] = useState(false)
  const [scriptBusy, setScriptBusy] = useState(false)
  const [err, setErr] = useState('')
  const [tone, setTone] = useState<Tone>(s.aiTone)
  const started = useRef(false)

  async function run(t: Tone = tone) {
    setBusy(true); setErr('')
    const recent = s.aiRecentFocus ? (sessions ?? []).filter(x => x.id !== rep.id).slice(0, 2).map(x => `${x.title}: ${x.focus}`) : []
    try {
      const ai = await api.coach(rep.id, { tone: t, recent_focus: recent, low: s.targetLow, high: s.targetHigh })
      setRep({ ...rep, ai })
      refreshSessions()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  async function genScript() {
    setScriptBusy(true); setErr('')
    try {
      const ai_script = await api.rewriteScript(rep.id, { tone, low: s.targetLow, high: s.targetHigh })
      setRep({ ...rep, ai_script })
    } catch (e: any) { setErr(e.message) } finally { setScriptBusy(false) }
  }

  function practiseAiScript() {
    const sc = rep.ai_script
    if (!sc) return
    const wc = sc.script.trim().split(/\s+/).filter(Boolean).length
    setSetup({
      mode: 'script', pack: rep.meta.pack,
      subtrack: rep.meta.subtrack ?? undefined, audience: rep.meta.audience ?? undefined,
      title: sc.title, script: sc.script,
      targetSeconds: Math.max(20, Math.round((wc / 140) * 60)), prepSeconds: 0, readQuestionsAloud: false,
    })
    navigate('/record')
  }

  useEffect(() => {
    if (fresh && !started.current && !rep.ai && aiReady && s.aiMode === 'auto' && rep.metrics.word_count >= 15) { started.current = true; run() }
  }, [])

  const cfg = configCell.use()
  if (s.aiMode === 'off' || cfg?.ai_enabled === false) return null
  const ai = rep.ai
  if (!aiReady && !ai && cfg?.ai_source) return (
    <section class="card ai-card stack" aria-labelledby="ai-h">
      <div class="row" style={{ '--gap': '10px' }}><span style={{ color: 'var(--accent)', display: 'inline-flex', width: 22 }}><ISpark /></span><h2 id="ai-h">AI coach</h2><span class="tag">paused</span></div>
      <p class="muted">This month’s AI budget has been used up, so AI coaching is paused until the 1st. Everything Podium measures still works.</p>
    </section>
  )
  if (!aiReady && !ai) return (
    <section class="card ai-card stack" aria-labelledby="ai-h">
      <div class="row" style={{ '--gap': '10px' }}><span style={{ color: 'var(--accent)', display: 'inline-flex', width: 22 }}><ISpark /></span><h2 id="ai-h">AI coach</h2><span class="tag">not connected</span></div>
      <div class="row between">
        <p class="muted" style={{ maxWidth: 600 }}>Connect Gemini to get a read on <i>what</i> you said: what landed, what to watch, and a rewrite of one line in your own voice. It also transcribes your recordings more accurately, keeping every “um”. Add your free Gemini API key in Settings.</p>
        <a class="btn primary" href="/settings#ai"><ISpark />Connect Gemini</a>
      </div>
    </section>
  )
  return (
    <section class="card ai-card stack" aria-labelledby="ai-h">
      <div class="row between">
        <div class="row" style={{ '--gap': '10px' }}><span style={{ color: 'var(--accent)', display: 'inline-flex', width: 22 }}><ISpark /></span><h2 id="ai-h">AI coach</h2></div>
        <div class="row" style={{ '--gap': '8px' }}>
          <div class="seg" role="group" aria-label="Coach tone">
            {(['encouraging', 'executive', 'sharp_critic'] as Tone[]).map(t => (
              <button aria-pressed={tone === t} onClick={() => setTone(t)}>{t === 'sharp_critic' ? 'Sharp' : t === 'executive' ? 'Executive' : 'Warm'}</button>
            ))}
          </div>
          {(ai || err) && !busy && <button class="btn sm" onClick={() => run()}>{ai ? 'Re-coach' : 'Retry'}</button>}
        </div>
      </div>
      {busy && <div class="stack" style={{ '--gap': '10px' }} aria-busy="true"><div class="shimmer" style={{ height: 28, width: '70%' }} /><div class="shimmer" style={{ height: 70 }} /><div class="shimmer" style={{ height: 70 }} /></div>}
      {!busy && err && <div class="banner err">{err} <a href="/settings#ai">Gemini settings</a></div>}
      {!busy && !ai && !err && (
        <div class="row between">
          <p class="muted" style={{ maxWidth: 560 }}>Get a read on <i>what</i> you said: what landed, what to watch, and a rewrite of one line in your own voice. Sends your transcript (not your audio) to Gemini.</p>
          <button class="btn primary" onClick={() => run()}><ISpark />Coach me</button>
        </div>
      )}
      {!busy && ai && <AiBody ai={ai} rep={rep} onSeek={onSeek} />}
      {!busy && (
        <div class="card stack" style={{ '--gap': '10px', background: 'var(--bg-2)' }}>
          <div class="row between">
            <div>
              <span class="eyebrow">Practice script from your talk</span>
              <p class="small muted">Rewrites your own content with clean breaks and fixes flow or accuracy gaps so you can practise reading it next.</p>
            </div>
            <div class="row" style={{ '--gap': '8px' }}>
              {rep.ai_script && (
                <button class="btn sm ghost" onClick={() => navigator.clipboard?.writeText(rep.ai_script!.script).then(() => toast('Script copied.'))}>Copy script</button>
              )}
              <button class="btn sm" disabled={scriptBusy} onClick={genScript}>
                <ISpark />{scriptBusy ? 'Generating…' : rep.ai_script ? 'Regenerate script' : 'Generate AI script'}
              </button>
              {rep.ai_script && (
                <button class="btn sm primary" onClick={practiseAiScript}>Practise this script <IArrow /></button>
              )}
            </div>
          </div>
          {scriptBusy && <div class="shimmer" style={{ height: 90 }} />}
          {!scriptBusy && rep.ai_script && (
            <div class="stack" style={{ '--gap': '10px' }}>
              {rep.ai_script.changes.length > 0 && (
                <div class="row" style={{ '--gap': '6px' }}>
                  {rep.ai_script.changes.map(c => <span class="chip" style={{ cursor: 'default' }}>{c}</span>)}
                </div>
              )}
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, padding: '12px 14px', borderRadius: 12, background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                {rep.ai_script.script}
              </div>
              <span class="tiny muted">Generated by {rep.ai_script.model} · Click “Practise this script” to open it in the teleprompter.</span>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function findQuoteMs(rep: Report, quote: string): number | null {
  const needle = quote.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 2).slice(0, 6)
  if (!needle.length || !rep.tokens.length) return null
  const norms = rep.tokens.map(t => t.norm.toLowerCase())
  let best = -1, bestHits = 0
  for (let i = 0; i < norms.length; i++) {
    const slice = norms.slice(i, i + needle.length + 2)
    const hits = needle.filter(w => slice.includes(w)).length
    if (hits > bestHits || (hits === bestHits && hits > 0 && norms[i] === needle[0])) {
      bestHits = hits; best = i
      if (hits === needle.length && norms[i] === needle[0]) break
    }
  }
  if (best < 0 || bestHits < Math.max(1, Math.ceil(needle.length / 2))) return null
  const hit = norms.slice(best, best + needle.length + 2).findIndex(w => needle.includes(w))
  return rep.tokens[best + Math.max(0, hit)]?.s ?? null
}

function QuoteLine({ quote, rep, onSeek }: { quote: string; rep: Report; onSeek?: (ms: number) => void }) {
  const ms = useMemo(() => (rep.has_audio && !rep.typed && onSeek ? findQuoteMs(rep, quote) : null), [rep, quote])
  if (ms == null) return <p class="quote small">“{quote}”</p>
  return (
    <button class="quote small" style={{ background: 'none', border: 0, borderLeft: '3px solid var(--accent)', textAlign: 'left', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
      title={`Listen from ${clock(ms)}`} onClick={() => onSeek?.(ms)}>
      <span style={{ color: 'var(--accent)', display: 'inline-flex', width: 14, flex: 'none' }}><IPlay /></span>
      <span>“{quote}”</span>
    </button>
  )
}

function AiBody({ ai, rep, onSeek }: { ai: AiCoaching; rep: Report; onSeek?: (ms: number) => void }) {
  function practiseProbes() {
    setSetup({ mode: 'qa', pack: rep.meta.pack, title: `Follow-ups · ${rep.meta.title}`, questions: ai.followup_probes, targetSeconds: 60, prepSeconds: 0, readQuestionsAloud: true })
    navigate('/record')
  }
  return (
    <div class="stack" style={{ '--gap': '18px' }}>
      <p class="display" style={{ fontSize: 'clamp(21px,2.4vw,27px)', lineHeight: 1.3 }}>{ai.headline}</p>
      <div class="grid g2">
        <div class="stack" style={{ '--gap': '12px' }}>
          <span class="eyebrow" style={{ color: 'var(--band-good)' }}>Landed</span>
          {ai.strengths.map(x => <div class="stack" style={{ '--gap': '4px' }}><b>{x.point}</b>{x.quote && <QuoteLine quote={x.quote} rep={rep} onSeek={onSeek} />}</div>)}
        </div>
        <div class="stack" style={{ '--gap': '12px' }}>
          <span class="eyebrow" style={{ color: 'var(--band-okay)' }}>Be conscious of</span>
          {ai.conscious_of.map(x => <div class="stack" style={{ '--gap': '4px' }}><b>{x.habit}</b>{x.quote && <QuoteLine quote={x.quote} rep={rep} onSeek={onSeek} />}<p class="small muted">{x.why}</p></div>)}
        </div>
      </div>
      {ai.develop_next.skill && (
        <div class="stack" style={{ '--gap': '10px' }}>
          <span class="eyebrow">Develop next · {ai.develop_next.skill}</span>
          <div class="ba">
            <div><div class="tiny muted">You said</div><p>“{ai.develop_next.before_quote}”</p></div>
            <span class="arrow" aria-hidden="true"><IArrow /></span>
            <div class="after"><div class="tiny" style={{ color: 'var(--band-good)' }}>Try</div><p>“{ai.develop_next.after_example}”</p></div>
          </div>
          {ai.develop_next.next_run_drill && <p class="small"><b>Next take:</b> {ai.develop_next.next_run_drill}</p>}
        </div>
      )}
      {ai.structure_check.length > 0 && (
        <div class="row" style={{ '--gap': '8px' }}>
          <span class="small muted">Structure:</span>
          {ai.structure_check.map(x => <span class={`status ${x.status}`}>{x.status === 'met' ? '✓' : x.status === 'partial' ? '◐' : '○'} {x.label}</span>)}
        </div>
      )}
      {ai.growth_note && <p class="small"><b>Progress:</b> {ai.growth_note}</p>}
      {ai.followup_probes.length > 0 && (
        <div class="card flat tight stack" style={{ '--gap': '8px' }}>
          <span class="eyebrow">A listener might ask</span>
          {ai.followup_probes.map(q => <p>“{q}”</p>)}
          <div><button class="btn sm primary" onClick={practiseProbes}>Practise answering these</button></div>
        </div>
      )}
      <p class="tiny muted">Coached by {ai.model}. AI feedback can be wrong; quotes are checked against your words but may be slightly off.</p>
    </div>
  )
}

// ---------------------------------------------------------------------------- playback & transcript

type Layer = 'pace' | 'pauses' | 'melody' | 'fillers' | 'wording' | 'script'

const SPEEDS = [0.75, 1, 1.25, 1.5]

function Playback({ rep, registerSeek }: { rep: Report; registerSeek?: (fn: (ms: number) => void) => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speedIdx, setSpeedIdx] = useState(1)
  const [layer, setLayer] = useState<Layer>(rep.typed ? 'wording' : 'pace')
  const dur = rep.duration_ms

  useEffect(() => {
    const a = audio.current
    if (!a) return
    a.playbackRate = SPEEDS[speedIdx]
    let raf = 0
    const loop = () => { setT(a.currentTime * 1000); if (!a.paused) raf = requestAnimationFrame(loop) }
    const onPlay = () => { setPlaying(true); raf = requestAnimationFrame(loop) }
    const onPause = () => { setPlaying(false); cancelAnimationFrame(raf); setT(a.currentTime * 1000) }
    a.addEventListener('play', onPlay); a.addEventListener('pause', onPause); a.addEventListener('ended', onPause)
    return () => { cancelAnimationFrame(raf); a.removeEventListener('play', onPlay); a.removeEventListener('pause', onPause); a.removeEventListener('ended', onPause) }
  }, [])

  const seek = (ms: number, play = true) => {
    const a = audio.current
    if (!a) return
    a.currentTime = Math.max(0, ms / 1000)
    setT(ms)
    if (play) a.play().catch(() => {})
  }
  useEffect(() => { registerSeek?.(ms => seek(ms, true)) }, [rep.id])

  function cycleSpeed() {
    const next = (speedIdx + 1) % SPEEDS.length
    setSpeedIdx(next)
    if (audio.current) audio.current.playbackRate = SPEEDS[next]
  }
  const nowIdx = useMemo(() => {
    if (!playing && t === 0) return -1
    let lo = 0, hi = rep.tokens.length - 1, ans = -1
    while (lo <= hi) { const m = (lo + hi) >> 1; if (rep.tokens[m].s <= t) { ans = m; lo = m + 1 } else hi = m - 1 }
    return ans >= 0 && t <= rep.tokens[ans].e + 400 ? ans : -1
  }, [t, playing])

  const layers: { id: Layer; label: string }[] = [
    ...(!rep.typed ? [{ id: 'pace' as Layer, label: 'Pace' }, { id: 'pauses' as Layer, label: 'Pauses' }] : []),
    ...(rep.voice?.endings.ends.length ? [{ id: 'melody' as Layer, label: 'Melody' }] : []),
    { id: 'fillers', label: `Fillers · ${rep.metrics.filler_total}` },
    { id: 'wording', label: 'Wording' },
    ...(rep.alignment ? [{ id: 'script' as Layer, label: `Script · ${Math.round(rep.alignment.coverage * 100)}%` }] : []),
  ]

  return (
    <section class="card stack" aria-labelledby="pb-h">
      <div class="row between"><h2 id="pb-h">Your talk</h2>{!rep.typed && <span class="small muted">Click anywhere to listen from there</span>}</div>
      {rep.has_audio && !rep.typed && (
        <div class="player">
          <button class="play" onClick={() => { const a = audio.current!; a.paused ? a.play() : a.pause() }} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <IPause /> : <IPlay />}</button>
          <input type="range" min={0} max={Math.max(dur, 1)} value={Math.min(t, dur)} aria-label="Playback position"
            style={{ flex: 1, minWidth: 120 }}
            onInput={e => seek(+(e.target as HTMLInputElement).value, playing)} />
          <span class="num small muted" style={{ minWidth: 86, textAlign: 'right' }}>{clock(t)} / {clock(dur)}</span>
          <button class="btn sm" onClick={cycleSpeed} aria-label="Playback speed">{SPEEDS[speedIdx]}×</button>
          <audio ref={audio} src={api.audioUrl(rep.id)} preload="metadata" />
        </div>
      )}
      {!rep.typed && <Timeline rep={rep} t={t} onSeek={seek} />}
      {!rep.typed && (
        <div class="legend">
          <span><i class="dot" style={{ background: 'var(--pace-slow)' }} />Slow</span>
          <span><i class="dot" style={{ background: 'var(--pace-on_target)' }} />On target</span>
          <span><i class="dot" style={{ background: 'var(--pace-fast)' }} />Fast</span>
          <span><i class="dot" style={{ background: 'var(--pace-rushing)' }} />Rushing</span>
          <span><i class="dot" style={{ background: 'var(--filler)' }} />Filler</span>
          <span><i style={{ width: 14, height: 2, background: 'var(--text-2)', display: 'inline-block' }} />Pitch</span>
        </div>
      )}
      <div class="row between" style={{ '--gap': '8px' }}>
        <div class="tabs" role="tablist" aria-label="Transcript layer">
          {layers.map(l => <button role="tab" aria-selected={layer === l.id} onClick={() => setLayer(l.id)}>{l.label}</button>)}
        </div>
        <button class="btn sm ghost" onClick={() => navigator.clipboard?.writeText(rep.transcript).then(() => toast('Transcript copied.'))}>Copy transcript</button>
      </div>
      {layer === 'script' && rep.alignment ? <ScriptView rep={rep} /> : <Transcript rep={rep} layer={layer} nowIdx={nowIdx} onSeek={rep.has_audio ? seek : undefined} />}
    </section>
  )
}

function Timeline({ rep, t, onSeek }: { rep: Report; t: number; onSeek: (ms: number) => void }) {
  const dur = Math.max(rep.duration_ms, 1)
  const fillerTimes = useMemo(() => rep.flags.filter(f => f.type === 'filler').map(f => rep.tokens[f.i]?.s ?? 0), [rep])
  const ref = useCanvas((ctx, w, h) => {
    const css = getComputedStyle(document.documentElement)
    const v = (n: string) => css.getPropertyValue(n).trim()
    const X = (ms: number) => (ms / dur) * w
    // Voiceprint background.
    const sp = rep.spectro
    if (sp.length) {
      const bw = w / sp.length, bands = sp[0].length
      for (let i = 0; i < sp.length; i++) for (let b = 0; b < bands; b++) {
        const a = sp[i][b] / 255
        if (a < 0.35) continue
        ctx.fillStyle = `rgba(150,140,220,${(a - 0.35) * 0.22})`
        ctx.fillRect(i * bw, h - 18 - ((b + 1) / bands) * (h - 36), bw + 0.5, (h - 36) / bands + 0.5)
      }
    }
    // Pauses.
    for (const [a, b] of rep.pauses) {
      if (b - a < 700) continue
      ctx.fillStyle = b - a >= 3000 ? 'rgba(255,120,130,.13)' : 'rgba(128,128,160,.10)'
      ctx.fillRect(X(a), 0, Math.max(1, X(b) - X(a)), h - 16)
    }
    // Pace per chunk: bars whose height is wpm.
    const maxW = Math.max(220, ...rep.chunks.map(c => c.wpm))
    const Y = (wpm: number) => h - 18 - (Math.min(wpm, maxW) / maxW) * (h - 36)
    ctx.setLineDash([4, 4]); ctx.strokeStyle = v('--line-2'); ctx.lineWidth = 1
    for (const band of [rep.target_low, rep.target_high]) { ctx.beginPath(); ctx.moveTo(0, Y(band)); ctx.lineTo(w, Y(band)); ctx.stroke() }
    ctx.setLineDash([])
    for (const c of rep.chunks) {
      if (c.last - c.first < 1) continue
      ctx.strokeStyle = v(`--pace-${c.band}`)
      ctx.lineWidth = 4; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(X(c.start_ms) + 2, Y(c.wpm)); ctx.lineTo(Math.max(X(c.end_ms) - 2, X(c.start_ms) + 3), Y(c.wpm)); ctx.stroke()
    }
    // Pitch contour: median-smoothed semitones, broken at gaps and octave-ish jumps.
    const ph = rep.pitch_hz, fm = rep.frame_ms
    if (ph.length && rep.pitch) {
      const med = rep.pitch.median_hz
      const st = ph.map(hz => (hz > 0 ? Math.max(-12, Math.min(12, 12 * Math.log2(hz / med))) : NaN))
      const sm = st.map((_, i) => {
        const win = st.slice(Math.max(0, i - 3), i + 4).filter(x => !isNaN(x))
        if (isNaN(st[i]) || win.length < 4) return NaN
        win.sort((a, b) => a - b)
        return win[win.length >> 1]
      })
      ctx.strokeStyle = v('--text-2'); ctx.globalAlpha = 0.7; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'
      ctx.beginPath()
      let prev = NaN
      for (let i = 0; i < sm.length; i++) {
        const val = sm[i]
        if (isNaN(val)) { prev = NaN; continue }
        const x = X(i * fm), y = h / 2 - (val / 12) * (h * 0.32)
        if (isNaN(prev) || Math.abs(val - prev) > 3) ctx.moveTo(x, y); else ctx.lineTo(x, y)
        prev = val
      }
      ctx.stroke(); ctx.globalAlpha = 1
    }
    // Filler ticks.
    ctx.fillStyle = v('--filler')
    for (const ft of fillerTimes) { ctx.beginPath(); ctx.arc(X(ft), h - 8, 3.5, 0, Math.PI * 2); ctx.fill() }
    // Time axis.
    ctx.fillStyle = v('--muted'); ctx.font = '11px system-ui'
    const step = dur > 240000 ? 60000 : dur > 90000 ? 30000 : 10000
    for (let ms = step; ms < dur; ms += step) ctx.fillText(clock(ms), X(ms) - 10, 11)
  }, [rep])
  const x = (t / dur) * 100
  return (
    <div style={{ position: 'relative' }}>
      <canvas ref={ref} class="timeline" role="img" aria-label="Timeline of pace, pauses, pitch and fillers"
        onClick={e => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onSeek(((e.clientX - r.left) / r.width) * dur) }} />
      <div aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 14, left: `${x}%`, width: 2, background: 'var(--accent)', opacity: t > 0 ? 1 : 0, transition: 'opacity .2s', pointerEvents: 'none' }} />
    </div>
  )
}

function Transcript({ rep, layer, nowIdx, onSeek }: { rep: Report; layer: Layer; nowIdx: number; onSeek?: (ms: number) => void }) {
  const flagAt = useMemo(() => {
    const m = new Map<number, Set<string>>()
    for (const f of rep.flags) for (let k = 0; k < Math.max(1, f.n); k++) {
      if (f.type === 'long_sentence') continue
      const set = m.get(f.i + k) ?? new Set(); set.add(f.type); m.set(f.i + k, set)
    }
    return m
  }, [rep])
  const longAt = useMemo(() => {
    const s = new Set<number>()
    for (const f of rep.flags) if (f.type === 'long_sentence') for (let k = 0; k < f.n; k++) s.add(f.i + k)
    return s
  }, [rep])
  const chunkStart = useMemo(() => new Map(rep.chunks.map(c => [c.first, c])), [rep])
  const chunkOf = useMemo(() => { const a: number[] = []; rep.chunks.forEach((c, ci) => { for (let i = c.first; i <= c.last; i++) a[i] = ci }); return a }, [rep])
  const endAt = useMemo(() => new Map((rep.voice?.endings.ends ?? []).map(e => [rep.chunks[e.chunk]?.last, e])), [rep])

  if (!rep.tokens.length) return <p class="muted">No words were transcribed.</p>
  const out = []
  let lastQ: number | null = null
  for (let i = 0; i < rep.tokens.length; i++) {
    const tk = rep.tokens[i]
    if (tk.q != null && tk.q !== lastQ && rep.meta.questions[tk.q]) { out.push(<span class="qhead">Q{tk.q + 1}. {rep.meta.questions[tk.q]}</span>); lastQ = tk.q }
    const c = chunkStart.get(i)
    if (c && i > 0 && (layer === 'pauses' || layer === 'pace') && c.pause_before_ms > 0) {
      const p = c.pause_before_ms
      const mid = !rep.tokens[i - 1].ec
      out.push(p >= 2000
        ? <span class={cx('pz pill', (p >= 3000 || (layer === 'pauses' && mid)) && 'bad')}>⏸ {(p / 1000).toFixed(1)}s</span>
        : <span class={cx('pz', layer === 'pauses' && mid && 'bad')} title={`${(p / 1000).toFixed(1)}s pause${mid ? ' mid-phrase' : ''}`}>{p >= 1000 ? '‖' : '|'}</span>)
    }
    const f = flagAt.get(i)
    const cls = cx('w', i === nowIdx && 'now',
      (layer === 'fillers' || layer === 'wording' || layer === 'pace' || layer === 'pauses') && f?.has('filler') && 'filler',
      layer === 'wording' && f?.has('hedge') && 'hedge', layer === 'wording' && f?.has('repeat') && 'repeat',
      layer === 'wording' && f?.has('weak_opener') && 'weak', layer === 'wording' && f?.has('signpost') && 'signpost')
    const ch = rep.chunks[chunkOf[i]]
    const bg = layer === 'pace' && ch && !rep.typed ? { background: `color-mix(in oklab, ${paceColor(ch.band)} 16%, transparent)` } : undefined
    const word = <span class={cls} style={bg} onClick={onSeek ? () => onSeek(tk.s) : undefined}>{tk.raw}</span>
    const end = layer === 'melody' ? endAt.get(i) : undefined
    const lastChunk = end && end.chunk === rep.chunks.length - 1
    const mark = end && (end.dir || end.trail) ? <span class={cx('mel', end.dir, end.kind === 'clause' && end.dir === 'falling' && !lastChunk && 'bad', end.trail && 'fade')}
      title={`${end.dir ? `Pitch ${end.dir}` : 'Pitch unclear'}${end.trail ? ', last word faded' : ''}${end.kind === 'clause' ? ' at a comma' : end.kind === 'sentence' ? ' at a full stop' : ''}`}>
      {end.dir === 'rising' ? '↗' : end.dir === 'falling' ? '↘' : end.dir === 'level' ? '→' : ''}{end.trail ? '◌' : ''}</span> : null
    const shown = layer === 'melody' && end?.trail ? <span class="trailword">{word}</span> : word
    out.push(layer === 'wording' && longAt.has(i) ? <span class="longsent">{word} </span> : <>{shown}{mark} </>)
  }
  return (
    <div class="stack" style={{ '--gap': '10px' }}>
      <div class="legend">
        {layer === 'pauses' && <><span>| short pause</span><span>‖ 1–2 s</span><span>⏸ 2 s+</span><span style={{ color: 'var(--band-try)' }}>red = mid-phrase</span></>}
        {layer === 'wording' && <><span style={{ textDecoration: 'underline wavy var(--hedge)' }}>hedge</span><span style={{ textDecoration: 'underline dotted var(--repeat)' }}>repeat</span><span style={{ color: 'var(--signpost)' }}>signpost</span><span><i style={{ width: 14, height: 10, background: 'color-mix(in oklab, var(--hedge) 18%, transparent)', display: 'inline-block', borderRadius: 3 }} />long sentence</span></>}
        {layer === 'melody' && <><span>↗ lifted</span><span>→ held</span><span>↘ dropped</span><span style={{ color: 'var(--band-try)' }}>red = dropped at a comma</span><span>◌ last word faded</span></>}
        {layer === 'fillers' && <span>{Object.entries(rep.metrics.filler_counts).map(([k, n]) => `“${k}” ×${n}`).join(' · ') || 'No fillers found.'}</span>}
      </div>
      <div class="transcript">{out}</div>
    </div>
  )
}

function ScriptView({ rep }: { rep: Report }) {
  const al = rep.alignment!
  const sentAt = new Map<number, (typeof al.sentences)[number]>()
  al.sentences.forEach(s => { for (let i = s.from; i <= s.to; i++) sentAt.set(i, s) })
  return (
    <div class="stack" style={{ '--gap': '10px' }}>
      <p class="small muted">{al.words_read} of {al.script_words} script words heard · {al.skipped_sentences} sentence{al.skipped_sentences === 1 ? '' : 's'} skipped{al.script_wpm ? ` · ${al.script_wpm} wpm while reading` : ''}. Sentences are tinted by their pace; struck-through words weren't heard.</p>
      <div class="transcript script-view">
        {al.script_tokens.map((t, i) => {
          const s = sentAt.get(i)
          const bg = s?.band ? { background: `color-mix(in oklab, ${paceColor(s.band)} 15%, transparent)` } : undefined
          return <><span class={cx('sw sent', !t.said && 'miss')} style={bg}>{t.raw}</span> </>
        })}
      </div>
    </div>
  )
}

function Details({ rep }: { rep: Report }) {
  const m = rep.metrics
  const items: [string, string][] = [
    ['Words', `${m.word_count}`],
    ...(!rep.typed ? [
      ['Pace', m.wpm ? `${m.wpm} wpm` : '—'],
      ['Pauses / min', `${m.pauses_per_minute}`],
      ['Words between pauses', `${m.mean_length_of_run}`],
      ['Speaking time', `${Math.round(m.phonation_time_ratio * 100)}%`],
      ['Pace variation', m.pace_variation != null ? `±${m.pace_variation} wpm` : '—'],
      ['Pitch range', rep.pitch ? `${rep.pitch.range_st.toFixed(1)} st` : '—'],
      ['Loudness variation', m.loudness_sd != null ? `${m.loudness_sd} dB` : '—'],
    ] as [string, string][] : []),
    ['Fillers / min', m.fillers_per_minute.toFixed(1)],
    ['Hedges', `${m.hedge_total}`],
    ['Signposts', `${m.signpost_total}`],
    ['Avg sentence', `${m.mean_sentence_length} words`],
    ['Ease-of-listening', `${m.elf_mean}`],
    ['Vocabulary range', `${Math.round(m.mattr * 100)}%`],
  ]
  return (
    <details>
      <summary class="small" style={{ cursor: 'pointer', fontWeight: 600 }}>All measurements</summary>
      <div class="sp-16" />
      <div class="kv">{items.map(([k, v]) => <div><b>{v}</b><span>{k}</span></div>)}</div>
      {m.pauses_approximate && !rep.typed && <p class="tiny muted" style={{ marginTop: 10 }}>Pauses estimated from word timing.</p>}
    </details>
  )
}

function PackLens({ rep, pack }: { rep: Report; pack: Pack }) {
  const m = rep.metrics
  const pid = rep.meta.pack

  if (pid === 'executive') {
    const firstSentence = rep.transcript.split(/(?<=[.!?])\s+/)[0]?.trim() || rep.transcript.slice(0, 140)
    return (
      <section class="card stack" style={{ '--gap': '12px', borderColor: 'var(--accent)' }}>
        <div class="row between">
          <span class="eyebrow">Executive lens · BLUF check</span>
          {rep.meta.audience && <span class="tiny muted">Audience: {rep.meta.audience}</span>}
        </div>
        <div class="kv">
          <div><b>{m.weak_opener_total}</b><span>Weak openers</span></div>
          <div><b>{m.hedge_total}</b><span>Hedges</span></div>
          <div><b>{m.mean_sentence_length}w</b><span>Avg sentence</span></div>
          <div><b>{clock(rep.duration_ms)}</b><span>Total time</span></div>
        </div>
        {firstSentence && (
          <div class="mini" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <span class="tiny muted">Your opening line (was this the bottom line?)</span>
            <span class="small">“{firstSentence}”</span>
          </div>
        )}
      </section>
    )
  }

  if (pid === 'interview') {
    const tr = rep.meta.subtrack && pack.tracks ? pack.tracks[rep.meta.subtrack] : undefined
    const rubric = tr ? tr.rubric : pack.rubric
    return (
      <section class="card stack" style={{ '--gap': '12px', borderColor: 'var(--accent)' }}>
        <div class="row between">
          <span class="eyebrow">Interview lens{tr ? ` · ${tr.label}` : ''}</span>
          <span class="tiny muted">{rep.meta.target_seconds ? `Target ${rep.meta.target_seconds}s` : 'Structured answer'}</span>
        </div>
        <div class="kv">
          <div><b>{m.signpost_total}</b><span>Signposts</span></div>
          <div><b>{m.hedge_total}</b><span>Hedges</span></div>
          <div><b>{m.fillers_per_minute.toFixed(1)}/m</b><span>Fillers</span></div>
          <div><b>{clock(rep.duration_ms)}</b><span>Duration</span></div>
        </div>
        <div class="row" style={{ '--gap': '6px' }}>
          <span class="tiny muted">Track rubric:</span>
          {rubric.map(r => <span class="chip" style={{ cursor: 'default' }}>{r}</span>)}
        </div>
      </section>
    )
  }

  if (pid === 'clear_speech') {
    const ends = rep.voice?.endings
    const band = pack.target_band ?? { low: 115, high: 145 }
    const falls = ends && ends.sentence_total ? `${ends.sentence_falls}/${ends.sentence_total}` : '—'
    return (
      <section class="card stack" style={{ '--gap': '12px', borderColor: 'var(--accent)' }}>
        <div class="row between">
          <span class="eyebrow">Clear speech · Prosody &amp; phrasing</span>
          <span class="tiny muted">Comfort pace: {band.low}–{band.high} wpm</span>
        </div>
        <div class="kv">
          <div><b>{m.wpm ? `${m.wpm}` : '—'}</b><span>WPM</span></div>
          <div><b>{m.mean_length_of_run}w</b><span>Words / phrase</span></div>
          <div><b>{falls}</b><span>Anchor drops</span></div>
          <div><b>{m.signpost_total}</b><span>Signposts</span></div>
        </div>
        <div class="row" style={{ '--gap': '8px' }}>
          <a class="btn sm" href="/learn/melody">Melody · Anchor drop</a>
          <a class="btn sm" href="/learn/emphasis">Emphasis · Key words</a>
          <a class="btn sm" href="/learn/breath">Breath · 10s Sss</a>
        </div>
      </section>
    )
  }

  return (
    <section class="card stack" style={{ '--gap': '10px' }}>
      <span class="eyebrow">{pack.label} · Focus</span>
      <div class="row" style={{ '--gap': '6px' }}>
        {pack.rubric.map(r => <span class="chip" style={{ cursor: 'default' }}>{r}</span>)}
      </div>
    </section>
  )
}

import { useMemo, useState } from 'preact/hooks'
import { IArrow, IBack, IMic, IX } from '../components/Icons'
import { api } from '../lib/api'
import { navigate } from '../lib/router'
import { configCell, recentScripts, rememberScript, sessionsCell, setSetup, toast, useAiReady } from '../lib/store'
import { setSettings, useSettings } from '../lib/settings'
import { refreshSessions } from '../App'
import type { Mode } from '../lib/types'

const LENGTHS = [60, 120, 180, 300]
const PREPS = [0, 15, 30, 60]

export function Setup({ mode }: { mode: Mode }) {
  const cfg = configCell.use()!
  const sessions = sessionsCell.use()
  const aiReady = useAiReady()
  const s = useSettings()
  const pack = cfg.packs[s.lastPack] ?? cfg.packs.executive
  const activeTrackId = pack.tracks
    ? (pack.tracks[s.lastInterviewTrack] ? s.lastInterviewTrack : (pack.default_track || Object.keys(pack.tracks)[0]))
    : undefined
  const activeTrack = activeTrackId && pack.tracks ? pack.tracks[activeTrackId] : undefined
  const activeTopics = activeTrack ? activeTrack.topics : pack.topics
  const activeQuestions = activeTrack ? activeTrack.questions : pack.questions
  const activeRubric = activeTrack ? activeTrack.rubric : pack.rubric
  const audiences = pack.audiences ?? []
  const activeAudience = audiences.length
    ? (audiences.includes(s.lastAudience) ? s.lastAudience : audiences[0])
    : undefined

  const [title, setTitle] = useState('')
  const [script, setScript] = useState('')
  const [topicIdx, setTopicIdx] = useState<number | null>(0)
  const [custom, setCustom] = useState('')
  const [questions, setQuestions] = useState<string[]>(activeQuestions)
  const [target, setTarget] = useState(pack.default_target_s ?? 120)
  const [prep, setPrep] = useState(15)
  const [readAloud, setReadAloud] = useState(true)
  const [typed, setTyped] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadingSess, setLoadingSess] = useState<string | null>(null)

  async function loadFromSession(id: string, fallbackTitle: string) {
    setLoadingSess(id)
    try {
      const rep = await api.session(id, s.targetLow, s.targetHigh)
      if (rep.ai_script?.script) {
        setScript(rep.ai_script.script)
        setTitle(rep.ai_script.title || `${fallbackTitle} (AI polish)`)
        toast('Loaded AI polished script.')
      } else if (aiReady) {
        const sc = await api.rewriteScript(id, { tone: s.aiTone, low: s.targetLow, high: s.targetHigh })
        setScript(sc.script)
        setTitle(sc.title || `${fallbackTitle} (AI polish)`)
        toast('Generated AI polished script from your session.')
      } else {
        setScript(rep.transcript)
        setTitle(fallbackTitle)
        toast('Loaded session transcript.')
      }
    } catch (e: any) { toast(e.message) } finally { setLoadingSess(null) }
  }

  const words = useMemo(() => script.trim().split(/\s+/).filter(Boolean).length, [script])
  const topic = topicIdx != null ? activeTopics[topicIdx] : null
  const prompt = topicIdx == null ? custom.trim() : topic?.prompt ?? ''

  function start() {
    let setup
    if (mode === 'script') {
      if (words < 8) { toast('Paste a script of at least a couple of sentences.'); return }
      rememberScript(title, script)
      setup = { mode, pack: s.lastPack, subtrack: activeTrackId, audience: activeAudience, title: title || 'Script read', script, targetSeconds: Math.round((words / 140) * 60), prepSeconds: 0, readQuestionsAloud: false }
    } else if (mode === 'topic') {
      if (!prompt) { toast('Pick a topic or write your own prompt.'); return }
      setup = { mode, pack: s.lastPack, subtrack: activeTrackId, audience: activeAudience, title: topicIdx == null ? (custom.slice(0, 60) || 'Custom topic') : topic!.title, topic: prompt, targetSeconds: target, prepSeconds: prep, readQuestionsAloud: false }
    } else {
      const qs = questions.map(q => q.trim()).filter(Boolean)
      if (!qs.length) { toast('Add at least one question.'); return }
      const qaTitle = activeTrack ? `Q&A · ${activeTrack.label}` : `Q&A · ${pack.label}`
      setup = { mode, pack: s.lastPack, subtrack: activeTrackId, audience: activeAudience, title: qaTitle, questions: qs, targetSeconds: target, prepSeconds: 0, readQuestionsAloud: readAloud }
    }
    setSetup(setup)
    navigate('/record')
  }

  async function submitTyped() {
    if (!typed || typed.trim().split(/\s+/).length < 5) { toast('Type at least a few sentences.'); return }
    setBusy(true)
    const f = new FormData()
    f.set('meta', JSON.stringify({
      mode, pack: s.lastPack, subtrack: activeTrackId ?? null, audience: activeAudience ?? null,
      title: mode === 'topic' ? (topic?.title ?? 'Custom topic') : (activeTrack ? `Q&A · ${activeTrack.label}` : `Q&A · ${pack.label}`),
      topic: mode === 'topic' ? prompt : null, questions: mode === 'qa' ? questions : [], target_low: s.targetLow, target_high: s.targetHigh,
    }))
    f.set('typed_text', typed)
    try {
      const r = await api.create(f)
      refreshSessions()
      navigate(`/session/${r.id}`)
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }

  function importFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0]
    if (!file) return
    if (file.size > 400_000) { toast('That file is too large for a script.'); return }
    file.text().then(t => { setScript(t.replace(/\r/g, '').trim()); if (!title) setTitle(file.name.replace(/\.[^.]+$/, '')) })
  }

  const heading = pack.mode_cards?.[mode] ?? cfg.modes[mode]
  const sampleScripts = pack.scripts?.length ? pack.scripts : [{ title: 'Onboarding delay update', text: cfg.sample_script }]
  return (
    <div class="page" style={{ maxWidth: 860 }}>
      <a class="btn ghost sm" href="/" style={{ marginLeft: -12 }}><IBack />Back</a>
      <div class="sp-8" />
      <div class="head">
        <div class="stack" style={{ '--gap': '6px' }}>
          <span class="eyebrow">{pack.label}</span>
          <h1>{heading.label}</h1>
          <p class="muted">{heading.blurb}</p>
        </div>
        <div class="seg" role="group" aria-label="Pack">
          {Object.entries(cfg.packs).map(([id, p]) => (
            <button aria-pressed={id === s.lastPack} onClick={() => {
              const nextQs = p.tracks
                ? (p.tracks[s.lastInterviewTrack]?.questions ?? p.tracks[p.default_track || 'behavioral']?.questions ?? p.questions)
                : p.questions
              setSettings({ lastPack: id }); setQuestions(nextQs); setTopicIdx(0)
              setTarget(p.default_target_s ?? 120)
            }} title={p.who}>{p.label.split(' ')[0]}</button>
          ))}
        </div>
      </div>

      {s.lastPack === 'interview' && pack.tracks && (
        <div class="card stack" style={{ '--gap': '10px', marginBottom: 18, borderColor: 'var(--accent)' }}>
          <div class="row between">
            <span class="eyebrow">Interview track</span>
            <span class="tiny muted">{activeRubric.join(' · ')}</span>
          </div>
          <div class="row" style={{ '--gap': '8px' }}>
            {Object.entries(pack.tracks).map(([tid, tr]) => (
              <button class="chip" aria-pressed={tid === activeTrackId} onClick={() => {
                setSettings({ lastInterviewTrack: tid })
                setQuestions(tr.questions)
                setTopicIdx(0)
              }}>{tr.label}</button>
            ))}
          </div>
          {activeTrack && <p class="small muted">{activeTrack.blurb}</p>}
        </div>
      )}

      {s.lastPack === 'executive' && (
        <div class="card stack" style={{ '--gap': '10px', marginBottom: 18, borderColor: 'var(--accent)' }}>
          <div class="row between">
            <span class="eyebrow">BLUF · Executive brief</span>
            <span class="tiny muted">{activeRubric.join(' · ')}</span>
          </div>
          <div class="row" style={{ '--gap': '8px' }}>
            <span class="tiny muted">Audience:</span>
            {audiences.map(a => (
              <button class="chip" aria-pressed={a === activeAudience} onClick={() => setSettings({ lastAudience: a })}>{a}</button>
            ))}
          </div>
          {pack.prep_checklist && (
            <div class="row" style={{ '--gap': '6px' }}>
              {pack.prep_checklist.map(c => <span class="chip" style={{ cursor: 'default' }}>{c}</span>)}
            </div>
          )}
        </div>
      )}

      {s.lastPack === 'clear_speech' && (
        <div class="card stack" style={{ '--gap': '10px', marginBottom: 18, borderColor: 'var(--accent)' }}>
          <div class="row between">
            <span class="eyebrow">Clear speech focus · {pack.target_band?.low ?? 115}–{pack.target_band?.high ?? 145} wpm</span>
            <div class="row" style={{ '--gap': '6px' }}>
              <a class="btn sm ghost" href="/learn/melody">Anchor drop</a>
              <a class="btn sm ghost" href="/learn/emphasis">Key words</a>
            </div>
          </div>
          {pack.prep_checklist && (
            <div class="row" style={{ '--gap': '6px' }}>
              {pack.prep_checklist.map(c => <span class="chip" style={{ cursor: 'default' }}>{c}</span>)}
            </div>
          )}
        </div>
      )}

      {(s.lastPack === 'explain' || s.lastPack === 'presentations') && pack.prep_checklist && (
        <div class="card stack" style={{ '--gap': '8px', marginBottom: 18 }}>
          <span class="eyebrow">Checklist</span>
          <div class="row" style={{ '--gap': '6px' }}>
            {pack.prep_checklist.map(c => <span class="chip" style={{ cursor: 'default' }}>{c}</span>)}
          </div>
        </div>
      )}

      {mode === 'script' && (
        <div class="stack">
          <div class="field"><label for="t">Title</label><input id="t" class="input" placeholder="e.g. Monday status update" value={title} onInput={e => setTitle((e.target as HTMLInputElement).value)} /></div>
          <div class="field">
            <span class="label">Sample scripts for {pack.label}</span>
            <div class="row" style={{ '--gap': '8px' }}>
              {sampleScripts.map(sc => (
                <button class="chip" aria-pressed={title === sc.title && script === sc.text} onClick={() => { setScript(sc.text); setTitle(sc.title) }}>{sc.title}</button>
              ))}
            </div>
          </div>
          {(sessions ?? []).length > 0 && (
            <div class="field">
              <span class="label">From your past sessions (AI polished)</span>
              <div class="row" style={{ '--gap': '8px' }}>
                {(sessions ?? []).slice(0, 6).map(sess => (
                  <button class="chip" disabled={loadingSess != null} onClick={() => loadFromSession(sess.id, sess.title)}>
                    {loadingSess === sess.id ? 'Polishing…' : sess.title.slice(0, 34)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div class="field">
            <div class="row between"><label for="sc">Your script</label>
              <div class="row" style={{ '--gap': '6px' }}>
                <button class="btn sm ghost" onClick={() => { setScript(sampleScripts[0].text); setTitle(sampleScripts[0].title) }}>Use sample</button>
                <label class="btn sm ghost" style={{ cursor: 'pointer' }}>Import .txt<input type="file" accept=".txt,.md,text/plain" hidden onChange={importFile} /></label>
              </div>
            </div>
            <textarea id="sc" class="input" rows={12} placeholder="Paste what you plan to say. The teleprompter follows you as you read." value={script} onInput={e => setScript((e.target as HTMLTextAreaElement).value)} />
            <span class="tiny muted">{words} words · about {Math.max(1, Math.round(words / 140))} min at a comfortable pace</span>
          </div>
          {recentScripts().length > 0 && (
            <div class="row" style={{ '--gap': '8px' }}>
              <span class="small muted">Recent:</span>
              {recentScripts().map(r => <button class="chip" onClick={() => { setScript(r.script); setTitle(r.title) }}>{r.title.slice(0, 36)}</button>)}
            </div>
          )}
          <div class="field">
            <label>Teleprompter text size · {s.promptSize}px</label>
            <input type="range" min={22} max={56} value={s.promptSize} onInput={e => setSettings({ promptSize: +(e.target as HTMLInputElement).value })} />
          </div>
        </div>
      )}

      {mode === 'topic' && (
        <div class="stack">
          <div class="grid auto" style={{ '--min': '230px', '--gap': '10px' }}>
            {activeTopics.map((t, i) => (
              <button class={`pick ${topicIdx === i ? 'right' : ''}`} style={topicIdx === i ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : {}} aria-pressed={topicIdx === i} onClick={() => setTopicIdx(i)}>
                <div style={{ fontWeight: 650 }}>{t.title}</div>
                <div class="small muted">{t.prompt}</div>
              </button>
            ))}
            <button class="pick" aria-pressed={topicIdx == null} style={topicIdx == null ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : {}} onClick={() => setTopicIdx(null)}>
              <div style={{ fontWeight: 650 }}>Your own topic</div>
              <div class="small muted">Write the prompt you need to practise.</div>
            </button>
          </div>
          {topicIdx == null && <textarea class="input" rows={3} placeholder="e.g. Explain why we're moving to a four-day release cycle." value={custom} onInput={e => setCustom((e.target as HTMLTextAreaElement).value)} aria-label="Your prompt" />}
          <Lengths target={target} setTarget={setTarget} options={s.lastPack === 'executive' ? [30, 60, 90, 120] : LENGTHS} />
          <div class="field"><span class="label">Prep time</span>
            <div class="seg" role="group" aria-label="Prep time">{PREPS.map(p => <button aria-pressed={prep === p} onClick={() => setPrep(p)}>{p ? `${p}s` : 'None'}</button>)}</div>
          </div>
        </div>
      )}

      {mode === 'qa' && (
        <div class="stack">
          <span class="label">Questions</span>
          {questions.map((q, i) => (
            <div class="row" style={{ '--gap': '8px', flexWrap: 'nowrap' }}>
              <span class="muted num" style={{ width: 20 }}>{i + 1}</span>
              <input class="input" value={q} aria-label={`Question ${i + 1}`} onInput={e => { const n = [...questions]; n[i] = (e.target as HTMLInputElement).value; setQuestions(n) }} />
              <button class="btn icon ghost" aria-label={`Remove question ${i + 1}`} onClick={() => setQuestions(questions.filter((_, k) => k !== i))}><IX /></button>
            </div>
          ))}
          <div class="row">
            <button class="btn sm" onClick={() => setQuestions([...questions, ''])} disabled={questions.length >= 12}>Add question</button>
            <button class="btn sm ghost" onClick={async () => {
              const t = await navigator.clipboard?.readText?.().catch(() => '') ?? ''
              const qs = t.split(/\n+/).map(x => x.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').trim()).filter(x => x.length > 5)
              qs.length ? setQuestions(qs.slice(0, 12)) : toast('Copy a list of questions (one per line) first.')
            }}>Paste a list</button>
          </div>
          <Lengths target={target} setTarget={setTarget} label="Time per answer" options={[45, 60, 90, 120]} />
          <label class="row" style={{ cursor: 'pointer' }}><span class="switch"><input type="checkbox" checked={readAloud} onChange={e => setReadAloud((e.target as HTMLInputElement).checked)} /><span /></span>Read each question aloud</label>
        </div>
      )}

      <div class="sp-24" />
      <div class="row">
        <button class="btn primary lg" onClick={start}><IMic />Start recording</button>
        {mode !== 'script' && typed == null && <button class="btn ghost" onClick={() => setTyped('')}>No microphone? Type instead</button>}
      </div>
      {typed != null && (
        <div class="card stack" style={{ marginTop: 20 }}>
          <h3>Type your answer</h3>
          <p class="small muted">Typed answers get wording and structure feedback; pace and pauses need your voice.</p>
          <textarea class="input" rows={8} value={typed} onInput={e => setTyped((e.target as HTMLTextAreaElement).value)} aria-label="Your typed answer" />
          <div class="row"><button class="btn primary" disabled={busy} onClick={submitTyped}>{busy ? 'Analysing…' : 'Get feedback'}<IArrow /></button></div>
        </div>
      )}
    </div>
  )
}

function Lengths({ target, setTarget, label = 'Target length', options = LENGTHS }: { target: number; setTarget: (n: number) => void; label?: string; options?: number[] }) {
  return (
    <div class="field"><span class="label">{label}</span>
      <div class="seg" role="group" aria-label={label}>{options.map(l => <button aria-pressed={target === l} onClick={() => setTarget(l)}>{l < 60 ? `${l}s` : l % 60 ? `${l / 60} min` : `${l / 60} min`}</button>)}</div>
    </div>
  )
}

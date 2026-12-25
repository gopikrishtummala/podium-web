import { VoiceVisual } from '../components/VoiceVisual'
import { IArrow, IFlame, IQA, IScript, ITopic } from '../components/Icons'
import { MiniRing } from '../components/Charts'
import { configCell, sessionsCell, setSetup } from '../lib/store'
import { setSettings, useSettings } from '../lib/settings'
import { navigate } from '../lib/router'
import { clock, dateLabel, dayKey, scoreWord } from '../lib/format'
import type { Pack, Summary } from '../lib/types'

export function streak(list: Summary[]): number {
  const days = new Set(list.map(s => dayKey(s.created_at_ms)))
  let n = 0
  const d = new Date()
  if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1)
  while (days.has(dayKey(d.getTime()))) { n++; d.setDate(d.getDate() - 1) }
  return n
}

export function Home() {
  const cfg = configCell.use()!
  const sessions = sessionsCell.use()
  const s = useSettings()
  const pack = cfg.packs[s.lastPack] ?? cfg.packs.executive
  const list = sessions ?? []
  const latest = list[0]
  const minutes = Math.round(list.reduce((a, x) => a + x.duration_ms, 0) / 60000)
  const modes = [
    { id: 'script' as const, icon: <IScript />, ...(pack.mode_cards?.script ?? cfg.modes.script) },
    { id: 'topic' as const, icon: <ITopic />, ...(pack.mode_cards?.topic ?? cfg.modes.topic) },
    { id: 'qa' as const, icon: <IQA />, ...(pack.mode_cards?.qa ?? cfg.modes.qa) },
  ]
  return (
    <div class="page">
      <section class="hero">
        <div class="stack" style={{ '--gap': '18px' }}>
          <span class="eyebrow">Your speaking coach</span>
          <h1>Rehearse what you <em>actually</em> have to say.</h1>
          <p class="muted" style={{ fontSize: 17, maxWidth: 520 }}>
            Speak a script, a topic or your answers to tough questions. Podium measures pace, pauses, fillers and
            liveliness from your voice, then coaches you on one thing to change next time.
          </p>
          <div class="row">
            <a class="btn primary lg" href="/practice/topic">Start practising <IArrow /></a>
            <a class="btn lg ghost" href="/learn">How it works</a>
          </div>
        </div>
        <div class="hero-stage" aria-hidden="true"><VoiceVisual mode={s.visual === 'off' ? 'blob' : s.visual === 'wave' ? 'blob' : s.visual} size={320} /></div>
      </section>

      <section class="stack" aria-labelledby="packs-h">
        <div class="row between">
          <h2 id="packs-h">Practise for…</h2>
          <span class="small muted">{pack.who}</span>
        </div>
        <div class="pack-tabs" role="group" aria-label="Practice pack">
          {Object.entries(cfg.packs).map(([id, p]) => (
            <button class="chip" aria-pressed={id === s.lastPack} onClick={() => setSettings({ lastPack: id })}>
              <span class="dot" style={{ background: document.documentElement.dataset.theme === 'dark' ? p.accent.dark : p.accent.light }} />{p.label}
            </button>
          ))}
        </div>
        <p class="muted">{pack.blurb}</p>
        <PackSpotlight packId={s.lastPack} pack={pack} />
        <div class="grid g3">
          {modes.map(m => (
            <a class="card link mode-card" href={`/practice/${m.id}`}>
              <div class="ico">{m.icon}</div>
              <h3>{m.label}</h3>
              <p class="small muted">{m.blurb}</p>
              <span class="go">Start <IArrow /></span>
            </a>
          ))}
        </div>
      </section>

      <div class="sp-40" />
      <section class="grid g2">
        <div class="card stack">
          <div class="row between"><h2>Your practice</h2><a class="small" href="/history">See progress</a></div>
          <div class="row" style={{ '--gap': '28px' }}>
            <div class="stat"><b class="num">{list.length}</b><span class="small muted">sessions</span></div>
            <div class="stat"><b class="num">{minutes}</b><span class="small muted">minutes spoken</span></div>
            <div class="stat"><b class="num row" style={{ '--gap': '4px' }}><span style={{ color: 'var(--band-okay)', display: 'inline-flex', width: 22 }}><IFlame /></span>{streak(list)}</b><span class="small muted">day streak</span></div>
          </div>
          {list.slice(0, 3).map(x => (
            <a class="row" href={`/session/${x.id}`} style={{ textDecoration: 'none', '--gap': '12px' }}>
              <MiniRing value={x.overall} size={34} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.title}</div>
                <div class="tiny muted">{dateLabel(x.created_at_ms)} · {clock(x.duration_ms)}{x.wpm ? ` · ${x.wpm} wpm` : ''}</div>
              </div>
              <span class="small muted">{s.showNumbers ? x.overall : scoreWord(x.overall)}</span>
            </a>
          ))}
          {!list.length && <p class="muted small">Your sessions will appear here. Two minutes is enough to start.</p>}
        </div>
        <div class="card stack focus-card">
          <span class="eyebrow">Your focus</span>
          {latest ? <>
            <h2 class="display" style={{ fontSize: 26 }}>{latest.focus}</h2>
            <p class="muted small">From your last session, “{latest.title}”. Keep it in mind on the next take.</p>
            <div class="row"><a class="btn primary" href={`/practice/${latest.mode}`}>Practise again</a><a class="btn ghost" href={`/session/${latest.id}`}>Open report</a></div>
          </> : <>
            <h2 class="display" style={{ fontSize: 26 }}>Say your bottom line first.</h2>
            <p class="muted small">Try a 1-minute status update: what's done, what's at risk, what you need. Podium will find your one thing to work on.</p>
            <div class="row"><a class="btn primary" href="/practice/topic">Try it now</a></div>
          </>}
        </div>
      </section>
    </div>
  )
}

function PackSpotlight({ packId, pack }: { packId: string; pack: Pack }) {
  const s = useSettings()

  if (packId === 'interview' && pack.tracks) {
    const trackEntries = Object.entries(pack.tracks)
    const activeId = pack.tracks[s.lastInterviewTrack] ? s.lastInterviewTrack : (pack.default_track || trackEntries[0][0])
    const tr = pack.tracks[activeId]
    return (
      <div class="card stack" style={{ '--gap': '12px', borderColor: 'var(--accent)' }}>
        <div class="row between">
          <span class="eyebrow">Interview track</span>
          <span class="tiny muted">{tr.topics.length} prompts · {tr.questions.length} Q&amp;A</span>
        </div>
        <div class="row" style={{ '--gap': '8px' }}>
          {trackEntries.map(([id, t]) => (
            <button class="chip" aria-pressed={id === activeId} onClick={() => setSettings({ lastInterviewTrack: id })}>
              {t.label}
            </button>
          ))}
        </div>
        <p class="small muted">{tr.blurb}</p>
        <div class="row" style={{ '--gap': '6px' }}>
          <span class="tiny muted">Evaluated on:</span>
          {tr.rubric.map(r => <span class="chip" style={{ cursor: 'default' }}>{r}</span>)}
        </div>
        <div class="row" style={{ '--gap': '8px', paddingTop: 4 }}>
          <button class="btn sm primary" onClick={() => {
            setSetup({ mode: 'qa', pack: 'interview', subtrack: activeId, title: `${tr.label} · Mock Q&A`, questions: tr.questions, targetSeconds: 90, prepSeconds: 0, readQuestionsAloud: true })
            navigate('/record')
          }}>Start {tr.label.split('&')[0].trim()} Q&amp;A <IArrow /></button>
          <a class="btn sm ghost" href="/practice/topic">Browse prompts</a>
        </div>
      </div>
    )
  }

  if (packId === 'executive') {
    const audiences = pack.audiences ?? ['Board / VP', 'Cross-functional Peers', 'All-hands / Team']
    const aud = audiences.includes(s.lastAudience) ? s.lastAudience : audiences[0]
    return (
      <div class="card stack" style={{ '--gap': '12px', borderColor: 'var(--accent)' }}>
        <div class="row between">
          <span class="eyebrow">BLUF · Pyramid structure</span>
          <span class="tiny muted">60s crisp delivery</span>
        </div>
        <div class="grid g3" style={{ '--gap': '10px' }}>
          <div class="mini" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <b class="small">1. Bottom line first</b>
            <span class="tiny muted">Lead with the decision or headline in sentence 1.</span>
          </div>
          <div class="mini" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <b class="small">2. Three pillars</b>
            <span class="tiny muted">Back it up with 3 crisp reasons, no backstory.</span>
          </div>
          <div class="mini" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <b class="small">3. Concrete ask</b>
            <span class="tiny muted">Close with who needs to decide what, and by when.</span>
          </div>
        </div>
        <div class="row between" style={{ paddingTop: 2 }}>
          <div class="row" style={{ '--gap': '6px' }}>
            <span class="tiny muted">Audience:</span>
            {audiences.map(a => (
              <button class="chip" aria-pressed={a === aud} onClick={() => setSettings({ lastAudience: a })}>{a}</button>
            ))}
          </div>
          <button class="btn sm primary" onClick={() => {
            const first = pack.topics[0]
            setSetup({ mode: 'topic', pack: 'executive', audience: aud, title: `${first.title} (${aud})`, topic: first.prompt, targetSeconds: 60, prepSeconds: 15, readQuestionsAloud: false })
            navigate('/record')
          }}>60s Exec Drill <IArrow /></button>
        </div>
      </div>
    )
  }

  if (packId === 'clear_speech') {
    const band = pack.target_band ?? { low: 115, high: 145 }
    return (
      <div class="card stack" style={{ '--gap': '12px', borderColor: 'var(--accent)' }}>
        <div class="row between">
          <span class="eyebrow">Prosody &amp; phrasing studio</span>
          <span class="tiny muted">Comfort pace: {band.low}–{band.high} wpm</span>
        </div>
        <div class="row" style={{ '--gap': '6px' }}>
          {(pack.prep_checklist ?? pack.rubric).map(c => <span class="chip" style={{ cursor: 'default' }}>{c}</span>)}
        </div>
        <div class="row" style={{ '--gap': '8px' }}>
          <a class="btn sm" href="/learn/melody">Melody · Anchor drop</a>
          <a class="btn sm" href="/learn/emphasis">Emphasis · Key words</a>
          <a class="btn sm" href="/learn/breath">Breath · 10s Sss</a>
        </div>
      </div>
    )
  }

  if (pack.prep_checklist?.length) {
    return (
      <div class="card stack" style={{ '--gap': '10px' }}>
        <span class="eyebrow">What this track checks</span>
        <div class="row" style={{ '--gap': '6px' }}>
          {pack.prep_checklist.map(c => <span class="chip" style={{ cursor: 'default' }}>{c}</span>)}
        </div>
      </div>
    )
  }

  return null
}

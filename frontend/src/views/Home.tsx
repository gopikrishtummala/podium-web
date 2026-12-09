import { VoiceVisual } from '../components/VoiceVisual'
import { IArrow, IFlame, IQA, IScript, ITopic } from '../components/Icons'
import { MiniRing } from '../components/Charts'
import { configCell, sessionsCell } from '../lib/store'
import { setSettings, useSettings } from '../lib/settings'
import { clock, dateLabel, dayKey, scoreWord } from '../lib/format'
import type { Summary } from '../lib/types'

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
    { id: 'script', icon: <IScript />, ...cfg.modes.script },
    { id: 'topic', icon: <ITopic />, ...cfg.modes.topic },
    { id: 'qa', icon: <IQA />, ...cfg.modes.qa },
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

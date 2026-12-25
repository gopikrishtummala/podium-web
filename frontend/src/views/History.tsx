import { useMemo, useState } from 'preact/hooks'
import { Sparkline } from '../components/Charts'
import { IFlame } from '../components/Icons'
import { configCell, sessionsCell } from '../lib/store'
import { useSettings } from '../lib/settings'
import { clock, dateLabel, dayKey, scoreWord } from '../lib/format'
import { streak } from './Home'
import type { Summary } from '../lib/types'

export function History() {
  const cfg = configCell.use()!
  const all = sessionsCell.use()
  const s = useSettings()
  const [pack, setPack] = useState<string>('all')
  const [mode, setMode] = useState<string>('all')
  const list = useMemo(() => (all ?? []).filter(x => (pack === 'all' || x.pack === pack) && (mode === 'all' || x.mode === mode)), [all, pack, mode])
  if (!all) return <div class="page"><div class="shimmer" style={{ height: 300 }} /></div>

  const chrono = [...list].reverse().slice(-20)
  const spoken = all.filter(x => !x.typed)
  const best = (f: (x: Summary) => number | null, lower = false) => {
    const xs = spoken.filter(x => f(x) != null && (!lower || x.wpm > 0))
    if (!xs.length) return null
    return xs.reduce((a, b) => (lower ? f(b)! < f(a)! : f(b)! > f(a)!) ? b : a)
  }
  const bestScore = best(x => x.overall), cleanest = best(x => x.fillers_per_minute, true), liveliest = best(x => x.liveliness)

  // 17-week practice heatmap.
  const counts = new Map<string, number>()
  all.forEach(x => counts.set(dayKey(x.created_at_ms), (counts.get(dayKey(x.created_at_ms)) ?? 0) + 1))
  const start = new Date(); start.setDate(start.getDate() - start.getDay() - 7 * 16)
  const cells = Array.from({ length: 7 * 17 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })

  return (
    <div class="page">
      <div class="head">
        <div class="stack" style={{ '--gap': '6px' }}><span class="eyebrow">Progress</span><h1>How you're doing</h1></div>
        <a class="btn primary" href="/practice/topic">New session</a>
      </div>
      {!all.length ? (
        <div class="card empty"><h2>No sessions yet</h2><p>Record a minute on any topic and your trends start here.</p><div class="sp-16" /><a class="btn primary" href="/practice/topic">Start practising</a></div>
      ) : <>
        <section class="grid g2" style={{ alignItems: 'stretch' }}>
          <div class="card stack">
            <div class="row" style={{ '--gap': '28px' }}>
              <div class="stat"><b class="num">{all.length}</b><span class="small muted">sessions</span></div>
              <div class="stat"><b class="num">{Math.round(all.reduce((a, x) => a + x.duration_ms, 0) / 60000)}</b><span class="small muted">minutes</span></div>
              <div class="stat"><b class="num row" style={{ '--gap': '4px' }}><span style={{ color: 'var(--band-okay)', display: 'inline-flex', width: 22 }}><IFlame /></span>{streak(all)}</b><span class="small muted">day streak</span></div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <div class="heat" role="img" aria-label="Practice days over the last 17 weeks">
                {cells.map(d => { const n = counts.get(dayKey(d.getTime())) ?? 0; return <i class={n >= 3 ? 'l3' : n === 2 ? 'l2' : n === 1 ? 'l1' : ''} title={`${d.toDateString()}: ${n} session${n === 1 ? '' : 's'}`} /> })}
              </div>
            </div>
          </div>
          <div class="card stack">
            <h2>Personal bests</h2>
            {bestScore && <a href={`/session/${bestScore.id}`} class="row between" style={{ textDecoration: 'none' }}><span>Top score</span><span class="muted">{s.showNumbers ? bestScore.overall : scoreWord(bestScore.overall)} · {bestScore.title}</span></a>}
            {cleanest && <a href={`/session/${cleanest.id}`} class="row between" style={{ textDecoration: 'none' }}><span>Fewest fillers</span><span class="muted">{cleanest.fillers_per_minute.toFixed(1)}/min · {cleanest.title}</span></a>}
            {liveliest && <a href={`/session/${liveliest.id}`} class="row between" style={{ textDecoration: 'none' }}><span>Liveliest voice</span><span class="muted">{liveliest.liveliness}/100 · {liveliest.title}</span></a>}
          </div>
        </section>
        <div class="sp-24" />
        <div class="row" style={{ '--gap': '8px' }}>
          <button class="chip" aria-pressed={pack === 'all'} onClick={() => setPack('all')}>All packs</button>
          {Object.entries(cfg.packs).map(([id, p]) => <button class="chip" aria-pressed={pack === id} onClick={() => setPack(id)}>{p.label}</button>)}
          <span style={{ width: 12 }} />
          {(['all', 'script', 'topic', 'qa'] as const).map(m => <button class="chip" aria-pressed={mode === m} onClick={() => setMode(m)}>{m === 'all' ? 'All modes' : cfg.modes[m].label}</button>)}
        </div>
        <div class="sp-16" />
        <section class="grid auto" style={{ '--min': '230px' }}>
          <div class="card tight stack" style={{ '--gap': '6px' }}><span class="small muted">Overall</span><Sparkline values={chrono.map(x => x.overall)} label="Overall score trend" /></div>
          <div class="card tight stack" style={{ '--gap': '6px' }}><span class="small muted">Pace (wpm) · band {s.targetLow}–{s.targetHigh}</span><Sparkline values={chrono.map(x => x.wpm || null)} band={[s.targetLow, s.targetHigh]} color="var(--pace-on_target)" label="Pace trend" /></div>
          <div class="card tight stack" style={{ '--gap': '6px' }}><span class="small muted">Fillers per minute</span><Sparkline values={chrono.map(x => x.fillers_per_minute)} color="var(--filler)" label="Fillers trend" /></div>
          <div class="card tight stack" style={{ '--gap': '6px' }}><span class="small muted">Liveliness</span><Sparkline values={chrono.map(x => x.liveliness)} color="var(--signpost)" label="Liveliness trend" /></div>
        </section>
        <div class="sp-24" />
        <h2>Sessions</h2>
        <div class="sp-8" />
        <div class="card" style={{ padding: 6 }}>
          {list.map((x, i) => (
            <>
              {i > 0 && <div class="divider" style={{ margin: '0 16px' }} />}
              <a class="session-row" href={`/session/${x.id}`}>
                <span class="score-badge num" style={{ color: x.overall >= 75 ? 'var(--band-good)' : x.overall >= 55 ? 'var(--band-okay)' : 'var(--band-try)', fontSize: s.showNumbers ? 18 : 12 }}>
                  {s.showNumbers ? x.overall : scoreWord(x.overall)}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.title}</div>
                  <div class="tiny muted">{cfg.packs[x.pack]?.label} · {cfg.modes[x.mode]?.label} · {dateLabel(x.created_at_ms)}</div>
                </div>
                <div class="tiny muted num" style={{ textAlign: 'right' }}>{clock(x.duration_ms)}<br />{x.wpm ? `${x.wpm} wpm` : x.typed ? 'typed' : ''}</div>
              </a>
            </>
          ))}
          {!list.length && <p class="empty">No sessions match these filters.</p>}
        </div>
      </>}
    </div>
  )
}

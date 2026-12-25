import { useEffect, useState } from 'preact/hooks'
import { IArrow, IBack } from '../components/Icons'
import { useSettings } from '../lib/settings'
import { cx } from '../lib/format'
import { stopSpeaking } from '../lib/tts'
import { Play } from '../components/Play'
import { VOICE_LESSONS, VoiceLesson, ToolkitCard } from './VoiceLessons'

/** Micro-lessons, from the Android app's Lessons.kt: hear it, try it, keep one trick. */

const WHY: Record<string, [string, string]> = {
  pace: ['Pace', 'Pace is the biggest single thing listeners notice. Too slow and they drift off; too fast and they miss things.'],
  pauses: ['Pauses', 'Pauses give listeners time to take a point in. Where you pause tells them where the idea ends.'],
  fillers: ['Fillers', 'A few fillers are normal. Lots of them make you sound less sure than you are.'],
  hedges: ['Direct wording', 'Words like “I think” and “kind of” soften your point. Keep them for when you really are unsure.'],
  liveliness: ['Liveliness', 'When your pitch moves, listeners can hear which words matter. A flat voice makes everything sound equally (un)important.'],
}
const TRICK: Record<string, string> = {
  pace: 'Speed lives between sentences, not inside words. Keep each sentence moving, and take a short breath at every full stop. The pace sorts itself out.',
  pauses: 'Pause at commas and full stops, never in the middle of a phrase. If you need time to think, finish the phrase first, then pause.',
  fillers: 'When you feel an “um” coming, close your mouth and breathe. A one-second silence sounds calm and confident.',
  hedges: 'State the point first. If you’re genuinely unsure, say so once (“I’m not certain, but…”) rather than softening every sentence.',
  liveliness: 'Pick one key word per sentence and lift it. Hold the note at commas, and save the fall for the end of your point.',
}


export function Lessons({ metric }: { metric?: string }) {
  useEffect(() => () => stopSpeaking(), [metric])
  if (metric && VOICE_LESSONS[metric]) return <VoiceLesson id={metric} />
  if (!metric || !WHY[metric]) {
    return (
      <div class="page">
        <div class="head"><div class="stack" style={{ '--gap': '6px' }}><span class="eyebrow">Learn</span><h1>Lessons</h1><p class="muted">Short, hands-on lessons: hear the difference, try it, and keep one trick. Turn your sound on.</p></div></div>

        <ToolkitCard />
        <div class="sp-32" />

        <div class="lesson-group"><h2>What Podium measures</h2><span class="small muted">60 seconds each</span></div>
        <div class="sp-12" />
        <div class="grid auto" style={{ '--min': '260px' }}>
          {Object.entries(WHY).map(([id, [label, why]]) => (
            <a class="card link stack" href={`/learn/${id}`} style={{ '--gap': '8px' }}>
              <h2>{label}</h2><p class="small muted">{why}</p><span class="row small" style={{ color: 'var(--accent)', '--gap': '4px', marginTop: 'auto' }}>Open lesson <IArrow /></span>
            </a>
          ))}
        </div>

        <div class="sp-32" />
        <div class="lesson-group"><h2>Make your voice musical</h2><span class="small muted">Prosody, breath & emphasis drills</span></div>
        <p class="small muted" style={{ marginTop: 6 }}>Speaking well is a lot like singing: the same notes, rhythm and breath. These lessons teach the habits voice coaches work on, with drills you can record in Podium.</p>
        <div class="sp-12" />
        <div class="grid auto" style={{ '--min': '260px' }}>
          {Object.entries(VOICE_LESSONS).map(([id, l]) => (
            <a class="card link stack" href={`/learn/${id}`} style={{ '--gap': '8px' }}>
              <span class="eyebrow">{l.kicker}</span>
              <h2>{l.title}</h2><p class="small muted">{l.why}</p><span class="row small" style={{ color: 'var(--accent)', '--gap': '4px', marginTop: 'auto' }}>Open lesson <IArrow /></span>
            </a>
          ))}
        </div>

        <div class="sp-40" />
        <section class="card stack">
          <h2>How Podium scores you</h2>
          <p class="muted">Research on what listeners actually notice guides the weights. Speech rate is the strongest single predictor of how fluent you sound, pause placement comes next, and fillers matter less than most apps suggest. So the overall score is 35% pace, 30% pauses, 20% wording and 15% fillers. Liveliness comes from how much your pitch moves, in semitones, so it’s fair to every voice.</p>
          <p class="muted">Phrase endings, last words, notes used and pace variety are shown as <b>guides</b>. They come from voice coaching, are measured roughly, and don’t change your score.</p>
          <p class="small muted">Podium never scores your accent. Your accent is part of who you are; being easy to follow is the goal.</p>
        </section>
      </div>
    )
  }
  const [label, why] = WHY[metric]
  return (
    <div class="page" style={{ maxWidth: 780 }}>
      <a class="btn ghost sm" href="/learn" style={{ marginLeft: -12 }}><IBack />All lessons</a>
      <div class="sp-8" />
      <span class="eyebrow">Lesson</span>
      <h1>{label}</h1>
      <p class="muted" style={{ marginTop: 8, fontSize: 17 }}>{why}</p>
      <div class="sp-24" />
      <div class="stack" style={{ '--gap': '18px' }}>
        {metric === 'pace' && <PaceLesson />}
        {metric === 'pauses' && <PauseLesson />}
        {metric === 'fillers' && <FillerLesson />}
        {metric === 'hedges' && <HedgeLesson />}
        {metric === 'liveliness' && <LivelyLesson />}
        <section class="card focus-card stack"><span class="eyebrow">The trick</span><p class="trick">{TRICK[metric]}</p></section>
        <div class="row"><a class="btn primary" href="/practice/topic">Try it in a session <IArrow /></a></div>
      </div>
    </div>
  )
}

const PACE_LINE = 'Our team shipped the new app this month, and early feedback from customers has been very positive.'
function PaceLesson() {
  const s = useSettings()
  const [last, set] = useState(0)
  return (
    <section class="card stack">
      <h2>Hear the difference</h2>
      <p class="muted">Tap each speed. Which one would you want to listen to for five minutes?</p>
      <div class="row">{[100, 150, 200].map(w => <Play label={`${w} wpm`} on={last === w} set={() => set(w)} segs={[{ text: PACE_LINE, wpm: w }]} />)}</div>
      {last > 0 && <p class="small">{last < s.targetLow ? 'Relaxed: clear, but listeners start to drift.' : last <= s.targetHigh ? 'Comfortable: easy to follow without effort.' : 'Brisk: listeners have to work to keep up.'}</p>}
    </section>
  )
}

function PauseLesson() {
  const [last, set] = useState(-1)
  const words = 'Revenue grew this quarter, and next quarter we expect even more.'.split(' ')
  const [gaps, setGaps] = useState<Set<number>>(new Set())
  const good = new Set([3, 9])
  const misses = [...gaps].filter(g => !good.has(g)).length
  return <>
    <section class="card stack">
      <h2>Hear where the pause goes</h2>
      <p class="muted">Tap all three. Which one sounds most sure of itself?</p>
      <div class="row">
        <Play label="No pause" on={last === 0} set={() => set(0)} segs={[{ text: 'Revenue grew this quarter and next quarter we expect even more', wpm: 175 }]} />
        <Play label="At the comma" on={last === 1} set={() => set(1)} segs={[{ text: 'Revenue grew this quarter,', wpm: 150, after: 600 }, { text: 'and next quarter we expect even more.', wpm: 150 }]} />
        <Play label="Mid-phrase" on={last === 2} set={() => set(2)} segs={[{ text: 'Revenue grew this', wpm: 150, after: 700 }, { text: 'quarter and next quarter we expect even more.', wpm: 150 }]} />
      </div>
      {last >= 0 && <p class="small">{['No pause: one long run. The two ideas blur together.', 'At the comma: two clear ideas. This pause sounds deliberate.', 'Mid-phrase: sounds like you lost your place.'][last]}</p>}
    </section>
    <section class="card stack">
      <h2>Tap where you'd pause</h2>
      <p class="muted">Tap the words you'd pause after.</p>
      <p>{words.map((w, i) => <><button class={cx('tapword', gaps.has(i) && 'gap')} style={gaps.has(i) && !good.has(i) ? { color: 'var(--band-okay)' } : undefined}
        onClick={() => { const n = new Set(gaps); n.has(i) ? n.delete(i) : n.add(i); setGaps(n) }}>{w}{gaps.has(i) ? ' ‖' : ''}</button> </>)}</p>
      <p class="small">{misses > 0 ? 'The amber ones break a phrase in two. Try the comma and the full stop.' : good.size === gaps.size && [...good].every(g => gaps.has(g)) ? 'Exactly: after the comma and at the full stop.' : ' '}</p>
    </section>
  </>
}

const FILLER_SAMPLE = ['So', 'um', 'the', 'plan', 'is', 'basically', 'to', 'launch', 'in', 'May,', 'and', 'uh', 'we', 'need', 'like', 'two', 'more', 'engineers.']
const FILLER_IDX = new Set([0, 1, 5, 11, 14])
function FillerLesson() {
  const [found, setFound] = useState<Set<number>>(new Set())
  const [wrong, setWrong] = useState(-1)
  const [last, set] = useState(-1)
  return <>
    <section class="card stack">
      <h2>Spot the fillers</h2>
      <p class="muted">Tap every filler word. There are {FILLER_IDX.size}.</p>
      <p>{FILLER_SAMPLE.map((w, i) => <><button class={cx('tapword', found.has(i) && 'hit')} style={wrong === i ? { color: 'var(--muted)' } : undefined}
        onClick={() => { if (FILLER_IDX.has(i)) setFound(new Set(found).add(i)); else { setWrong(i); setTimeout(() => setWrong(-1), 500) } }}>{w}</button> </>)}</p>
      <p class="small">{found.size === FILLER_IDX.size ? 'All 5 found. Without them: “The plan is to launch in May, and we need two more engineers.” Shorter and stronger.' : `Found ${found.size} of ${FILLER_IDX.size}.`}</p>
    </section>
    <section class="card stack">
      <h2>Silence beats “um”</h2>
      <p class="muted">Play both. Which speaker sounds more in control?</p>
      <div class="row">
        <Play label='With "um"' on={last === 0} set={() => set(0)} segs={[{ text: 'The answer is, um, we need more time, uh, to test it properly.', wpm: 155 }]} />
        <Play label="With a pause" on={last === 1} set={() => set(1)} segs={[{ text: 'The answer is', wpm: 150, after: 700 }, { text: 'we need more time to test it properly.', wpm: 150 }]} />
      </div>
      {last >= 0 && <p class="small">{last === 0 ? 'The fillers make it sound like the answer is still being worked out.' : 'Same words, same pause, no filler. It sounds deliberate, even a little dramatic.'}</p>}
    </section>
  </>
}

const HEDGE_PAIRS: [string, string][] = [
  ['I think we should maybe consider delaying the launch.', 'We should delay the launch by two weeks.'],
  ['This is kind of the most important risk, I guess.', 'This is the most important risk.'],
  ['Our results were sort of better than expected.', 'Our results beat expectations by 12%.'],
]
function HedgeLesson() {
  const [round, setRound] = useState(0)
  const [answer, setAnswer] = useState<number | null>(null)
  if (round >= HEDGE_PAIRS.length) return <section class="card"><p style={{ fontSize: 17 }}>All done. Notice the strong lines are shorter and more specific. Specifics replace hedges.</p></section>
  const [weak, strong] = HEDGE_PAIRS[round]
  const options = round % 2 ? [strong, weak] : [weak, strong]
  return (
    <section class="card stack">
      <h2>Pick the stronger line</h2>
      <p class="muted">Round {round + 1} of {HEDGE_PAIRS.length}: which sounds more confident?</p>
      {options.map((o, i) => <button class={cx('pick', answer != null && o === strong && 'right', answer === i && o !== strong && 'wrong')} onClick={() => setAnswer(i)} disabled={answer != null}>{o}</button>)}
      {answer != null && <>
        <p class="small">{options[answer] === strong ? 'Yes. No softeners, and a clear claim.' : 'The other one says the same thing without the softeners.'}</p>
        <div><button class="btn primary sm" onClick={() => { setRound(round + 1); setAnswer(null) }}>Next</button></div>
      </>}
    </section>
  )
}

function LivelyLesson() {
  const [last, set] = useState(-1)
  return (
    <section class="card stack">
      <h2>Flat vs lively</h2>
      <p class="muted">Play both and listen for which words matter.</p>
      <div class="row">
        <Play label="Flat" on={last === 0} set={() => set(0)} segs={[{ text: 'This is the most important result we have had all year', wpm: 140, pitch: 0.85 }]} />
        <Play label="Lively" on={last === 1} set={() => set(1)} segs={[
          { text: 'This is the', wpm: 150, pitch: 1.0 }, { text: 'most important', wpm: 135, pitch: 1.35, after: 120 },
          { text: 'result we have had', wpm: 155, pitch: 1.05 }, { text: 'all year.', wpm: 135, pitch: 0.8 }]} />
      </div>
      <svg viewBox="0 0 300 70" style={{ width: '100%', height: 90 }} aria-hidden="true">
        <path d="M5 40 L295 40" stroke="var(--line-2)" stroke-dasharray="4 4" />
        <path d={last === 1 ? 'M5 40 C40 38 60 36 90 30 S120 8 150 14 S190 34 220 36 S270 50 295 56' : 'M5 40 C60 40 120 39 180 40 S260 41 295 42'}
          stroke="var(--accent)" stroke-width="3" fill="none" style={{ transition: 'd .6s' }} />
      </svg>
      {last >= 0 && <p class="small">{last === 0 ? 'Flat: the pitch barely moves, so nothing stands out.' : 'Lively: the voice lifts on “most important” and falls at the end. You hear what matters.'}</p>}
    </section>
  )
}

import { useEffect, useRef, useState } from 'preact/hooks'
import { IArrow, IBack, IMic, IPause, IPlay } from '../components/Icons'
import { Play } from '../components/Play'
import { cx } from '../lib/format'
import { navigate } from '../lib/router'
import { useSettings } from '../lib/settings'
import { setSetup } from '../lib/store'
import { speak, stopSpeaking, type Seg } from '../lib/tts'

/**
 * Voice-skill lessons. The ideas (speaking as music; pitch, pace, melody, tone and volume; holding the
 * comma; silence as processing time; belly breathing; voicing characters) follow voice coach Roger Love's
 * teaching, paraphrased in Podium's own words and examples.
 */
export const VOICE_LESSONS: Record<string, { kicker: string; title: string; why: string; trick: string }> = {
  melody: {
    kicker: 'Melody', title: 'Hold the comma',
    why: 'When your pitch drops, listeners hear “I’m finished”. Drop at every comma and you sound flat, and people jump in before your point lands.',
    trick: 'At a comma, hold the note or lift it slightly, then pause. Save the full drop for the end of your point. Lifting doesn’t turn a statement into a question; it says “there’s more”.',
  },
  range: {
    kicker: 'Pitch range', title: 'Use more notes',
    why: 'Most people speak on just a few notes, even though a speaking voice has many more. More notes sound more musical, more engaged and more sure of what you’re saying.',
    trick: 'Overdo it first: give every syllable a different note until it sounds silly. Then dial it back to one or two lifted words per sentence. Your ear now knows what range feels like.',
  },
  silence: {
    kicker: 'Silence', title: 'Let it land',
    why: 'Listeners take an idea in during the silence after it. Rush past the pause and they hear the words but don’t keep them.',
    trick: 'After an important point, stop for a full second. It feels long to you, but to listeners it sounds confident, and it gives them time to think.',
  },
  'pace-mix': {
    kicker: 'Pace', title: 'Pace follows meaning',
    why: 'No single speed sounds confident. Racing through everything can sound pushy; slowing down for everything can sound like you think they’re slow. Mixing speeds carries the emotion.',
    trick: 'Before you speak, label each part of your script: excited, calm, serious or technical. Go a little faster where you’re excited and slower for serious or technical points.',
  },
  'last-word': {
    kicker: 'Volume', title: 'Land the last word',
    why: 'The word just before a pause is the one listeners hold on to. Many people run out of air and fade or creak on it.',
    trick: 'Breathe before the phrase, keep the air flowing through the final word, and then stop. Finish the word before the silence starts.',
  },
  breath: {
    kicker: 'Breath & nerves', title: 'Breathe low, stay calm',
    why: 'Shallow, held breath makes your voice thin and creaky and feeds nerves. Breathing low gives every word air, and it calms you down before you start.',
    trick: 'Breathe in and let your belly come forward. Speak as it slowly comes back in. Before a talk, do a few rounds of 4-in, 8-hold, 4-out.',
  },
  stories: {
    kicker: 'Storytelling', title: 'Give each character a voice',
    why: 'A story told in one voice is a list of events. Small changes in pitch and pace for each character pull listeners in, and they start to care who says what.',
    trick: 'For each person in your story, pick one change: a little higher, lower, slower or faster. Keep it subtle; a hint of a character is enough.',
  },
}

function useDrill() {
  const s = useSettings()
  return (title: string, script: string) => {
    setSetup({ mode: 'script', pack: s.lastPack || 'presentations', title, script, targetSeconds: 60, prepSeconds: 0, readQuestionsAloud: false })
    navigate('/record')
  }
}

function Drill({ title, script, label = 'Record this drill' }: { title: string; script: string; label?: string }) {
  const start = useDrill()
  return <button class="btn primary" onClick={() => start(title, script)}><IMic />{label}</button>
}

export function VoiceLesson({ id }: { id: string }) {
  const l = VOICE_LESSONS[id]
  useEffect(() => () => stopSpeaking(), [id])
  return (
    <div class="page" style={{ maxWidth: 780 }}>
      <a class="btn ghost sm" href="/learn" style={{ marginLeft: -12 }}><IBack />All lessons</a>
      <div class="sp-8" />
      <span class="eyebrow">{l.kicker}</span>
      <h1>{l.title}</h1>
      <p class="muted" style={{ marginTop: 8, fontSize: 17 }}>{l.why}</p>
      <div class="sp-24" />
      <div class="stack" style={{ '--gap': '18px' }}>
        {id === 'melody' && <MelodyLesson />}
        {id === 'range' && <RangeLesson />}
        {id === 'silence' && <SilenceLesson />}
        {id === 'pace-mix' && <PaceMixLesson />}
        {id === 'last-word' && <LastWordLesson />}
        {id === 'breath' && <BreathLesson />}
        {id === 'stories' && <StoryLesson />}
        <section class="card focus-card stack"><span class="eyebrow">The trick</span><p class="trick">{l.trick}</p></section>
        <p class="small muted">Lesson ideas from voice coach Roger Love, in Podium’s words. Podium measures some of these roughly from your recording and shows them as guides in your report.</p>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------ toolkit

const TOOLS: { name: string; what: string; measured: string | null; demo?: Seg[] }[] = [
  { name: 'Pitch', what: 'How high or low you speak, and how many notes you use.', measured: 'Liveliness · notes used',
    demo: [{ text: 'Low,', wpm: 140, pitch: 0.6, after: 150 }, { text: 'middle,', wpm: 140, pitch: 1.0, after: 150 }, { text: 'high.', wpm: 140, pitch: 1.6 }] },
  { name: 'Pace', what: 'How fast you speak, and whether you change speed with the meaning.', measured: 'Pace · pace variety',
    demo: [{ text: 'Slow for the serious part,', wpm: 115, after: 200 }, { text: 'faster when it gets exciting!', wpm: 195 }] },
  { name: 'Melody', what: 'The tune of a sentence: rising, falling or flat. It tells listeners how you feel.', measured: 'Phrase endings',
    demo: [{ text: 'Rising sounds', wpm: 150, pitch: 0.9 }, { text: 'hopeful.', wpm: 150, pitch: 1.4, after: 300 }, { text: 'Falling sounds', wpm: 140, pitch: 1.1 }, { text: 'final.', wpm: 130, pitch: 0.65 }] },
  { name: 'Tone', what: 'Airy or edgy. Too much air sounds weak, too much edge sounds harsh; a blend sounds confident.', measured: null },
  { name: 'Volume', what: 'Loud enough to reach people, softer to draw them in, and never fading on the last word.', measured: 'Last words',
    demo: [{ text: 'Fill the room,', wpm: 150, volume: 1, after: 250 }, { text: 'then draw them in.', wpm: 135, volume: 0.35 }] },
]

export function ToolkitCard() {
  const [on, setOn] = useState(-1)
  return (
    <section class="card stack" style={{ '--gap': '14px' }}>
      <div class="stack" style={{ '--gap': '4px' }}>
        <span class="eyebrow">The basics</span>
        <h2>Your voice has five controls</h2>
        <p class="muted">Pitch, pace, melody, tone and volume. Speaking is close to singing: confident speakers mix all five, and monotone speakers use only a little of each. Listeners form a view within seconds, so start with energy. Tap one to hear it.</p>
      </div>
      <div class="tools">
        {TOOLS.map((t, i) => (
          <div class="tool">
            <b>{t.name}</b>
            <span class="small muted">{t.what}</span>
            <span class={cx('badge', !t.measured && 'off')}>{t.measured ? `Measured: ${t.measured}` : 'Listen back for it'}</span>
            {t.demo && <div style={{ marginTop: 'auto', paddingTop: 6 }}><Play label="Hear it" on={on === i} set={() => setOn(i)} segs={t.demo} /></div>}
          </div>
        ))}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------------------------------- melody

function Contour({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 300 70" style={{ width: '100%', height: 80 }} aria-hidden="true">
      <path d="M5 40 L295 40" stroke="var(--line-2)" stroke-dasharray="4 4" />
      <path d={d} stroke="var(--accent)" stroke-width="3" fill="none" style={{ transition: 'd .6s' }} />
      <path d="M150 8 L150 64" stroke="var(--line-2)" />
      <text x="154" y="66" font-size="10" fill="var(--muted)">comma</text>
    </svg>
  )
}

function MelodyLesson() {
  const [last, set] = useState(-1)
  const [mood, setMood] = useState(-1)
  const drop: Seg[] = [{ text: 'We hit our target this', wpm: 150, pitch: 1.05 }, { text: 'quarter,', wpm: 135, pitch: 0.7, volume: 0.85, after: 700 }, { text: 'and next quarter we can do even better.', wpm: 150, pitch: 1.0 }]
  const hold: Seg[] = [{ text: 'We hit our target this', wpm: 150, pitch: 1.0 }, { text: 'quarter,', wpm: 135, pitch: 1.25, after: 700 }, { text: 'and next quarter we can do even better.', wpm: 150, pitch: 1.05 }]
  return <>
    <section class="card stack">
      <h2>Dropping vs holding</h2>
      <p class="muted">Play both. In which one does it sound like the speaker has finished at the comma?</p>
      <div class="row">
        <Play label="Drops at the comma" on={last === 0} set={() => set(0)} segs={drop} />
        <Play label="Holds the comma" on={last === 1} set={() => set(1)} segs={hold} />
      </div>
      <Contour d={last === 1 ? 'M5 40 C50 38 100 34 150 22 S200 30 240 36 S280 46 295 50' : 'M5 36 C50 36 100 40 150 60 S200 38 240 40 S280 48 295 52'} />
      {last >= 0 && <p class="small">{last === 0
        ? 'The drop at “quarter” sounds like a full stop. In a meeting, that’s where someone starts talking over you.'
        : 'The note holds (or lifts) at “quarter”, so listeners wait for the rest. The drop comes at the real end.'}</p>}
    </section>
    <section class="card stack">
      <h2>Melody carries the mood</h2>
      <p class="muted">Same words, different tune. Which one sounds glad?</p>
      <div class="row">
        <Play label="Rising" on={mood === 0} set={() => setMood(0)} segs={[{ text: 'I’m so', wpm: 150, pitch: 0.95 }, { text: 'glad you’re', wpm: 150, pitch: 1.2 }, { text: 'here!', wpm: 140, pitch: 1.45 }]} />
        <Play label="Falling" on={mood === 1} set={() => setMood(1)} segs={[{ text: 'I’m so', wpm: 140, pitch: 1.2 }, { text: 'glad you’re', wpm: 135, pitch: 0.95 }, { text: 'here.', wpm: 125, pitch: 0.65 }]} />
      </div>
      {mood >= 0 && <p class="small">{mood === 0 ? 'Rising melodies sound hopeful and happy.' : 'Falling from high to low sounds tired or sad, even with happy words. Most people fall far more often than they mean to.'}</p>}
    </section>
    <section class="card stack">
      <h2>Your report shows this</h2>
      <p class="muted">Open the <b>Melody</b> layer on any session. Each phrase end gets an arrow: ↗ lifted, → held, ↘ dropped. Red arrows are drops at a comma, the ones to work on.</p>
      <div class="row"><Drill title="Drill · Hold the comma" script={'We hit our target this quarter, and next quarter we can do even better. The team worked hard, the customers noticed, and the numbers show it. Here is what comes next, and why it matters.'} /></div>
    </section>
  </>
}

// -------------------------------------------------------------------------------------------- range

const STAIR_WORDS = ['Now', 'I’m', 'walking', 'up', 'the', 'stairs']
function RangeLesson() {
  const [step, setStep] = useState(-1)
  const [dir, setDir] = useState<'up' | 'down' | 'same' | null>(null)
  const run = (d: 'up' | 'down' | 'same') => {
    setDir(d)
    const words = d === 'up' ? STAIR_WORDS : d === 'down' ? ['Now', 'I’m', 'walking', 'down', 'the', 'stairs'] : ['Now', 'I’m', 'on', 'the', 'same', 'stair']
    const pitch = (i: number) => d === 'same' ? 1 : d === 'up' ? 0.6 + i * 0.2 : 1.6 - i * 0.2
    speak(words.map((w, i) => ({ text: w, wpm: 120, pitch: pitch(i) })),
      i => setStep(d === 'same' ? 2 : d === 'up' ? i : words.length - 1 - i), () => setTimeout(() => setStep(-1), 500))
  }
  return <>
    <section class="card stack">
      <h2>The stair drill</h2>
      <p class="muted">Each word takes one step. Play it, then say it yourself. It will feel silly, and that’s the point.</p>
      <div class="stairs" aria-hidden="true">{STAIR_WORDS.map((_, i) => <span class={cx(step === i && 'on')} style={{ height: `${dir === 'same' ? 50 : 20 + i * 14}%` }} />)}</div>
      <div class="row">
        <button class={cx('btn', dir === 'up' && 'primary')} onClick={() => run('up')}>Walk up</button>
        <button class={cx('btn', dir === 'down' && 'primary')} onClick={() => run('down')}>Walk down</button>
        <button class={cx('btn', dir === 'same' && 'primary')} onClick={() => run('same')}>Same stair</button>
      </div>
    </section>
    <section class="card stack">
      <h2>Three days to more range</h2>
      <ol class="stack" style={{ margin: 0, paddingLeft: 20, '--gap': '8px' }}>
        <li><b>Listen.</b> Record yourself describing your breakfast. Play it back and notice how often you stay on the same note.</li>
        <li><b>Overdo it.</b> Say it again with a different note on every syllable. You’ll sound like a cartoon. Keep going until it’s easy.</li>
        <li><b>Dial it back.</b> Now lift just one or two words per sentence. Your report’s “Notes used” and “Liveliness” should climb.</li>
      </ol>
      <div class="row"><Drill title="Drill · Stair melody" script={'Now I’m walking up the stairs. Now I’m walking down the stairs. Now I’m on the same stair. This morning I had coffee and toast, and honestly, it was the best part of my day.'} /></div>
    </section>
  </>
}

// ------------------------------------------------------------------------------------------ silence

function SilenceLesson() {
  const [last, set] = useState(-1)
  const [gap, setGap] = useState(1000)
  const lines = ['We cut costs by a third.', 'We kept every customer.', 'And we did it in one quarter.']
  return <>
    <section class="card stack">
      <h2>Rushed vs with room</h2>
      <p class="muted">Play both. After which one do you remember all three points?</p>
      <div class="row">
        <Play label="Rushed" on={last === 0} set={() => set(0)} segs={[{ text: lines.join(' '), wpm: 190 }]} />
        <Play label="With room" on={last === 1} set={() => set(1)} segs={lines.map(t => ({ text: t, wpm: 150, after: 900 }))} />
      </div>
      {last >= 0 && <p class="small">{last === 0 ? 'The points arrive faster than listeners can take them in. They blur into one.' : 'Each silence gives the point time to sink in. You hear three separate results.'}</p>}
    </section>
    <section class="card stack">
      <h2>How long is too long?</h2>
      <p class="muted">Speakers fear silence much more than listeners notice it. Choose a pause and play it.</p>
      <label class="row" style={{ '--gap': '12px' }}>
        <input type="range" min={200} max={3000} step={100} value={gap} onInput={e => setGap(+(e.target as HTMLInputElement).value)} style={{ flex: 1 }} />
        <b style={{ minWidth: 48 }}>{(gap / 1000).toFixed(1)} s</b>
      </label>
      <div class="row"><Play label="Play with this pause" on={last === 2} set={() => set(2)} segs={[{ text: 'Here is the one thing I want you to remember.', wpm: 150, after: gap }, { text: 'Customers stay when we answer fast.', wpm: 145 }]} /></div>
      <p class="small">{gap < 600 ? 'Barely a breath. Fine between phrases, but too short after a key point.' : gap <= 1800 ? 'A confident pause. It builds a little suspense before the point.' : 'Long. Good for drama once in a talk; too often and listeners wonder if you’ve lost your place.'}</p>
    </section>
  </>
}

// ----------------------------------------------------------------------------------------- pace mix

const MOODS = { excited: { wpm: 185, pitch: 1.15, after: 250 }, calm: { wpm: 150, pitch: 1.0, after: 350 }, serious: { wpm: 120, pitch: 0.9, after: 700 }, technical: { wpm: 135, pitch: 1.0, after: 450 } }
type Mood = keyof typeof MOODS
const STORY: [string, Mood][] = [
  ['It was Friday evening, and the whole team was celebrating the launch.', 'excited'],
  ['Then my phone buzzed.', 'serious'],
  ['The payment service was down, for every customer, in every region.', 'serious'],
  ['We traced it to a single config change in the load balancer.', 'technical'],
  ['By midnight it was fixed, and we were back at the party.', 'excited'],
]
function PaceMixLesson() {
  const [marks, setMarks] = useState<(Mood | null)[]>(STORY.map(() => null))
  const [last, set] = useState(-1)
  const done = marks.every(Boolean)
  return <>
    <section class="card stack">
      <h2>Mark up the script</h2>
      <p class="muted">Label each line with its mood. There’s no single right answer, but notice the story doesn’t start sad, even though trouble is coming.</p>
      <div>{STORY.map(([line], i) => (
        <div class="mark-line">
          <span>{line}</span>
          <div class="seg-pick" role="group" aria-label={`Mood for line ${i + 1}`}>
            {(Object.keys(MOODS) as Mood[]).map(m => <button aria-pressed={marks[i] === m} onClick={() => setMarks(marks.map((x, j) => j === i ? m : x))}>{m}</button>)}
          </div>
        </div>
      ))}</div>
      <div class="row">
        <Play label="One speed for everything" on={last === 0} set={() => set(0)} segs={STORY.map(([t]) => ({ text: t, wpm: 165, after: 150 }))} />
        <Play label={done ? 'Your marked-up version' : 'Mark all lines first'} on={last === 1} set={() => set(done ? 1 : -1)}
          segs={done ? STORY.map(([t], i) => ({ text: t, ...MOODS[marks[i]!] })) : []} />
      </div>
      {last === 1 && <p class="small">Faster where it’s exciting, slower where it matters. The same words now tell a story.</p>}
    </section>
    <section class="card stack">
      <h2>Then say it yourself</h2>
      <p class="muted">Keep your labels in mind as you read. Your report’s “Pace variety” shows whether your speed actually moved.</p>
      <div class="row"><Drill title="Drill · Pace follows meaning" script={STORY.map(([t]) => t).join(' ')} /></div>
    </section>
  </>
}

// ---------------------------------------------------------------------------------------- last word

function LastWordLesson() {
  const [last, set] = useState(-1)
  const lead: Seg = { text: 'The one thing I need from you this week is', wpm: 155, pitch: 1.0, after: 150 }
  return <>
    <section class="card stack">
      <h2>Faded vs landed</h2>
      <p class="muted">The point of this sentence is its last word. Play both.</p>
      <div class="row">
        <Play label="Fades out" on={last === 0} set={() => set(0)} segs={[lead, { text: 'a decision.', wpm: 175, pitch: 0.6, volume: 0.3 }]} />
        <Play label="Lands it" on={last === 1} set={() => set(1)} segs={[lead, { text: 'a decision.', wpm: 130, pitch: 1.05, volume: 1, after: 800 }]} />
      </div>
      {last >= 0 && <p class="small">{last === 0 ? 'The key word gets swallowed, so the sentence ends on a shrug.' : 'Full voice to the end, then silence. That silence makes listeners wait for what comes next.'}</p>}
    </section>
    <section class="card stack">
      <h2>Why voices creak at the end</h2>
      <p class="muted">That crackly, creaky sound at the end of sentences (“vocal fry”) usually means you ran out of air and kept talking. The cords rattle with no air behind them. The fix isn’t in your throat; it’s in your breath. See <a href="/learn/breath">Breathe low, stay calm</a>.</p>
      <div class="row"><Drill title="Drill · Land the last word" script={'The one thing I need from you this week is a decision. We have two options on the table. Both are good. Only one fits our budget. Let’s choose it today.'} /></div>
    </section>
  </>
}

// ------------------------------------------------------------------------------------------- breath

const PHASES: [string, number, number][] = [['Breathe in, belly forward', 4, 1.35], ['Hold', 8, 1.35], ['Breathe out slowly', 4, 0.8]]
function BreathLesson() {
  const [running, setRunning] = useState(false)
  const [phase, setPhase] = useState(0)
  const [left, setLeft] = useState(PHASES[0][1])
  const [rounds, setRounds] = useState(0)
  const t = useRef<number>()
  useEffect(() => {
    if (!running) return
    t.current = window.setTimeout(() => {
      if (left > 1) { setLeft(left - 1); return }
      const n = (phase + 1) % PHASES.length
      if (n === 0) setRounds(r => r + 1)
      setPhase(n); setLeft(PHASES[n][1])
    }, 1000)
    return () => clearTimeout(t.current)
  }, [running, phase, left])
  const scale = running ? PHASES[phase][2] : 1
  const dur = running ? PHASES[phase][1] : 0.4
  return <>
    <section class="card stack">
      <h2>Calm-down breathing: 4 · 8 · 4</h2>
      <p class="muted">Before you speak, breathe in for 4, hold for 8 and breathe out for 4. Three or four rounds slow your heart and steady your voice.</p>
      <div class="balloon-wrap"><div class="balloon" style={{ transform: `scale(${scale})`, transitionDuration: `${dur}s` }} /></div>
      <div class="breath-phase" aria-live="polite">{running ? `${PHASES[phase][0]} · ${left}` : rounds ? `${rounds} round${rounds === 1 ? '' : 's'} done` : 'Ready when you are'}</div>
      <div class="row" style={{ justifyContent: 'center' }}>
        <button class="btn primary" onClick={() => { if (running) setRunning(false); else { setPhase(0); setLeft(PHASES[0][1]); setRunning(true) } }}>
          {running ? <><IPause />Stop</> : <><IPlay />Start</>}
        </button>
      </div>
    </section>
    <section class="card stack">
      <h2>Breathe low, speak on the way out</h2>
      <ol class="stack" style={{ margin: 0, paddingLeft: 20, '--gap': '8px' }}>
        <li>Sit or stand tall: chest up, shoulders back and down. Put a hand on your stomach.</li>
        <li>Breathe in through your nose and let your <b>stomach come forward</b>, as if filling a balloon. Your shoulders shouldn’t rise.</li>
        <li>Speak while your stomach <b>slowly comes back in</b>. If it’s not moving, you’re holding your breath, and that’s when the voice gets thin or creaky.</li>
      </ol>
    </section>
    <section class="card stack">
      <h2>About nerves</h2>
      <p class="muted">Nerves tend to peak <i>before</i> you start and ease once you’re talking, so the wait is usually the worst part. Your racing pulse is the same feeling as excitement, so call it that. If you get cold and jittery, hold a warm (non-caffeinated) drink beforehand. Then do a few rounds of the breathing above.</p>
      <div class="row"><Drill title="Drill · Speak on the out-breath" script={'Breathe in. Today I want to share three things. Breathe in. First, where we are. Breathe in. Second, what is in our way. Breathe in. And third, what I need from you.'} label="Record a breath drill" /></div>
    </section>
  </>
}

// ------------------------------------------------------------------------------------------ stories

const CAST = {
  narrator: { wpm: 155, pitch: 1.0 },
  kid: { wpm: 180, pitch: 1.55 },
  mum: { wpm: 145, pitch: 0.95 },
  grandpa: { wpm: 115, pitch: 0.7 },
}
const TALE: [keyof typeof CAST, string][] = [
  ['narrator', 'I was eight, and the kitchen smelled of fresh mango cake.'],
  ['kid', 'Can I have a piece? Just one?'],
  ['mum', 'Not before dinner. Out of the kitchen.'],
  ['narrator', 'Then my grandfather shuffled in.'],
  ['grandpa', 'Let the boy have a small slice. I will take the blame.'],
]
function StoryLesson() {
  const [last, set] = useState(-1)
  return <>
    <section class="card stack">
      <h2>One voice vs a cast</h2>
      <p class="muted">Same story. Which one makes you care about the people in it?</p>
      <div class="row">
        <Play label="One voice" on={last === 0} set={() => set(0)} segs={TALE.map(([, t]) => ({ text: t, wpm: 160, after: 250 }))} />
        <Play label="A voice for each" on={last === 1} set={() => set(1)} segs={TALE.map(([who, t]) => ({ text: t, ...CAST[who], after: 350 }))} />
      </div>
      {last === 1 && <p class="small">The child is quick and high, mum is firm, grandpa is slow and low. Nobody had to say “she said sternly”: the voice did it.</p>}
    </section>
    <section class="card stack">
      <h2>Tell your own</h2>
      <p class="muted">Pick a short story from your work: a launch, a customer, a near miss. Give every person in it one small vocal change. Also, don’t give away the ending in your first line: if the story turns dramatic, start it calm.</p>
      <div class="row"><a class="btn primary" href="/practice/topic">Tell a story <IArrow /></a></div>
    </section>
  </>
}

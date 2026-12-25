import type { ComponentChildren } from 'preact'
import { api } from '../lib/api'
import { configCell, geminiKeyCell, sessionsCell, setGeminiKey, toast } from '../lib/store'
import { useEffect, useState } from 'preact/hooks'
import { setSettings, useSettings, type AiMode, type Theme, type Tone, type Visual } from '../lib/settings'
import { VoiceVisual } from '../components/VoiceVisual'

function Row({ title, hint, children }: { title: string; hint?: string; children: ComponentChildren }) {
  return (
    <div class="row between" style={{ padding: '14px 0', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
      <div style={{ maxWidth: 460 }}><div style={{ fontWeight: 600 }}>{title}</div>{hint && <div class="small muted">{hint}</div>}</div>
      <div>{children}</div>
    </div>
  )
}
function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <label class="switch"><input type="checkbox" checked={on} onChange={e => set((e.target as HTMLInputElement).checked)} aria-label={label} /><span /></label>
}
function Seg<T extends string>({ value, options, set, label }: { value: T; options: [T, string][]; set: (v: T) => void; label: string }) {
  return <div class="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button aria-pressed={value === v} onClick={() => set(v)}>{l}</button>)}</div>
}

export function SettingsView() {
  const s = useSettings()
  const cfg = configCell.use()!
  const sessions = sessionsCell.use() ?? []

  async function deleteAll() {
    if (!confirm(`Delete all ${sessions.length} sessions and recordings? This can’t be undone.`)) return
    try {
      await api.removeAll()
      sessionsCell.set([])
      toast('All sessions deleted.')
    } catch (e: any) { toast(e.message) }
  }

  return (
    <div class="page" style={{ maxWidth: 820 }}>
      <div class="head"><div class="stack" style={{ '--gap': '6px' }}><span class="eyebrow">Settings</span><h1>Make it yours</h1></div></div>

      <section class="card">
        <h2>Look and feel</h2>
        <Row title="Theme"><Seg<Theme> label="Theme" value={s.theme} set={v => setSettings({ theme: v })} options={[['system', 'System'], ['dark', 'Dark'], ['light', 'Light']]} /></Row>
        <Row title="Voice visual" hint="What moves with your voice while you speak.">
          <div class="row" style={{ '--gap': '12px' }}>
            <VoiceVisual mode={s.visual === 'off' ? 'orb' : s.visual} size={52} />
            <Seg<Visual> label="Voice visual" value={s.visual} set={v => setSettings({ visual: v })} options={[['blob', 'Liquid blob'], ['wave', 'Ribbon'], ['orb', 'Orb'], ['off', 'Off']]} />
          </div>
        </Row>
        <Row title="Show scores as numbers" hint="Off shows words like “Strong” instead of 0–100."><Toggle label="Show numeric scores" on={s.showNumbers} set={v => setSettings({ showNumbers: v })} /></Row>
      </section>
      <div class="sp-16" />
      <section class="card">
        <h2>While you speak</h2>
        <Row title="Live pace, fillers and pauses"><Toggle label="Live stats" on={s.liveStats} set={v => setSettings({ liveStats: v })} /></Row>
        <Row title="Live captions" hint="Uses your browser's speech recognition. In Chrome and Edge this runs on the browser maker's servers."><Toggle label="Live captions" on={s.liveTranscript} set={v => setSettings({ liveTranscript: v })} /></Row>
        <Row title="Teleprompter pause marks" hint="| at commas, ‖ at full stops."><Toggle label="Pause marks" on={s.pauseMarks} set={v => setSettings({ pauseMarks: v })} /></Row>
        <Row title="Teleprompter margins"><Seg label="Margins" value={s.promptMargin} set={v => setSettings({ promptMargin: v })} options={[['narrow', 'Narrow'], ['standard', 'Standard']]} /></Row>
        <Row title="Comfortable pace" hint={`Pace inside ${s.targetLow}–${s.targetHigh} wpm reads as comfortable. Research favours 110–160.`}>
          <div class="stack" style={{ '--gap': '8px', alignItems: 'flex-end' }}>
            <div class="row" style={{ '--gap': '6px' }}>
              {([['Deliberate', 100, 140], ['Conversational', 110, 160], ['Energetic', 130, 180]] as const).map(([lbl, lo, hi]) => (
                <button class="chip" aria-pressed={s.targetLow === lo && s.targetHigh === hi} onClick={() => setSettings({ targetLow: lo, targetHigh: hi })}>{lbl}</button>
              ))}
            </div>
            <div class="row" style={{ '--gap': '8px' }}>
              <input class="input num" style={{ width: 84 }} type="number" min={70} max={200} value={s.targetLow} aria-label="Lowest comfortable wpm"
                onChange={e => { const v = +(e.target as HTMLInputElement).value; if (v >= 60 && v < s.targetHigh) setSettings({ targetLow: v }) }} />
              <span class="muted">to</span>
              <input class="input num" style={{ width: 84 }} type="number" min={100} max={240} value={s.targetHigh} aria-label="Highest comfortable wpm"
                onChange={e => { const v = +(e.target as HTMLInputElement).value; if (v > s.targetLow && v <= 260) setSettings({ targetHigh: v }) }} />
            </div>
          </div>
        </Row>
      </section>
      <div class="sp-16" />
      {cfg.ai_enabled !== false && <><section class="card" id="ai">
        <h2>AI coach · Gemini</h2>
        <GeminiKey serverReady={cfg.ai_available} managed={cfg.ai_source === 'vertex'} />
        <Row title="When to coach" hint="Sends your transcript and the measured numbers to Gemini. Your audio is used for transcription only.">
          <Seg<AiMode> label="AI coach mode" value={s.aiMode} set={v => setSettings({ aiMode: v })} options={[['auto', 'Every session'], ['on_demand', 'When I ask'], ['off', 'Off']]} />
        </Row>
        <Row title="Coach tone"><Seg<Tone> label="Coach tone" value={s.aiTone} set={v => setSettings({ aiTone: v })} options={[['encouraging', 'Warm'], ['executive', 'Executive'], ['sharp_critic', 'Sharp critic']]} /></Row>
        <Row title="Remember my recent focus" hint="Lets the coach note progress on what you worked on last time."><Toggle label="Include recent focus" on={s.aiRecentFocus} set={v => setSettings({ aiRecentFocus: v })} /></Row>
      </section></>}
      <div class="sp-16" />
      <section class="card">
        <h2>Your data</h2>
        {cfg.user_email && <Row title="Signed in" hint="Your sessions are private to this Google account and follow you across devices.">
          <div class="row" style={{ '--gap': '10px' }}><span class="small">{cfg.user_email}</span><a class="btn sm" href="/_gcp_iap/clear_login_cookie">Sign out</a></div>
        </Row>}
        <Row title="Keep recordings" hint="Lets you replay a session. Off keeps only the transcript and numbers."><Toggle label="Keep recordings" on={s.saveAudio} set={v => setSettings({ saveAudio: v })} /></Row>
        <Row title="Delete everything" hint={`${sessions.length} sessions stored${cfg.user_email ? ' for your account' : ' for this browser'}.`}><button class="btn danger" onClick={deleteAll} disabled={!sessions.length}>Delete all sessions</button></Row>
        <p class="tiny muted" style={{ marginTop: 12 }}>
          {cfg.user_email
            ? 'Sessions and recordings are stored privately for your signed-in Google account and follow you across devices.'
            : 'Sessions are linked to this browser with an anonymous id, not an account. Clearing site data loses access to them.'}
        </p>
      </section>
    </div>
  )
}

/** Connect Gemini with the user's own API key (stored only in this browser). */
function GeminiKey({ serverReady, managed }: { serverReady: boolean; managed: boolean }) {
  const saved = geminiKeyCell.use()
  const [draft, setDraft] = useState('')
  const [show, setShow] = useState(false)
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'err'; msg?: string }>({ kind: 'idle' })
  useEffect(() => { if (location.hash === '#ai') document.getElementById('ai')?.scrollIntoView({ behavior: 'smooth' }) }, [])

  async function test(key?: string) {
    setState({ kind: 'busy' })
    try {
      const r = await api.checkAi(key)
      setState({ kind: 'ok', msg: `Connected · ${r.model}${r.source === 'server' ? ' (server)' : ''}` })
      return true
    } catch (e: any) { setState({ kind: 'err', msg: e.message }); return false }
  }
  async function save() {
    const k = draft.trim()
    if (!k) return
    if (await test(k)) { setGeminiKey(k); setDraft(''); toast('Gemini connected') }
  }
  const status = state.kind === 'busy' ? <span class="small muted">Checking…</span>
    : state.kind === 'ok' ? <span class="small" style={{ color: 'var(--band-good)' }}>✓ {state.msg}</span>
    : state.kind === 'err' ? <span class="small" style={{ color: 'var(--band-try)' }}>{state.msg}</span> : null

  return (
    <div class="stack" style={{ '--gap': '10px', padding: '12px 0', borderBottom: '1px solid var(--line)' }}>
      {saved ? (
        <div class="row between" style={{ flexWrap: 'wrap' }}>
          <div><div style={{ fontWeight: 600 }}>Your Gemini key</div><div class="small muted">•••• {saved.slice(-4)} · saved in this browser only</div></div>
          <div class="row" style={{ '--gap': '8px' }}>
            <button class="btn sm" onClick={() => test()}>Test</button>
            <button class="btn sm danger" onClick={() => { setGeminiKey(''); setState({ kind: 'idle' }) }}>Remove</button>
          </div>
        </div>
      ) : serverReady ? (
        <div class="row between" style={{ flexWrap: 'wrap' }}>
          <div><div style={{ fontWeight: 600 }}>{managed ? 'Included for testers' : 'Connected through this server'}</div><div class="small muted">{managed ? 'Gemini via Google Cloud. No key needed.' : 'You can also use your own key instead.'}</div></div>
          <button class="btn sm" onClick={() => test()}>Test</button>
        </div>
      ) : (
        <p class="muted">Podium works without AI. Connect Gemini for two extras: <b>coaching on what you said</b> (what landed, what to watch, a rewrite of one line), and <b>verbatim transcription</b> that keeps every “um”, so your filler counts are accurate.</p>
      )}
      {!saved && !managed && (
        <div class="stack" style={{ '--gap': '8px' }}>
          <label class="small" for="gk" style={{ fontWeight: 600 }}>{serverReady ? 'Use my own key' : 'Gemini API key'}</label>
          <div class="row" style={{ '--gap': '8px', flexWrap: 'wrap' }}>
            <input id="gk" class="input" style={{ flex: 1, minWidth: 240 }} type={show ? 'text' : 'password'} autocomplete="off" spellcheck={false}
              placeholder="Paste your key from Google AI Studio" value={draft} onInput={e => setDraft((e.target as HTMLInputElement).value)}
              onKeyDown={e => { if (e.key === 'Enter') save() }} />
            <button class="btn sm ghost" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
            <button class="btn sm primary" onClick={save} disabled={!draft.trim() || state.kind === 'busy'}>Test & save</button>
          </div>
          <p class="tiny muted">Get a key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">aistudio.google.com/apikey</a>. It’s kept in this browser only and sent with each AI request; Podium’s server never stores it. On Google’s free tier, Google may use prompts to improve its products.</p>
        </div>
      )}
      {status}
    </div>
  )
}

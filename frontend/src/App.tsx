import { useEffect } from 'preact/hooks'
import { api } from './lib/api'
import { usePath } from './lib/router'
import { configCell, sessionsCell, toastCell } from './lib/store'
import { useSettings } from './lib/settings'
import { IBook, IHistory, IHome, IMic, ISettings } from './components/Icons'
import { Home } from './views/Home'
import { Setup } from './views/Setup'
import { Record } from './views/Record'
import { ReportView } from './views/Report'
import { History } from './views/History'
import { Lessons } from './views/Lessons'
import { SettingsView } from './views/Settings'

export function refreshSessions() {
  return api.sessions().then(s => sessionsCell.set(s)).catch(() => sessionsCell.set(sessionsCell.get() ?? []))
}

export function App() {
  const path = usePath()
  const cfg = configCell.use()
  const toast = toastCell.use()
  const s = useSettings()

  useEffect(() => {
    try {
      const cached = localStorage.getItem('podium.config.v2')
      if (cached && !configCell.get()) configCell.set(JSON.parse(cached))
    } catch {}
    api.config().then(c => {
      configCell.set(c)
      try { localStorage.setItem('podium.config.v2', JSON.stringify(c)) } catch {}
    }).catch(() => {})
    refreshSessions()
  }, [])

  // Pack accent colours the whole UI.
  useEffect(() => {
    const p = cfg?.packs[s.lastPack]
    const dark = document.documentElement.dataset.theme === 'dark'
    if (p) document.documentElement.style.setProperty('--accent', dark ? p.accent.dark : p.accent.light)
  }, [cfg, s.lastPack, s.theme])

  const seg = path.split('/').filter(Boolean)
  let view
  if (!cfg) view = <div class="page"><div class="sp-40" /><div class="shimmer" style={{ height: 220 }} /></div>
  else if (seg[0] === 'practice') view = <Setup mode={(seg[1] as any) ?? 'topic'} />
  else if (seg[0] === 'record') view = <Record />
  else if (seg[0] === 'session' && seg[1]) view = <ReportView id={seg[1]} />
  else if (seg[0] === 'history') view = <History />
  else if (seg[0] === 'learn') view = <Lessons metric={seg[1]} />
  else if (seg[0] === 'settings') view = <SettingsView />
  else view = <Home />

  const nav = [
    { href: '/', label: 'Home', icon: <IHome />, on: !seg[0] },
    { href: '/history', label: 'Progress', icon: <IHistory />, on: seg[0] === 'history' || seg[0] === 'session' },
    { href: '/learn', label: 'Learn', icon: <IBook />, on: seg[0] === 'learn' },
    { href: '/settings', label: 'Settings', icon: <ISettings />, on: seg[0] === 'settings' },
  ]
  return (
    <>
      <a class="skip" href="#main">Skip to content</a>
      <div class="shell">
        <nav class="nav" aria-label="Main">
          <a class="brand" href="/"><img src="/icon.png" alt="" width="24" height="24" style={{ borderRadius: 6, background: '#fff', padding: 1, objectFit: 'contain' }} />Podium</a>
          {nav.map(n => <a class="item" href={n.href} aria-current={n.on ? 'page' : undefined}>{n.icon}<span>{n.label}</span></a>)}
          <div class="spacer" />
          <a class="btn primary cta" href="/practice/topic"><IMic />Practise</a>
        </nav>
        <main id="main" tabIndex={-1}>{view}</main>
      </div>
      {toast && <div class="toast" role="status">{toast}</div>}
    </>
  )
}

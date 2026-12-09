/** Small shared state: the app config, the setup being recorded, and toasts. */
import { useEffect, useState } from 'preact/hooks'
import type { AppConfig, SessionSetup, Summary } from './types'

type Sub = () => void
export function cell<T>(initial: T) {
  let v = initial
  const subs = new Set<Sub>()
  return {
    get: () => v,
    set: (n: T) => { v = n; subs.forEach(f => f()) },
    use(): T {
      const [, force] = useState(0)
      const seen = v
      useEffect(() => {
        const f = () => force(x => x + 1)
        subs.add(f)
        if (v !== seen) f() // changed between render and subscribe
        return () => { subs.delete(f) }
      }, [])
      return v
    },
  }
}

export const configCell = cell<AppConfig | null>(null)
export const sessionsCell = cell<Summary[] | null>(null)
export const toastCell = cell<string | null>(null)

/** The user's own Gemini key. Kept only in this browser; sent with each AI request, never stored on the server. */
const GKEY = 'podium.geminiKey'
export const geminiKeyCell = cell<string>(localStorage.getItem(GKEY) || '')
export function setGeminiKey(k: string) {
  const v = k.trim()
  if (v) localStorage.setItem(GKEY, v); else localStorage.removeItem(GKEY)
  geminiKeyCell.set(v)
}
/** AI is usable when the server has credentials or the user added a key. */
export function useAiReady(): boolean {
  const cfg = configCell.use()
  const key = geminiKeyCell.use()
  if (cfg && cfg.ai_enabled === false) return false
  return !!key || !!cfg?.ai_available
}
/** False when the server has AI switched off (PODIUM_AI=off). */
export function aiEnabled(): boolean { return configCell.get()?.ai_enabled !== false }

const SETUP_KEY = 'podium.setup'
export const setupCell = cell<SessionSetup | null>((() => { try { return JSON.parse(sessionStorage.getItem(SETUP_KEY) || 'null') } catch { return null } })())
export function setSetup(s: SessionSetup) { sessionStorage.setItem(SETUP_KEY, JSON.stringify(s)); setupCell.set(s) }

let toastTimer = 0
export function toast(msg: string) {
  toastCell.set(msg)
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toastCell.set(null), 4200)
}

const RECENT = 'podium.recentScripts'
export function recentScripts(): { title: string; script: string }[] {
  try { return JSON.parse(localStorage.getItem(RECENT) || '[]') } catch { return [] }
}
export function rememberScript(title: string, script: string) {
  const list = recentScripts().filter(s => s.script !== script)
  list.unshift({ title: title || script.slice(0, 40), script })
  localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 6)))
}

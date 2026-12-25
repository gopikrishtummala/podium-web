import { useEffect, useState } from 'preact/hooks'

export type Theme = 'system' | 'dark' | 'light'
export type Visual = 'blob' | 'wave' | 'orb' | 'off'
export type AiMode = 'off' | 'on_demand' | 'auto'
export type Tone = 'encouraging' | 'executive' | 'sharp_critic'

export interface Settings {
  theme: Theme
  targetLow: number
  targetHigh: number
  lastPack: string
  lastInterviewTrack: string
  lastAudience: string
  visual: Visual
  saveAudio: boolean
  liveStats: boolean
  liveTranscript: boolean
  showNumbers: boolean
  promptSize: number
  promptMargin: 'narrow' | 'standard'
  pauseMarks: boolean
  aiMode: AiMode
  aiTone: Tone
  aiRecentFocus: boolean
  onboarded: boolean
}

export const DEFAULTS: Settings = {
  theme: 'dark', targetLow: 110, targetHigh: 160, lastPack: 'executive', lastInterviewTrack: 'behavioral', lastAudience: 'Board / VP', visual: 'blob', saveAudio: true,
  liveStats: true, liveTranscript: true, showNumbers: false, promptSize: 34, promptMargin: 'narrow', pauseMarks: true,
  aiMode: 'auto', aiTone: 'executive', aiRecentFocus: true, onboarded: false,
}

const KEY = 'podium.settings'
let current: Settings = { ...DEFAULTS, ...safeParse(localStorage.getItem(KEY)) }
const subs = new Set<(s: Settings) => void>()

function safeParse(s: string | null) { try { return s ? JSON.parse(s) : {} } catch { return {} } }

export function getSettings(): Settings { return current }

export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  localStorage.setItem(KEY, JSON.stringify(current))
  applyTheme()
  subs.forEach(f => f(current))
}

export function useSettings(): Settings {
  const [s, set] = useState(current)
  useEffect(() => { subs.add(set); if (s !== current) set(current); return () => { subs.delete(set) } }, [])
  return s
}

const media = matchMedia('(prefers-color-scheme: dark)')
export function isDark(): boolean { return current.theme === 'dark' || (current.theme === 'system' && media.matches) }
export function applyTheme() {
  const dark = isDark()
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0c0b14' : '#f7f6fb')
}
media.addEventListener('change', () => { applyTheme(); subs.forEach(f => f(current)) })

export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

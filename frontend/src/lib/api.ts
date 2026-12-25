import type { AiCoaching, AiScript, AppConfig, Report, Summary } from './types'
import { aiEnabled, geminiKeyCell } from './store'

const KEY = 'podium.uid'

/** Anonymous per-browser id (scopes your sessions on the server; not a login). */
export function uid(): string {
  let id = localStorage.getItem(KEY)
  if (!id) {
    const b = new Uint8Array(16)
    crypto.getRandomValues(b)
    id = 'u_' + Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(KEY, id)
  }
  return id
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('X-Podium-User', uid())
  const gk = geminiKeyCell.get()
  if (gk && aiEnabled()) headers.set('X-Gemini-Key', gk)
  let r: Response
  try {
    r = await fetch(path, { ...init, headers })
  } catch {
    throw new ApiError(0, "Can't reach Podium. Check your connection and try again.")
  }
  if (!r.ok) {
    let msg = `Something went wrong (${r.status}).`
    try { const j = await r.json(); if (j?.detail) msg = typeof j.detail === 'string' ? j.detail : msg } catch { /* not json */ }
    throw new ApiError(r.status, msg)
  }
  return r.json() as Promise<T>
}

export const api = {
  config: () => req<AppConfig>('/api/config'),
  sessions: () => req<Summary[]>('/api/sessions'),
  session: (id: string, low: number, high: number) => req<Report>(`/api/sessions/${id}?low=${low}&high=${high}`),
  rename: (id: string, title: string) => req<{ ok: boolean; title: string }>(`/api/sessions/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) }),
  remove: (id: string) => req<{ ok: boolean }>(`/api/sessions/${id}`, { method: 'DELETE' }),
  removeAll: () => req<{ ok: boolean; deleted: number }>('/api/sessions', { method: 'DELETE' }),
  audioUrl: (id: string) => `/api/sessions/${id}/audio?u=${encodeURIComponent(uid())}`,
  coach: (id: string, body: { tone: string; recent_focus: string[]; low: number; high: number }) =>
    req<AiCoaching>(`/api/sessions/${id}/coach`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  rewriteScript: (id: string, body: { tone: string; low: number; high: number }) =>
    req<AiScript>(`/api/sessions/${id}/script`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  checkAi: (key?: string) => req<{ ok: boolean; model: string; source: 'user' | 'server' }>('/api/ai/check', { method: 'POST', headers: key ? { 'X-Gemini-Key': key } : {} }),
  create: (form: FormData) => req<Report>('/api/sessions', { method: 'POST', body: form }),
}

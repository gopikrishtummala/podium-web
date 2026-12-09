export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
export const dateLabel = (ms: number) => {
  const d = new Date(ms), now = new Date()
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000)
  const t = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (days === 0) return `Today, ${t}`
  if (days === 1) return `Yesterday, ${t}`
  if (days < 7) return `${d.toLocaleDateString(undefined, { weekday: 'long' })}, ${t}`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}
export const scoreWord = (n: number) => n >= 85 ? 'Excellent' : n >= 72 ? 'Strong' : n >= 58 ? 'Solid' : n >= 40 ? 'Building' : 'Warming up'
export const bandColor = (b: string) => `var(--band-${b})`
export const paceColor = (b: string | null | undefined) => b ? `var(--pace-${b})` : 'var(--muted)'
export function cx(...xs: (string | false | null | undefined)[]) { return xs.filter(Boolean).join(' ') }
export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` }

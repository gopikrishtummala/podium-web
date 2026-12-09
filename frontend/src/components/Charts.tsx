import { useEffect, useRef } from 'preact/hooks'
import { scoreWord } from '../lib/format'

/** Progress ring. Shows the number, or a word when numbers are hidden (Android default). */
export function Ring({ value, size = 150, stroke = 12, color = 'var(--accent)', label, showNumber = true, sub }: {
  value: number; size?: number; stroke?: number; color?: string; label?: string; showNumber?: boolean; sub?: string
}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const off = c * (1 - Math.max(0, Math.min(100, value)) / 100)
  return (
    <div class="ring-wrap" style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Score'}: ${value} out of 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" stroke-width={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} stroke-width={stroke} fill="none" stroke-linecap="round"
          stroke-dasharray={c} stroke-dashoffset={off} style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div class="center">
        <div>
          {showNumber ? <b class="num">{value}</b> : <b style={{ fontSize: size > 120 ? 24 : 15 }}>{scoreWord(value)}</b>}
          {sub && <div class="tiny muted" style={{ marginTop: 4 }}>{sub}</div>}
        </div>
      </div>
    </div>
  )
}

export function MiniRing({ value, size = 40, color = 'var(--accent)' }: { value: number; size?: number; color?: string }) {
  const stroke = 5, r = (size - stroke) / 2, c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', flex: 'none' }} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" stroke-width={stroke} fill="none" />
      <circle cx={size / 2} cy={size / 2} r={r} stroke={color} stroke-width={stroke} fill="none" stroke-linecap="round"
        stroke-dasharray={c} stroke-dashoffset={c * (1 - value / 100)} />
    </svg>
  )
}

/** Tiny line chart; newest point on the right. */
export function Sparkline({ values, color = 'var(--accent)', band, height = 56, label }: {
  values: (number | null)[]; color?: string; band?: [number, number]; height?: number; label: string
}) {
  const pts = values.map((v, i) => [i, v] as const).filter(([, v]) => v != null) as [number, number][]
  if (pts.length < 2) return <div class="tiny muted" style={{ height, display: 'grid', placeItems: 'center' }}>Not enough sessions yet</div>
  const vs = pts.map(p => p[1]).concat(band ?? [])
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1
  const W = 300, H = height, pad = 6
  const x = (i: number) => pad + (i / (values.length - 1 || 1)) * (W - pad * 2)
  const y = (v: number) => H - pad - ((v - lo) / span) * (H - pad * 2)
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg class="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ height }}>
      {band && <rect x={0} y={y(band[1])} width={W} height={Math.max(0, y(band[0]) - y(band[1]))} fill="var(--accent-soft)" />}
      <path d={d} fill="none" stroke={color} stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
      <circle cx={x(last[0])} cy={y(last[1])} r="3.5" fill={color} />
    </svg>
  )
}

/** Canvas helper that redraws on resize. */
export function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const paint = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
      const ctx = cv.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      draw(ctx, w, h)
    }
    paint()
    const ro = new ResizeObserver(paint)
    ro.observe(cv)
    return () => ro.disconnect()
  }, deps)
  return ref
}

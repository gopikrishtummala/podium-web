import { useEffect, useRef } from 'preact/hooks'
import type { AudioFrame } from '../lib/audio'
import { isDark, reduceMotion, type Visual } from '../lib/settings'

/**
 * Live voice visuals, ported from the Android app's VoiceBlob/VoiceWave (core/ui/viz):
 * - blob: three translucent layers, radius(θ) = base·(1 + Σ a_k sin(kθ + φ_k(t))), harmonics 2–7,
 *   conic gradient whose hue follows pitch (±1 octave around 180 Hz), halo and glass highlight.
 * - wave: tapered gradient ribbons whose amplitude follows loudness and band energy.
 * - orb: a calm pulsing disc for people who prefer less motion.
 * Idle (no source), the blob breathes gently.
 */
const DARK = ['#5EEAD4', '#7C6CF6', '#C6BBFF', '#FFC27A', '#5EEAD4']
const LIGHT = ['#0E8A7A', '#5B48D6', '#3B82F6', '#B4610B', '#0E8A7A']
const RIB_DARK = ['#5EEAD4', '#7C6CF6', '#C6BBFF', '#FFC27A']
const RIB_LIGHT = ['#0E8A7A', '#5B48D6', '#2563EB', '#B4610B']

class Motion {
  level = 0
  energy = [0, 0, 0, 0, 0, 0]
  tone = 0.35
  time = 0
  update(f: AudioFrame | null, rm: boolean, dt: number) {
    const k = rm ? 1 : 0.18
    this.level += ((f?.level ?? 0) - this.level) * k
    for (let g = 0; g < 6; g++) this.energy[g] += ((f?.bands[g] ?? 0) - this.energy[g]) * (rm ? 1 : 0.22)
    const p = f?.pitchHz ?? 0
    if (p > 0) {
      const st = Math.max(-12, Math.min(12, 12 * Math.log2(p / 180)))
      this.tone += ((st + 12) / 24 - this.tone) * 0.06
    }
    this.time += dt * (0.6 + 2.2 * this.level)
  }
}

function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  let h = 0, s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h *= 60
  }
  return [h, s * 100, l * 100]
}
const shift = (hex: string, tone: number, a = 1) => {
  const [h, s, l] = hexToHsl(hex)
  return `hsla(${(h + (tone - 0.5) * 80 + 360) % 360},${s}%,${l}%,${a})`
}

export function VoiceVisual({ source, mode = 'blob', size = 280, className, label }: {
  source?: () => AudioFrame | null
  mode?: Visual
  size?: number
  className?: string
  label?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const src = useRef(source)
  src.current = source

  useEffect(() => {
    const cv = ref.current
    if (!cv || mode === 'off') return
    const ctx = cv.getContext('2d')!
    const m = new Motion()
    let raf = 0, last = 0
    const rm = reduceMotion()
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016
      last = now
      const dpr = Math.min(devicePixelRatio || 1, 2)
      const w = cv.clientWidth, h = cv.clientHeight
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      m.update(src.current?.() ?? null, rm, dt)
      const dark = isDark()
      if (mode === 'wave') drawWave(ctx, w, h, m, dark)
      else if (mode === 'orb') drawOrb(ctx, w, h, m, dark, rm)
      else drawBlob(ctx, w, h, m, dark, rm)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [mode])

  if (mode === 'off') return null
  const style = mode === 'wave' ? { width: '100%', height: size * 0.5 } : { width: size, height: size }
  return <canvas ref={ref} class={className} style={style} role="img" aria-label={label ?? 'Live voice visual'} />
}

function drawBlob(ctx: CanvasRenderingContext2D, w: number, h: number, m: Motion, dark: boolean, rm: boolean) {
  const cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2
  const breathe = rm ? 0 : 0.02 * Math.sin(m.time * 1.3)
  const base = r * (0.52 + 0.12 * m.level + breathe)
  const pal = dark ? DARK : LIGHT
  // Halo.
  const haloA = dark ? 0.3 + 0.3 * m.level : 0.16 + 0.18 * m.level
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, base * 1.9)
  halo.addColorStop(0, `hsla(${190 + (m.tone - 0.5) * 140},70%,${dark ? 62 : 48}%,${haloA})`)
  halo.addColorStop(1, 'hsla(0,0%,0%,0)')
  ctx.fillStyle = halo
  ctx.beginPath(); ctx.arc(cx, cy, base * 1.9, 0, Math.PI * 2); ctx.fill()

  for (let layer = 0; layer < 3; layer++) {
    const spin = (m.time * (12 + 6 * layer) * (layer % 2 === 0 ? 1 : -1) * Math.PI) / 180
    const g = ctx.createConicGradient(spin, cx, cy)
    pal.forEach((c, i) => g.addColorStop(i / (pal.length - 1), shift(c, m.tone)))
    ctx.globalAlpha = dark ? 0.55 - 0.12 * layer : 0.44 - 0.09 * layer
    ctx.globalCompositeOperation = dark && layer > 0 ? 'lighter' : 'source-over'
    ctx.fillStyle = g
    blobPath(ctx, cx, cy, base * (1 - 0.08 * layer), m, layer, rm)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  // Glass highlight.
  const hx = cx - base * 0.25, hy = cy - base * 0.3
  const hl = ctx.createRadialGradient(hx, hy, 0, hx, hy, base * 0.55)
  hl.addColorStop(0, `rgba(255,255,255,${(dark ? 0.26 : 0.36) + 0.18 * m.level})`)
  hl.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = hl
  ctx.beginPath(); ctx.arc(hx, hy, base * 0.55, 0, Math.PI * 2); ctx.fill()
}

function blobPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, base: number, m: Motion, layer: number, rm: boolean) {
  const n = 96
  const pts: [number, number][] = []
  const lv = Math.pow(m.level, 0.6)
  for (let i = 0; i < n; i++) {
    const th = (2 * Math.PI * i) / n
    let d = 0
    for (let g = 0; g < 6; g++) {
      const amp = (0.015 + 0.16 * m.energy[g] * lv) / (1 + 0.35 * g)
      const phase = m.time * (0.9 + 0.37 * g) * (g % 2 === 0 ? 1 : -1) + layer * 1.7 + g
      d += amp * Math.sin((2 + g) * th + phase)
    }
    if (rm) d *= 0.4
    const rr = base * (1 + d)
    pts.push([cx + Math.cos(th) * rr, cy + Math.sin(th) * rr])
  }
  ctx.beginPath()
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const f = mid(pts[n - 1], pts[0])
  ctx.moveTo(f[0], f[1])
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = mid(p, pts[(i + 1) % n])
    ctx.quadraticCurveTo(p[0], p[1], q[0], q[1])
  }
  ctx.closePath()
}

function drawWave(ctx: CanvasRenderingContext2D, w: number, h: number, m: Motion, dark: boolean) {
  const midY = h / 2, maxAmp = h * 0.42, steps = 120
  const ribs = dark ? RIB_DARK : RIB_LIGHT
  const freqs = [1.0, 1.4, 0.8, 1.8], phases = [0, 1.9, 3.7, 5.1]
  ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
  ribs.forEach((color, idx) => {
    const e = m.energy[idx % 6]
    const amp = maxAmp * (0.04 + 0.96 * Math.pow(m.level, 0.8) * (0.45 + 0.55 * e))
    const speed = m.time * (2.4 + idx * 0.6)
    ctx.beginPath()
    for (let s = 0; s <= steps; s++) {
      const x = s / steps, u = x * 2 - 1, taper = Math.pow(1 - u * u, 2)
      const y = midY - amp * taper * Math.sin(x * freqs[idx] * 2 * Math.PI * 2 - speed + phases[idx])
      s === 0 ? ctx.moveTo(0, y) : ctx.lineTo(x * w, y)
    }
    for (let s = steps; s >= 0; s--) {
      const x = s / steps, u = x * 2 - 1, taper = Math.pow(1 - u * u, 2)
      ctx.lineTo(x * w, midY + amp * 0.35 * taper * Math.sin(x * freqs[idx] * 2 * Math.PI * 2 - speed + phases[idx] + 1.2))
    }
    ctx.closePath()
    const g = ctx.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, shift(color, m.tone)); g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = dark ? 0.55 : 0.42
    ctx.fillStyle = g
    ctx.fill()
  })
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

function drawOrb(ctx: CanvasRenderingContext2D, w: number, h: number, m: Motion, dark: boolean, rm: boolean) {
  const cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2
  const base = r * (0.42 + (rm ? 0 : 0.18) * m.level)
  for (let i = 3; i >= 1; i--) {
    ctx.beginPath()
    ctx.arc(cx, cy, base * (1 + i * 0.18 * (0.3 + m.level)), 0, Math.PI * 2)
    ctx.fillStyle = shift(dark ? '#7C6CF6' : '#5B48D6', m.tone, (dark ? 0.08 : 0.06) * (4 - i))
    ctx.fill()
  }
  const g = ctx.createRadialGradient(cx - base * 0.3, cy - base * 0.3, base * 0.1, cx, cy, base)
  g.addColorStop(0, shift(dark ? '#C6BBFF' : '#8B7CF0', m.tone))
  g.addColorStop(1, shift(dark ? '#5B48D6' : '#3B2BB0', m.tone))
  ctx.fillStyle = g
  ctx.beginPath(); ctx.arc(cx, cy, base, 0, Math.PI * 2); ctx.fill()
}

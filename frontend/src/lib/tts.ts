/** Browser text-to-speech for lesson demos. Each segment can set its own speed, pitch, volume and a pause after it. */
export interface Seg { text: string; wpm: number; pitch?: number; volume?: number; after?: number }

let playing = 0
export function stopSpeaking() { playing++; if ('speechSynthesis' in window) speechSynthesis.cancel() }

export function speak(segs: Seg[], onWord?: (segIndex: number) => void, onDone?: () => void) {
  if (!('speechSynthesis' in window)) return
  const id = ++playing
  speechSynthesis.cancel()
  const voices = speechSynthesis.getVoices()
  const voice = voices.find(v => v.lang.startsWith('en') && /natural|google|aria|jenny|samantha/i.test(v.name)) ?? voices.find(v => v.lang.startsWith('en'))
  const run = (i: number) => {
    if (id !== playing) return
    if (i >= segs.length) { onDone?.(); return }
    const s = segs[i]
    const u = new SpeechSynthesisUtterance(s.text)
    if (voice) u.voice = voice
    u.rate = Math.max(0.5, Math.min(2, s.wpm / 165))
    u.pitch = s.pitch ?? 1
    u.volume = s.volume ?? 1
    u.onstart = () => onWord?.(i)
    u.onend = () => setTimeout(() => run(i + 1), s.after ?? 0)
    speechSynthesis.speak(u)
  }
  run(0)
}

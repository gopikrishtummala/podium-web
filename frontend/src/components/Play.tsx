import { IVolume } from './Icons'
import { cx } from '../lib/format'
import { speak, type Seg } from '../lib/tts'

/** A button that plays a text-to-speech demo and marks itself as the last one played. */
export function Play({ label, on, segs, set }: { label: string; on: boolean; segs: Seg[]; set: () => void }) {
  return <button class={cx('btn', on && 'primary')} onClick={() => { set(); speak(segs) }}><IVolume />{label}</button>
}

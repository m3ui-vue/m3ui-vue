// Internal: the pure half of the media time axis MWaveform and MKeyframeTimeline share (the composable is
// _useTimeRuler.ts). Times are seconds from 0; the Gantt's axis (_useTimeAxis.ts) is made of calendar dates instead.

export interface TimeTick {
  time: number
  /** Only major ticks have text, and not when it wouldn't fit before the end */
  label: string
  major: boolean
}

export type TimeUnitFormat = 'seconds' | 'frames' | 'timecode'

/** [labeled step, unlabeled divisions of it], in seconds */
const STEPS: [number, number][] = [
  [0.001, 5], [0.002, 4], [0.005, 5], [0.01, 5], [0.02, 4], [0.05, 5], [0.1, 5], [0.2, 4], [0.5, 5],
  [1, 5], [2, 4], [5, 5], [10, 5], [15, 3], [30, 6], [60, 6], [120, 4], [300, 5], [600, 5], [900, 3], [1800, 6],
  [3600, 6], [7200, 4], [18000, 5], [36000, 5], [86400, 6],
]

/** Cuts floating point noise (0.1 + 0.2) without moving a time anyone could tell apart (a microsecond) */
export const roundTime = (t: number) => Math.round(t * 1e6) / 1e6 || 0

/** The time of the frame nearest to `t`; `t` itself without `fps` */
export const toFrame = (t: number, fps?: number) => (fps && fps > 0 ? roundTime(Math.round(t * fps) / fps) : roundTime(t))

/** `m:ss`, with `decimals` digits of the second and hours when there are some (or `hours` asks for them) */
export function formatClock(seconds: number, decimals = 0, hours = false): string {
  const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  const unit = 10 ** decimals
  // In whole units first, so 59.999 with one decimal reads 1:00.0 and not 0:60.0
  const total = Math.round(s * unit + 1e-6)
  const whole = Math.floor(total / unit)
  const h = Math.floor(whole / 3600)
  const m = Math.floor(whole / 60) % 60
  const sec = String(whole % 60).padStart(2, '0')
  const frac = decimals ? `.${String(total % unit).padStart(decimals, '0')}` : ''
  return h || hours ? `${h}:${String(m).padStart(2, '0')}:${sec}${frac}` : `${m}:${sec}${frac}`
}

/** `m:ss:ff`, the frame counted within its second (non-drop-frame: 29.97 counts 30 to the second) */
export function formatTimecode(seconds: number, fps: number): string {
  const rate = Math.max(1, Math.round(fps))
  const frame = Math.max(0, Math.round(seconds * fps))
  return `${formatClock(Math.floor(frame / rate))}:${String(frame % rate).padStart(2, '0')}`
}

/**
 * The ruler's steps at a zoom: labels at least `gap` px apart, on round values (or whole frames), with unlabeled
 * divisions between them
 */
export function rulerSteps(pxPerSecond: number, gap: number, unit: TimeUnitFormat = 'seconds', fps = 0): { major: number; minor: number } {
  const pps = Math.max(1e-9, pxPerSecond)
  if (unit !== 'seconds' && fps > 0) {
    const rate = Math.max(1, Math.round(fps))
    // Within a second: the frame counts that divide it evenly, so labels fall on every whole second too
    const inside = [1, 2, 5, 6, 10, 12, 15].filter((n) => n < rate && rate % n === 0)
    const frames = [...inside, ...STEPS.filter(([s]) => s >= 1).map(([s]) => s * rate)]
    const px = pps / fps
    const at = frames.findIndex((n) => n * px >= gap)
    const n = at < 0 ? frames[frames.length - 1]! : frames[at]!
    const divisions = [5, 4, 3, 2].find((d) => n % d === 0 && (n / d) * px >= 5) ?? 1
    return { major: n / fps, minor: n / divisions / fps }
  }
  const [major, div] = STEPS.find(([s]) => s * pps >= gap) ?? STEPS[STEPS.length - 1]!
  return { major, minor: major / div }
}

const decimalsOf = (step: number) => (step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9)))

/** Width of a character of the labels (label-small, monospace), in px */
const LABEL_CHAR = 7

/** The ticks from `from` to `to` (both cut to 0 – `duration`) */
export function timeTicks(o: {
  from: number
  to: number
  duration: number
  pxPerSecond: number
  gap?: number
  unit?: TimeUnitFormat
  fps?: number
  format?: (seconds: number) => string
}): TimeTick[] {
  const { major, minor } = rulerSteps(o.pxPerSecond, o.gap ?? 72, o.unit, o.fps)
  const from = Math.max(0, o.from)
  const to = Math.min(o.duration, o.to)
  if (!(to >= from) || !(minor > 0)) return []
  const per = Math.round(major / minor)
  const hours = o.duration >= 3600
  const decimals = decimalsOf(major)
  const label = (t: number) => {
    if (o.format) return o.format(t)
    if (o.fps && o.unit === 'frames') return String(Math.round(t * o.fps))
    if (o.fps && o.unit === 'timecode') return formatTimecode(t, o.fps)
    return formatClock(t, decimals, hours)
  }
  const out: TimeTick[] = []
  // The cap is a guard for a view that isn't measured yet, never reached by one that is
  for (let i = Math.ceil(from / minor - 1e-6); i * minor <= to + 1e-9 && out.length < 2000; i++) {
    const time = roundTime(i * minor)
    const isMajor = i % per === 0
    const text = isMajor ? label(time) : ''
    // The label is drawn after its tick: near the end there's no room for it, and half a time reads as another one
    const fits = (o.duration - time) * o.pxPerSecond >= text.length * LABEL_CHAR
    out.push({ time, major: isMajor, label: fits ? text : '' })
  }
  return out
}

/**
 * The smallest correction that puts one of `times` on one of `targets`, when any is within `tolerance` seconds:
 * several times move together (a selection, a clip's two ends) and the closest pair decides
 */
export function snapDelta(times: Iterable<number>, targets: readonly number[], tolerance: number): { delta: number; target: number } | null {
  let best: { delta: number; target: number } | null = null
  for (const t of times) {
    for (const target of targets) {
      const delta = target - t
      if (Math.abs(delta) <= tolerance && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, target }
    }
  }
  return best
}

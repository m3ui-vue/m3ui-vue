// Keyframe tracks as plain data, and the value they have at a time. No DOM, so an exporter or a worker can run the
// same animation MKeyframeTimeline edits.
import { parseColor } from './useThemeTokens'

export type KeyframeId = string | number

/** What a keyframe can hold. Numbers, colors, strings with numbers in them, lists and objects of those are blended */
export type KeyframeValue = number | string | boolean | null | KeyframeValue[] | { [key: string]: KeyframeValue }

/**
 * How a keyframe goes to the next one: a CSS name, the four numbers of a `cubic-bezier()`, a function of progress
 * (0 to 1), or `hold` to keep the value until the next one (the same as `step-end`)
 */
export type KeyframeEasing =
  | 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'step-start' | 'step-end' | 'hold'
  | readonly [number, number, number, number]
  | ((progress: number) => number)

/** Times are in seconds */
export interface TimelineKeyframe {
  /** Unique across the whole timeline, clips included */
  id: KeyframeId
  time: number
  value?: KeyframeValue
  /** From this keyframe to the next. Default the track's, else `linear` */
  easing?: KeyframeEasing
  /** Read out and shown as its tooltip */
  label?: string
  /** An M3 role or any CSS color; default the track's */
  color?: string
  /** Can't be moved or deleted by the user */
  locked?: boolean
  /** Anything of yours */
  data?: unknown
}

export interface TimelineClip {
  /** Unique across the whole timeline, keyframes included */
  id: KeyframeId
  start: number
  duration: number
  label?: string
  /** Material Symbol before the label */
  icon?: string
  /** An M3 role or any CSS color; default the track's */
  color?: string
  /** Can't be moved, resized or deleted by the user */
  locked?: boolean
  /** Anything of yours */
  data?: unknown
}

export interface TimelineTrack {
  id: KeyframeId
  label: string
  /** Material Symbol before the label */
  icon?: string
  /** An M3 role (`primary`, the default) or any CSS color, for its keyframes and clips */
  color?: string
  keyframes?: TimelineKeyframe[]
  /** A track with this list (also empty) takes clips dragged from others */
  clips?: TimelineClip[]
  /** Makes it a group: these tracks go under it, indented */
  children?: TimelineTrack[]
  /** A group's tracks are folded away */
  collapsed?: boolean
  /** Its contents can't be edited (nor its children's) */
  locked?: boolean
  /** Its sound is off. Shown and toggled here, applied by your player */
  muted?: boolean
  /** It isn't shown. Same: your renderer applies it */
  hidden?: boolean
  /** Easing of the keyframes that don't have their own */
  easing?: KeyframeEasing
  /** Anything of yours */
  data?: unknown
}

/**
 * A cubic-bezier as a function. By halving, not motion.ts' eight Newton steps: those are for M3's own curves, and
 * jump back and forth on the steep ones a curve editor lets anyone draw (`[0.9, 0, 0.1, 1]`)
 */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (p: number) => number {
  const at = (u: number, a: number, b: number) => 3 * u * (1 - u) ** 2 * a + 3 * u ** 2 * (1 - u) * b + u ** 3
  return (p) => {
    if (p <= 0) return 0
    if (p >= 1) return 1
    let lo = 0
    let hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (at(mid, x1, x2) < p) lo = mid
      else hi = mid
    }
    return at((lo + hi) / 2, y1, y2)
  }
}

const NAMED: Record<string, (p: number) => number> = {
  linear: (p) => p,
  ease: cubicBezier(0.25, 0.1, 0.25, 1),
  'ease-in': cubicBezier(0.42, 0, 1, 1),
  'ease-out': cubicBezier(0, 0, 0.58, 1),
  'ease-in-out': cubicBezier(0.42, 0, 0.58, 1),
  // At the keyframe itself the value is still its own
  'step-start': (p) => (p > 0 ? 1 : 0),
  'step-end': (p) => (p < 1 ? 0 : 1),
  hold: (p) => (p < 1 ? 0 : 1),
}
const curves = new Map<string, (p: number) => number>()

/** A keyframe easing as a function of progress, 0 to 1 (it may go past both, as `cubic-bezier()` can) */
export function easingFunction(easing: KeyframeEasing | undefined): (progress: number) => number {
  if (typeof easing === 'function') return easing
  if (Array.isArray(easing)) {
    const [x1, y1, x2, y2] = easing as unknown as [number, number, number, number]
    const key = `${x1},${y1},${x2},${y2}`
    let f = curves.get(key)
    if (!f) {
      if (curves.size > 200) curves.clear()
      curves.set(key, (f = cubicBezier(x1, y1, x2, y2)))
    }
    return f
  }
  return NAMED[easing as string] ?? NAMED.linear!
}

const NUMBER = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi

/** `a` to `b` at `p`. What can't be blended (different units, words, true / false) switches at the end */
export function mixValues(a: KeyframeValue, b: KeyframeValue, p: number): KeyframeValue {
  if (p === 0) return a
  if (p === 1) return b
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * p
  if (typeof a === 'string' && typeof b === 'string') {
    if (a === b) return a
    const ca = parseColor(a)
    const cb = parseColor(b)
    if (ca && cb) {
      const at = (i: number, max: number) => Math.min(max, Math.max(0, ca[i]! + (cb[i]! - ca[i]!) * p))
      return `rgba(${Math.round(at(0, 255))}, ${Math.round(at(1, 255))}, ${Math.round(at(2, 255))}, ${+at(3, 1).toFixed(3)})`
    }
    // `translate(10px, 5%)`: the same text around different numbers. Not two half-read hex colors
    if (!ca && !cb && a.replace(NUMBER, '#') === b.replace(NUMBER, '#')) {
      const to = b.match(NUMBER) ?? []
      let i = 0
      return a.replace(NUMBER, (n) => String(+(+n + (+to[i++]! - +n) * p).toFixed(4)))
    }
    return a
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => (i < b.length ? mixValues(v, b[i]!, p) : v))
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, k in b ? mixValues(v, b[k]!, p) : v]))
  }
  return a
}

/**
 * The value of a track (or of a list of keyframes, in any order) at a time: the first keyframe's before it, the last
 * one's after it, and in between the two around it blended with the first one's easing. Keyframes without a `value`
 * are skipped; undefined when none has one
 */
export function trackValueAt(track: Pick<TimelineTrack, 'keyframes' | 'easing'> | readonly TimelineKeyframe[], time: number): KeyframeValue | undefined {
  const keys = 'length' in track ? track : track.keyframes ?? []
  let before: TimelineKeyframe | undefined
  let after: TimelineKeyframe | undefined
  for (const k of keys) {
    if (k.value === undefined) continue
    if (k.time <= time) {
      if (!before || k.time >= before.time) before = k
    } else if (!after || k.time < after.time) after = k
  }
  if (!before || !after) return (before ?? after)?.value
  const easing = before.easing ?? ('length' in track ? undefined : track.easing)
  const p = easingFunction(easing)((time - before.time) / (after.time - before.time))
  return mixValues(before.value!, after.value!, p)
}

/** The clips playing at a time (their start is in, their end isn't) */
export function clipsAt(track: Pick<TimelineTrack, 'clips'>, time: number): TimelineClip[] {
  return (track.clips ?? []).filter((c) => time >= c.start && time < c.start + c.duration)
}

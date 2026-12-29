/**
 * MKnob's math as pure functions (internal): snapping with or without ends, how far a drag turns it, where the detents
 * hold, and the pieces of its ring. Angles are degrees clockwise from 12 o'clock, like `_gauge.ts`'s, which has the
 * arcs and ticks; `_thermostat.ts` has the pointer's angle.
 */

/**
 * `false`: the scale has ends. `true`: it loops, the maximum meeting the minimum (a hue, a compass). `'free'`: it never
 * ends, one turn is worth `max - min` (a jog wheel)
 */
export type KnobEndless = boolean | 'free'

export interface KnobScale {
  min: number
  max: number
  /** 0 for a continuous value */
  step: number
  endless: KnobEndless
}

export const mod = (a: number, n: number) => ((a % n) + n) % n

/** The shortest way from one angle to another, −180…180 */
export const wrap180 = (deg: number) => {
  const d = mod(deg + 180, 360) - 180
  return d === -180 ? 180 : d
}

/** Fraction digits `n` is written with (0.25 → 2, 1e-7 → 7) */
export function decimalsOf(n: number): number {
  const [mantissa = '', exponent] = String(n).toLowerCase().split('e')
  return Math.max(0, (mantissa.split('.')[1] ?? '').length - Number(exponent ?? 0))
}

/** The value the knob can take nearest to `v`: on a step counted from `min`, within the ends or around the loop */
export function snapKnob(v: number, s: KnobScale): number {
  const span = s.max - s.min
  if (!(span > 0) || !Number.isFinite(v)) return s.min
  if (!s.endless) {
    // The maximum is reachable even when the steps don't land on it
    if (v >= s.max) return s.max
    if (v <= s.min) return s.min
  }
  let out = s.endless === true ? s.min + mod(v - s.min, span) : v
  if (s.step > 0) {
    // No float dust: 0.30000000000000004 → 0.3
    const digits = Math.min(12, Math.max(decimalsOf(s.step), decimalsOf(s.min)))
    out = Number((s.min + Math.round((out - s.min) / s.step) * s.step).toFixed(digits))
  }
  if (s.endless === true) return out >= s.max - span * 1e-9 ? s.min : out
  return s.endless ? out : Math.min(s.max, out)
}

/** How much one arrow key and one Page key move it */
export function knobKeySteps(s: KnobScale): { small: number; large: number } {
  const span = Math.max(0, s.max - s.min)
  const small = s.step > 0 ? s.step : span / 100
  // A tenth of the scale, on a step
  const large = s.step > 0 ? Math.max(1, Math.round(span / 10 / s.step)) * s.step : span / 10
  return { small, large }
}

/** Where a value is on the ring. Only a knob without ends goes past one turn */
export function knobAngle(v: number, s: KnobScale, start: number, sweep: number): number {
  const span = s.max - s.min
  if (!(span > 0)) return start
  const f = (v - s.min) / span
  return start + (s.endless === 'free' ? f : Math.min(1, Math.max(0, f))) * sweep
}

/** The detent holding `v`, if one is within `zone` of it (around the loop too), else null */
export function detentAt(v: number, detents: readonly number[], zone: number, s: KnobScale): number | null {
  const span = s.max - s.min
  let best: number | null = null
  let bestDist = zone
  for (const d of detents) {
    let dist = Math.abs(v - d)
    if (s.endless === true) dist = Math.min(mod(v - d, span), mod(d - v, span))
    if (dist <= bestDist) {
      best = d
      bestDist = dist
    }
  }
  return best
}

export interface KnobRing {
  active: [number, number] | null
  tracks: [number, number][]
}

/**
 * The ring's pieces, in degrees: the active one between the origin and the value, and the track around it, `gap` away
 * (M3's track-active space plus the round caps). The gap opens with the active piece, so nothing jumps when the value
 * leaves the origin.
 */
export function knobRing(start: number, sweep: number, origin: number, value: number, gap: number): KnobRing {
  const end = start + sweep
  const from = Math.min(origin, value)
  const to = Math.max(origin, value)
  const g = Math.min(gap, to - from)
  const active: [number, number] | null = to - from > 0.05 ? [from, to] : null
  // On a full circle the two ends of the scale touch, so the track keeps clear of the active piece there too
  const seam = sweep >= 360
  const tracks: [number, number][] = [
    [start + (seam && to >= end ? g : 0), from - g],
    [to + g, end - (seam && from <= start ? g : 0)],
  ]
  return { active, tracks: active ? tracks.filter(([a, b]) => b - a > 0.05) : [[start, end]] }
}

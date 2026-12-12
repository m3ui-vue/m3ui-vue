/**
 * MThermostatDial's math as pure functions (internal): where a pointer is on the dial, which value that angle
 * means, snapping to the step, and Celsius/Fahrenheit conversion. Angles are degrees clockwise from 12 o'clock,
 * like `_gauge.ts`'s.
 */

/** The dial's scale: starts at −135° (bottom left) and sweeps 270°, leaving a gap at the bottom */
export const DIAL_START = -135
export const DIAL_SWEEP = 270

/** Angle of the point (x, y) seen from the center (cx, cy), in −180…180, 0 at 12 o'clock, clockwise */
export function pointerAngle(x: number, y: number, cx: number, cy: number): number {
  return (Math.atan2(x - cx, cy - y) * 180) / Math.PI
}

/**
 * The fraction (0–1) of the scale at an angle. An angle in the gap at the bottom goes to the nearer end, so
 * dragging past the end of the scale stops there instead of jumping across to the other end.
 */
export function angleToFraction(angle: number, start = DIAL_START, sweep = DIAL_SWEEP): number {
  let rel = (((angle - start) % 360) + 360) % 360
  if (rel > sweep) rel = rel - sweep < (360 - sweep) / 2 ? sweep : 0
  return rel / sweep
}

/** Rounds `value` to the nearest step counted from `min`, inside min–max (no float dust: 21.499999 → 21.5) */
export function snapToStep(value: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, value))
  if (!(step > 0)) return clamped
  const n = Math.round((clamped - min) / step)
  const decimals = (String(step).split('.')[1] ?? '').length
  return Math.min(max, Number((min + n * step).toFixed(decimals)))
}

/** The value a pointer angle picks */
export function angleToValue(angle: number, min: number, max: number, step: number): number {
  return snapToStep(min + angleToFraction(angle) * (max - min), min, max, step)
}

/**
 * Which way the system is working: `heat` and `cool` as set, `off` stays off, and `auto` heats or cools toward the
 * target from the current temperature (idle within half a degree, or without a current temperature)
 */
export function activeMode(
  mode: 'heat' | 'cool' | 'auto' | 'off',
  target: number,
  current?: number | null,
): 'heat' | 'cool' | 'auto' | 'off' {
  if (mode !== 'auto' || current == null) return mode
  if (current < target - 0.5) return 'heat'
  if (current > target + 0.5) return 'cool'
  return 'auto'
}

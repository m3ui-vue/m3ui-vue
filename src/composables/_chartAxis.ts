// A value axis for the small SVG charts of the math family (MHistogram, MBoxPlot): nice tick values covering a range
// and a rough label width to reserve the axis gutter without measuring text.
import { niceStep } from './_plotSampling'

export interface LinearAxis {
  /** Bottom of the axis (a multiple of the step, at or under the data) */
  lo: number
  /** Top of the axis (a multiple of the step, at or over the data) */
  hi: number
  step: number
  ticks: number[]
}

/**
 * Ticks every 1, 2 or 5 × 10ⁿ covering `lo`–`hi`, about `count` of them. `integer` keeps the step ≥ 1 (counts).
 * An empty or zero-width range opens around its value
 */
export function linearAxis(lo: number, hi: number, count = 4, integer = false): LinearAxis {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0
    hi = 1
  }
  if (hi < lo) [lo, hi] = [hi, lo]
  if (hi === lo) {
    const pad = Math.abs(lo) * 0.1 || 1
    lo -= lo === 0 ? 0 : pad
    hi += pad
  }
  let step = niceStep(hi - lo, count)
  if (integer) step = Math.max(1, Math.round(step))
  const a = Math.floor(lo / step + 1e-9) * step
  const b = Math.ceil(hi / step - 1e-9) * step
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1)
  const ticks: number[] = []
  for (let i = 0, v = a; v <= b + step * 1e-9 && i < 200; i++, v = a + i * step) ticks.push(+v.toFixed(decimals))
  return { lo: a, hi: b, step, ticks }
}

/** About how wide a tick label is at 11px (label-small), in px */
export function labelWidth(text: string): number {
  return Math.ceil(text.length * 6.6) + 2
}

/** Fraction digits enough to tell ticks `step` apart */
export function stepDecimals(step: number): number {
  return Math.max(0, Math.min(10, -Math.floor(Math.log10(step) + 1e-9)))
}

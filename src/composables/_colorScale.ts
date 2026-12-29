// The color scales of MHeatmap and of the hierarchy charts' `color-by="metric"`: numbers to CSS colors mixed from theme
// roles, so they follow the scheme and the palette without reading a computed color. The text over them picks black or
// white by the luminance of the result (`.m3-chart-ink`, in _MScaleLegend.vue), which always reaches 4.5:1.
import { colorOf } from './_colorRole'

export interface ColorScaleOptions {
  type: 'sequential' | 'diverging'
  /** Ends of the scale; from the values when missing */
  min?: number
  max?: number
  /** diverging: the neutral value */
  mid?: number
  /** M3 roles or CSS colors */
  lowColor: string
  midColor: string
  highColor: string
  /** A number of equal steps, or the values where the color changes; continuous without it */
  steps?: number | readonly number[]
}

export interface ColorStep { from: number; to: number; color: string }

export interface ColorScale {
  min: number
  max: number
  mid: number
  /** Where a value sits between the ends, 0 to 1 (0.5 is `mid` in a diverging scale); inside its step when stepped */
  position(value: number): number
  /** The color at a position */
  at(position: number): string
  /** The steps, low to high; empty when continuous */
  steps: ColorStep[]
}

const pct = (t: number) => Math.round(t * 1000) / 10

function mix(from: string, to: string, t: number): string {
  if (t <= 0) return from
  if (t >= 1) return to
  return `color-mix(in oklab, ${to} ${pct(t)}%, ${from})`
}

/** Smallest and largest finite values, without spreading them (a big matrix would overflow the call) */
export function valueRange(values: Iterable<number | null | undefined>): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const v of values) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    if (v < min) min = v
    if (v > max) max = v
  }
  return min <= max ? { min, max } : null
}

export function colorScale(values: Iterable<number | null | undefined>, o: ColorScaleOptions): ColorScale {
  const range = valueRange(values) ?? { min: 0, max: 1 }
  const diverging = o.type === 'diverging'
  const mid0 = o.mid ?? 0
  // Both sides reach as far, so the same distance from the middle is the same intensity
  const reach = Math.max(Math.abs(range.max - mid0), Math.abs(range.min - mid0)) || 1
  let min = o.min ?? (diverging ? mid0 - reach : range.min)
  let max = o.max ?? (diverging ? mid0 + reach : range.max)
  if (min > max) [min, max] = [max, min]
  const mid = diverging ? Math.max(min, Math.min(max, mid0)) : (min + max) / 2

  const low = colorOf(o.lowColor)!
  const center = colorOf(o.midColor)!
  const high = colorOf(o.highColor)!
  const at = (t: number) => (diverging ? (t < 0.5 ? mix(center, low, 1 - t * 2) : mix(center, high, t * 2 - 1)) : mix(low, high, t))

  const linear = (v: number) => {
    // Every value the same: the middle of the scale, neither the least nor the most
    if (max === min) return 0.5
    const c = Math.max(min, Math.min(max, v))
    if (!diverging) return (c - min) / (max - min)
    if (c < mid) return (0.5 * (c - min)) / (mid - min)
    return c === mid ? 0.5 : 0.5 + (0.5 * (c - mid)) / (max - mid)
  }

  let cuts: number[] = []
  if (Array.isArray(o.steps)) cuts = [...(o.steps as number[])].filter(Number.isFinite).sort((a, b) => a - b)
  else if (typeof o.steps === 'number' && o.steps >= 2) {
    const n = Math.floor(o.steps)
    cuts = Array.from({ length: n - 1 }, (_, i) => min + ((max - min) * (i + 1)) / n)
  }
  const count = cuts.length + 1
  const steps: ColorStep[] = cuts.length
    ? Array.from({ length: count }, (_, i) => ({ from: i ? cuts[i - 1]! : Math.min(min, cuts[0]!), to: i < cuts.length ? cuts[i]! : Math.max(max, cuts[i - 1]!), color: at(i / (count - 1)) }))
    : []

  function position(v: number) {
    if (!steps.length) return linear(v)
    let i = 0
    while (i < cuts.length && v >= cuts[i]!) i++
    return i / (count - 1)
  }
  return { min, max, mid, position, at, steps }
}

/** How the charts take a number format: Intl options, or a function for anything else (bytes, durations) */
export type ChartNumberFormat = Intl.NumberFormatOptions | ((value: number) => string)

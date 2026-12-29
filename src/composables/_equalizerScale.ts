/**
 * MEqualizer's axes as pure functions (internal): bands sit at even distances whatever their frequencies, so a place
 * between two of them is read on a logarithmic scale between theirs. `x` is 0–1 across the plot.
 */
import type { EqualizerBand } from './equalizer'

/** The center of band `i` of `n` */
export const bandX = (i: number, n: number) => (i + 0.5) / n

/** The band under `x` */
export const bandAt = (x: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(x * n)))

/** The frequency at `x`; past the first and last bands, the nearest spacing goes on */
export function frequencyAt(x: number, bands: readonly Pick<EqualizerBand, 'frequency'>[]): number {
  const n = bands.length
  if (!n) return 0
  if (n === 1) return bands[0]!.frequency * 2 ** ((x - 0.5) * 2)
  const pos = x * n - 0.5
  const i = Math.min(n - 2, Math.max(0, Math.floor(pos)))
  const f0 = bands[i]!.frequency
  const f1 = bands[i + 1]!.frequency
  return f0 * (f1 / f0) ** (pos - i)
}

/** A gain on a step (counted from 0 dB) and within the range */
export function snapGain(v: number, min: number, max: number, step: number): number {
  const out = step > 0 ? Number((Math.round(v / step) * step).toFixed(6)) : v
  // `+ 0` turns -0 into 0
  return Math.min(max, Math.max(min, Number.isFinite(out) ? out : 0)) + 0
}

/**
 * The gains a stroke across the bands leaves: from the last band it was on to the one it's on now, in a straight line,
 * so a quick move doesn't skip any. Returns `[index, gain]` pairs
 */
export function paintGains(from: { index: number; gain: number } | null, index: number, gain: number): [number, number][] {
  if (!from || from.index === index) return [[index, gain]]
  const out: [number, number][] = []
  const n = Math.abs(index - from.index)
  const dir = Math.sign(index - from.index)
  for (let k = 1; k <= n; k++) out.push([from.index + dir * k, from.gain + ((gain - from.gain) * k) / n])
  return out
}

/** An analyser's bins (0–255) as `bars` levels (0–1), each the loudest bin of its stretch of the plot */
export function spectrumBars(
  data: ArrayLike<number>,
  bars: number,
  bands: readonly Pick<EqualizerBand, 'frequency'>[],
  sampleRate: number,
): number[] {
  const nyquist = sampleRate / 2
  const last = data.length - 1
  const bin = (f: number) => Math.min(last, Math.max(0, Math.round((f / nyquist) * data.length)))
  return Array.from({ length: bars }, (_, i) => {
    const from = frequencyAt(i / bars, bands)
    if (last < 0 || from > nyquist) return 0
    let peak = 0
    for (let b = bin(from), end = bin(frequencyAt((i + 1) / bars, bands)); b <= end; b++) peak = Math.max(peak, data[b]!)
    return peak / 255
  })
}

/** Levels (0–1) as bars rising from the bottom of a `size` × `size` box, one path */
export function barsPath(levels: ArrayLike<number>, size: number): string {
  const w = size / Math.max(1, levels.length)
  let d = ''
  for (let i = 0; i < levels.length; i++) {
    const h = Math.min(1, Math.max(0, levels[i] || 0)) * size
    if (h > 0) d += `M${(i * w + w * 0.12).toFixed(1)},${size}V${(size - h).toFixed(1)}h${(w * 0.76).toFixed(1)}V${size}Z`
  }
  return d
}

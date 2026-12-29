// Waveform peaks as pure functions: the smallest and largest sample of every stretch of audio, which is what a
// waveform draws. No DOM and no Web Audio here, so `computePeaks` also runs in a worker or on a server that prepares
// the peaks of a long recording ahead of time.

/** One channel's peaks: the lowest and highest sample (-1 to 1) of each equal stretch of the audio */
export interface WaveformPeaks {
  min: ArrayLike<number>
  max: ArrayLike<number>
}

/**
 * Peaks as they come from most tools: one number per stretch, either loudness (0 to 1, drawn both ways) or signed
 * samples; or `{ min, max }` pairs, as `computePeaks` gives. An array of those is one entry per channel
 */
export type WaveformPeaksInput = ArrayLike<number> | WaveformPeaks | (ArrayLike<number> | WaveformPeaks)[]

/** A channel ready to draw at any zoom: its samples (when there are any) and their peaks at coarser and coarser steps */
export interface PeakSource {
  /** How many samples (or given peaks) the channel has */
  length: number
  samples?: ArrayLike<number>
  /** Finest first; each entry covers `block` samples */
  levels: { block: number; min: Float32Array; max: Float32Array }[]
}

/**
 * The peaks of `samples` in `buckets` equal stretches, for the `peaks` prop of MWaveform (save them next to the
 * file and the browser doesn't have to download and decode it to draw it). A couple of thousand per minute is plenty
 */
export function computePeaks(samples: ArrayLike<number>, buckets: number): { min: Float32Array; max: Float32Array } {
  const n = Math.max(0, Math.floor(buckets) || 0)
  const out = { min: new Float32Array(n), max: new Float32Array(n) }
  scan(samples, samples, samples.length, 1, 0, samples.length, n, out.min, out.max)
  return out
}

/** min/max of `count` buckets between `from` and `to` (in samples), over arrays whose entries cover `block` samples */
function scan(
  mins: ArrayLike<number>, maxs: ArrayLike<number>, entries: number, block: number,
  from: number, to: number, count: number, outMin: Float32Array, outMax: Float32Array,
) {
  const per = (to - from) / count / block
  const start = from / block
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, Math.floor(start + i * per + 1e-9))
    // Up to the next bucket's start, and one entry at least: closer than a sample per bucket, each one repeats
    const b = Math.min(entries, Math.max(a + 1, Math.ceil(start + (i + 1) * per - 1e-9)))
    let lo = Infinity
    let hi = -Infinity
    for (let j = a; j < b; j++) {
      const l = mins[j]!
      const h = maxs[j]!
      if (l < lo) lo = l
      if (h > hi) hi = h
    }
    outMin[i] = lo === Infinity ? 0 : lo
    outMax[i] = hi === -Infinity ? 0 : hi
  }
}

/** The peaks of a stretch of a channel (`from` – `to`, in samples) in `count` buckets, from the coarsest level that's still exact enough */
export function peaksInRange(source: PeakSource, from: number, to: number, count: number): { min: Float32Array; max: Float32Array } {
  const out = { min: new Float32Array(count), max: new Float32Array(count) }
  if (!count || !(to > from) || !source.length) return out
  const per = (to - from) / count
  // Half a bucket: a block that straddles two buckets shows in both, which mustn't widen a peak much
  let level: PeakSource['levels'][number] | undefined
  for (const l of source.levels) if (l.block <= per / 2 || !level) level = l
  if (source.samples && (!level || level.block > per / 2)) {
    scan(source.samples, source.samples, source.length, 1, from, to, count, out.min, out.max)
  } else if (level) {
    scan(level.min, level.max, level.min.length, level.block, from, to, count, out.min, out.max)
  }
  return out
}

export const PEAK_BLOCK = 256
const FACTOR = 4

/**
 * Builds a channel's peak levels a slice at a time, so an hour of audio doesn't freeze the page: call
 * `step(samples)` between frames until it returns true. `source` can be drawn from at any point (what isn't done
 * yet is silence)
 */
export function createPeakBuilder(samples: ArrayLike<number>, block = PEAK_BLOCK) {
  const n = Math.ceil(samples.length / block)
  const first = { block, min: new Float32Array(n), max: new Float32Array(n) }
  const source: PeakSource = { length: samples.length, samples, levels: [first] }
  let at = 0

  function coarser() {
    let prev = first
    while (prev.min.length > 1024) {
      const len = Math.ceil(prev.min.length / FACTOR)
      const next = { block: prev.block * FACTOR, min: new Float32Array(len), max: new Float32Array(len) }
      scan(prev.min, prev.max, prev.min.length, 1, 0, len * FACTOR, len, next.min, next.max)
      source.levels.push(next)
      prev = next
    }
  }

  /** Scans about `budget` more samples; true once everything is in */
  function step(budget: number): boolean {
    if (at < n) {
      const count = Math.min(n - at, Math.max(1, Math.ceil(budget / block)))
      scan(samples, samples, samples.length, 1, at * block, (at + count) * block, count, first.min.subarray(at), first.max.subarray(at))
      at += count
      if (at >= n) coarser()
    }
    return at >= n
  }

  return { source, step, progress: () => (n ? at / n : 1) }
}

const isPair = (p: unknown): p is WaveformPeaks => !!p && typeof p === 'object' && 'min' in p && 'max' in p

/** The `peaks` prop, whatever its form, as one source per channel */
export function peakSources(input: WaveformPeaksInput | null | undefined): PeakSource[] {
  if (!input) return []
  const list = isPair(input) || typeof (input as ArrayLike<unknown>)[0] === 'number' || !(input as ArrayLike<unknown>).length
    ? [input as ArrayLike<number> | WaveformPeaks]
    : [...(input as (ArrayLike<number> | WaveformPeaks)[])]
  return list.map((channel) => {
    let min: Float32Array
    let max: Float32Array
    if (isPair(channel)) {
      min = Float32Array.from(channel.min)
      max = Float32Array.from(channel.max)
    } else {
      min = Float32Array.from(channel)
      max = min
      // Loudness has no sign: it's drawn both ways
      if (!min.some((v) => v < 0)) min = min.map((v) => -v)
    }
    return { length: max.length, levels: [{ block: 1, min, max }] }
  }).filter((s) => s.length > 0)
}

/** Several channels as one (the furthest of them each way) */
export function mixPeaks(channels: { min: Float32Array; max: Float32Array }[]): { min: Float32Array; max: Float32Array } {
  const [first, ...rest] = channels
  if (!first || !rest.length) return first ?? { min: new Float32Array(0), max: new Float32Array(0) }
  const out = { min: first.min.slice(), max: first.max.slice() }
  for (const c of rest) {
    for (let i = 0; i < out.min.length; i++) {
      if (c.min[i]! < out.min[i]!) out.min[i] = c.min[i]!
      if (c.max[i]! > out.max[i]!) out.max[i] = c.max[i]!
    }
  }
  return out
}

/** The furthest any channel gets from silence, from the coarsest level (what `normalize` scales by) */
export function loudest(sources: PeakSource[]): number {
  let top = 0
  for (const s of sources) {
    const l = s.levels[s.levels.length - 1]
    if (!l) continue
    for (let i = 0; i < l.min.length; i++) top = Math.max(top, -l.min[i]!, l.max[i]!)
  }
  return top
}

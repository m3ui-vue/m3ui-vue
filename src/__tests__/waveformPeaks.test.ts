import { describe, expect, it } from 'vitest'
import { computePeaks, createPeakBuilder, loudest, mixPeaks, peakSources, peaksInRange } from '../composables/waveform'

const wave = (n: number, f = 0.01) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * f) * (0.2 + (0.8 * i) / n))
const naive = (s: Float32Array, a: number, b: number) => {
  const part = [...s.subarray(a, b)]
  return [Math.min(...part), Math.max(...part)] as const
}

describe('computePeaks', () => {
  it('finds each stretch\'s lowest and highest sample', () => {
    const s = wave(10_000)
    const { min, max } = computePeaks(s, 100)
    for (let i = 0; i < 100; i++) {
      const [lo, hi] = naive(s, i * 100, (i + 1) * 100)
      expect(min[i]).toBe(lo)
      expect(max[i]).toBe(hi)
    }
  })

  it('never skips a sample when the stretches aren\'t whole', () => {
    const s = new Float32Array(1000)
    for (let at = 0; at < 1000; at += 37) {
      s.fill(0)
      s[at] = 1
      expect(Math.max(...computePeaks(s, 77).max)).toBe(1)
    }
  })

  it('copes with nothing, one sample, and more buckets than samples', () => {
    expect(computePeaks([], 4).max).toEqual(new Float32Array(4))
    expect(computePeaks([0.5], 1).max[0]).toBe(0.5)
    expect([...computePeaks([0, 1], 4).max]).toEqual([0, 0, 1, 1])
    expect(computePeaks([1, 2], 0).min.length).toBe(0)
    expect(computePeaks([1, 2], NaN).min.length).toBe(0)
  })
})

describe('peak levels', () => {
  it('build in slices and agree with the samples at every zoom', () => {
    const s = wave(400_000, 0.003)
    const b = createPeakBuilder(s)
    expect(b.progress()).toBe(0)
    let steps = 0
    while (!b.step(50_000)) steps++
    expect(steps).toBeGreaterThan(3)
    expect(b.source.levels.length).toBeGreaterThan(1)
    for (const [from, to, count] of [[0, 400_000, 100], [100_000, 300_000, 50], [1000, 5000, 400]] as const) {
      const { min, max } = peaksInRange(b.source, from, to, count)
      const per = (to - from) / count
      for (let i = 0; i < count; i++) {
        const [lo, hi] = naive(s, Math.floor(from + i * per), Math.ceil(from + (i + 1) * per))
        // A block may reach over the bucket's edges, by less than a bucket
        expect(min[i]).toBeLessThanOrEqual(lo + 1e-6)
        expect(max[i]).toBeGreaterThanOrEqual(hi - 1e-6)
        expect(max[i]).toBeLessThan(hi + 0.7)
      }
    }
  })

  it('draws as silence what isn\'t built yet, and past the end', () => {
    const b = createPeakBuilder(new Float32Array(100_000).fill(0.5))
    b.step(1)
    expect(peaksInRange(b.source, 0, 100_000, 10).max[9]).toBe(0)
    while (!b.step(1e6));
    expect(peaksInRange(b.source, 0, 200_000, 10).max[9]).toBe(0)
    expect(peaksInRange(b.source, 0, 0, 3).max).toEqual(new Float32Array(3))
    expect(createPeakBuilder(new Float32Array(0)).step(1)).toBe(true)
  })
})

describe('given peaks', () => {
  it('takes loudness, signed samples, pairs and channels', () => {
    const loud = peakSources([0.1, 0.5])
    expect(loud).toHaveLength(1)
    expect([...loud[0]!.levels[0]!.min].map((v) => +v.toFixed(2))).toEqual([-0.1, -0.5])
    const signed = peakSources([-0.5, 0.25])[0]!.levels[0]!
    expect([...signed.min]).toEqual([-0.5, 0.25])
    expect(peakSources({ min: [-1], max: [1] })).toHaveLength(1)
    expect(peakSources([[0.1], [0.2]])).toHaveLength(2)
    expect(peakSources([{ min: [-1], max: [1] }, { min: [-1], max: [1] }])).toHaveLength(2)
    expect(peakSources(new Float32Array([0.1, 0.2]))).toHaveLength(1)
    for (const none of [null, undefined, [], [[]]]) expect(peakSources(none as never)).toEqual([])
  })

  it('mixes channels and finds the loudest', () => {
    const [a, b] = peakSources([[0.1, 0.8], [0.5, 0.2]])
    const pick = (s: typeof a) => peaksInRange(s!, 0, 2, 2)
    expect([...mixPeaks([pick(a), pick(b)]).max].map((v) => +v.toFixed(1))).toEqual([0.5, 0.8])
    expect(mixPeaks([]).max.length).toBe(0)
    expect(loudest([a!, b!])).toBeCloseTo(0.8)
    expect(loudest([])).toBe(0)
  })
})

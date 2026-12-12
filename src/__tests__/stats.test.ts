import { describe, expect, it } from 'vitest'
import {
  binCount,
  boxPlotStats,
  histogram,
  histogramEdges,
  mean,
  median,
  mode,
  normalPdf,
  quantile,
  sortedValues,
  standardDeviation,
  statsSummary,
} from '../composables/stats'

describe('stats engine', () => {
  it('summarizes a sample (sample sd, type-7 quartiles like spreadsheets)', () => {
    const s = statsSummary([2, 4, 4, 4, 5, 5, 7, 9])
    expect(s.n).toBe(8)
    expect(s.sum).toBe(40)
    expect(s.mean).toBe(5)
    expect(s.median).toBe(4.5)
    expect(s.mode).toEqual([4])
    expect(s.min).toBe(2)
    expect(s.max).toBe(9)
    expect(s.range).toBe(7)
    // Population sd is 2; the sample sd divides by n − 1
    expect(s.variance).toBeCloseTo(32 / 7, 12)
    expect(s.sd).toBeCloseTo(Math.sqrt(32 / 7), 12)
    // =QUARTILE.INC({2,4,4,4,5,5,7,9},1) = 4, ,3) = 5.5
    expect(s.q1).toBe(4)
    expect(s.q3).toBe(5.5)
    expect(s.iqr).toBe(1.5)
  })

  it('drops non-finite values and handles empty and single samples', () => {
    expect(sortedValues([3, NaN, 1, Infinity, null, undefined, 2])).toEqual([1, 2, 3])
    const empty = statsSummary([])
    expect(empty.n).toBe(0)
    expect(empty.mean).toBeNaN()
    expect(empty.mode).toEqual([])
    const one = statsSummary([7])
    expect(one).toMatchObject({ n: 1, mean: 7, median: 7, sd: 0, q1: 7, q3: 7, min: 7, max: 7 })
  })

  it('gives every tied mode, and none when nothing repeats', () => {
    expect(mode([1, 2, 2, 3, 3])).toEqual([2, 3])
    expect(mode([1, 2, 3])).toEqual([])
  })

  it('exposes the single statistics and quantiles', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5)
    expect(median([5, 1, 3])).toBe(3)
    expect(quantile([1, 2, 3, 4, 5], 0.9)).toBeCloseTo(4.6)
    expect(quantile([10, 20], 0)).toBe(10)
    expect(standardDeviation([1, 1, 1])).toBe(0)
  })

  it('keeps the digits of a large offset (two-pass variance)', () => {
    const s = statsSummary([1e9 + 4, 1e9 + 7, 1e9 + 13, 1e9 + 16])
    expect(s.variance).toBeCloseTo(30, 6)
  })

  it('draws the normal density', () => {
    expect(normalPdf(0, 0, 1)).toBeCloseTo(0.3989423, 6)
    expect(normalPdf(1, 1, 2)).toBeCloseTo(0.3989423 / 2, 6)
    expect(normalPdf(0, 0, 0)).toBeNaN()
  })
})

describe('histogram', () => {
  const data = [1, 2, 2, 3, 3, 3, 4, 4, 5, 9.5]

  it('picks a bin count by rule', () => {
    const sorted = sortedValues(data)
    expect(binCount(sorted, 'sturges')).toBe(Math.ceil(Math.log2(10)) + 1)
    expect(binCount(sorted, 'auto')).toBeGreaterThanOrEqual(binCount(sorted, 'sturges'))
    expect(binCount([4, 4, 4])).toBe(1)
  })

  it('rounds the edges to nice steps covering the data', () => {
    const edges = histogramEdges(data, { bins: 5 })
    expect(edges[0]).toBeLessThanOrEqual(1)
    expect(edges.at(-1)).toBeGreaterThanOrEqual(9.5)
    const w = edges[1]! - edges[0]!
    expect([1, 2, 5]).toContain(w)
    for (let i = 1; i < edges.length; i++) expect(edges[i]! - edges[i - 1]!).toBeCloseTo(w, 9)
  })

  it('writes decimal edges without float noise', () => {
    const edges = histogramEdges([0, 0.95], { bins: 10 })
    expect(edges).toContain(0.3)
    expect(edges).not.toContain(0.30000000000000004)
  })

  it('counts every value once, the last bin including its end', () => {
    const bins = histogram(data, { bins: [0, 2, 4, 10] })
    expect(bins.map((b) => b.count)).toEqual([1, 5, 4])
    expect(bins.reduce((a, b) => a + b.count, 0)).toBe(data.length)
    expect(histogram([10], { bins: [0, 5, 10] })[1]!.count).toBe(1)
  })

  it('gives densities whose areas add up to 1', () => {
    const bins = histogram(data, { bins: 4 })
    const area = bins.reduce((a, b) => a + b.density * (b.x1 - b.x0), 0)
    expect(area).toBeCloseTo(1, 9)
    expect(bins.reduce((a, b) => a + b.fraction, 0)).toBeCloseTo(1, 9)
  })

  it('leaves out values outside fixed bounds, and splits evenly without nice', () => {
    const bins = histogram(data, { bins: 2, min: 2, max: 4, nice: false })
    expect(bins.map((b) => [b.x0, b.x1])).toEqual([[2, 3], [3, 4]])
    expect(bins.map((b) => b.count)).toEqual([2, 5])
  })

  it('puts a constant sample in one bin', () => {
    expect(histogram([3, 3, 3])).toEqual([{ x0: 2.5, x1: 3.5, count: 3, fraction: 1, density: 1 }])
    expect(histogram([])).toEqual([])
  })
})

describe('boxPlotStats', () => {
  it('finds Tukey whiskers and outliers', () => {
    const b = boxPlotStats([1, 2, 3, 4, 5, 6, 7, 8, 30])
    expect(b.q1).toBe(3)
    expect(b.q3).toBe(7)
    expect(b.median).toBe(5)
    // Fences 3 − 6 = −3 and 7 + 6 = 13
    expect(b.lowerWhisker).toBe(1)
    expect(b.upperWhisker).toBe(8)
    expect(b.outliers).toEqual([30])
    expect(b.mean).toBeCloseTo(66 / 9)
  })

  it('stretches to min and max with minmax, and takes another k', () => {
    const data = [1, 2, 3, 4, 5, 6, 7, 8, 30]
    expect(boxPlotStats(data, 'minmax')).toMatchObject({ lowerWhisker: 1, upperWhisker: 30, outliers: [] })
    expect(boxPlotStats(data, 10).outliers).toEqual([])
  })

  it('returns NaN numbers for no data', () => {
    const b = boxPlotStats([])
    expect(b.n).toBe(0)
    expect(b.median).toBeNaN()
    expect(b.outliers).toEqual([])
  })
})

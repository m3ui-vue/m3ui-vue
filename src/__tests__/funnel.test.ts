import { describe, expect, it } from 'vitest'
import { funnelBands, funnelData, funnelPath, funnelSeries, funnelStacks, funnelWidths, roundedPolygon } from '../composables/_funnel'

describe('funnelData', () => {
  it('works out conversion and drop-off', () => {
    const [a, b, c] = funnelData([{ label: 'A', value: 200 }, { label: 'B', value: 50 }, { label: 'C', value: 60 }])
    expect(a).toMatchObject({ fromPrevious: null, fromFirst: 1, dropOff: 0, previous: null })
    expect(b).toMatchObject({ fromPrevious: 0.25, fromFirst: 0.25, dropOff: 150 })
    expect(c).toMatchObject({ fromPrevious: 1.2, fromFirst: 0.3, dropOff: -10 })
  })
  it('has no conversion from an empty stage, and takes bad values as 0', () => {
    const [a, b, c] = funnelData([{ label: 'A', value: 0 }, { label: 'B', value: NaN }, { label: 'C', value: -3 }])
    expect(a!.fromFirst).toBeNull()
    expect(b).toMatchObject({ value: 0, fromPrevious: null })
    expect(c!.value).toBe(0)
  })
  it('adds up the segments, or leaves the rest to the stage', () => {
    const segments = [{ label: 'x', value: 30 }, { label: 'y', value: 10 }]
    const [sum, more, less] = funnelData([{ label: 'A', segments }, { label: 'B', value: 80, segments }, { label: 'C', value: 5, segments }])
    expect(sum!.value).toBe(40)
    expect(more!.segments.map((s) => s.share)).toEqual([0.375, 0.125])
    expect(less!.value).toBe(40)
  })
  it('lists the series once, with their color', () => {
    const stages = funnelData([{ label: 'A', segments: [{ label: 'x', value: 1 }] }, { label: 'B', segments: [{ label: 'y', value: 1 }, { label: 'x', value: 1, color: 'error' }] }])
    expect(funnelSeries(stages)).toEqual([{ label: 'x', color: 'error' }, { label: 'y', color: undefined }])
  })
})

describe('funnel shapes', () => {
  it('tapers to the next stage, or stays straight', () => {
    expect(funnelWidths([100, 50, 20], 100, 'tapered')).toEqual([[1, 0.5], [0.5, 0.2], [0.2, 0.2]])
    expect(funnelWidths([100, 50], 100, 'bars')).toEqual([[1, 1], [0.5, 0.5]])
    expect(funnelWidths([0, 0], 0, 'smooth')).toEqual([[0, 0], [0, 0]])
  })
  it('ends a stage with the make-up of the next one', () => {
    const [a, b] = funnelData([
      { label: 'A', segments: [{ label: 'x', value: 50 }, { label: 'y', value: 50 }] },
      { label: 'B', segments: [{ label: 'x', value: 10 }] },
    ])
    expect(funnelStacks(a!, b, 'tapered').get('0:x')).toEqual([0, 0.5, 0, 1])
    expect(funnelStacks(a!, b, 'tapered').get('0:y')).toEqual([0.5, 1, 1, 1])
    expect(funnelStacks(a!, b, 'bars').get('0:y')).toEqual([0.5, 1, 0.5, 1])
  })
  it('splits the length', () => {
    expect(funnelBands(2, 100, 10)).toEqual([[0, 45], [55, 100]])
    expect(funnelBands(0, 100, 10)).toEqual([])
    // Gaps never eat more than half of it
    expect(funnelBands(3, 100, 90)[0]![1]).toBeCloseTo(100 / 6)
  })
  it('draws both ways', () => {
    expect(funnelPath(0, 10, 0, 20, 5, 15, { smooth: true })).toBe('M0,0C5.00,0 5.00,5.00 10.00,5.00L10.00,15.00C5.00,15.00 5.00,20.00 0,20.00Z')
    expect(funnelPath(0, 10, 0, 20, 5, 15, { smooth: true, vertical: true })).toContain('M0,0C0,5.00')
    expect(roundedPolygon([[0, 0], [0, 0], [0, 0]], 4)).not.toContain('NaN')
  })
})

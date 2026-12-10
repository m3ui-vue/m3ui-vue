import { describe, expect, it } from 'vitest'
import {
  formatCoord, formatTick, mapper, niceStep, piStep, runsToPath, sampleCartesian, sampleParametric, ticks,
  type PlotView,
} from '../composables/_plotSampling'

const view: PlotView = { xMin: -1, xMax: 1, yMin: -5, yMax: 5 }
const m = mapper(view, 200, 100)

describe('_plotSampling (MFunctionPlot)', () => {
  it('maps view coordinates to pixels, y pointing down', () => {
    expect(m.sx(-1)).toBe(0)
    expect(m.sx(0)).toBe(100)
    expect(m.sx(1)).toBe(200)
    expect(m.sy(0)).toBe(50)
    expect(m.sy(5)).toBe(0)
    expect(m.sy(-5)).toBe(100)
  })

  it('samples a smooth function as one run spanning the view', () => {
    const runs = sampleCartesian((x) => x * x, view, m)
    expect(runs).toHaveLength(1)
    const run = runs[0]!
    expect(run[0]![0]).toBeCloseTo(0)
    expect(run.at(-1)![0]).toBeCloseTo(200)
    // Two samples per pixel at least
    expect(run.length).toBeGreaterThanOrEqual(400)
  })

  it('breaks the curve at a pole instead of joining both branches', () => {
    const runs = sampleCartesian((x) => 1 / x, view, m)
    expect(runs).toHaveLength(2)
    expect(runs[0]!.every(([x]) => x <= 100)).toBe(true)
    expect(runs[1]!.every(([x]) => x >= 100)).toBe(true)
  })

  it('keeps a steep but continuous line joined', () => {
    // Jumps more than the whole y span between samples, but the midpoint lies between them
    expect(sampleCartesian((x) => 5000 * x, view, m)).toHaveLength(1)
  })

  it('skips where the function is undefined and honours a domain', () => {
    const sqrt = sampleCartesian(Math.sqrt, view, m)
    expect(sqrt).toHaveLength(1)
    expect(sqrt[0]![0]![0]).toBeGreaterThanOrEqual(99)
    const dom = sampleCartesian((x) => x, view, m, [0, 0.5])
    expect(dom[0]![0]![0]).toBeCloseTo(100)
    expect(dom[0]!.at(-1)![0]).toBeCloseTo(150)
    expect(sampleCartesian((x) => x, view, m, [2, 3])).toEqual([])
  })

  it('clamps points heading to infinity near the view', () => {
    const runs = sampleCartesian((x) => Math.exp(1000 * x), view, m)
    for (const run of runs) for (const [, y] of run) expect(Math.abs(y)).toBeLessThanOrEqual(500)
  })

  it('samples a parametric circle as one closed run', () => {
    const v: PlotView = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }
    const mm = mapper(v, 400, 400)
    const runs = sampleParametric(Math.cos, Math.sin, [0, 2 * Math.PI], mm, v)
    expect(runs).toHaveLength(1)
    const run = runs[0]!
    expect(run[0]![0]).toBeCloseTo(run.at(-1)![0], 3)
    expect(run[0]![1]).toBeCloseTo(run.at(-1)![1], 3)
    // Every point lies on the circle (radius 100 px around the center)
    for (const [x, y] of run) expect(Math.hypot(x - 200, y - 200)).toBeCloseTo(100, 0)
    // Consecutive points are close on screen (subdivided)
    for (let i = 1; i < run.length; i++) expect(Math.hypot(run[i]![0] - run[i - 1]![0], run[i]![1] - run[i - 1]![1])).toBeLessThan(4)
  })

  it('a parametric curve breaks where it is undefined', () => {
    const v: PlotView = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }
    const runs = sampleParametric((t) => t, (t) => (Math.abs(t) < 0.2 ? NaN : 1), [-1, 1], mapper(v, 100, 100), v)
    expect(runs).toHaveLength(2)
  })

  it('writes runs as an SVG path with one move per run', () => {
    expect(runsToPath([[[0, 0], [1.25, 2]], [[5, 5], [6, 6]]])).toBe('M0.0,0.0L1.3,2.0M5.0,5.0L6.0,6.0')
    expect(runsToPath([])).toBe('')
  })

  it('picks 1-2-5 tick steps', () => {
    expect(niceStep(10, 5)).toBe(2)
    expect(niceStep(100, 10)).toBe(10)
    expect(niceStep(1, 4)).toBeCloseTo(0.2)
    expect(niceStep(7, 1)).toBe(5)
    expect(niceStep(9, 1)).toBe(10)
  })

  it('picks steps in fractions of π', () => {
    expect(piStep(2 * Math.PI, 4)).toBeCloseTo(Math.PI / 2)
    expect(piStep(Math.PI, 12)).toBeCloseTo(Math.PI / 12)
    expect(piStep(40 * Math.PI, 4)).toBeCloseTo(10 * Math.PI)
  })

  it('lists ticks within the range, and none when there would be too many', () => {
    expect(ticks(-1, 1, 0.5)).toEqual([-1, -0.5, 0, 0.5, 1])
    expect(ticks(0.1, 0.9, 1)).toEqual([])
    expect(ticks(0, 1000, 1)).toEqual([])
  })

  it('formats tick labels with a real minus and as multiples of π', () => {
    expect(formatTick(0.5, 0.5)).toBe('0.5')
    expect(formatTick(-2, 1)).toBe('−2')
    expect(formatTick(1e-12, 1)).toBe('0')
    expect(formatTick(2e7, 1e7)).toBe('2.0e+7')
    expect(formatTick(Math.PI / 2, Math.PI / 2, true)).toBe('π/2')
    expect(formatTick(-Math.PI, Math.PI, true)).toBe('−π')
    expect(formatTick(2 * Math.PI, Math.PI, true)).toBe('2π')
    expect(formatTick((3 * Math.PI) / 4, Math.PI / 4, true)).toBe('3π/4')
    // Not a small fraction of π: a plain number
    expect(formatTick(1, 1, true)).toBe('1')
  })

  it('formats trace coordinates to about a pixel, trimming zeros', () => {
    expect(formatCoord(1.23456, 0.01)).toBe('1.23')
    expect(formatCoord(2.5, 0.001)).toBe('2.5')
    expect(formatCoord(100, 0.1)).toBe('100')
    expect(formatCoord(-3, 1)).toBe('−3')
    expect(formatCoord(-0.0001, 0.01)).toBe('0')
    expect(formatCoord(NaN, 1)).toBe('—')
    expect(formatCoord(Infinity, 1)).toBe('—')
  })
})

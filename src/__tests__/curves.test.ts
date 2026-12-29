import { describe, expect, it } from 'vitest'
import {
  createCurve, curvePath, curveValueAt, easingToLinear, formatCubicBezier, parseCubicBezier, sampleCurve, sampledAt,
  sortCurvePoints, springCurve, springToLinear,
} from '../composables/curves'
import { cubicBezier, motionSprings } from '../composables/motion'

/** Evaluates a CSS linear() string */
function linearAt(css: string, t: number) {
  const stops = css.slice('linear('.length, -1).split(', ').map((s, i, all) => {
    const [v, p] = s.split(' ')
    return { v: Number(v), p: p ? parseFloat(p) / 100 : i === 0 ? 0 : i === all.length - 1 ? 1 : NaN }
  })
  const i = Math.max(1, stops.findIndex((s) => s.p >= t))
  const a = stops[i - 1]!
  const b = stops[i]!
  return a.v + ((b.v - a.v) * (t - a.p)) / (b.p - a.p)
}

describe('cubic-bezier strings', () => {
  it('reads cubic-bezier() and the keywords', () => {
    expect(parseCubicBezier('cubic-bezier(0.2, 0, 0, 1)')).toEqual([0.2, 0, 0, 1])
    expect(parseCubicBezier('  CUBIC-BEZIER( .34,1.56 , 0.64,1 );')).toEqual([0.34, 1.56, 0.64, 1])
    expect(parseCubicBezier('cubic-bezier(0,-6e-1,1,+2)')).toEqual([0, -0.6, 1, 2])
    expect(parseCubicBezier('ease-in-out')).toEqual([0.42, 0, 0.58, 1])
    expect(parseCubicBezier('linear')).toEqual([0, 0, 1, 1])
  })

  it('refuses what CSS would', () => {
    for (const bad of ['', 'constructor', 'cubic-bezier(1.2, 0, 0, 1)', 'cubic-bezier(0, 0, -0.1, 1)', 'cubic-bezier(0, 0, 1)',
      'cubic-bezier(0, 0, 1, 1, 1)', 'cubic-bezier(0, 0, 1, )', 'cubic-bezier(a, 0, 1, 1)', 'cubic-bezier(0 0 1 1)', 'linear(0, 1)', 'steps(4)']) {
      expect(parseCubicBezier(bad), bad).toBeNull()
    }
  })

  it('writes one back, with x kept valid', () => {
    expect(formatCubicBezier([0.34, 1.56, 0.64, 1])).toBe('cubic-bezier(0.34, 1.56, 0.64, 1)')
    expect(formatCubicBezier([-0.2, -0.0001, 1.3, 1.23456])).toBe('cubic-bezier(0, 0, 1, 1.235)')
  })

  it('never hands out its own keyword array', () => {
    parseCubicBezier('ease')![0] = 9
    expect(parseCubicBezier('ease')).toEqual([0.25, 0.1, 0.25, 1])
  })
})

describe('linear()', () => {
  it('stays within the tolerance of the easing, with few stops', () => {
    const ease = cubicBezier(0.2, 0, 0, 1)
    const css = easingToLinear(ease, { tolerance: 0.005 })
    expect(css.split(',').length).toBeLessThan(25)
    for (let i = 0; i <= 100; i++) expect(Math.abs(linearAt(css, i / 100) - ease(i / 100))).toBeLessThan(0.01)
    expect(easingToLinear((t) => t)).toBe('linear(0, 1)')
  })

  it('turns a spring into an easing and its duration', () => {
    const { easing, duration } = springToLinear(motionSprings.expressive.fastSpatial)
    const curve = springCurve(motionSprings.expressive.fastSpatial)
    expect(easing).toMatch(/^linear\(0, .+, 1\)$/)
    expect(duration).toBe(Math.round(curve.duration))
    // dampingRatio 0.6 overshoots by exp(-πζ/√(1-ζ²)) ≈ 9.5%; a little less in the library's 4ms integration
    expect(curve.overshoot).toBeGreaterThan(0.075)
    expect(curve.overshoot).toBeLessThan(0.1)
    expect(linearAt(easing, 0.5)).toBeCloseTo(sampledAt(curve.values, 0.5), 2)
  })

  it('survives springs that never settle or make no sense', () => {
    for (const s of [{ dampingRatio: 0, stiffness: 100 }, { dampingRatio: 50, stiffness: 1e9 }, { dampingRatio: NaN, stiffness: NaN }]) {
      const c = springCurve(s)
      expect(c.values.every((v) => Number.isFinite(v) && Math.abs(v) < 3)).toBe(true)
      expect(c.duration).toBeLessThanOrEqual(10001)
    }
  })
})

describe('curves through points', () => {
  const s = [{ x: 0, y: 0 }, { x: 0.25, y: 0.1 }, { x: 0.75, y: 0.9 }, { x: 1, y: 1 }]

  it('passes through its points and holds the ends', () => {
    for (const mode of ['monotone', 'linear'] as const) {
      const f = createCurve(s, mode)
      for (const p of s) expect(f(p.x)).toBeCloseTo(p.y, 10)
      expect(f(-5)).toBe(0)
      expect(f(5)).toBe(1)
      expect(f(NaN)).toBe(0)
    }
    expect(curveValueAt(s, 0.5, 'linear')).toBeCloseTo(0.5)
  })

  it('never overshoots or turns back between points', () => {
    const f = createCurve([{ x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.12, y: 1 }, { x: 0.8, y: 1 }, { x: 1, y: 1 }])
    let last = -1e-12
    for (let i = 0; i <= 1000; i++) {
      const v = f(i / 1000)
      expect(v).toBeGreaterThanOrEqual(last - 1e-9)
      expect(v).toBeLessThanOrEqual(1 + 1e-9)
      last = v
    }
  })

  it('takes points in any order, broken, repeated or missing', () => {
    expect(sortCurvePoints([{ x: 1, y: 1 }, { x: NaN, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 2 }])).toEqual([{ x: 0, y: 0 }, { x: 1, y: 2 }])
    expect(curveValueAt([], 3)).toBe(0)
    expect(curveValueAt([{ x: 1, y: 7 }], 3)).toBe(7)
  })

  it('makes a lookup table over a domain', () => {
    const lut = sampleCurve([{ x: 0, y: 255 }, { x: 255, y: 0 }], 256, { domain: [0, 255] })
    expect(lut).toHaveLength(256)
    expect(lut[0]).toBe(255)
    expect(lut[100]).toBeCloseTo(155)
    expect(sampleCurve(s, 1)).toEqual([0])
    expect(sampleCurve(s, 0)).toEqual([])
  })

  it('draws the same curve it computes', () => {
    const d = curvePath(s, 'monotone', (x) => x * 100, (y) => y * 100)
    expect(d.match(/C/g)).toHaveLength(3)
    // The middle of the second segment: a bezier at t = 0.5 is (p0 + 3p1 + 3p2 + p3) / 8
    const n = d.split(/[MC, ]/).filter(Boolean).map(Number)
    const seg = n.slice(6, 14)
    const mid = (seg[1]! + 3 * seg[3]! + 3 * seg[5]! + seg[7]!) / 8
    expect(mid / 100).toBeCloseTo(curveValueAt(s, 0.5), 3)
    expect(curvePath([], 'linear', (x) => x, (y) => y)).toBe('')
  })
})

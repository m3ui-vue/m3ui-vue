import { describe, expect, it } from 'vitest'
import { formatClock, formatTimecode, roundTime, rulerSteps, snapDelta, timeTicks, toFrame } from '../composables/_timeRuler'

describe('time formats', () => {
  it('writes clocks, carrying what rounds up', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65.4)).toBe('1:05')
    expect(formatClock(59.999, 1)).toBe('1:00.0')
    expect(formatClock(1.05, 2)).toBe('0:01.05')
    expect(formatClock(3725)).toBe('1:02:05')
    expect(formatClock(5, 0, true)).toBe('0:00:05')
    expect(formatClock(NaN)).toBe('0:00')
    expect(formatClock(-3)).toBe('0:00')
  })

  it('writes timecodes, also at fractional rates', () => {
    expect(formatTimecode(1.5, 24)).toBe('0:01:12')
    expect(formatTimecode(60, 30)).toBe('1:00:00')
    expect(formatTimecode(30 / 29.97, 29.97)).toBe('0:01:00')
  })

  it('snaps to frames and cuts noise', () => {
    expect(toFrame(0.51, 24)).toBe(0.5)
    expect(toFrame(0.1 + 0.2)).toBe(0.3)
    expect(roundTime(-1e-9)).toBe(0)
    expect(Object.is(roundTime(-1e-9), 0)).toBe(true)
  })
})

describe('ruler', () => {
  it('keeps labels apart on round steps at any zoom', () => {
    for (const pps of [0.001, 0.05, 1, 7, 50, 333, 2000, 40000]) {
      const { major, minor } = rulerSteps(pps, 72)
      if (pps > 0.001) expect(major * pps).toBeGreaterThanOrEqual(72)
      expect(Math.abs(major / minor - Math.round(major / minor))).toBeLessThan(1e-9)
    }
    expect(rulerSteps(100, 72).major).toBe(1)
    expect(rulerSteps(10, 72).major).toBe(10)
  })

  it('steps by whole frames that divide the second', () => {
    expect(rulerSteps(24 * 40, 72, 'frames', 24).major * 24).toBeCloseTo(2)
    expect(rulerSteps(24 * 8, 72, 'frames', 24).major * 24).toBeCloseTo(12)
    expect(rulerSteps(10, 72, 'timecode', 24).major).toBe(10)
    // Minor divisions are whole frames too
    for (const pps of [10, 100, 300, 900, 2000]) {
      const n = rulerSteps(pps, 72, 'frames', 30).minor * 30
      expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9)
    }
  })

  it('gives the ticks in view, cut to the duration', () => {
    const ticks = timeTicks({ from: -5, to: 100, duration: 12, pxPerSecond: 20 })
    expect(ticks[0]).toEqual({ time: 0, label: '0:00', major: true })
    expect(ticks.at(-1)!.time).toBe(12)
    expect(ticks.filter((x) => x.major).map((x) => x.label)).toEqual(['0:00', '0:05', '0:10'])
    expect(timeTicks({ from: 0, to: 0, duration: 0, pxPerSecond: 0 }).length).toBeLessThanOrEqual(1)
    // The one at the very end has no room for its label
    expect(timeTicks({ from: 0, to: 2, duration: 2, pxPerSecond: 80, fps: 24, unit: 'frames' }).filter((x) => x.major).map((x) => x.label)).toEqual(['0', '24', ''])
    expect(timeTicks({ from: 0, to: 1, duration: 1, pxPerSecond: 100, format: (s) => `${s}s` })[0]!.label).toBe('0s')
  })

  it('snaps several times by the closest one', () => {
    expect(snapDelta([1, 3], [1.2, 3.05], 0.3)!.target).toBe(3.05)
    expect(snapDelta([1], [2], 0.3)).toBeNull()
    expect(snapDelta([1], [], 1)).toBeNull()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_MS, playSamples, sampleAt, sampleSpring, samplesDuration, springTrack } from '../composables/_springAnimation'
import { createPausableTimers } from '../composables/_pausableTimers'

const bouncy = { dampingRatio: 0.6, stiffness: 800 }
const critical = { dampingRatio: 1, stiffness: 3800 }

describe('_springAnimation', () => {
  it('samples a spring at 60Hz from its start to exactly its target', () => {
    const s = sampleSpring(0, 1, 0, critical, 0.001)
    expect(SAMPLE_MS).toBeCloseTo(16.667, 2)
    expect(s[0]).toBe(0)
    expect(s.at(-1)).toBe(1)
    // A critically damped spring never overshoots and only moves forward
    for (let i = 1; i < s.length; i++) {
      expect(s[i]!).toBeGreaterThanOrEqual(s[i - 1]!)
      expect(s[i]!).toBeLessThanOrEqual(1)
    }
    // A stiff spring stays stable (substeps) and settles fast
    expect(s.length).toBeLessThan(30)
  })

  it('an underdamped spring overshoots; a release velocity carries it', () => {
    expect(Math.max(...sampleSpring(0, 1, 0, bouncy, 0.001))).toBeGreaterThan(1.05)
    const thrown = sampleSpring(0, 0, 10, critical, 0.001)
    expect(thrown[1]!).toBeGreaterThan(0)
    expect(thrown.at(-1)).toBe(0)
  })

  it('positionOnly stops as soon as it is close, without waiting for it to slow', () => {
    const full = sampleSpring(0, 100, 0, bouncy, 1)
    const pos = sampleSpring(0, 100, 0, bouncy, 1, { positionOnly: true })
    expect(pos.length).toBeLessThanOrEqual(full.length)
  })

  it('sampleAt interpolates between frames and clamps at both ends', () => {
    const s = [0, 10, 20]
    expect(sampleAt(s, 0)).toBe(0)
    expect(sampleAt(s, SAMPLE_MS / 2)).toBeCloseTo(5)
    expect(sampleAt(s, SAMPLE_MS * 1.5)).toBeCloseTo(15)
    expect(sampleAt(s, 10_000)).toBe(20)
    expect(sampleAt(s, -5)).toBe(0)
    expect(sampleAt(s, null)).toBe(0)
    expect(samplesDuration(s)).toBeCloseTo(2 * SAMPLE_MS)
    expect(samplesDuration([1])).toBe(0)
  })

  it('playSamples: nothing to play without an element, the API or two samples', () => {
    expect(playSamples(null, [0, 1], (v) => ({ opacity: v }))).toBeNull()
    const el = document.createElement('div')
    expect(playSamples(el, [1], (v) => ({ opacity: v }))).toBeNull()
    const animate = vi.fn(() => ({ finished: Promise.resolve() }) as unknown as Animation)
    ;(el as unknown as { animate: typeof animate }).animate = animate
    playSamples(el, [0, 0.5, 1], (v) => ({ opacity: String(v) }), 40)
    expect(animate).toHaveBeenCalledWith(
      [{ opacity: '0' }, { opacity: '0.5' }, { opacity: '1' }],
      { duration: 2 * SAMPLE_MS, delay: 40, easing: 'linear' },
    )
  })

  it('springTrack retargets from where it is, and snaps', () => {
    const track = springTrack(0, () => critical, 0.001)
    expect(track.value).toBe(0)
    const s = track.to(1)
    expect(s[0]).toBe(0)
    expect(track.target).toBe(1)
    // Not playing: the value is the target
    expect(track.value).toBe(1)
    // Mid-flight: reads the running animation's time
    track.playing({ playState: 'running', currentTime: SAMPLE_MS * 2, cancel: () => {} } as unknown as Animation)
    expect(track.value).toBeCloseTo(s[2]!)
    const back = track.to(0)
    expect(back[0]).toBeCloseTo(s[2]!)
    track.snap(5)
    expect(track.value).toBe(5)
  })
})

describe('_pausableTimers', () => {
  afterEach(() => vi.useRealTimers())

  it('fires after the delay, not counting time spent paused', () => {
    vi.useFakeTimers()
    const t = createPausableTimers()
    const cb = vi.fn()
    t.set(1, 1000, cb)
    vi.advanceTimersByTime(600)
    t.pause()
    vi.advanceTimersByTime(5000)
    expect(cb).not.toHaveBeenCalled()
    t.resume()
    vi.advanceTimersByTime(399)
    expect(cb).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(cb).toHaveBeenCalledOnce()
  })

  it('a timer set while paused waits for resume; clear and re-set cancel the old one', () => {
    vi.useFakeTimers()
    const t = createPausableTimers()
    const a = vi.fn()
    const b = vi.fn()
    t.pause()
    t.set(1, 100, a)
    vi.advanceTimersByTime(1000)
    expect(a).not.toHaveBeenCalled()
    t.resume()
    vi.advanceTimersByTime(100)
    expect(a).toHaveBeenCalledOnce()

    t.set(2, 100, a)
    t.set(2, 300, b)
    vi.advanceTimersByTime(200)
    expect(a).toHaveBeenCalledOnce()
    t.clear(2)
    vi.advanceTimersByTime(500)
    expect(b).not.toHaveBeenCalled()
    // pause/resume twice are no-ops
    t.resume()
    t.pause()
    t.pause()
    t.resume()
  })
})

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MProgressBar from '../components/MProgressBar.vue'
import MCircleProgressBar from '../components/MCircleProgressBar.vue'
import { wavePath, waveOffset } from '../composables/_wavePath'

// Checked against androidx ProgressIndicator.kt, WavyProgressIndicator.kt, internal/LinearWavyProgressModifiers.kt,
// internal/CircularWavyProgressModifiers.kt and Linear/CircularProgressIndicatorTokens.kt

let now = 0
let frames: FrameRequestCallback[] = []
const step = (ms: number, every = 16) => {
  for (let t = 0; t < ms; t += every) {
    now += every
    const run = frames
    frames = []
    run.forEach((f) => f(now))
  }
}
beforeEach(() => {
  now = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { frames.push(f); return frames.length })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// Anchor points (end of each Q/L/C/A command) of a path
const anchors = (d: string) =>
  [...d.matchAll(/([MLQCA])([^MLQCAZ]*)/g)].map(([, , args]) => {
    const n = args!.trim().split(/[ ,]+/).map(Number)
    return { x: n.at(-2)!, y: n.at(-1)! }
  })

describe('_wavePath (Compose quadratic wave)', () => {
  it('peaks at a quarter wavelength, first half-wave down', () => {
    expect(waveOffset(10, 40, 3)).toBeCloseTo(3)
    expect(waveOffset(30, 40, 3)).toBeCloseTo(-3)
    expect(waveOffset(20, 40, 3)).toBeCloseTo(0)
  })
  it('splits at half-waves with exact quadratic pieces', () => {
    const d = wavePath(5, 45, { wavelength: 40, amplitude: 3, base: 5 })
    expect(anchors(d).map((p) => p.x)).toEqual([5, 20, 40, 45])
    // Each piece is the parabola itself: control at twice the peak, midpoint (Bezier t = 0.5) on the wave
    expect(d).toBe('M5,7.25Q12.5,9.5 20,5Q30,-1 40,5Q42.5,6.5 45,7.25')
    expect(0.25 * 5 + 0.5 * -1 + 0.25 * 5).toBeCloseTo(5 + waveOffset(30, 40, 3))
  })
  it('runs vertically with the offsets on x', () => {
    expect(wavePath(0, 20, { wavelength: 40, amplitude: 3, base: 4, vertical: true })).toBe('M4,0Q10,10 4,20')
  })
})

describe('MProgressBar flat (LinearProgressIndicator)', () => {
  it('draws the stop indicator at the end of a determinate track (StopSize 4dp)', () => {
    const stop = mount(MProgressBar, { props: { value: 30 } }).find('[data-stop]')
    expect(stop.exists()).toBe(true)
    expect(stop.attributes('style')).toContain('width: 4px')
    expect(stop.attributes('style')).toContain('right: 0px')
  })
  it('keeps the stop inside a thicker track, inset by the spare height up to 6dp', () => {
    const style = mount(MProgressBar, { props: { value: 30, thickness: 20 } }).find('[data-stop]').attributes('style')!
    expect(style).toContain('width: 4px')
    expect(style).toContain('right: 6px')
  })
  it('opens the gap past the round cap and closes it with no progress', () => {
    const left = (value: number) => (mount(MProgressBar, { props: { value } }).findAll('.bg-\\(--m3-progress-track\\)')[0]!.element as HTMLElement).style.getPropertyValue('--m3-progress-track-start')
    expect(left(40)).toBe('max(0px, calc(40% + min(40%, 8px) - 2px))')
    expect(left(0)).toBe('max(0px, calc(0% + min(0%, 8px) - 2px))')
  })
  it('runs two lines over the track while indeterminate, 1750ms cycle', async () => {
    const w = mount(MProgressBar, { props: { indeterminate: true }, attachTo: document.body })
    await nextTick()
    const active = () => w.find('[data-active]').attributes('d') ?? ''
    step(500)
    expect(active().match(/M/g)?.length).toBe(1)
    step(500)
    // At 1000ms both lines are on the track: two bars, the track around them
    expect(active().match(/M/g)?.length).toBe(2)
    expect(w.find('[data-track]').attributes('d')).toMatch(/L/)
    // Flat: straight lines, no wave
    expect(active()).not.toMatch(/Q/)
    w.unmount()
  })
})

describe('MProgressBar wavy (LinearWavyProgressIndicator)', () => {
  it('is 10px tall (LargeHeight: 4 stroke + 2×3 amplitude) with 40px waves', async () => {
    const w = mount(MProgressBar, { props: { variant: 'wavy', value: 50 }, attachTo: document.body })
    await nextTick()
    expect(w.find('[role=progressbar]').attributes('style')).toContain('height: 10px')
    const pts = anchors(w.find('[data-active]').attributes('d')!)
    expect(pts.map((p) => p.x)).toEqual([2, 20, 40, 60, 80, 100])
    const ys = (w.find('[data-active]').attributes('d')!.match(/Q[\d.]+,(-?[\d.]+)/g) ?? []).map((q) => Number(q.split(',')[1]))
    // Control points sit at twice the amplitude off the middle: 5 ± 6
    expect(Math.max(...ys)).toBeCloseTo(11, 0)
    expect(Math.min(...ys)).toBeCloseTo(-1, 0)
    w.unmount()
  })
  it('moves the wave toward the start at one wavelength per second', async () => {
    const w = mount(MProgressBar, { props: { variant: 'wavy', value: 50 }, attachTo: document.body })
    await nextTick()
    step(256)
    // 15 frames of 16ms after the first: 40px/s × 0.24s = 9.6px, the half-wave boundaries moved from 20, 40…
    // back to 10.4, 30.4…
    const xs = anchors(w.find('[data-active]').attributes('d')!).map((p) => p.x)
    expect(xs[1]).toBeCloseTo(10.4, 1)
    expect(xs[2]).toBeCloseTo(30.4, 1)
    w.unmount()
  })
  it('flattens from 95% (indicatorAmplitude), over 500ms', async () => {
    const w = mount(MProgressBar, { props: { variant: 'wavy', value: 50 }, attachTo: document.body })
    await nextTick()
    await w.setProps({ value: 96 })
    step(250)
    expect(w.find('[data-active]').attributes('d')).toMatch(/Q/)
    step(300)
    const ys = anchors(w.find('[data-active]').attributes('d')!).map((p) => p.y)
    expect(new Set(ys).size).toBe(1)
    w.unmount()
  })
  it('keeps the gap from the bar’s round cap to the track (gap + stroke between ends)', async () => {
    const w = mount(MProgressBar, { props: { variant: 'wavy', value: 50 }, attachTo: document.body })
    await nextTick()
    // Bar ends at 100, the track's cap end at 100 + 4 + 4
    expect(w.find('[data-track]').attributes('d')).toBe('M198.00,5.00L108.00,5.00M2.00,5.00')
    w.unmount()
  })
})

describe('MCircleProgressBar (CircularProgressIndicator / CircularWavyProgressIndicator)', () => {
  const angleOf = (p: { x: number; y: number }, c: number) => ((Math.atan2(p.y - c, p.x - c) * 180) / Math.PI + 90 + 360) % 360
  // Points along the cubics (anchors and each curve's midpoint)
  const radii = (d: string, c: number) => {
    const out: number[] = []
    let px = 0, py = 0
    for (const [, cmd, args] of d.matchAll(/([MC])([^MCZ]*)/g)) {
      const n = args!.trim().split(/[ ,]+/).map(Number)
      if (cmd === 'C') {
        const [x1, y1, x2, y2, x, y] = n as [number, number, number, number, number, number]
        out.push(Math.hypot((px + 3 * x1 + 3 * x2 + x) / 8 - c, (py + 3 * y1 + 3 * y2 + y) / 8 - c))
      }
      px = n.at(-2)!; py = n.at(-1)!
      out.push(Math.hypot(px - c, py - c))
    }
    return out
  }
  const turn = (w: { find: (s: string) => { attributes: (a: string) => string | undefined } }) => parseFloat(w.find('svg g').attributes('transform')!.slice(7))

  it('flat: the track starts gapSize past the arc’s round cap', () => {
    const w = mount(MCircleProgressBar, { props: { variant: 'circle', value: 25 } })
    const start = anchors(w.find('[data-track]').attributes('d')!)[0]!
    // 90° of progress + (4 + 4) / (π·40) of a turn
    expect(angleOf(start, 20)).toBeCloseTo(90 + (8 / (Math.PI * 40)) * 360, 1)
  })
  it('flat indeterminate: no track unless one is asked for', () => {
    expect(mount(MCircleProgressBar, { props: { variant: 'circle', indeterminate: true } }).find('[data-track]').attributes('d')).toBe('')
    expect(mount(MCircleProgressBar, { props: { variant: 'circle', indeterminate: true, trackColor: 'secondary-container' } }).find('[data-track]').attributes('d')).not.toBe('')
  })
  it('flat indeterminate: starts at 3 o’clock with a 10% sweep, 87% at 3000ms', async () => {
    const w = mount(MCircleProgressBar, { props: { variant: 'circle', indeterminate: true }, attachTo: document.body })
    await nextTick()
    const arcLen = () => {
      const [a, b] = anchors(w.find('[data-active]').attributes('d')!)
      const sweep = (angleOf(b!, 20) - angleOf(a!, 20) + 360) % 360
      return /A[\d.]+,[\d.]+ 0 1/.test(w.find('[data-active]').attributes('d')!) ? Math.max(sweep, 360 - sweep) : Math.min(sweep, 360 - sweep)
    }
    expect((angleOf(anchors(w.find('[data-active]').attributes('d')!)[0]!, 20) + turn(w)) % 360).toBeCloseTo(90, 0)
    expect(arcLen()).toBeCloseTo(36, 0)
    step(3008, 16)
    await nextTick()
    expect(arcLen()).toBeCloseTo(0.87 * 360, -1)
    w.unmount()
  })
  it('wavy: one wave per 15px around the ring, dipping inward from the track radius', () => {
    const w = mount(MCircleProgressBar, { props: { value: 50 } })
    const r = radii(w.find('[data-active]').attributes('d')!, 24)
    expect(Math.max(...r)).toBeLessThanOrEqual(22.05)
    expect(Math.max(...r)).toBeGreaterThan(21.5)
    expect(Math.min(...r)).toBeLessThan(20)
  })
  it('wavy: a plain circle from 95%', () => {
    const w = mount(MCircleProgressBar, { props: { value: 96 } })
    const r = radii(w.find('[data-active]').attributes('d')!, 24)
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(0.05)
  })
  it('wavy indeterminate spins a wavy arc', () => {
    const w = mount(MCircleProgressBar, { props: { indeterminate: true } })
    const r = radii(w.find('[data-active]').attributes('d')!, 24)
    expect(Math.max(...r) - Math.min(...r)).toBeGreaterThan(1)
  })
})

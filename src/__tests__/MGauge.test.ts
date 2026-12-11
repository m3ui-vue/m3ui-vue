import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MGauge from '../components/MGauge.vue'
import {
  gaugeAngles, gaugeFraction, gaugePieces, normalizeRanges, rangeAt, signalLevel, tickValues, minorTickValues,
  valueToAngle, trackColorFor, arcPath,
} from '../composables/_gauge'

const thresholds = [{ to: 60, color: 'success', label: 'Normal' }, { to: 85, color: 'warning', label: 'High' }, { color: 'error', label: 'Critical' }]

afterEach(() => {
  delete document.documentElement.dataset.m3Motion
  vi.useRealTimers()
})

describe('gauge math', () => {
  it('maps a value to its angle for each circular variant', () => {
    const arc = gaugeAngles('arc')
    expect(arc).toEqual({ start: -120, sweep: 240 })
    expect(valueToAngle(0, 0, 100, arc.start, arc.sweep)).toBe(-120)
    expect(valueToAngle(50, 0, 100, arc.start, arc.sweep)).toBe(0)
    expect(valueToAngle(100, 0, 100, arc.start, arc.sweep)).toBe(120)
    const semi = gaugeAngles('semicircle')
    expect(valueToAngle(25, 0, 100, semi.start, semi.sweep)).toBe(-45)
    const full = gaugeAngles('full')
    expect(valueToAngle(75, 0, 100, full.start, full.sweep)).toBe(270)
    const custom = gaugeAngles('arc', -135, 270)
    expect(valueToAngle(-10, -20, 20, custom.start, custom.sweep)).toBeCloseTo(-135 + 270 * 0.25)
  })

  it('clamps values outside the scale and handles an empty scale', () => {
    expect(gaugeFraction(150, 0, 100)).toBe(1)
    expect(gaugeFraction(-5, 0, 100)).toBe(0)
    expect(gaugeFraction(5, 10, 10)).toBe(0)
    expect(gaugeFraction(NaN, 0, 100)).toBe(0)
    expect(valueToAngle(999, 0, 100, -90, 180)).toBe(90)
  })

  it('fills range ends in and picks the range a value falls in', () => {
    const r = normalizeRanges(thresholds, 0, 100)
    expect(r.map((x) => [x.from, x.to])).toEqual([[0, 60], [60, 85], [85, 100]])
    expect(rangeAt(r, 0)?.color).toBe('success')
    expect(rangeAt(r, 59.9)?.color).toBe('success')
    expect(rangeAt(r, 60)?.color).toBe('warning')
    expect(rangeAt(r, 85)?.color).toBe('error')
    expect(rangeAt(r, 100)?.color).toBe('error')
    expect(rangeAt(normalizeRanges([{ from: 20, to: 40, color: 'info' }], 0, 100), 10)).toBeUndefined()
  })

  it('tonal tracks follow ProgressIndicatorTokens (secondary-container for primary)', () => {
    expect(trackColorFor('primary')).toBe('var(--color-secondary-container)')
    expect(trackColorFor('warning')).toBe('var(--color-warning-container)')
    expect(trackColorFor('#f00')).toBe('color-mix(in srgb, #f00 24%, transparent)')
  })

  it('leaves the M3 gap between indicator and track, and splits segments by range', () => {
    const base = { length: 100, min: 0, max: 100, ranges: [], segmented: false, activeColor: 'A', trackColor: 'T', tonalSegments: true, gap: 4, thickness: 4, closed: false }
    const plain = gaugePieces({ ...base, fraction: 0.5, fill: true })
    expect(plain).toEqual([
      { kind: 'active', s: 0, e: 50, color: 'A', range: undefined },
      { kind: 'track', s: 50 + 4 + 4, e: 100, color: 'T', range: undefined },
    ])
    // At 0 the indicator is gone and the track is whole
    expect(gaugePieces({ ...base, fraction: 0, fill: true })).toEqual([{ kind: 'track', s: 0, e: 100, color: 'T', range: undefined }])
    const ranges = normalizeRanges(thresholds, 0, 100)
    const seg = gaugePieces({ ...base, ranges, segmented: true, fraction: 0.7, fill: true })
    expect(seg.map((p) => [p.kind, p.range])).toEqual([['active', 0], ['active', 1], ['track', 1], ['track', 2]])
    expect(seg[0]!.e).toBe(60 - 2 - 2)
    expect(seg[1]!.s).toBe(60 + 2 + 2)
    expect(seg[2]!.color).toBe('var(--color-warning-container)')
    // A closed ring gets the gap where the end meets the start
    const ring = gaugePieces({ ...base, fraction: 0.5, fill: true, closed: true })
    expect(ring[1]!.e).toBe(100 - 8)
  })

  it('ticks, minor ticks, signal levels and arc paths', () => {
    expect(tickValues(4, 0, 100)).toEqual([0, 25, 50, 75, 100])
    expect(tickValues([0, 50, 120], 0, 100)).toEqual([0, 50])
    expect(minorTickValues([0, 10, 20], 1)).toEqual([5, 15])
    expect(signalLevel(0, 4)).toBe(0)
    expect(signalLevel(0.5, 4)).toBe(2)
    expect(signalLevel(1, 4)).toBe(4)
    expect(arcPath(50, 50, 40, 0, 90)).toBe('M50.00,10.00A40.00,40.00 0 0 1 90.00,50.00')
  })
})

describe('MGauge', () => {
  it('is a meter with its bounds, value text and name', () => {
    const w = mount(MGauge, { props: { value: 72, unit: '°C', label: 'CPU', ranges: thresholds, locale: 'en-US' } })
    const root = w.get('[role="meter"]')
    expect(root.attributes('aria-valuenow')).toBe('72')
    expect(root.attributes('aria-valuemin')).toBe('0')
    expect(root.attributes('aria-valuemax')).toBe('100')
    expect(root.attributes('aria-valuetext')).toBe('72 °C, High')
    expect(root.attributes('aria-label')).toBe('CPU')
    expect(w.get('[data-gauge-value]').text()).toBe('72°C')
  })

  it('clamps aria-valuenow but shows the real value', () => {
    const w = mount(MGauge, { props: { value: 130, max: 120, locale: 'en-US' } })
    expect(w.attributes('aria-valuenow')).toBe('120')
    expect(w.get('[data-gauge-value]').text()).toBe('130')
  })

  it('colors the indicator with the range at the value', () => {
    const w = mount(MGauge, { props: { value: 90, ranges: thresholds } })
    expect((w.get('[data-gauge-piece="active"]').element as SVGElement).style.stroke).toBe('var(--color-error)')
    const ok = mount(MGauge, { props: { value: 10, ranges: thresholds } })
    expect((ok.get('[data-gauge-piece="active"]').element as SVGElement).style.stroke).toBe('var(--color-success)')
    expect((ok.get('[data-gauge-piece="track"]').element as SVGElement).style.stroke).toBe('var(--color-secondary-container)')
  })

  it('splits the track by range with rangeDisplay track; a needle-only gauge shows the colors themselves', () => {
    const w = mount(MGauge, { props: { value: 50, ranges: thresholds, rangeDisplay: 'track', indicator: 'needle' } })
    expect(w.findAll('[data-gauge-piece="active"]')).toHaveLength(0)
    const tracks = w.findAll('[data-gauge-piece="track"]').map((p) => (p.element as SVGElement).style.stroke)
    expect(tracks).toEqual(['var(--color-success)', 'var(--color-warning)', 'var(--color-error)'])
    expect(w.find('[data-gauge-needle]').attributes('transform')).toMatch(/^rotate\(0\.00 /)
  })

  it('points the needle at the value on a semicircle', () => {
    const w = mount(MGauge, { props: { value: 25, variant: 'semicircle', indicator: 'both' } })
    expect(w.get('[data-gauge-needle]').attributes('transform')).toMatch(/^rotate\(-45\.00 /)
  })

  it('draws ticks and formatted labels', () => {
    const w = mount(MGauge, { props: { value: 10, ticks: 4, minorTicks: 1, tickFormat: (v: number) => `${v}%` } })
    expect(w.findAll('[data-gauge-label]').map((l) => l.text())).toEqual(['0%', '25%', '50%', '75%', '100%'])
    expect(w.get('[data-gauge-minor]').attributes('d')!.match(/M/g)).toHaveLength(4)
  })

  it('formats with Intl options in the given language, or a formatValue', () => {
    const w = mount(MGauge, { props: { value: 1234.5, max: 5000, format: { maximumFractionDigits: 1 }, locale: 'de-DE' } })
    expect(w.get('[data-gauge-value]').text()).toBe('1.234,5')
    const f = mount(MGauge, { props: { value: 3, max: 5, formatValue: (v: number) => `${v} of 5`, unit: 'x' } })
    expect(f.get('[data-gauge-value]').text()).toBe('3 of 5')
  })

  it('renders a #value slot with the shown value', () => {
    const w = mount(MGauge, {
      props: { value: 42, ranges: thresholds },
      slots: { value: (p: { formatted: string; range?: { label?: string } }) => h('b', `${p.formatted}/${p.range?.label}`) },
    })
    expect(w.get('b').text()).toBe('42/Normal')
  })

  it('jumps to a new value under reduced motion', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const w = mount(MGauge, { props: { value: 10, variant: 'semicircle', indicator: 'needle', locale: 'en-US' } })
    await w.setProps({ value: 75 })
    await nextTick()
    expect(w.get('[data-gauge-needle]').attributes('transform')).toMatch(/^rotate\(45\.00 /)
    expect(w.get('[data-gauge-value]').text()).toBe('75')
  })

  it('springs to a new value and ends exactly on it', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    const w = mount(MGauge, { props: { value: 0, variant: 'semicircle', indicator: 'needle', locale: 'en-US' } })
    await w.setProps({ value: 50 })
    vi.advanceTimersByTime(50)
    await nextTick()
    const mid = w.get('[data-gauge-needle]').attributes('transform')!
    expect(mid).not.toMatch(/^rotate\(-90\.00 /)
    expect(mid).not.toMatch(/^rotate\(0\.00 /)
    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(w.get('[data-gauge-needle]').attributes('transform')).toMatch(/^rotate\(0\.00 /)
    expect(w.get('[data-gauge-value]').text()).toBe('50')
  })

  it('jumps without animate', async () => {
    const w = mount(MGauge, { props: { value: 0, variant: 'semicircle', indicator: 'needle', animate: false } })
    await w.setProps({ value: 100 })
    await nextTick()
    expect(w.get('[data-gauge-needle]').attributes('transform')).toMatch(/^rotate\(90\.00 /)
  })

  it('linear: fills from the start, mirrors in RTL, turns when vertical, with a bulb', async () => {
    const w = mount(MGauge, { props: { value: 50, variant: 'linear', size: 200 } })
    expect(w.find('g').attributes('transform')).toBeUndefined()
    expect(w.find('[data-gauge-stop]').exists()).toBe(true)
    const host = document.createElement('div')
    host.setAttribute('dir', 'rtl')
    document.body.appendChild(host)
    const r = mount(MGauge, { props: { value: 50, variant: 'linear', size: 200 }, attachTo: host })
    await nextTick()
    expect(r.find('g').attributes('transform')).toBe('matrix(-1 0 0 1 200 0)')
    r.unmount()
    host.remove()
    const v = mount(MGauge, { props: { value: 36.6, min: 34, max: 42, variant: 'linear', orientation: 'vertical', bulb: true, size: 160 } })
    expect(v.find('g').attributes('transform')).toBe('matrix(0 -1 1 0 0 160)')
    expect(v.find('[data-gauge-bulb]').exists()).toBe(true)
    expect(v.get('svg').attributes('height')).toBe('160')
  })

  it('signal: lights bars by level in the range color', () => {
    const w = mount(MGauge, { props: { value: 3, max: 4, variant: 'signal', ranges: [{ to: 1, color: 'error' }, { color: 'success' }] } })
    const bars = w.findAll('[data-gauge-bar]')
    expect(bars.map((b) => b.attributes('data-gauge-bar'))).toEqual(['lit', 'lit', 'lit', 'off'])
    expect((bars[0]!.element as SVGElement).style.fill).toBe('var(--color-success)')
    expect(w.find('[data-gauge-value]').exists()).toBe(false)
  })

  it('wavy draws the indicator as a sampled wave', () => {
    const w = mount(MGauge, { props: { value: 60, wavy: true } })
    expect(w.get('[data-gauge-piece="active"]').attributes('d')).not.toContain('A')
    const l = mount(MGauge, { props: { value: 60, wavy: true, variant: 'linear' } })
    expect(l.get('[data-gauge-piece="active"]').attributes('d')).toContain('Q')
  })
})

// A linear gauge had a fixed px length (240 or `size`), so it couldn't follow a card's width: size="fill" measures
describe('MGauge size="fill"', () => {
  it('draws a linear bar as long as its container is wide (and follows resizes)', async () => {
    let report: ResizeObserverCallback = () => {}
    vi.stubGlobal('ResizeObserver', class { constructor(cb: ResizeObserverCallback) { report = cb } observe() {} disconnect() {} })
    const w = mount(MGauge, { props: { value: 40, variant: 'linear', size: 'fill' } })
    await nextTick()
    expect(w.classes()).toContain('m3-gauge-fill-size')
    report([{ contentRect: { width: 150, height: 20 } } as ResizeObserverEntry], {} as ResizeObserver)
    await nextTick()
    expect(w.find('svg').attributes('width')).toBe('150')
    report([{ contentRect: { width: 310, height: 20 } } as ResizeObserverEntry], {} as ResizeObserver)
    await nextTick()
    expect(w.find('svg').attributes('width')).toBe('310')
    w.unmount()
    vi.unstubAllGlobals()
  })
})

describe('MGauge size="fill" circular', () => {
  it('takes its container\'s width as the diameter', async () => {
    let report: ResizeObserverCallback = () => {}
    vi.stubGlobal('ResizeObserver', class { constructor(cb: ResizeObserverCallback) { report = cb } observe() {} disconnect() {} })
    const w = mount(MGauge, { props: { value: 40, variant: 'arc', size: 'fill' } })
    await nextTick()
    report([{ contentRect: { width: 132, height: 132 } } as ResizeObserverEntry], {} as ResizeObserver)
    await nextTick()
    expect(Number(w.find('svg').attributes('width'))).toBeLessThanOrEqual(132)
    expect(w.find('svg').attributes('viewBox')).toBeTruthy()
    const before = w.find('svg').attributes('width')
    report([{ contentRect: { width: 180, height: 180 } } as ResizeObserverEntry], {} as ResizeObserver)
    await nextTick()
    expect(w.find('svg').attributes('width')).not.toBe(before)
    w.unmount()
    vi.unstubAllGlobals()
  })
})

describe('MGauge hideLabel', () => {
  it('keeps the label as the accessible name without showing it', () => {
    for (const variant of ['arc', 'linear'] as const) {
      const w = mount(MGauge, { props: { value: 3, max: 11, variant, label: 'UV index', hideLabel: true } })
      expect(w.attributes('aria-label')).toBe('UV index')
      expect(w.text()).not.toContain('UV index')
      w.unmount()
    }
  })
})

describe('MGauge amplitude', () => {
  it('sets how far a wavy fill swings (concentric rings need a smaller one)', () => {
    const paths = (amplitude?: number) => mount(MGauge, { props: { value: 60, variant: 'full', wavy: true, thickness: 10, size: 200, amplitude } })
      .findAll('path.m3-gauge-stroke').map((p) => p.attributes('d')).join('|')
    expect(paths(2)).not.toBe(paths())
    expect(paths(6)).toBe(paths())
  })
})

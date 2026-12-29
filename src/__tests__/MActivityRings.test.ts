import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MActivityRings from '../components/MActivityRings.vue'
import { ringArcs, ringSizes } from '../composables/_activityRings'

const rings = [
  { label: 'Steps', value: 6000, goal: 8000, icon: 'steps' },
  { label: 'Focus', value: 90, goal: 60, unit: 'min', color: 'error' },
  { label: 'Water', value: 0, goal: 8 },
]
let w: VueWrapper
const make = (props: Record<string, unknown> = {}, slots = {}) => (w = mount(MActivityRings, { props: { rings, animate: false, ...props }, slots, attachTo: document.body }))
const ring = (i: number) => w.findAll('[data-activity-ring]')[i]!
const key = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
afterEach(() => {
  w?.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ring geometry', () => {
  it('fits any number of rings', () => {
    for (const n of [1, 2, 3, 8, 40]) {
      for (const thickness of [undefined, 30]) {
        const s = ringSizes(n, 160, thickness, 4)
        expect(s.radii).toHaveLength(n)
        expect(s.radii[0]! + s.thickness / 2).toBeCloseTo(80)
        expect(s.radii.at(-1)! - s.thickness / 2).toBeGreaterThanOrEqual(-1e-6)
      }
    }
    expect(ringSizes(0, 160, undefined, 4).radii).toEqual([])
  })
  it('laps past the goal, with a shadow where the end covers the start', () => {
    expect(ringArcs(100, 40, 10, 0)).toBeNull()
    expect(ringArcs(100, 40, 10, 0.5)).toMatchObject({ shadow: null, tip: [] })
    const lap = ringArcs(100, 40, 10, 1.25)!
    expect(lap.start).toBeNull()
    expect(lap.shadow).not.toBeNull()
    expect(lap.end.x).toBeCloseTo(90)
    expect(lap.end.y).toBeCloseTo(50)
    // The cap touches the start before the lap is complete
    expect(ringArcs(100, 40, 10, 0.98)!.shadow).not.toBeNull()
    expect(ringArcs(100, 40, 10, 5000.25)!.end.x).toBeCloseTo(90, 3)
  })
  it('cuts a gradient into pieces that run from 0 to 1', () => {
    const at = ringArcs(100, 40, 10, 0.75, true)!.body.map((p) => p.at)
    expect(at.length).toBeGreaterThan(20)
    expect(at[0]).toBeLessThan(0.05)
    expect(at.at(-1)).toBeGreaterThan(0.95)
  })
})

describe('MActivityRings', () => {
  it('is a group of progress bars with their values in words', () => {
    make()
    expect(w.attributes('aria-label')).toBe('Progress rings')
    expect(ring(0).attributes()).toMatchObject({ role: 'progressbar', 'aria-label': 'Steps', 'aria-valuenow': '75', 'aria-valuetext': '6,000 of 8,000, 75%' })
    expect(ring(1).attributes()).toMatchObject({ 'aria-valuenow': '100', 'aria-valuetext': '90 of 60 min, 150%' })
    expect(ring(1).find('[data-activity-shadow]').exists()).toBe(true)
    expect(ring(0).find('[data-activity-shadow]').exists()).toBe(false)
    expect(ring(2).find('[data-activity-arc]').exists()).toBe(false)
    expect(ring(1).find('[data-activity-arc]').attributes('stroke')).toBe('var(--color-error)')
    expect(w.findAll('.material-symbols-outlined')).toHaveLength(1)
  })

  it('goes from ring to ring with the arrows', async () => {
    make({ showValue: true })
    expect(w.findAll('[tabindex="0"]')).toHaveLength(1)
    expect(w.find('[data-activity-center]').text()).toBe('75%')
    ;(ring(0).element as SVGElement).focus()
    key('ArrowDown')
    await nextTick()
    expect(document.activeElement).toBe(ring(1).element)
    expect(w.find('[data-chart-tip]').text()).toContain('90 of 60 min')
    expect(w.find('[data-activity-center]').text()).toBe('150%')
    expect(ring(0).attributes('opacity')).toBe('0.4')
    key('End')
    key('ArrowRight')
    expect(document.activeElement).toBe(ring(2).element)
    expect(w.emitted('hover')![0]).toEqual([rings[1], 1])
  })

  it('selects', async () => {
    make({ selectable: true })
    expect(ring(0).attributes()).toMatchObject({ role: 'button', 'aria-pressed': 'false', 'aria-label': 'Steps: 6,000 of 8,000, 75%' })
    expect(ring(0).attributes('aria-valuenow')).toBeUndefined()
    await ring(1).trigger('click')
    expect(w.emitted('select')).toEqual([[rings[1], 1]])
    expect(w.emitted('update:selected')).toEqual([['Focus']])
    expect(ring(1).attributes('aria-pressed')).toBe('true')
  })

  it('tells when a goal is reached, once', async () => {
    make()
    const to = (value: number) => w.setProps({ rings: [{ ...rings[0]!, value }, rings[1], rings[2]] })
    await to(7000)
    expect(w.emitted('complete')).toBeUndefined()
    await to(8000)
    await to(9000)
    expect(w.emitted('complete')).toHaveLength(1)
    expect(w.emitted('complete')![0]![1]).toBe(0)
  })

  it('fills from empty on mount, and jumps with reduced motion', async () => {
    let frame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { frame = f; return 1 })
    make({ animate: true })
    await nextTick()
    expect(ring(0).find('[data-activity-arc]').exists()).toBe(false)
    let now = performance.now()
    for (let i = 0; i < 6; i++) frame!((now += 16))
    await nextTick()
    const early = ring(0).find('[data-activity-arc]').attributes('d')
    for (let i = 0; i < 300; i++) frame!((now += 16))
    await nextTick()
    expect(ring(0).find('[data-activity-arc]').attributes('d')).not.toBe(early)
    w.unmount()
    document.documentElement.dataset.m3Motion = 'reduce'
    make({ animate: true })
    await nextTick()
    expect(ring(0).find('[data-activity-arc]').exists()).toBe(true)
    delete document.documentElement.dataset.m3Motion
  })

  it('lists the values in a legend and takes the middle', () => {
    make({ legend: 'end' }, { default: (s: { percent: string }) => `mid ${s.percent}` })
    expect(w.findAll('[data-activity-legend] li')[1]!.text()).toContain('90 / 60 min')
    expect(w.find('[data-activity-center]').text()).toBe('mid 75%')
  })

  it('takes no rings, repeated labels, bad numbers and a goal of 0', async () => {
    make({ rings: [] })
    expect(w.findAll('[data-activity-ring]')).toHaveLength(0)
    await w.setProps({ rings: [{ label: 'a', value: NaN }, { label: 'a', value: -5 }, { label: 'b', value: 3, goal: 0 }, { label: 'c', value: 1e12 }], gradient: true })
    expect(w.findAll('[data-activity-ring]')).toHaveLength(4)
    expect(w.html()).not.toMatch(/="[^"]*(NaN|Infinity)/)
  })
})

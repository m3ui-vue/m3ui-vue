import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MFunnel from '../components/MFunnel.vue'

// happy-dom has no layout
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 400 })
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 320 })

const stages = [{ id: 'v', label: 'Visits', value: 1000 }, { id: 'c', label: 'Cart', value: 400 }, { id: 'p', label: 'Paid', value: 100 }]
const split = [
  { label: 'Visits', segments: [{ label: 'Phone', value: 60 }, { label: 'Desktop', value: 40 }] },
  { label: 'Paid', segments: [{ label: 'Phone', value: 10 }, { label: 'Desktop', value: 20 }] },
]
let w: VueWrapper
const make = (props: Record<string, unknown> = {}, slots = {}) => (w = mount(MFunnel, { props: { stages, ...props }, slots, attachTo: document.body }))
const stage = (i: number) => w.findAll('[data-funnel-stage]')[i]!
const focused = () => document.activeElement?.getAttribute('aria-label') ?? ''
const key = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
afterEach(() => {
  w?.unmount()
  document.documentElement.removeAttribute('dir')
  vi.restoreAllMocks()
})

describe('MFunnel', () => {
  it('says each stage, its conversion and its drop-off', () => {
    make()
    expect(w.attributes('aria-label')).toBe('Funnel. Stages: 3')
    expect(stage(2).attributes('aria-label')).toBe('Paid: 100, 25% of the previous stage, 10% of the first stage, Drop-off: 300')
    expect(w.findAll('[data-funnel-label]')[1]!.text()).toContain('400 · 40%')
    expect(w.findAll('[data-funnel-conversion]').map((c) => c.text().replace(/\s+/g, ' '))).toEqual(['40%−600', '25%−300'])
  })

  it('shows only the conversion asked for', async () => {
    make({ conversion: 'first' })
    expect(w.find('[data-funnel-conversion]').exists()).toBe(false)
    await w.setProps({ conversion: 'previous', dropOff: false })
    expect(w.findAll('[data-funnel-label]')[1]!.text()).not.toContain('40%')
    expect(w.find('[data-funnel-conversion]').text()).toBe('40%')
  })

  it('goes through the stages with the arrows, as one tab stop', async () => {
    make({ selectable: true })
    expect(w.findAll('[tabindex="0"]')).toHaveLength(1)
    ;(stage(0).element as SVGElement).focus()
    key('ArrowDown')
    expect(focused()).toMatch(/^Cart/)
    await nextTick()
    expect(w.find('[data-chart-tip]').text()).toContain('Cart')
    key('End')
    key('ArrowDown')
    expect(focused()).toMatch(/^Paid/)
    key('Home')
    key('Enter')
    expect(w.emitted('select')).toEqual([[stages[0], 0, null]])
    expect(w.emitted('update:selected')).toEqual([['v']])
    await nextTick()
    expect(stage(0).attributes('aria-pressed')).toBe('true')
    key('Escape')
    await nextTick()
    expect(w.find('[data-chart-tip]').exists()).toBe(false)
  })

  it('mirrors the arrows of a horizontal funnel in a right-to-left page', () => {
    document.documentElement.dir = 'rtl'
    make({ orientation: 'horizontal' })
    ;(stage(0).element as SVGElement).focus()
    key('ArrowLeft')
    expect(focused()).toMatch(/^Cart/)
  })

  it('goes into the segments across the funnel, and along the same one', () => {
    make({ stages: split, selectable: true })
    ;(stage(0).element as SVGElement).focus()
    key('ArrowRight')
    key('ArrowRight')
    expect(focused()).toBe('Visits, Desktop: 40 (40%)')
    key('ArrowDown')
    expect(focused()).toBe('Paid, Desktop: 20 (67%)')
    key(' ')
    expect(w.emitted('select')![0]).toEqual([split[1], 1, split[1]!.segments[1]])
    key('ArrowLeft')
    key('ArrowLeft')
    expect(focused()).toMatch(/^Paid: 30/)
  })

  it('keeps one color per segment and names them', () => {
    make({ stages: split, colors: ['error', '#123456'] })
    const fills = w.findAll('[data-funnel-segment] path').map((p) => p.attributes('fill'))
    expect(fills).toEqual(['var(--color-error)', '#123456', 'var(--color-error)', '#123456'])
    expect(w.findAll('[data-funnel-legend] li').map((l) => l.text())).toEqual(['Phone', 'Desktop'])
  })

  it('compares with a previous period', async () => {
    make({ stages: stages.map((s) => ({ ...s, previous: s.value * 2 })), previousLabel: 'May' })
    expect(w.findAll('[data-funnel-previous]')).toHaveLength(3)
    expect(stage(0).attributes('aria-label')).toContain('May: 2,000')
    expect(w.find('[data-funnel-legend]').text()).toContain('This period')
    await w.setProps({ legend: false })
    expect(w.find('[data-funnel-legend]').exists()).toBe(false)
  })

  it.each(['tapered', 'smooth', 'bars'])('draws %s in both directions', async (shape) => {
    make({ shape })
    expect(w.findAll('[data-funnel-connector]')).toHaveLength(shape === 'bars' ? 2 : 0)
    await w.setProps({ orientation: 'horizontal' })
    expect(w.html()).not.toContain('NaN')
  })

  it('takes no stages, one, zeros and huge values', async () => {
    make({ stages: [] })
    expect(w.text()).toContain('No data')
    for (const values of [[5], [0, 0], [1e15, 1]]) {
      await w.setProps({ stages: values.map((value, i) => ({ label: `S${i}`, value })) })
      expect(w.findAll('[data-funnel-stage]')).toHaveLength(values.length)
      expect(w.html()).not.toMatch(/NaN|Infinity/)
    }
  })

  it('is a picture with a list when it is not interactive', () => {
    make({ interactive: false })
    expect(w.find('[tabindex]').exists()).toBe(false)
    expect(w.findAll('li')[1]!.text()).toMatch(/^Cart: 400/)
  })

  it('takes slots and a format', async () => {
    make({ format: { style: 'currency', currency: 'USD', maximumFractionDigits: 0 } }, {
      label: (s: { formatted: string }) => h('b', s.formatted),
      conversion: (s: { dropOff: number }) => `lost ${s.dropOff}`,
      tooltip: (s: { stage: { label: string } }) => `tip ${s.stage.label}`,
    })
    expect(w.find('[data-funnel-label] b').text()).toBe('$1,000')
    expect(w.find('[data-funnel-conversion]').text()).toBe('lost 600')
    await stage(1).trigger('pointerenter', { pointerType: 'mouse' })
    expect(w.find('[data-chart-tip]').text()).toBe('tip Cart')
    expect(w.emitted('hover')![0]).toEqual([stages[1], 1])
  })

  it('springs to new data only when it changes', async () => {
    make()
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    await w.setProps({ stages: stages.map((s) => ({ ...s })) })
    expect(raf).not.toHaveBeenCalled()
    await w.setProps({ stages: [stages[0], { ...stages[1]!, value: 900 }, stages[2]] })
    expect(raf).toHaveBeenCalled()
  })
})

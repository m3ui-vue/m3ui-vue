import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MFractionBar from '../components/MFractionBar.vue'

afterEach(() => { document.body.innerHTML = '' })

const shaded = (w: ReturnType<typeof mount>) => w.findAll('[data-part]').map((p) => p.attributes('aria-pressed') === 'true')

describe('MFractionBar', () => {
  it('shades the numerator out of the denominator and labels it', () => {
    const w = mount(MFractionBar, { props: { modelValue: 3, denominator: 4 } })
    expect(shaded(w)).toEqual([true, true, true, false])
    expect(w.find('[data-label]').text()).toBe('3/4')
    expect(w.attributes('aria-label')).toBe('3 of 4')
  })

  it('tapping a part shades up to it; tapping the last shaded one takes it back', async () => {
    const w = mount(MFractionBar, { props: { modelValue: 1, denominator: 5, 'onUpdate:modelValue': (v: number) => w.setProps({ modelValue: v }) } })
    await w.findAll('[data-part]')[3]!.trigger('click')
    expect(w.props('modelValue')).toBe(4)
    await w.findAll('[data-part]')[3]!.trigger('click')
    expect(w.props('modelValue')).toBe(3)
  })

  it('an array model toggles parts on their own', async () => {
    const w = mount(MFractionBar, { props: { modelValue: [false, true, false], denominator: 3, 'onUpdate:modelValue': (v: boolean[]) => w.setProps({ modelValue: v }) } })
    await w.findAll('[data-part]')[0]!.trigger('click')
    expect(w.props('modelValue')).toEqual([true, true, false])
    expect(w.find('[data-label]').text()).toBe('2/3')
  })

  it('labels: simplified, mixed, decimal, percent', async () => {
    const w = mount(MFractionBar, { props: { modelValue: 6, denominator: 8, simplify: true } })
    expect(w.find('[data-label]').text()).toBe('6/8 = 3/4')
    await w.setProps({ modelValue: 8 })
    expect(w.find('[data-label]').text()).toBe('8/8 = 1')
    await w.setProps({ modelValue: 7, denominator: 4, wholes: 2, label: 'mixed' })
    expect(w.findAll('[data-part]')).toHaveLength(8)
    expect(w.find('[data-label]').text()).toBe('1 3/4')
    await w.setProps({ modelValue: 1, denominator: 4, wholes: 1, label: 'percent' })
    expect(w.find('[data-label]').text()).toBe('25%')
    await w.setProps({ label: 'decimal' })
    expect(w.find('[data-label]').text()).toBe('0.25')
    await w.setProps({ label: 'none' })
    expect(w.find('[data-label]').exists()).toBe(false)
  })

  it('draws a circle as pie slices, which are tappable too', async () => {
    const w = mount(MFractionBar, { props: { modelValue: 1, denominator: 3, shape: 'circle', partLabels: true } })
    const parts = w.findAll('g[data-part]')
    expect(parts).toHaveLength(3)
    expect(w.findAll('text').map((t) => t.text())).toEqual(['1/3', '1/3', '1/3'])
    await parts[1]!.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual([2])
  })

  it('arrow keys move between parts, Enter taps', async () => {
    const w = mount(MFractionBar, { props: { modelValue: 0, denominator: 4 }, attachTo: document.body })
    const parts = w.findAll('[data-part]')
    ;(parts[0]!.element as HTMLElement).focus()
    await parts[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(parts[1]!.element)
    await parts[1]!.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(parts[3]!.element)
    await parts[3]!.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')![0]).toEqual([4])
  })

  it('readonly parts do nothing', async () => {
    const w = mount(MFractionBar, { props: { modelValue: 2, readonly: true } })
    await w.findAll('[data-part]')[0]!.trigger('click')
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })
})

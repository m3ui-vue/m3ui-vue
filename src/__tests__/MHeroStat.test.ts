import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import MHeroStat from '../components/MHeroStat.vue'
import MAnimatedNumber from '../components/MAnimatedNumber.vue'
import MSparkline from '../components/MSparkline.vue'
import MShape from '../components/MShape.vue'

describe('MHeroStat', () => {
  it('rolls a numeric value in with MAnimatedNumber, with format and locale', () => {
    const format = { style: 'currency', currency: 'EUR' } as const
    const w = mount(MHeroStat, { props: { title: 'Sales today', value: 1234.5, format, locale: 'es' } })
    const n = w.findComponent(MAnimatedNumber)
    expect(n.props()).toMatchObject({ value: 1234.5, from: 0, format, locale: 'es' })
  })

  it('shows the value as formatted text without animated, or a string as it is', async () => {
    const w = mount(MHeroStat, { props: { title: 'Sales', value: 1234.5, animated: false, format: { maximumFractionDigits: 0 }, locale: 'en' } })
    expect(w.findComponent(MAnimatedNumber).exists()).toBe(false)
    expect(w.find('[data-hero-value]').text()).toBe('1,235')
    await w.setProps({ value: 'N/A' })
    expect(w.find('[data-hero-value]').text()).toBe('N/A')
  })

  it('is a group named by its title', () => {
    const w = mount(MHeroStat, { props: { title: 'Covers', value: 3 } })
    const id = w.attributes('aria-labelledby')!
    expect(w.attributes('role')).toBe('group')
    expect(w.find(`#${CSS.escape(id)}`).text()).toBe('Covers')
  })

  it('shows the trend in a chip, colored by whether it is good', async () => {
    const w = mount(MHeroStat, { props: { title: 'Sales', value: 1, trend: 12.5, trendLabel: 'vs yesterday', locale: 'en' } })
    const chip = () => w.find('[data-hero-trend]')
    expect(chip().text()).toContain('+12.5%')
    expect(chip().text()).toContain('trending_up')
    expect(chip().classes()).toContain('bg-success-container')
    expect(w.text()).toContain('vs yesterday')
    await w.setProps({ trend: -3 })
    expect(chip().classes()).toContain('bg-error-container')
    await w.setProps({ invertTrend: true })
    expect(chip().classes()).toContain('bg-success-container')
    await w.setProps({ trend: 0 })
    expect(chip().text()).toContain('trending_flat')
    expect(chip().classes()).toContain('bg-surface-container-highest')
  })

  it('hides the trend label without a trend', () => {
    const w = mount(MHeroStat, { props: { title: 'Sales', value: 1, trendLabel: 'vs yesterday' } })
    expect(w.text()).not.toContain('vs yesterday')
    expect(w.find('[data-hero-trend]').exists()).toBe(false)
  })

  it('takes the color as a tonal container, or the role itself when filled', async () => {
    const w = mount(MHeroStat, { props: { title: 'Sales', value: 1, color: 'tertiary', sparkline: [1, 3, 2] } })
    expect(w.classes()).toContain('bg-tertiary-container')
    expect(w.findComponent(MSparkline).props('color')).toBe('tertiary')
    await w.setProps({ variant: 'filled' })
    expect(w.classes()).toContain('bg-tertiary')
    expect(w.classes()).toContain('text-on-tertiary')
    expect(w.findComponent(MSparkline).props('color')).toBe('on-tertiary')
  })

  it('draws decorative shapes, hidden from assistive technology, or none', async () => {
    const w = mount(MHeroStat, { props: { title: 'Sales', value: 1, shapes: ['Heart'] } })
    const decor = w.find('[data-hero-shapes]')
    expect(decor.attributes('aria-hidden')).toBe('true')
    expect(decor.findAllComponents(MShape).map((s) => s.props('shape'))).toEqual(['Heart'])
    await w.setProps({ shapes: false })
    expect(w.find('[data-hero-shapes]').exists()).toBe(false)
  })

  it('has #actions, #value and #footer slots and a loading skeleton', async () => {
    const w = mount(MHeroStat, {
      props: { title: 'Sales', value: 7 },
      slots: { actions: () => h('button', 'More'), value: ({ value }: any) => h('b', `~${value}`), footer: () => h('i', 'foot') },
    })
    expect(w.find('button').text()).toBe('More')
    expect(w.find('b').text()).toBe('~7')
    expect(w.find('i').text()).toBe('foot')
    await w.setProps({ loading: true })
    expect(w.find('[data-hero-skeleton]').exists()).toBe(true)
    expect(w.find('b').exists()).toBe(false)
  })
})

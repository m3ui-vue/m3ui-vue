import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import MStatCard from '../components/MStatCard.vue'
import MAnimatedNumber from '../components/MAnimatedNumber.vue'

describe('MStatCard', () => {
  it('shows the value as text by default', () => {
    const w = mount(MStatCard, { props: { title: 'Covers', value: 128 } })
    expect(w.text()).toContain('128')
    expect(w.findComponent(MAnimatedNumber).exists()).toBe(false)
  })

  it('formats a numeric value with format and locale', () => {
    const format = { style: 'currency', currency: 'EUR' } as const
    const w = mount(MStatCard, { props: { title: 'Sales', value: 1234.5, format, locale: 'es' } })
    expect(w.text()).toContain(new Intl.NumberFormat('es', format).format(1234.5))
  })

  it('animated draws a numeric value with MAnimatedNumber, rolling in from 0', () => {
    const w = mount(MStatCard, { props: { title: 'Covers', value: 128, animated: true, locale: 'en' } })
    const n = w.findComponent(MAnimatedNumber)
    expect(n.exists()).toBe(true)
    expect(n.props('from')).toBe(0)
    expect(n.props('value')).toBe(128)
  })

  it('#value replaces the value', () => {
    const w = mount(MStatCard, { props: { title: 'Covers', value: 128 }, slots: { value: ({ value }: any) => h('b', `~${value}`) } })
    expect(w.find('b').text()).toBe('~128')
  })

  it('trendLabel shows only with a trend', async () => {
    const w = mount(MStatCard, { props: { title: 'Covers', value: 128, trendLabel: 'vs last week' } })
    expect(w.text()).not.toContain('vs last week')
    await w.setProps({ trend: 12 })
    expect(w.text()).toContain('vs last week')
    expect(w.text()).toContain('+12%')
  })
})

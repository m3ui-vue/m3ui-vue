import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MHealthBar from '../components/MHealthBar.vue'
import { M3_LOCALE_KEY } from '../composables/useLocale'
import { esLocale } from '../locales'

const width = (w: ReturnType<typeof mount>, sel: string) => parseFloat((w.find(sel).element as HTMLElement).style.width)

afterEach(() => {
  vi.useRealTimers()
  delete document.documentElement.dataset.m3Motion
})

describe('MHealthBar', () => {
  it('is a meter with value, bounds and text', () => {
    const w = mount(MHealthBar, { props: { value: 40, max: 200, label: 'Knight' } })
    const root = w.get('[role="meter"]')
    expect(root.attributes('aria-valuenow')).toBe('40')
    expect(root.attributes('aria-valuemin')).toBe('0')
    expect(root.attributes('aria-valuemax')).toBe('200')
    expect(root.attributes('aria-valuetext')).toBe('40 of 200')
    expect(root.attributes('aria-label')).toBe('Knight')
    expect(w.text()).toContain('Knight')
  })

  it('clamps the value and draws the fill at its percentage', async () => {
    const w = mount(MHealthBar, { props: { value: 150, max: 100 }, attachTo: document.body })
    await w.vm.$nextTick()
    expect(w.get('[role="meter"]').attributes('aria-valuenow')).toBe('100')
    expect(width(w, '[data-health-fill]')).toBe(100)
    w.unmount()
  })

  it('picks the state by threshold, with overridable colors', async () => {
    const w = mount(MHealthBar, { props: { value: 80 } })
    expect(w.get('[role="meter"]').attributes('data-state')).toBe('healthy')
    expect(w.get('[data-health-fill]').attributes('style')).toContain('var(--color-primary)')
    await w.setProps({ value: 40 })
    expect(w.get('[role="meter"]').attributes('data-state')).toBe('low')
    expect(w.get('[data-health-fill]').attributes('style')).toContain('var(--color-tertiary)')
    await w.setProps({ value: 10, criticalColor: '#ff0000' })
    expect(w.get('[role="meter"]').attributes('data-state')).toBe('critical')
    expect(w.get('[data-health-fill]').attributes('style')).toContain('#ff0000')
    await w.setProps({ value: 60, lowAt: 0.7 })
    expect(w.get('[role="meter"]').attributes('data-state')).toBe('low')
  })

  it('drops at once on damage, holds the lost chunk, then drains it', async () => {
    vi.useFakeTimers()
    const w = mount(MHealthBar, { props: { value: 100, trailDelay: 400 }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ value: 60 })
    await vi.advanceTimersByTimeAsync(16)
    expect(width(w, '[data-health-fill]')).toBe(60)
    expect(width(w, '[data-health-trail]')).toBe(100)
    await vi.advanceTimersByTimeAsync(300)
    expect(width(w, '[data-health-trail]')).toBe(100)
    await vi.advanceTimersByTimeAsync(3000)
    expect(width(w, '[data-health-trail]')).toBe(60)
    w.unmount()
  })

  it('keeps the trail where it was when hit again before it drains', async () => {
    vi.useFakeTimers()
    const w = mount(MHealthBar, { props: { value: 100, trailDelay: 400 }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ value: 70 })
    await vi.advanceTimersByTimeAsync(200)
    await w.setProps({ value: 50 })
    await vi.advanceTimersByTimeAsync(300)
    expect(width(w, '[data-health-fill]')).toBe(50)
    expect(width(w, '[data-health-trail]')).toBe(100)
    await vi.advanceTimersByTimeAsync(3000)
    expect(width(w, '[data-health-trail]')).toBe(50)
    w.unmount()
  })

  it('lights the gained chunk on a heal and springs the bar into it', async () => {
    vi.useFakeTimers()
    const w = mount(MHealthBar, { props: { value: 40, healColor: 'success' }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ value: 90 })
    await vi.advanceTimersByTimeAsync(16)
    expect(width(w, '[data-health-trail]')).toBe(90)
    expect(w.get('[data-health-trail]').attributes('style')).toContain('var(--color-success)')
    expect(width(w, '[data-health-fill]')).toBeLessThan(90)
    await vi.advanceTimersByTimeAsync(3000)
    expect(width(w, '[data-health-fill]')).toBe(90)
    w.unmount()
  })

  it('jumps under reduced motion', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    vi.useFakeTimers()
    const w = mount(MHealthBar, { props: { value: 100, pulseCritical: true }, attachTo: document.body })
    await w.vm.$nextTick()
    await w.setProps({ value: 10 })
    expect(width(w, '[data-health-fill]')).toBe(10)
    expect(width(w, '[data-health-trail]')).toBe(10)
    expect(w.find('.m3-health-bar--pulse').exists()).toBe(false)
    w.unmount()
  })

  it('places the shield after the health, pulled back when it does not fit', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const w = mount(MHealthBar, { props: { value: 50, shield: 20 }, attachTo: document.body })
    await w.vm.$nextTick()
    const shield = () => w.get('[data-health-shield]').element as HTMLElement
    expect(shield().style.insetInlineStart).toBe('50%')
    expect(shield().style.width).toBe('20%')
    expect(w.get('[role="meter"]').attributes('aria-valuetext')).toBe('50 of 100, shield 20')
    await w.setProps({ value: 95 })
    expect(shield().style.insetInlineStart).toBe('80%')
    w.unmount()
  })

  it('draws a tick every `segments` points', () => {
    const w = mount(MHealthBar, { props: { value: 100, max: 100, segments: 25 } })
    const ticks = w.findAll('[data-health-tick]')
    expect(ticks).toHaveLength(3)
    expect(ticks[1]!.attributes('style')).toContain('50%')
  })

  it('fills from the bottom when vertical', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const w = mount(MHealthBar, { props: { value: 30, orientation: 'vertical' }, attachTo: document.body })
    await w.vm.$nextTick()
    const fill = w.get('[data-health-fill]').element as HTMLElement
    expect(fill.style.height).toBe('30%')
    expect(fill.style.bottom).toBe('0%')
    w.unmount()
  })

  it('shows the numbers and speaks the app language', () => {
    const w = mount(MHealthBar, { props: { value: 30, showValue: true }, global: { provide: { [M3_LOCALE_KEY as symbol]: esLocale } } })
    const root = w.get('[role="meter"]')
    expect(root.attributes('aria-label')).toBe('Salud')
    expect(root.attributes('aria-valuetext')).toBe('30 de 100')
    expect(w.text()).toContain('/ 100')
  })

  it('keeps one color and never pulses with thresholds off', async () => {
    const w = mount(MHealthBar, { props: { value: 80, color: 'secondary', thresholds: false } })
    await w.setProps({ value: 10 })
    expect(w.get('[role="meter"]').attributes('data-state')).toBe('healthy')
    expect(w.get('[data-health-fill]').attributes('style')).toContain('var(--color-secondary)')
    expect(w.find('.m3-health-bar--pulse').exists()).toBe(false)
    await w.setProps({ thresholds: true })
    expect(w.get('[role="meter"]').attributes('data-state')).toBe('critical')
    expect(w.find('.m3-health-bar--pulse').exists()).toBe(true)
  })
})

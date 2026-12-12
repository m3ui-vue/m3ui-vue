import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MWeatherStrip from '../components/MWeatherStrip.vue'
import type { WeatherDay, WeatherHour } from '../components/MWeatherStrip.vue'

const hours: WeatherHour[] = [
  { time: new Date(2026, 0, 1, 14), icon: 'sunny', condition: 'Sunny', temp: 21.4, precip: 0 },
  { time: new Date(2026, 0, 1, 15), icon: 'partly_cloudy_day', temp: 22, precip: 10 },
  { time: new Date(2026, 0, 1, 16), icon: 'rainy', condition: 'Rain', temp: 19, precip: 60 },
]
const days: WeatherDay[] = [
  { date: new Date(2026, 0, 1), icon: 'sunny', min: 10, max: 20 },
  { date: new Date(2026, 0, 2), icon: 'rainy', min: 15, max: 30, precip: 80 },
]

describe('MWeatherStrip', () => {
  it('lists the hours with "Now", the time, the rounded temperature and big chances of rain', () => {
    const w = mount(MWeatherStrip, { props: { hours, timeZone: undefined } })
    const items = w.findAll('[role="listitem"]')
    expect(items).toHaveLength(3)
    expect(items[0]!.text()).toContain('Now')
    expect(items[0]!.text()).toContain('21°')
    expect(items[1]!.text()).toMatch(/3\s?PM/)
    // 10% is under the threshold: kept in the layout but hidden
    expect(items[1]!.find('.m3-weather-precip').classes()).toContain('invisible')
    expect(items[2]!.find('.m3-weather-precip').classes()).not.toContain('invisible')
    expect(items[2]!.attributes('aria-label')).toMatch(/Rain, 19°, 60% chance of precipitation/)
    expect(w.get('[role="list"]').attributes('aria-label')).toBe('Hourly forecast')
  })

  it('converts to the display unit', () => {
    const w = mount(MWeatherStrip, { props: { hours: [{ label: 'Noon', icon: 'sunny', temp: 20 }], displayUnit: 'fahrenheit' } })
    expect(w.text()).toContain('Noon')
    expect(w.text()).toContain('68°')
  })

  it('puts every day on one shared scale, with the current temperature on the first', () => {
    const w = mount(MWeatherStrip, { props: { days, current: 15 } })
    const rows = w.findAll('li')
    expect(rows[0]!.text()).toContain('Today')
    expect(rows[1]!.text()).toContain('80%')
    expect(rows[0]!.attributes('aria-label')).toContain('Low 10°, high 20°')
    const ranges = w.findAll('[data-weather-range]').map((r) => (r.element as HTMLElement).style.clipPath)
    // Scale 10–30: day 1 covers 0–50%, day 2 25–100%
    expect(ranges[0]).toContain('50.00%')
    expect(ranges[0]).toMatch(/inset\(0(px)? 50\.00% 0(px)? 0\.00%/)
    expect(ranges[1]).toMatch(/inset\(0(px)? 0\.00% 0(px)? 25\.00%/)
    expect((w.get('[data-weather-now]').element as HTMLElement).style.insetInlineStart).toBe('25.00%')
  })

  it('mirrors the bars right to left', async () => {
    const host = document.createElement('div')
    host.setAttribute('dir', 'rtl')
    document.body.appendChild(host)
    document.documentElement.setAttribute('dir', 'rtl')
    const w = mount(MWeatherStrip, { props: { days }, attachTo: host })
    await nextTick()
    const clip = (w.get('[data-weather-range]').element as HTMLElement).style.clipPath
    expect(clip).toMatch(/inset\(0(px)? 0\.00% 0(px)? 50\.00%/)
    w.unmount()
    document.documentElement.removeAttribute('dir')
    host.remove()
  })

  it('picks hours with a click and the arrow keys when selectable', async () => {
    const w = mount(MWeatherStrip, { props: { hours, selectable: true, selected: 0 } })
    const box = w.get('[role="listbox"]')
    const options = w.findAll('[role="option"]')
    expect(options[0]!.attributes('aria-selected')).toBe('true')
    expect(box.attributes('aria-activedescendant')).toBe(options[0]!.attributes('id'))
    await options[2]!.trigger('click')
    expect(w.emitted('update:selected')![0]).toEqual([2])
    await box.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:selected')![1]).toEqual([1])
    await box.trigger('keydown', { key: 'End' })
    expect(w.emitted('update:selected')![2]).toEqual([2])
  })
})

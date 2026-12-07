import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MCalendar from '../components/MCalendar.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
})

const title = (w: VueWrapper) => w.find('h3').text()
const next = (w: VueWrapper) => w.find('button[aria-label="Next month"]').trigger('click')
const prev = (w: VueWrapper) => w.find('button[aria-label="Previous month"]').trigger('click')

describe('MCalendar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })

  it('lays out 6 Monday-first weeks with the events on their days', () => {
    vi.setSystemTime(new Date(2026, 11, 6))
    wrapper = mount(MCalendar, { props: { locale: 'en-US', events: [{ id: 1, title: 'Launch', date: '2026-12-17' }] } })
    expect(title(wrapper)).toBe('December 2026')
    const cells = wrapper.findAll('.min-h-\\[80px\\]')
    expect(cells).toHaveLength(42)
    // December 2026 starts on a Tuesday: one day of November first
    expect(cells[0]!.text()).toContain('30')
    expect(cells[17]!.text()).toContain('Launch')
  })

  it('steps one month at a time from the 31st (no skipping February)', async () => {
    vi.setSystemTime(new Date(2026, 0, 31))
    wrapper = mount(MCalendar, { props: { locale: 'en-US' } })
    await next(wrapper)
    expect(title(wrapper)).toBe('February 2026')
    await next(wrapper)
    expect(title(wrapper)).toBe('March 2026')
    await prev(wrapper)
    await prev(wrapper)
    expect(title(wrapper)).toBe('January 2026')
  })

  it('emits the clicked day and event', async () => {
    vi.setSystemTime(new Date(2026, 11, 6))
    const ev = { id: 1, title: 'Launch', date: '2026-12-17' }
    wrapper = mount(MCalendar, { props: { locale: 'en-US', events: [ev] } })
    await wrapper.findAll('.min-h-\\[80px\\]')[3]!.trigger('click')
    expect(wrapper.emitted('dateClick')![0]).toEqual(['2026-12-03'])
    await wrapper.find('button[class*="bg-primary"]').trigger('click')
    expect(wrapper.emitted('eventClick')![0]).toEqual([ev])
    expect(wrapper.emitted('dateClick')).toHaveLength(1)
  })
})

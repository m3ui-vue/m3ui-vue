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

describe('MCalendar views, range and detail', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 6))
  })
  const many = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, title: `Booking ${i + 1}`, date: '2026-12-17', start: `21:0${i}`, color: 'success' as const }))

  it('emits the days on screen on mount and on navigation', async () => {
    wrapper = mount(MCalendar, { props: { locale: 'en-US' } })
    expect(wrapper.emitted('rangeChange')![0]).toEqual([{ start: '2026-11-30', end: '2027-01-10' }])
    await next(wrapper)
    expect(wrapper.emitted('rangeChange')![1]).toEqual([{ start: '2026-12-28', end: '2027-02-07' }])
    expect(wrapper.emitted('update:date')![0]).toEqual(['2027-01-01'])
  })

  it('caps a cell at maxEvents with a "+N" pill that emits moreClick', async () => {
    wrapper = mount(MCalendar, { props: { locale: 'en-US', events: many, maxEvents: 3 } })
    const cell = wrapper.find('[data-calendar-day="2026-12-17"]')
    expect(cell.findAll('[data-calendar-event]')).toHaveLength(3)
    await cell.find('[data-calendar-more]').trigger('click')
    expect(wrapper.emitted('moreClick')![0]).toEqual(['2026-12-17', many])
    expect(wrapper.emitted('update:selectedDate')![0]).toEqual(['2026-12-17'])
  })

  it('density="count" shows the number, or the #count slot', () => {
    wrapper = mount(MCalendar, {
      props: { locale: 'en-US', events: many, density: 'count' },
      slots: { count: ({ events }: any) => `${events.length} · 38 p.` },
    })
    expect(wrapper.find('[data-calendar-day="2026-12-17"]').text()).toContain('5 · 38 p.')
    expect(wrapper.find('[data-calendar-event]').exists()).toBe(false)
  })

  it('loadTone tints the busier days', () => {
    wrapper = mount(MCalendar, { props: { locale: 'en-US', events: many, loadTone: true } })
    const events = [...many, { id: 7, title: 'Lunch', date: '2026-12-16' }]
    wrapper.unmount()
    wrapper = mount(MCalendar, { props: { locale: 'en-US', events, loadTone: true } })
    expect(wrapper.find('[data-calendar-day="2026-12-17"]').attributes('data-calendar-load')).toBe('4')
    expect(wrapper.find('[data-calendar-day="2026-12-16"]').attributes('data-calendar-load')).toBe('1')
    expect(wrapper.find('[data-calendar-day="2026-12-15"]').attributes('data-calendar-load')).toBeUndefined()
  })

  it('week view: events at their times, a busy slot grouped, through MScheduler', async () => {
    wrapper = mount(MCalendar, { props: { locale: 'en-US', events: many, view: 'week', date: '2026-12-17', maxColumns: 3 } })
    expect(wrapper.emitted('rangeChange')![0]).toEqual([{ start: '2026-12-14', end: '2026-12-20' }])
    const group = wrapper.find('[data-scheduler-group]')
    expect(group.text()).toContain('5 events')
    await group.trigger('click')
    expect(wrapper.emitted('moreClick')![0]).toEqual(['2026-12-17', many])
  })

  it('agenda lists the days with events, with their times', () => {
    wrapper = mount(MCalendar, { props: { locale: 'en-US', events: [...many, { id: 9, title: 'Holiday', date: '2026-12-25' }], view: 'agenda' } })
    const days = wrapper.findAll('[data-calendar-agenda] section')
    expect(days.map((d) => d.attributes('data-calendar-day'))).toEqual(['2026-12-17', '2026-12-25'])
    expect(days[0]!.text()).toContain('09:00 PM')
    expect(days[1]!.text()).toContain('All day')
  })

  it('switches views from the header and emits update:view', async () => {
    wrapper = mount(MCalendar, { props: { locale: 'en-US', views: ['month', 'week', 'day', 'agenda'] } })
    const week = wrapper.findAll('button').find((b) => b.text() === 'Week')!
    await week.trigger('click')
    expect(wrapper.emitted('update:view')![0]).toEqual(['week'])
    expect(wrapper.find('[data-scheduler-day]').exists()).toBe(true)
  })

  it('picking a day opens #day-detail beside the calendar (detail="side"), and close clears it', async () => {
    wrapper = mount(MCalendar, {
      props: { locale: 'en-US', events: many, detail: 'side' },
      slots: { 'day-detail': ({ date, events }: any) => `${date}: ${events.length}` },
    })
    expect(wrapper.find('[data-calendar-detail]').exists()).toBe(false)
    await wrapper.find('[data-calendar-day="2026-12-17"]').trigger('click')
    expect(wrapper.find('[data-calendar-detail]').text()).toContain('2026-12-17: 5')
    await wrapper.find('[data-calendar-detail] button').trigger('click')
    expect(wrapper.find('[data-calendar-detail]').exists()).toBe(false)
    expect(wrapper.emitted('update:selectedDate')!.at(-1)).toEqual([null])
  })

  it('expressive draws today and the selected day as shapes', async () => {
    wrapper = mount(MCalendar, { props: { locale: 'en-US', variant: 'expressive', selectedDate: '2026-12-17' } })
    expect(wrapper.find('[data-calendar-day="2026-12-06"] svg[data-calendar-mark], [data-calendar-day="2026-12-06"] [data-calendar-mark]').exists()).toBe(true)
    expect(wrapper.find('[data-calendar-day="2026-12-17"] [data-calendar-mark]').exists()).toBe(true)
    expect(wrapper.find('[data-calendar-day="2026-12-16"] [data-calendar-mark]').exists()).toBe(false)
  })
})

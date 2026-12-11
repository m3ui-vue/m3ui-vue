import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MCalendarMonth from '../components/_MCalendarMonth.vue'
import MDatePickerModal from '../components/MDatePickerModal.vue'

// The date pickers' days as Compose draws them (DatePicker.kt's Day, DateRangePicker.kt's drawRangeBackground):
// a 40 × 40dp circle centered in the cell (DateContainerWidth/Height, CornerFull), and a range as one continuous
// secondary-container band from the middle of the start day to the middle of the end day, across week rows.

let wrapper: VueWrapper | undefined
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 15, 12)) // Sunday 15 March 2026
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
  document.body.innerHTML = ''
})

function month(props: Record<string, unknown>) {
  wrapper = mount(MCalendarMonth, {
    props: { view: new Date(2026, 2, 1), locale: 'en-US', start: null, ...props },
    attachTo: document.body,
  })
  return wrapper
}
const cells = () => [...document.body.querySelectorAll<HTMLButtonElement>('.grid-cols-7 > button')]
// Only the month's days are buttons (Compose's Month leaves the cells of the months around it empty)
const cell = (n: number) => cells()[n - 1]!
const dot = (n: number) => cell(n).querySelector<HTMLElement>('[data-day-indicator]')!
const edge = (n: number) => cell(n).querySelector<HTMLElement>('[data-range-band]')?.dataset.edge ?? null

describe('date picker days', () => {
  it('draws the selected day and today as a centered 40 × 40 circle, the whole cell staying the button', () => {
    month({ start: '2026-03-10' })
    expect(cell(10).textContent!.trim()).toBe('10')
    for (const n of [10, 15]) {
      expect(dot(n).className).toContain('size-10')
      expect(dot(n).className).toContain('rounded-full')
      expect(cell(n).className).toContain('h-12 w-full') // 48dp cells (RecommendedSizeForAccessibility), the circle 40
      expect(cell(n).className).not.toMatch(/rounded|bg-primary|border/)
    }
    expect(dot(10).className).toContain('bg-primary text-on-primary')
    expect(dot(15).className).toContain('border border-primary text-primary')
  })

  it('WeekDays: a 48dp row of body-large on-surface narrow names read as the full ones, from the locale\'s first day', () => {
    month({ start: null, locale: 'de-DE' })
    const grid = cell(1).parentElement!
    const header = grid.previousElementSibling as HTMLElement
    expect(header.className).toContain('h-12')
    const first = header.children[0] as HTMLElement
    expect(first.className).toContain('text-body-large text-on-surface')
    expect(first.className).not.toContain('font-medium')
    expect(first.querySelector('[aria-hidden]')!.textContent).toBe('M')
    expect(first.querySelector('.sr-only')!.textContent).toBe('Montag')
    // 1 March 2026 is a Sunday: the 7th cell of a week that starts on Monday
    expect(grid.children[6]!.textContent!.trim()).toBe('1')
  })

  it('a disabled selected day keeps its circle at 38% (disabledSelectedDayContainerColor)', () => {
    month({ start: '2026-03-10', max: '2026-03-05' })
    expect(dot(10).className).toContain('bg-primary/38 text-on-primary/38')
  })

  it('a single date draws no range band', () => {
    month({ start: '2026-03-10' })
    expect(document.body.querySelectorAll('[data-range-band]')).toHaveLength(0)
  })

  it('the day grid has no column gap, so the band\'s pieces meet', () => {
    month({ start: '2026-03-10' })
    const grid = cell(1).parentElement!
    expect(grid.className).not.toMatch(/(^|\s)gap-(0\.5|x-)/)
  })
})

describe('range band (drawRangeBackground)', () => {
  it('runs from the middle of the start day to the middle of the end day, edge to edge across the weeks', () => {
    // Thursday 12 to Wednesday 18: wraps from the week ending Sunday 15 to the one starting Monday 16
    month({ range: true, start: '2026-03-12', end: '2026-03-18' })
    expect([11, 12, 13, 14, 15, 16, 17, 18, 19].map(edge)).toEqual([
      null, 'first', 'middle', 'middle', 'middle', 'middle', 'middle', 'last', null,
    ])
    const band = (n: number) => cell(n).querySelector<HTMLElement>('[data-range-band]')!
    // Logical insets: the start day covers its end half, the end day its start half; mirrors in RTL by itself
    expect(band(12).className).toContain('start-1/2 end-0')
    expect(band(18).className).toContain('start-0 end-1/2')
    expect(band(15).className).toContain('inset-x-0')
    for (const n of [12, 15, 18]) {
      expect(band(n).className).toContain('bg-secondary-container')
      expect(band(n).className).toContain('inset-y-1') // 40dp of the 48dp row: RangeSelectionActiveIndicatorContainerHeight
      expect(band(n).className).not.toMatch(/left|right/)
    }
    // Start and end are circles over the band
    expect(dot(12).className).toContain('bg-primary text-on-primary')
    expect(dot(18).className).toContain('bg-primary text-on-primary')
  })

  it('days in range read on-secondary-container; today in range keeps its outline', () => {
    month({ range: true, start: '2026-03-12', end: '2026-03-18' })
    expect(dot(13).className).toContain('text-on-secondary-container')
    expect(dot(13).className).not.toMatch(/(^|\s)bg-/)
    expect(dot(15).className).toContain('border border-primary')
    expect(dot(15).className).toContain('text-on-secondary-container')
  })

  it('a disabled day inside the range keeps the band under it', () => {
    month({ range: true, start: '2026-03-02', end: '2026-03-06', max: '2026-03-04' })
    expect(edge(5)).toBe('middle')
    expect(dot(5).className).toContain('text-on-surface/38')
  })

  it('a range of one day draws no band', () => {
    month({ range: true, start: '2026-03-12', end: '2026-03-12' })
    expect(document.body.querySelectorAll('[data-range-band]')).toHaveLength(0)
  })

  it('while picking the end, the band runs up to the hovered day without reaching into it', async () => {
    month({ range: true, start: '2026-03-12', end: null, preview: true })
    cell(9).dispatchEvent(new MouseEvent('mouseenter'))
    await nextTick()
    expect([8, 9, 10, 11, 12, 13].map(edge)).toEqual([null, null, 'middle', 'middle', 'last', null])
    cell(15).dispatchEvent(new MouseEvent('mouseenter'))
    await nextTick()
    expect([11, 12, 13, 14, 15, 16].map(edge)).toEqual([null, 'first', 'middle', 'middle', null, null])
  })

  it('once the end is picked it gets its half of the band', () => {
    month({ range: true, start: '2026-03-12', end: '2026-03-15', preview: true })
    expect([12, 13, 14, 15].map(edge)).toEqual(['first', 'middle', 'middle', 'last'])
  })

  it('the single date pickers never draw one', async () => {
    wrapper = mount(MDatePickerModal, {
      props: { modelValue: '2026-03-10', show: false, locale: 'en-US' },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    await wrapper.setProps({ show: true })
    await nextTick()
    expect(document.body.querySelectorAll('[data-day-indicator]').length).toBe(31)
    expect(document.body.querySelectorAll('[data-range-band]')).toHaveLength(0)
  })
})

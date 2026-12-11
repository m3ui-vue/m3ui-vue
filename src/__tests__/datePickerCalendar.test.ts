import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDatePickerModal from '../components/MDatePickerModal.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'

// The month grid of the date pickers (dropdown and dialog, single and range): what each day looks like, picking
// days, moving between months and the year grid

let wrapper: VueWrapper | undefined
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 15, 12))
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
}
/** The day buttons, the first being Monday of the week the month starts in */
const days = () => [...document.body.querySelectorAll<HTMLButtonElement>('.grid-cols-7 > button')]
const day = (n: number, current = true) => {
  const all = days()
  const first = all.findIndex((b) => b.textContent!.trim() === '1')
  const list = current ? all.slice(first) : all
  return list.find((b) => b.textContent!.trim() === String(n))!
}
/** A day's 40 × 40 circle (the button is the whole cell) */
const dot = (n: number, current = true) => day(n, current).querySelector<HTMLElement>('[data-day-indicator]')!
const band = (n: number) => day(n).querySelector<HTMLElement>('[data-range-band]')
const title = () => document.body.querySelector<HTMLElement>('[aria-expanded]:not([aria-haspopup])')!.textContent!.trim()
const button = (label: RegExp) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((b) => label.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!

interface Case {
  name: string
  comp: Component
  range: boolean
  modal: boolean
}
const cases: Case[] = [
  { name: 'MDatePicker', comp: MDatePicker, range: false, modal: false },
  { name: 'MDatePickerModal', comp: MDatePickerModal, range: false, modal: true },
  { name: 'MDateRangePicker', comp: MDateRangePicker, range: true, modal: false },
  // MDateRangePickerModal has no month grid: Compose's DateRangePicker scrolls its months (dateRangeMonthList.test.ts)
]

async function open(c: Case, value: unknown, extra: Record<string, unknown> = {}) {
  wrapper = mount(c.comp, {
    props: { modelValue: value, locale: 'en-US', ...extra, ...(c.modal ? { show: false } : {}) },
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
  if (c.modal) await wrapper.setProps({ show: true })
  else await wrapper.find('button').trigger('click')
  await settle()
}

describe.each(cases)('$name month grid', (c) => {
  const value = c.range ? { start: '2026-03-10', end: '2026-03-13' } : '2026-03-10'

  it('opens on the value\'s month, marking it and today, with empty cells for the other months\' days', async () => {
    await open(c, value)
    expect(title()).toMatch(/March 2026/)
    // Compose's Month: six 48dp rows, only the month's days drawn (March 2026 starts on a Sunday, the US week too)
    expect(days().length).toBe(31)
    const grid = days()[0]!.parentElement!
    expect(grid.children).toHaveLength(42)
    expect(grid.children[0]!.tagName).toBe('BUTTON')
    expect(grid.children[31]!.tagName).toBe('SPAN')
    expect(dot(10).className).toContain('bg-primary text-on-primary')
    expect(dot(15).className).toContain('border border-primary')
    expect(dot(20).className).toContain('text-on-surface group-hover:bg-on-surface/8')
    if (c.range) {
      expect(dot(13).className).toContain('bg-primary text-on-primary')
      expect(dot(11).className).toContain('text-on-secondary-container')
      expect(band(11)!.className).toContain('bg-secondary-container')
    }
    for (const b of days()) expect(b.className).toContain('h-12 w-full text-body-large')
  })

  it('moves between months with the arrows', async () => {
    await open(c, value)
    button(/next month/i).click()
    await settle()
    expect(title()).toMatch(/April 2026/)
    button(/previous month/i).click()
    button(/previous month/i).click()
    await settle()
    expect(title()).toMatch(/February 2026/)
  })

  it('jumps to a year from the month title', async () => {
    await open(c, value)
    document.body.querySelector<HTMLElement>('[aria-expanded]:not([aria-haspopup])')!.click()
    await settle()
    const year = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === '2030')!
    year.click()
    await settle()
    expect(title()).toMatch(/March 2030/)
    expect(days().length).toBe(31)
  })

  it('disables the days outside min and max', async () => {
    await open(c, c.range ? { start: null, end: null } : null, { min: '2026-03-05', max: '2026-03-25' })
    expect(day(4).disabled).toBe(true)
    expect(dot(4).className).toContain('text-on-surface/38')
    expect(day(26).disabled).toBe(true)
    expect(day(5).disabled).toBe(false)
  })

  it.runIf(!c.range)('picks a day', async () => {
    await open(c, null)
    day(20).click()
    await settle()
    if (c.modal) {
      expect(dot(20).className).toContain('bg-primary text-on-primary')
      button(/^OK$/).click()
      await settle()
    }
    expect(wrapper!.emitted('update:modelValue')?.at(-1)).toEqual(['2026-03-20'])
  })

  it.runIf(c.range)('picks a range, previewing it while hovering the end', async () => {
    await open(c, { start: null, end: null })
    day(5).click()
    await settle()
    if (!c.modal) await wrapper!.setProps({ modelValue: wrapper!.emitted('update:modelValue')!.at(-1)![0] })
    await settle()
    day(9).dispatchEvent(new MouseEvent('mouseenter'))
    await settle()
    expect(band(7)?.dataset.edge).toBe('middle')
    day(9).click()
    await settle()
    if (c.modal) {
      button(/^Save$/).click()
      await settle()
    }
    expect(wrapper!.emitted('update:modelValue')?.at(-1)).toEqual([{ start: '2026-03-05', end: '2026-03-09' }])
  })
})

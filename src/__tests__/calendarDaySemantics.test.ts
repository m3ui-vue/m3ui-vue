import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'

// Each calendar day reads as Compose's Day: a button pressed when selected, named by its full date after its state
// ("Start date" / "End date" / "In range" on a range, then "Today"); today is aria-current="date". The docked
// pickers' panels are dialogs their field announces
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }
const day = (n: number) => [...document.body.querySelectorAll<HTMLButtonElement>('.grid-cols-7 button')].find((b) => b.textContent?.trim() === String(n) && !b.querySelector('[data-day-indicator]')!.className.includes('/50'))!

describe('calendar day semantics', () => {
  it('a single date: full date name, pressed when selected, today current', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 2, 20, 10))
    const w = mount(MDatePicker, { props: { modelValue: '2026-03-14', locale: 'en-US' }, attachTo: document.body })
    await w.find('button').trigger('click')
    await tick()
    const d14 = day(14)
    expect(d14.getAttribute('aria-label')).toBe('Saturday, March 14, 2026')
    expect(d14.getAttribute('aria-pressed')).toBe('true')
    expect(day(15).getAttribute('aria-pressed')).toBe('false')
    expect(day(20).getAttribute('aria-current')).toBe('date')
    expect(day(20).getAttribute('aria-label')).toBe('Today, Friday, March 20, 2026')
    // no range words outside a range picker
    expect(day(15).getAttribute('aria-label')).toBe('Sunday, March 15, 2026')
  })

  it('a range: start, end and in-between days say so', async () => {
    const w = mount(MDateRangePicker, { props: { modelValue: { start: '2026-03-10', end: '2026-03-14' }, locale: 'en-US' }, attachTo: document.body })
    await w.find('button').trigger('click')
    await tick()
    expect(day(10).getAttribute('aria-label')).toBe('Start date, Tuesday, March 10, 2026')
    expect(day(12).getAttribute('aria-label')).toBe('In range, Thursday, March 12, 2026')
    expect(day(14).getAttribute('aria-label')).toBe('End date, Saturday, March 14, 2026')
    expect(day(10).getAttribute('aria-pressed')).toBe('true')
    expect(day(12).getAttribute('aria-pressed')).toBe('false')
  })
})

describe.each([
  ['MDatePicker', MDatePicker, { modelValue: null }],
  ['MDateRangePicker', MDateRangePicker, { modelValue: { start: null, end: null } }],
  ['MTimePicker', MTimePicker, { modelValue: null }],
] as const)('%s docked', (_, Comp, props) => {
  it('announces its panel as a dialog, named by the label', async () => {
    const w = mount(Comp as any, { props: { ...props, label: 'When' }, attachTo: document.body })
    const trigger = w.find('button')
    expect(trigger.attributes('aria-haspopup')).toBe('dialog')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    await tick()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const panel = document.body.querySelector('.fixed.z-500')!
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panel.getAttribute('aria-label')).toBe('When')
  })
})

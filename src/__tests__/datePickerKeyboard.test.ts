import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MCalendarMonth from '../components/_MCalendarMonth.vue'
import MDateRangePickerInline from '../components/MDateRangePickerInline.vue'

// Compose's keys between days (DatePicker.kt's dayOnKeyEvent + the default directional focus): left / right to the
// previous / next day that can be picked, past the month's edges to the month before / after (goToMonth), mirrored
// in RTL; up / down a week away (in the range list, on into the months around)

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
})

const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
}
const dayEl = (iso: string) => document.body.querySelector<HTMLButtonElement>(`[data-iso="${iso}"]`)!
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.iso
async function press(iso: string, key: string) {
  dayEl(iso).focus()
  dayEl(iso).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await settle()
}
function month(props: Record<string, unknown> = {}, attrs: Record<string, string> = {}) {
  const host = document.createElement('div')
  for (const [k, v] of Object.entries(attrs)) host.setAttribute(k, v)
  document.body.appendChild(host)
  wrapper = mount(MCalendarMonth, {
    props: { view: new Date(2026, 2, 1), 'onUpdate:view': (v: Date) => wrapper!.setProps({ view: v }), locale: 'en-US', start: null, ...props },
    attachTo: host,
  })
}

describe('the month grid\'s keys', () => {
  it('left / right go to the previous / next day, up / down a week away', async () => {
    month()
    await press('2026-03-10', 'ArrowRight')
    expect(focused()).toBe('2026-03-11')
    await press('2026-03-11', 'ArrowDown')
    expect(focused()).toBe('2026-03-18')
    await press('2026-03-18', 'ArrowUp')
    expect(focused()).toBe('2026-03-11')
    await press('2026-03-11', 'ArrowLeft')
    expect(focused()).toBe('2026-03-10')
  })

  it('past the first / last day the month before / after comes in, its day focused', async () => {
    month()
    await press('2026-03-01', 'ArrowLeft')
    expect(focused()).toBe('2026-02-28')
    expect(wrapper!.text()).toContain('February 2026')
    await press('2026-02-28', 'ArrowRight')
    expect(focused()).toBe('2026-03-01')
    // Up / down stay in the month: nothing above its first week
    await press('2026-03-03', 'ArrowUp')
    expect(focused()).toBe('2026-03-03')
    expect(wrapper!.text()).toContain('March 2026')
  })

  it('skips the days that can\'t be picked', async () => {
    month({ selectableDates: (iso: string) => ![0, 6].includes(new Date(`${iso}T00:00:00`).getDay()) })
    await press('2026-03-06', 'ArrowRight') // Friday → Monday
    expect(focused()).toBe('2026-03-09')
  })

  it('mirrors left and right in RTL', async () => {
    month({}, { dir: 'rtl' })
    await press('2026-03-10', 'ArrowLeft')
    expect(focused()).toBe('2026-03-11')
  })
})

describe('the range list\'s keys', () => {
  it('cross into the next month across and down', async () => {
    wrapper = mount(MDateRangePickerInline, { props: { modelValue: { start: '2026-06-10', end: null }, locale: 'en-US' }, attachTo: document.body })
    await settle()
    await press('2026-06-30', 'ArrowRight')
    expect(focused()).toBe('2026-07-01')
    await press('2026-06-28', 'ArrowDown')
    expect(focused()).toBe('2026-07-05')
  })
})

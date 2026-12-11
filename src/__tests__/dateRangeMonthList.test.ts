import { describe, it, expect, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import MDateRangePickerInline from '../components/MDateRangePickerInline.vue'
import MDateRangePickerModal from '../components/MDateRangePickerModal.vue'
import MDatePickerInline from '../components/MDatePickerInline.vue'

// Compose's DateRangePicker picks on VerticalMonthsList: the weekdays fixed over every month of yearRange one under
// another (each with its month and year, six 48dp weeks, empty cells for the days around it), no arrows or year grid;
// a pick doesn't move the list. Its headline wraps a date that doesn't fit (Texts with no maxLines); the dialog is
// full screen on a phone (DateRangePickerSample's fillMaxSize), a dialog on a wider window (MDC-Android's rule)

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
}
const MONTH = 48 + 6 * 48
const months = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-month-item]')]
const monthNamed = (root: ParentNode, name: string) => months(root).find((m) => m.firstElementChild!.textContent!.trim() === name)
const dayIn = (month: HTMLElement, n: number) =>
  [...month.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === String(n))!

describe('the range picker\'s months (VerticalMonthsList)', () => {
  it('weekdays over a list of months, each titled, with no arrows, no year grid and no days of the months around it', async () => {
    wrapper = mount(MDateRangePickerInline, { props: { modelValue: { start: '2026-06-10', end: null }, locale: 'en-US' } })
    await settle()
    const list = wrapper.element.querySelector<HTMLElement>('[data-month-list]')!
    expect(list).toBeTruthy()
    expect(wrapper.find('[aria-label="Next month"]').exists()).toBe(false)
    expect(wrapper.find('[aria-expanded]').exists()).toBe(false)
    // The weekday row sits outside the scrolling list (fixed on top)
    expect(list.previousElementSibling!.className).toContain('h-12')
    // Opens on the start's month, scrolled to the top
    expect(list.scrollTop).toBe(((2026 - 1900) * 12 + 5) * MONTH)
    const june = monthNamed(wrapper.element, 'June 2026')!
    expect(june.firstElementChild!.className).toContain('text-title-small')
    // June has 30 days, and only those are buttons (48dp rows)
    const buttons = june.querySelectorAll<HTMLButtonElement>('button')
    expect(buttons.length).toBe(30)
    expect(buttons[0]!.className).toContain('h-12')
    expect(monthNamed(wrapper.element, 'July 2026')).toBeTruthy()
  })

  it('a range across two months draws its band in both, and a pick doesn\'t move the list', async () => {
    wrapper = mount(MDateRangePickerInline, { props: { modelValue: { start: '2026-06-28', end: '2026-07-03' }, locale: 'en-US' } })
    await settle()
    const list = wrapper.element.querySelector<HTMLElement>('[data-month-list]')!
    const top = list.scrollTop
    const june = monthNamed(wrapper.element, 'June 2026')!
    const july = monthNamed(wrapper.element, 'July 2026')!
    expect(dayIn(june, 29).querySelector('[data-range-band]')!.getAttribute('data-edge')).toBe('middle')
    expect(dayIn(july, 2).querySelector('[data-range-band]')!.getAttribute('data-edge')).toBe('middle')
    expect(dayIn(july, 3).querySelector('[data-range-band]')!.getAttribute('data-edge')).toBe('last')
    dayIn(july, 10).click()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ start: '2026-07-10', end: null }])
    await wrapper.setProps({ modelValue: { start: '2026-07-10', end: null } })
    await settle()
    expect(list.scrollTop).toBe(top)
  })

  it('scrolling shows the months under', async () => {
    wrapper = mount(MDateRangePickerInline, { props: { modelValue: { start: '2026-06-10', end: null }, locale: 'en-US' } })
    await settle()
    const list = wrapper.element.querySelector<HTMLElement>('[data-month-list]')!
    list.scrollTop = ((2026 - 1900) * 12 + 10) * MONTH
    list.dispatchEvent(new Event('scroll'))
    await settle()
    expect(monthNamed(wrapper.element, 'November 2026')).toBeTruthy()
    expect(monthNamed(wrapper.element, 'June 2026')).toBeUndefined()
  })
})

describe('the headline in a narrow box', () => {
  it('a range\'s dates wrap where they don\'t fit (DateRangePickerHeadline\'s Texts have no maxLines), with no truncation', async () => {
    wrapper = mount(MDateRangePickerInline, { props: { modelValue: { start: '2026-12-10', end: '2026-12-20' }, locale: 'en-US' } })
    const headline = wrapper.find('[data-date-headline]').element as HTMLElement
    expect(headline.className).not.toContain('truncate')
    expect(headline.className).not.toContain('whitespace-nowrap')
    expect(headline.querySelector('[data-headline-start]')!.className).toContain('shrink-0')
    expect(headline.querySelector('[data-headline-end]')!.className).toContain('min-w-0')
  })

  it('a single date stays on one line, clipped (DatePickerHeadline: maxLines = 1)', async () => {
    wrapper = mount(MDatePickerInline, { props: { modelValue: '2026-12-10', locale: 'en-US' } })
    const headline = wrapper.find('[data-date-headline]').element as HTMLElement
    expect(headline.className).toContain('whitespace-nowrap')
    expect(headline.className).toContain('overflow-hidden')
  })
})

// MDC-Android's MaterialDatePicker picks its range theme by size (RangeDateSelector.getDefaultThemeResId): full screen
// while the shorter side is at most mtrl_calendar_maximum_default_fullscreen_minor_axis (480dp), a dialog otherwise.
// fullscreen="auto" (the default) does that with the window, live; true/false force one
function setWindow(width: number, height: number) {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height)
  window.dispatchEvent(new Event('resize'))
}
const isFs = () => !!document.body.querySelector('.dialog-fs')
const rangeBox = () => document.body.querySelector<HTMLElement>('[data-date-range-actions]')!.parentElement!
const saveButton = () => [...document.body.querySelectorAll<HTMLButtonElement>('[data-date-range-actions] button')].at(-1)!
const mountModal = (props: Record<string, unknown> = {}) =>
  mount(MDateRangePickerModal, {
    props: { modelValue: { start: null, end: null }, show: true, locale: 'en-US', ...props },
    attachTo: document.body,
  })

describe('MDateRangePickerModal: full screen on phones, a dialog on wider windows', () => {
  afterEach(() => vi.restoreAllMocks())

  it('a phone-sized window (shorter side <= 480) gets the full-screen picker', async () => {
    setWindow(412, 915)
    wrapper = mountModal()
    await settle()
    expect(isFs()).toBe(true)
  })

  it('a phone in landscape (915x412) stays full screen: the shorter side decides, not the width', async () => {
    setWindow(915, 412)
    wrapper = mountModal()
    await settle()
    expect(isFs()).toBe(true)
  })

  it('a desktop window gets the centered dialog with a bounded height', async () => {
    setWindow(1440, 900)
    wrapper = mountModal()
    await settle()
    expect(isFs()).toBe(false)
    expect(rangeBox().className).toContain('h-[min(616px,calc(100dvh-2rem))]')
  })

  it('switches live on resize while open, keeping the range picked so far', async () => {
    setWindow(1440, 900)
    wrapper = mountModal({ modelValue: { start: '2026-03-10', end: '2026-03-14' }, yearRange: [2026, 2026] })
    await settle()
    expect(isFs()).toBe(false)
    dayIn(monthNamed(document.body, 'March 2026')!, 20).click()
    await settle()
    setWindow(400, 800)
    await settle()
    expect(isFs()).toBe(true)
    // A new start at 20 and no end yet: Save stays disabled until the end is picked
    expect(saveButton().disabled).toBe(true)
    dayIn(monthNamed(document.body, 'March 2026')!, 25).click()
    await settle()
    setWindow(1200, 800)
    await settle()
    expect(isFs()).toBe(false)
    saveButton().click()
    await settle()
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([{ start: '2026-03-20', end: '2026-03-25' }])
  })

  it('keeps the typed-dates mode across a live switch', async () => {
    setWindow(1440, 900)
    wrapper = mountModal()
    await settle()
    expect(months(document.body).length).toBeGreaterThan(0)
    document.body.querySelector<HTMLButtonElement>('[aria-label="Switch to text input"]')!.click()
    await settle()
    expect(months(document.body).length).toBe(0)
    setWindow(400, 800)
    await settle()
    expect(isFs()).toBe(true)
    expect(months(document.body).length).toBe(0)
  })

  it(':fullscreen true / false force one layout whatever the window', async () => {
    setWindow(1440, 900)
    wrapper = mountModal({ fullscreen: true })
    await settle()
    expect(isFs()).toBe(true)
    wrapper.unmount()
    document.body.innerHTML = ''
    setWindow(400, 800)
    wrapper = mountModal({ fullscreen: false })
    await settle()
    expect(isFs()).toBe(false)
    expect(rangeBox().className).toContain('h-[min(616px,calc(100dvh-2rem))]')
  })
})

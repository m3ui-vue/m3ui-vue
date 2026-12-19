import { describe, it, expect, afterEach } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { firstDayOfWeek, isoDate, useCalendarMonth } from '../composables/_useCalendarMonth'
import MDatePickerModal from '../components/MDatePickerModal.vue'

afterEach(() => {
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

describe('useCalendarMonth (the date pickers\' shared month grid)', () => {
  const month = (date: string, min?: string, max?: string) =>
    useCalendarMonth(ref(new Date(date + 'T00:00:00')), { locale: () => 'en-US', min: () => min, max: () => max })

  it('lays out six weeks from the locale\'s first day (Sunday in the US), the neighbors\' days marked not current', () => {
    // October 2026 starts on a Thursday
    const { days, monthLabel, weekdays, weekdayNames } = month('2026-10-20')
    expect(days.value).toHaveLength(42)
    expect(days.value[0]).toEqual({ date: 27, current: false, iso: '2026-09-27', disabled: false })
    expect(days.value[4]).toEqual({ date: 1, current: true, iso: '2026-10-01', disabled: false })
    expect(days.value.filter((d) => d.current)).toHaveLength(31)
    expect(days.value[41]!.iso).toBe('2026-11-07')
    expect(monthLabel.value).toBe('October 2026')
    expect(weekdays.value).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    expect(weekdayNames.value[0]).toBe('Sunday')
  })

  it('starts the week where the locale does (Compose\'s CalendarModel.firstDayOfWeek)', () => {
    const first = (locale: string) =>
      useCalendarMonth(ref(new Date('2026-10-20T00:00:00')), { locale: () => locale, min: () => undefined, max: () => undefined }).weekdayNames.value[0]
    expect(first('de-DE')).toBe('Montag')
    expect(first('es')).toBe('lunes')
    expect(first('ar-EG')).toMatch(/السبت/)
    expect(firstDayOfWeek('en-US')).toBe(0)
    expect(firstDayOfWeek('fr')).toBe(1)
  })

  it('without Intl weekInfo (Firefox) it reads CLDR\'s table by the likely region', () => {
    const proto = Intl.Locale.prototype as unknown as Record<string, unknown>
    const saved = { getWeekInfo: Object.getOwnPropertyDescriptor(proto, 'getWeekInfo'), weekInfo: Object.getOwnPropertyDescriptor(proto, 'weekInfo') }
    Object.defineProperty(proto, 'getWeekInfo', { value: undefined, configurable: true })
    Object.defineProperty(proto, 'weekInfo', { get: () => undefined, configurable: true })
    try {
      expect(firstDayOfWeek('en')).toBe(0)
      expect(firstDayOfWeek('pt')).toBe(0)
      expect(firstDayOfWeek('de')).toBe(1)
      expect(firstDayOfWeek('ar')).toBe(6)
      expect(firstDayOfWeek('dv-MV')).toBe(5)
    } finally {
      for (const [k, d] of Object.entries(saved)) {
        if (d) Object.defineProperty(proto, k, d)
        else delete proto[k]
      }
    }
  })

  it('disables the days outside min and max', () => {
    const { days } = month('2026-10-20', '2026-10-10', '2026-10-15')
    const disabled = (iso: string) => days.value.find((d) => d.iso === iso)!.disabled
    expect([disabled('2026-10-09'), disabled('2026-10-10'), disabled('2026-10-15'), disabled('2026-10-16')]).toEqual([true, false, false, true])
  })

  it('moves a month at a time from the 31st without skipping one', () => {
    const view = ref(new Date('2026-03-31T00:00:00'))
    const { nextMonth, prevMonth, monthLabel } = useCalendarMonth(view, { locale: () => 'en-US', min: () => undefined, max: () => undefined })
    nextMonth()
    expect(monthLabel.value).toBe('April 2026')
    prevMonth()
    prevMonth()
    expect(monthLabel.value).toBe('February 2026')
  })

  it('isoDate rolls months and days over like Date', () => {
    expect(isoDate(2026, -1, 31)).toBe('2025-12-31')
    expect(isoDate(2026, 1, 29)).toBe('2026-03-01')
  })

  it('the modal date picker opened on the 31st goes to the next month, not the one after', async () => {
    const w = mount(MDatePickerModal, { props: { modelValue: '2026-03-31', show: false, locale: 'en-US' }, attachTo: document.body })
    await w.setProps({ show: true })
    await nextTick()
    const next = document.querySelector<HTMLElement>('[aria-label="Next month"]')!
    next.click()
    await nextTick()
    expect(document.body.textContent).toContain('April 2026')
    w.unmount()
  })

  it('lists every year of the range, disabling the ones min/max leave no day in (as Compose)', () => {
    const view = ref(new Date('2026-03-10T00:00:00'))
    const all = useCalendarMonth(view, { locale: () => 'en-US', min: () => undefined, max: () => undefined })
    expect(all.years.value[0]).toEqual({ year: 1900, disabled: false })
    expect(all.years.value.at(-1)).toEqual({ year: 2100, disabled: false })
    const narrow = useCalendarMonth(view, { locale: () => 'en-US', min: () => '2020-06-15', max: () => '2030-02-01', yearRange: () => [2018, 2032] })
    expect(narrow.years.value.filter((y) => !y.disabled).map((y) => y.year)).toEqual([2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030])
    expect(narrow.years.value.filter((y) => y.disabled).map((y) => y.year)).toEqual([2018, 2019, 2031, 2032])
  })

  it('showYear keeps the month on view, brought inside min/max', () => {
    const view = ref(new Date('2026-03-10T00:00:00'))
    const { showYear, monthLabel } = useCalendarMonth(view, { locale: () => 'en-US', min: () => '2020-06-15', max: () => '2030-02-01' })
    showYear(2023)
    expect(monthLabel.value).toBe('March 2023')
    showYear(2020)
    expect(monthLabel.value).toBe('June 2020')
    showYear(2030)
    expect(monthLabel.value).toBe('February 2030')
  })

  it('the modal date picker jumps to a year from the grid its month title opens', async () => {
    const w = mount(MDatePickerModal, { props: { modelValue: '2026-03-12', show: false, locale: 'en-US', max: '2026-12-31' }, attachTo: document.body })
    await w.setProps({ show: true })
    await nextTick()
    const toggle = document.querySelector<HTMLElement>('[aria-expanded]:not([aria-haspopup])')!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    toggle.click()
    await nextTick()
    await nextTick()
    const grid = document.querySelector<HTMLElement>('[role="radiogroup"]')!
    expect(grid).toBeTruthy()
    // The arrows hide while the grid is open
    expect(document.querySelector('[aria-label="Next month"]')).toBeNull()
    const checked = grid.querySelector<HTMLElement>('[aria-checked="true"]')!
    // The whole range, the years after max disabled
    const yearBtn = (y: string) => Array.from(grid.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.trim() === y)!
    expect(yearBtn('2100').disabled).toBe(true)
    expect(yearBtn('2026').disabled).toBe(false)
    expect(checked.textContent!.trim()).toBe('2026')
    expect(document.activeElement).toBe(checked)
    // Arrow up: three years back (one row)
    checked.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(document.activeElement!.textContent!.trim()).toBe('2023')
    const y1995 = Array.from(grid.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent!.trim() === '1995')!
    y1995.click()
    await nextTick()
    expect(document.querySelector('[role="radiogroup"]')).toBeNull()
    expect(document.body.textContent).toContain('March 1995')
    expect(document.querySelector('[aria-label="Next month"]')).toBeTruthy()
    // Picking a day there and confirming
    const day = Array.from(document.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent!.trim() === '20')!
    day.click()
    await nextTick()
    Array.from(document.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent!.trim() === 'OK')!.click()
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['1995-03-20'])
    w.unmount()
  })

  // The other three pickers share the grid (_MPickGrid) and the menu button (_MMonthYearButton)
  const openYearsAndPick = async (year: string) => {
    const toggle = document.querySelector<HTMLElement>('[aria-expanded]:not([aria-haspopup])')!
    toggle.click()
    await nextTick()
    await nextTick()
    const grid = document.querySelector<HTMLElement>('[role="radiogroup"]')!
    expect(grid).toBeTruthy()
    expect(document.querySelector('[aria-label="Next month"]')).toBeNull()
    const btn = Array.from(grid.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.trim() === year)!
    btn.click()
    await nextTick()
    expect(document.querySelector('[role="radiogroup"]')).toBeNull()
    return grid
  }

  it.each([
    ['MDatePicker', () => import('../components/MDatePicker.vue'), { modelValue: '2026-03-12' }],
    ['MDateRangePicker', () => import('../components/MDateRangePicker.vue'), { modelValue: { start: '2026-03-12', end: null } }],
  ])('%s (docked) jumps to a year from its month title', async (_name, load, extra) => {
    const C = (await load()).default
    const w = mount(C as never, { props: { locale: 'en-US', ...extra }, attachTo: document.body })
    await w.find('button').trigger('click')
    await nextTick()
    await openYearsAndPick('1995')
    expect(document.body.textContent).toContain('March 1995')
    w.unmount()
  })

  it('lists the twelve months of the year on view, disabling the ones min/max leave no day in', () => {
    const view = ref(new Date('2026-03-12T00:00:00'))
    const { months, showMonth, monthLabel, monthName, yearName } = useCalendarMonth(view, { locale: () => 'en-US', min: () => '2026-02-15', max: () => '2026-10-01' })
    expect(months.value).toHaveLength(12)
    expect(months.value[8]).toEqual({ month: 8, label: 'Sep', name: 'September', disabled: false })
    expect(months.value.filter((m) => m.disabled).map((m) => m.month)).toEqual([0, 10, 11])
    expect([monthName.value, yearName.value]).toEqual(['March', '2026'])
    showMonth(9)
    expect(monthLabel.value).toBe('October 2026')
    view.value = new Date('2025-05-01T00:00:00')
    expect(months.value.every((m) => m.disabled)).toBe(true)
  })

  it('without monthPicker the title stays one button (Compose\'s), with it a month and a year button', async () => {
    const plain = mount(MDatePickerModal, { props: { modelValue: '2026-03-12', show: true, locale: 'en-US' }, attachTo: document.body })
    await nextTick()
    expect(document.querySelectorAll('[aria-expanded]:not([aria-haspopup])')).toHaveLength(1)
    plain.unmount()
    document.body.innerHTML = ''
    const w = mount(MDatePickerModal, { props: { modelValue: '2026-03-12', show: true, locale: 'en-US', monthPicker: true }, attachTo: document.body })
    await nextTick()
    const [month, year] = Array.from(document.querySelectorAll<HTMLElement>('[aria-expanded]:not([aria-haspopup])'))
    expect(month!.textContent).toContain('March')
    expect(year!.textContent).toContain('2026')
    w.unmount()
  })

  it('over the month grid the arrows step the year, off past min/max', async () => {
    const w = mount(MDatePickerModal, { props: { modelValue: '2026-03-12', show: true, locale: 'en-US', min: '2025-06-15', max: '2027-02-10', monthPicker: true }, attachTo: document.body })
    await nextTick()
    const [monthToggle, yearToggle] = Array.from(document.querySelectorAll<HTMLElement>('[aria-expanded]:not([aria-haspopup])'))
    expect(document.querySelector('[aria-label="Next year"]')).toBeNull()
    monthToggle!.click()
    await nextTick()
    const prev = () => document.querySelector<HTMLButtonElement>('[aria-label="Previous year"]')!
    const next = () => document.querySelector<HTMLButtonElement>('[aria-label="Next year"]')!
    expect(next().disabled).toBe(false)
    next().click()
    await nextTick()
    // March 2027 is past max (10 February 2027): the month on view is brought inside it
    expect(yearToggle!.textContent).toContain('2027')
    expect(monthToggle!.textContent).toContain('February')
    expect(next().disabled).toBe(true)
    prev().click()
    await nextTick()
    prev().click()
    await nextTick()
    expect(yearToggle!.textContent).toContain('2025')
    expect(prev().disabled).toBe(true)
    // The month grid stays open, showing the new year's months
    expect(document.querySelector('[role="radiogroup"]')).toBeTruthy()
    w.unmount()
  })

  it.each([
    ['MDatePickerModal', () => import('../components/MDatePickerModal.vue'), { modelValue: '2026-03-12', show: true }, false],
    ['MDatePicker', () => import('../components/MDatePicker.vue'), { modelValue: '2026-03-12' }, true],
    ['MDateRangePicker', () => import('../components/MDateRangePicker.vue'), { modelValue: { start: '2026-03-12', end: null } }, true],
    ['MDatePickerInline', () => import('../components/MDatePickerInline.vue'), { modelValue: '2026-03-12' }, false],
  ])('%s with monthPicker jumps to a month from the month grid', async (_name, load, extra, docked) => {
    const C = (await load()).default
    const w = mount(C as never, { props: { locale: 'en-US', max: '2026-10-31', monthPicker: true, ...extra }, attachTo: document.body })
    if (docked) await w.find('button').trigger('click')
    await nextTick()
    const monthToggle = document.querySelector<HTMLElement>('[aria-expanded]:not([aria-haspopup])')!
    expect(monthToggle.getAttribute('aria-label')).toBe('March, Switch to selecting a month')
    monthToggle.click()
    await nextTick()
    await nextTick()
    const grid = document.querySelector<HTMLElement>('[role="radiogroup"]')!
    expect(grid.getAttribute('aria-label')).toBe('Switch to selecting a month')
    expect(document.querySelector('[aria-label="Next month"]')).toBeNull()
    const buttons = Array.from(grid.querySelectorAll<HTMLButtonElement>('button'))
    expect(buttons.map((b) => b.textContent!.trim())).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
    // After max: disabled; the month on view checked and focused, read by its full name
    expect(buttons[10]!.disabled).toBe(true)
    const checked = grid.querySelector<HTMLElement>('[aria-checked="true"]')!
    expect(checked.getAttribute('aria-label')).toBe('March')
    expect(document.activeElement).toBe(checked)
    checked.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement!.textContent!.trim()).toBe('Jun')
    buttons[7]!.click()
    await nextTick()
    expect(document.querySelector('[role="radiogroup"]')).toBeNull()
    expect(document.activeElement).toBe(monthToggle)
    expect(monthToggle.textContent).toContain('August')
    expect(document.querySelector('[aria-label="Next month"]')).toBeTruthy()
    // The year button still opens the year grid, and the two don't stack
    const yearToggle = document.querySelectorAll<HTMLElement>('[aria-expanded]:not([aria-haspopup])')[1]!
    monthToggle.click()
    await nextTick()
    yearToggle.click()
    await nextTick()
    await nextTick()
    expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(1)
    Array.from(document.querySelectorAll<HTMLButtonElement>('[role="radiogroup"] button')).find((b) => b.textContent!.trim() === '1995')!.click()
    await nextTick()
    expect(monthToggle.textContent).toContain('August')
    expect(yearToggle.textContent).toContain('1995')
    w.unmount()
  })

  it('MDateRangePickerModal has no month title, arrows or year grid: its months scroll (DateRangePicker)', async () => {
    const C = (await import('../components/MDateRangePickerModal.vue')).default
    const w = mount(C, { props: { modelValue: { start: '2026-03-12', end: null }, show: false, locale: 'en-US', max: '2026-12-31' }, attachTo: document.body })
    await w.setProps({ show: true })
    await nextTick()
    expect(document.querySelector('[aria-expanded]:not([aria-haspopup])')).toBeNull()
    expect(document.querySelector('[data-month-list]')).toBeTruthy()
    w.unmount()
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import MDatePickerInline from '../components/MDatePickerInline.vue'
import MDateRangePickerInline from '../components/MDateRangePickerInline.vue'
import MDatePickerModal from '../components/MDatePickerModal.vue'
import MDateRangePickerModal from '../components/MDateRangePickerModal.vue'
import MDatePicker from '../components/MDatePicker.vue'
import { dateInputFormat, digitsToIso, formatDigits, isoToDigits, validateDateInput } from '../composables/_dateInput'

const messages = {
  invalidPattern: 'Date does not match expected pattern: {pattern}',
  invalidYearRange: 'Date out of expected year range {start} - {end}',
  notAllowed: 'Date not allowed: {date}',
  invalidRange: 'Invalid date range input',
}

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

// Compose's SelectableDates sample: no weekends, years from 2023
const noWeekends = (iso: string) => ![0, 6].includes(new Date(`${iso}T00:00:00`).getDay())
const from2023 = (year: number) => year > 2022

const dayButton = (root: ParentNode, label: string) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('button[aria-label]')).find((b) => b.getAttribute('aria-label')!.endsWith(label))!

async function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input'))
  await nextTick()
  await nextTick()
}

describe('the typed date (Compose\'s DateInput)', () => {
  const us = dateInputFormat('en-US')
  const es = dateInputFormat('es-ES')

  it('follows the locale\'s order and delimiter', () => {
    expect(us.pattern).toBe('MM/DD/YYYY')
    expect(es.pattern).toBe('DD/MM/YYYY')
    expect(dateInputFormat('de').pattern).toBe('DD.MM.YYYY')
    expect(dateInputFormat('ko').pattern).toBe('YYYY.MM.DD')
    expect(isoToDigits('2026-06-23', es)).toBe('23062026')
  })

  it('draws the delimiter as soon as the part before it is complete (DateOutputTransformation)', () => {
    expect(formatDigits('2', es)).toBe('2')
    expect(formatDigits('23', es)).toBe('23/')
    expect(formatDigits('230', es)).toBe('23/0')
    expect(formatDigits('2306', es)).toBe('23/06/')
    expect(formatDigits('23062026', es)).toBe('23/06/2026')
  })

  it('validates in Compose\'s order: pattern, year range, selectable, range', () => {
    const v = (digits: string, rules = {}) => validateDateInput(digitsToIso(digits, us), us, rules, messages, 'en-US')
    expect(v('02312026')).toBe('Date does not match expected pattern: MM/DD/YYYY')
    expect(v('13012026')).toBe('Date does not match expected pattern: MM/DD/YYYY')
    expect(v('06132026', { yearRange: [2000, 2025] })).toBe('Date out of expected year range 2000 - 2025')
    expect(v('06132026', { selectableDates: noWeekends })).toBe('Date not allowed: Jun 13, 2026')
    expect(v('06122026', { selectableDates: noWeekends })).toBe('')
    expect(v('06122022', { selectableYears: from2023 })).toBe('Date not allowed: Jun 12, 2022')
    expect(v('06122026', { max: '2026-06-01' })).toBe('Date not allowed: Jun 12, 2026')
    expect(v('06122026', { role: 'start', end: '2026-06-10' })).toBe('Invalid date range input')
    expect(v('06092026', { role: 'end', start: '2026-06-10' })).toBe('Invalid date range input')
  })
})

describe('MDatePickerInline (Compose\'s DatePicker)', () => {
  it('has Compose\'s header: title, a headline that says no date yet, the mode toggle', () => {
    wrapper = mount(MDatePickerInline, { props: { modelValue: null, locale: 'en-US' } })
    expect(wrapper.text()).toContain('Select date')
    expect(wrapper.find('[data-date-headline]').text()).toBe('Selected date')
    expect(wrapper.find('[aria-label="Switch to text input"]').exists()).toBe(true)
    expect(wrapper.find('[data-date-mode="picker"]').exists()).toBe(true)
  })

  it('a picked day is the value at once, and the headline shows it', async () => {
    wrapper = mount(MDatePickerInline, { props: { modelValue: '2026-06-10', locale: 'en-US' } })
    expect(wrapper.find('[data-date-headline]').text()).toBe('Jun 10, 2026')
    await dayButton(wrapper.element, 'June 12, 2026').click()
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['2026-06-12'])
  })

  it('without title, headline or toggle there is no header', () => {
    wrapper = mount(MDatePickerInline, { props: { modelValue: null, title: false, showHeadline: false, showModeToggle: false } })
    expect(wrapper.find('[data-date-headline]').exists()).toBe(false)
    expect(wrapper.find('.h-px').exists()).toBe(false)
  })

  it('selectableDates disables the days it refuses, selectableYears whole years', async () => {
    wrapper = mount(MDatePickerInline, {
      props: { modelValue: '2026-06-10', locale: 'en-US', selectableDates: noWeekends, selectableYears: from2023 },
    })
    expect(dayButton(wrapper.element, 'June 13, 2026').disabled).toBe(true)
    expect(dayButton(wrapper.element, 'June 12, 2026').disabled).toBe(false)
    await wrapper.find('[aria-haspopup], [aria-expanded]').trigger('click')
    const years = wrapper.findAll('button').filter((b) => /^20(22|23)$/.test(b.text()))
    expect(years.map((b) => [b.text(), (b.element as HTMLButtonElement).disabled])).toEqual([['2022', true], ['2023', false]])
  })

  it('the toggle switches to typing, emits the mode and focuses the field', async () => {
    wrapper = mount(MDatePickerInline, { props: { modelValue: '2026-06-10', locale: 'en-US' }, attachTo: document.body })
    await wrapper.find('[aria-label="Switch to text input"]').trigger('click')
    await nextTick()
    expect(wrapper.emitted('update:displayMode')?.[0]).toEqual(['input'])
    const input = wrapper.find('input').element as HTMLInputElement
    expect(input.value).toBe('06/10/2026')
    expect(document.activeElement).toBe(input)
    expect(wrapper.find('[aria-label="Switch to calendar"]').exists()).toBe(true)
  })

  it('typing: digits only, the value once the date is whole and allowed, null while not', async () => {
    wrapper = mount(MDatePickerInline, {
      props: { modelValue: null, locale: 'en-US', displayMode: 'input', selectableDates: noWeekends },
      attachTo: document.body,
    })
    expect(wrapper.find('[data-date-headline]').text()).toBe('Entered date')
    const input = wrapper.find('input').element as HTMLInputElement
    expect(input.placeholder).toBe('MM/DD/YYYY')
    await type(input, '06a1')
    expect(input.value).toBe('06/1')
    await type(input, '06/13/2026')
    expect(wrapper.text()).toContain('Date not allowed: Jun 13, 2026')
    // Incomplete or refused: still no date (null, as it was)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await type(input, '06/12/2026')
    expect(wrapper.text()).not.toContain('Date not allowed')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['2026-06-12'])
    // A ninth digit is refused
    await type(input, '06/12/20261')
    expect(input.value).toBe('06/12/2026')
  })

  it('backspace over a drawn delimiter takes the digit before it', async () => {
    wrapper = mount(MDatePickerInline, { props: { modelValue: null, locale: 'en-US', displayMode: 'input' }, attachTo: document.body })
    const input = wrapper.find('input').element as HTMLInputElement
    await type(input, '06')
    expect(input.value).toBe('06/')
    input.focus()
    input.value = '06'
    input.setSelectionRange(2, 2)
    input.dispatchEvent(new Event('input'))
    await nextTick()
    await nextTick()
    expect(input.value).toBe('0')
  })

  it('a value set from outside replaces the typed text', async () => {
    wrapper = mount(MDatePickerInline, { props: { modelValue: '2026-06-10', locale: 'en-US', displayMode: 'input' } })
    await wrapper.setProps({ modelValue: '2026-07-04' })
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('07/04/2026')
  })
})

describe('MDateRangePickerInline (Compose\'s DateRangePicker)', () => {
  it('a click starts the range, the next ends it, an earlier one starts it again', async () => {
    wrapper = mount(MDateRangePickerInline, { props: { modelValue: { start: null, end: null }, locale: 'en-US' } })
    expect(wrapper.find('[data-date-headline]').text()).toMatch(/^Start date\s*-\s*End date$/)
    wrapper.unmount()
    // It opens on the start's month (rememberDateRangePickerState's initialDisplayedMonthMillis)
    wrapper = mount(MDateRangePickerInline, { props: { modelValue: { start: '2026-06-10', end: null }, locale: 'en-US' } })
    await dayButton(wrapper.element, 'June 8, 2026').click()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ start: '2026-06-08', end: null }])
    await dayButton(wrapper.element, 'June 12, 2026').click()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ start: '2026-06-10', end: '2026-06-12' }])
    await wrapper.setProps({ modelValue: { start: '2026-06-10', end: '2026-06-12' } })
    expect(wrapper.find('[data-date-headline]').text()).toMatch(/^Jun 10, 2026\s*-\s*Jun 12, 2026$/)
    await dayButton(wrapper.element, 'June 20, 2026').click()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ start: '2026-06-20', end: null }])
  })

  it('typing: two fields, "Enter dates", and an end before the start is refused', async () => {
    wrapper = mount(MDateRangePickerInline, {
      props: { modelValue: { start: '2026-06-10', end: null }, locale: 'en-US', displayMode: 'input' },
    })
    expect(wrapper.text()).toContain('Enter dates')
    const [start, end] = wrapper.findAll('input').map((i) => i.element as HTMLInputElement)
    expect(start!.value).toBe('06/10/2026')
    await type(end!, '06092026')
    expect(wrapper.text()).toContain('Invalid date range input')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await type(end!, '06152026')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ start: '2026-06-10', end: '2026-06-15' }])
  })
})

describe('the dialogs share the inline pickers\' insides', () => {
  it('MDatePickerModal opens in displayMode, emits the toggle and refuses what selectableDates refuses', async () => {
    wrapper = mount(MDatePickerModal, {
      props: { modelValue: '2026-06-10', show: true, locale: 'en-US', displayMode: 'input', selectableDates: noWeekends },
      attachTo: document.body,
    })
    await nextTick()
    const input = document.querySelector<HTMLInputElement>('input')!
    expect(input.value).toBe('06/10/2026')
    await type(input, '06132026')
    expect(document.body.textContent).toContain('Date not allowed: Jun 13, 2026')
    document.querySelector<HTMLElement>('[aria-label="Switch to calendar"]')!.click()
    await nextTick()
    expect(wrapper.emitted('update:displayMode')?.[0]).toEqual(['picker'])
    expect(dayButton(document, 'June 13, 2026').disabled).toBe(true)
  })

  it('MDatePickerModal can hide the toggle', async () => {
    wrapper = mount(MDatePickerModal, { props: { modelValue: null, show: true, locale: 'en-US', showModeToggle: false }, attachTo: document.body })
    await nextTick()
    expect(document.querySelector('[aria-label="Switch to text input"]')).toBeNull()
  })

  it('MDateRangePickerModal types both dates and confirms them', async () => {
    wrapper = mount(MDateRangePickerModal, {
      props: { modelValue: { start: null, end: null }, show: true, locale: 'en-US', displayMode: 'input' },
      attachTo: document.body,
    })
    await nextTick()
    const [start, end] = Array.from(document.querySelectorAll<HTMLInputElement>('input'))
    await type(start!, '06102026')
    await type(end!, '06122026')
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Save')!.click()
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([{ start: '2026-06-10', end: '2026-06-12' }])
  })

  it('MDatePicker\'s dropdown takes selectableDates too', async () => {
    wrapper = mount(MDatePicker, {
      props: { modelValue: '2026-06-10', locale: 'en-US', selectableDates: noWeekends },
      attachTo: document.body,
    })
    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(dayButton(document, 'June 13, 2026').disabled).toBe(true)
  })
})

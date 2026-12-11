import { describe, it, expect, afterEach, vi } from 'vitest'
import { nextTick, type Component } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import MDateRangePickerModal from '../components/MDateRangePickerModal.vue'
import MDatePickerModal from '../components/MDatePickerModal.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'

// The date dialogs laid out as Compose's: DateRangePicker under DateRangePickerSample's row (close + Save, the 60dp
// its header leaves out with HeaderHeightOffset), DatePickerDialog's buttons with DialogButtonsPadding; and the
// field pickers' mode="modal" reaching everything the deprecated *Modal components offer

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
const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
const buttonByText = (text: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent!.trim() === text)

describe('MDateRangePickerModal (DateRangePickerSample)', () => {
  it('puts a close button and Save in a row over the title, not Cancel / OK under the picker', async () => {
    wrapper = mount(MDateRangePickerModal, {
      props: { modelValue: { start: null, end: null }, show: true, locale: 'en-US' },
      attachTo: document.body,
    })
    await settle()
    const row = document.body.querySelector<HTMLElement>('[data-date-range-actions]')!
    expect(row).toBeTruthy()
    expect(row.className).toContain('px-3')
    const [close, save] = [...row.querySelectorAll('button')]
    expect(close!.getAttribute('aria-label')).toBe('Close')
    expect(save!.textContent!.trim()).toBe('Save')
    expect(save!.disabled).toBe(true)
    // The row comes before the header's title
    const title = [...dialog()!.querySelectorAll('div')].find((d) => d.textContent!.trim() === 'Select range')!
    expect(row.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(buttonByText('OK')).toBeUndefined()
    expect(buttonByText('Cancel')).toBeUndefined()
  })

  it('the close button cancels', async () => {
    wrapper = mount(MDateRangePickerModal, {
      props: { modelValue: { start: '2026-06-10', end: '2026-06-12' }, show: true, locale: 'en-US' },
      attachTo: document.body,
    })
    await settle()
    document.body.querySelector<HTMLElement>('[data-date-range-actions] [aria-label="Close"]')!.click()
    expect(wrapper.emitted('update:show')?.[0]).toEqual([false])
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('fullscreen fills the screen; confirmText renames Save', async () => {
    wrapper = mount(MDateRangePickerModal, {
      props: { modelValue: { start: null, end: null }, show: true, locale: 'en-US', fullscreen: true, confirmText: 'Done' },
      attachTo: document.body,
    })
    await settle()
    expect(document.body.querySelector('.dialog-fs')).toBeTruthy()
    expect(buttonByText('Done')).toBeTruthy()
  })
})

describe('MDatePickerModal (DatePickerDialog)', () => {
  it('lays its buttons out with DialogButtonsPadding (6dp end, 8dp under)', async () => {
    wrapper = mount(MDatePickerModal, { props: { modelValue: null, show: true, locale: 'en-US' }, attachTo: document.body })
    await settle()
    const row = buttonByText('OK')!.parentElement!
    expect(row.className).toContain('pe-1.5')
    expect(row.className).toContain('pb-2')
    expect(row.className).not.toContain('px-6')
  })
})

describe('the field pickers reach what the *Modal components offer', () => {
  async function openField(comp: Component, props: Record<string, unknown>) {
    wrapper = mount(comp, { props: { mode: 'modal', label: 'When', locale: 'en-US', ...props }, attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await settle()
  }
  const name = () => {
    const d = dialog()!
    return d.getAttribute('aria-label') ?? document.getElementById(d.getAttribute('aria-labelledby')!)?.textContent?.trim()
  }

  it.each([
    ['MDatePicker', MDatePicker, null],
    ['MDateRangePicker', MDateRangePicker, { start: null, end: null }],
    ['MTimePicker', MTimePicker, '09:30'],
    ['MColorPicker', MColorPicker, '#ff0000'],
  ] as const)('%s: dialogTitle titles the dialog instead of the label', async (_, comp, value) => {
    await openField(comp as Component, { modelValue: value, dialogTitle: 'Pick one' })
    expect(name()).toBe('Pick one')
  })

  it.each([
    ['MDatePicker', MDatePicker, null],
    ['MDateRangePicker', MDateRangePicker, { start: null, end: null }],
  ] as const)('%s: displayMode, v-model:display-mode and showModeToggle', async (_, comp, value) => {
    await openField(comp as Component, { modelValue: value, displayMode: 'input' })
    expect(document.body.querySelector('[data-date-mode="input"]')).toBeTruthy()
    document.body.querySelector<HTMLElement>('[aria-label="Switch to calendar"]')!.click()
    await settle()
    expect(wrapper!.emitted('update:displayMode')?.[0]).toEqual(['picker'])
    wrapper!.unmount()
    document.body.innerHTML = ''
    await openField(comp as Component, { modelValue: value, showModeToggle: false })
    expect(document.body.querySelector('[aria-label="Switch to text input"]')).toBeNull()
  })

  it.each(['docked', 'modal'] as const)('MTimePicker (%s): v-model:display-mode follows the toggle', async (mode) => {
    await openField(MTimePicker, { modelValue: '09:30', mode })
    document.body.querySelector<HTMLElement>('[aria-label="Switch to text input mode"]')!.click()
    await settle()
    expect(wrapper!.emitted('update:displayMode')?.[0]).toEqual(['input'])
  })

  it('MDateRangePicker: fullscreen and confirmText reach its dialog', async () => {
    await openField(MDateRangePicker, { modelValue: { start: null, end: null }, fullscreen: true, confirmText: 'Done' })
    expect(document.body.querySelector('.dialog-fs')).toBeTruthy()
    expect(buttonByText('Done')).toBeTruthy()
  })

  // MDC-Android's range picker rule (shorter side <= 480dp: full screen), on the window, as MDateRangePickerModal
  it.each([
    [412, 915, true],
    [1440, 900, false],
  ])('MDateRangePicker: by default its dialog is full screen only on a phone-sized window (%ix%i)', async (w, h, fs) => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(w)
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(h)
    window.dispatchEvent(new Event('resize'))
    try {
      await openField(MDateRangePicker, { modelValue: { start: null, end: null } })
      expect(!!document.body.querySelector('.dialog-fs')).toBe(fs)
      expect(!!dialog()).toBe(true)
    } finally {
      vi.restoreAllMocks()
    }
  })
})

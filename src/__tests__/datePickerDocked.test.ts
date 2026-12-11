import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MDatePickerInline from '../components/MDatePickerInline.vue'

// The docked picker as Compose's DatePickerDocked snippet: a 360dp surface-container-high Surface with shapes.large
// (16dp) and shadowElevation 6dp around DatePicker(title = null, headline = null, showModeToggle = false), whose
// DatePickerContent has 12dp sides and nothing else; MonthsNavigation is a 56dp row (MonthYearHeight)

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const nav = (root: ParentNode) => root.querySelector<HTMLElement>('[aria-label="Next month"]')!.closest<HTMLElement>('.justify-between')!

describe.each([
  ['MDatePicker', MDatePicker, null],
  ['MDateRangePicker', MDateRangePicker, { start: null, end: null }],
] as const)('%s docked panel', (_, comp, value) => {
  it('is a 16dp-cornered, level-3 surface with 12dp sides around the month', async () => {
    wrapper = mount(comp as Component, { props: { modelValue: value, locale: 'en-US' }, attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await nextTick()
    const panel = document.body.querySelector<HTMLElement>('[role="dialog"]')!
    const cls = panel.className.split(/\s+/)
    expect(cls).toEqual(expect.arrayContaining(['w-[360px]', 'rounded-lg', 'bg-surface-container-high', 'px-3', 'shadow-elevation-3']))
    expect(cls).not.toContain('p-4')
    expect(cls).not.toContain('rounded-[28px]')
    expect(nav(panel).className).toContain('h-14')
    expect(nav(panel).className).not.toMatch(/\bmb-/)
  })
})

it('the picker\'s month has no padding over or under it (DatePickerContent)', () => {
  wrapper = mount(MDatePickerInline, { props: { modelValue: null, locale: 'en-US' } })
  const content = wrapper.find('[data-date-mode="picker"]').element as HTMLElement
  expect(content.className.split(/\s+/)).toEqual(['px-3'])
  expect(nav(content).className).not.toMatch(/\bmb-/)
})

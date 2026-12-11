import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import MDatePicker from '../components/MDatePicker.vue'
import MDateRangePicker from '../components/MDateRangePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MColorPicker from '../components/MColorPicker.vue'

// mode="modal" on the field pickers: the field opens its picker's dialog (MDatePickerModal…) instead of the panel
// under it, picking in the dialog and confirming updates v-model, and closing it gives nothing and doesn't blur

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
  await new Promise((r) => setTimeout(r, 0))
}
const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
const panel = () => document.body.querySelector<HTMLElement>('.fixed.z-500')
const button = (text: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent!.trim() === text)!
const day = (n: number) => {
  // The range dialog's list of months (DateRangePicker): the days of March 2026, the month on view
  const month = [...document.body.querySelectorAll<HTMLElement>('[data-month-item]')].find((m) => m.textContent!.startsWith('March 2026'))
  const all = [...(month ?? document.body).querySelectorAll<HTMLButtonElement>('.grid-cols-7 > button')]
  return all.slice(all.findIndex((b) => b.textContent!.trim() === '1')).find((b) => b.textContent!.trim() === String(n))!
}

interface Case {
  name: string
  comp: Component
  value: unknown
  /** Picks in the dialog and confirms */
  pick: () => Promise<void>
  /** What v-model gets */
  picked: unknown
}
const cases: Case[] = [
  {
    name: 'MDatePicker', comp: MDatePicker, value: null,
    pick: async () => { day(20).click(); await settle(); button('OK').click() },
    picked: '2026-03-20',
  },
  {
    name: 'MDateRangePicker', comp: MDateRangePicker, value: { start: null, end: null },
    pick: async () => { day(5).click(); await settle(); day(9).click(); await settle(); button('Save').click() },
    picked: { start: '2026-03-05', end: '2026-03-09' },
  },
  {
    name: 'MTimePicker', comp: MTimePicker, value: '09:30',
    pick: async () => { button('OK').click() },
    picked: '09:30',
  },
  {
    name: 'MColorPicker', comp: MColorPicker, value: '#ff0000',
    pick: async () => { button('Confirm').click() },
    picked: '#ff0000',
  },
]

async function openField(c: Case) {
  wrapper = mount(c.comp, {
    props: { modelValue: c.value, mode: 'modal', label: 'When', locale: 'en-US' },
    attachTo: document.body,
  })
  const trigger = wrapper.find('button')
  expect(trigger.attributes('aria-haspopup')).toBe('dialog')
  await trigger.trigger('click')
  await settle()
}

describe.each(cases)('$name mode="modal"', (c) => {
  it('opens its dialog, titled by the label, instead of the panel', async () => {
    await openField(c)
    expect(dialog()).toBeTruthy()
    const d = dialog()!
    const name = d.getAttribute('aria-label') ?? document.getElementById(d.getAttribute('aria-labelledby')!)?.textContent?.trim()
    expect(name).toBe('When')
    expect(panel()).toBeNull()
  })

  it('a click inside the dialog keeps it open', async () => {
    await openField(c)
    dialog()!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    dialog()!.click()
    await settle()
    expect(dialog()).toBeTruthy()
  })

  it('confirming updates v-model and closes it', async () => {
    await openField(c)
    await c.pick()
    await settle()
    expect(wrapper!.emitted('update:modelValue')?.at(-1)).toEqual([c.picked])
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('Escape closes it without a value or a blur while it was open', async () => {
    await openField(c)
    ;(dialog()!.querySelector('button') as HTMLElement).focus()
    await settle()
    expect(wrapper!.emitted('blur')).toBeUndefined()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })
})

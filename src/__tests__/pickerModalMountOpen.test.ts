import { describe, it, expect, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MDatePickerModal from '../components/MDatePickerModal.vue'
import MDateRangePickerModal from '../components/MDateRangePickerModal.vue'
import MTimePickerModal from '../components/MTimePickerModal.vue'

// A modal picker mounted already open (show: true from the start, e.g. behind a v-if) shows its value, as one
// opened later does; confirming without touching anything gives that value back
afterEach(() => { document.body.innerHTML = '' })

const confirm = () => [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => /^(ok|save)$/i.test(b.textContent!.trim()))!

describe('picker modals mounted open', () => {
  it('MDatePickerModal', async () => {
    const w = mount(MDatePickerModal, { props: { modelValue: '2026-03-14', show: true }, attachTo: document.body })
    await nextTick()
    expect(document.body.querySelector('[role="dialog"]')!.textContent).toMatch(/14/)
    expect(document.body.querySelector('[role="dialog"] button [data-day-indicator].bg-primary.text-on-primary')?.textContent?.trim()).toBe('14')
    confirm().click(); await nextTick()
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toBe('2026-03-14')
  })

  it('MDateRangePickerModal', async () => {
    const w = mount(MDateRangePickerModal, { props: { modelValue: { start: '2026-03-10', end: '2026-03-14' }, show: true }, attachTo: document.body })
    await nextTick()
    confirm().click(); await nextTick()
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toEqual({ start: '2026-03-10', end: '2026-03-14' })
  })

  it('MTimePickerModal', async () => {
    const w = mount(MTimePickerModal, { props: { modelValue: '09:45', show: true, use24h: true }, attachTo: document.body })
    await nextTick()
    confirm().click(); await nextTick()
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toBe('09:45')
  })
})

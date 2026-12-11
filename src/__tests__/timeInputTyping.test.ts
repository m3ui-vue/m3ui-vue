import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTimePickerInline from '../components/MTimePickerInline.vue'

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

function mountInput(props: Record<string, unknown> = {}) {
  w = mount(MTimePickerInline, { props: { modelValue: '09:30', displayMode: 'input', ...props }, attachTo: document.body })
  const [hour, minute] = [...document.body.querySelectorAll('input')] as HTMLInputElement[]
  return { hour: hour!, minute: minute! }
}

// Types `text` as the browser would: the field's new value with the caret after the insertion
async function type(el: HTMLInputElement, value: string, caret = value.length) {
  el.focus()
  el.value = value
  el.setSelectionRange(caret, caret)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
  await nextTick()
}

// TimeInputTransformation
describe('time input typing', () => {
  it('moves on to the minute after two hour digits', async () => {
    const { hour, minute } = mountInput()
    await type(hour, '1')
    expect(document.activeElement).toBe(hour)
    await type(hour, '11')
    expect(document.activeElement).toBe(minute)
  })

  it('moves on after a 12-hour first digit no second one could follow (2–9)', async () => {
    const { hour, minute } = mountInput()
    await type(hour, '')
    await type(hour, '4')
    expect(document.activeElement).toBe(minute)
  })

  it('does not move on after a single digit in 24-hour time', async () => {
    const { hour } = mountInput({ use24h: true })
    await type(hour, '')
    await type(hour, '4')
    expect(document.activeElement).toBe(hour)
  })

  it('typing into a full field keeps just the new digit', async () => {
    const { minute } = mountInput()
    await type(minute, '305', 3)
    expect(minute.value).toBe('5')
    await type(minute, '75', 1)
    expect(minute.value).toBe('75')
  })

  it('rejects letters', async () => {
    const { minute } = mountInput()
    await type(minute, '3a')
    expect(minute.value).toBe('30')
  })
})

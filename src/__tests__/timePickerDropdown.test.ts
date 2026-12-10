import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTimePicker from '../components/MTimePicker.vue'

// MTimePicker's panel is M3's time picker (the dial, with a keyboard toggle), the same content as
// MTimePickerModal's; OK sets the value, Cancel leaves it. With use24h false the field shows a 12-hour clock
afterEach(() => { document.body.innerHTML = '' })

const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }
const panelButtons = () => [...document.body.querySelectorAll<HTMLButtonElement>('.fixed.z-500 button')]
const byText = (t: string) => panelButtons().find((b) => b.textContent?.trim() === t)

async function openPicker(props: Record<string, unknown>) {
  const w = mount(MTimePicker, { props: { label: 'Start', ...props }, attachTo: document.body })
  await w.find('button').trigger('click')
  await tick()
  return w
}

describe('MTimePicker dropdown', () => {
  it('shows the dial with its 24h rings, and OK sets the picked time', async () => {
    const w = await openPicker({ modelValue: '09:30', use24h: true })
    // the outer ring 1–12 and the inner ring 00, 13–23
    expect(byText('13')).toBeTruthy()
    expect(byText('00')).toBeTruthy()
    // a pointer click (detail 1) on hour 15 moves on to the minutes
    byText('15')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await tick()
    byText('45')!.click()
    await tick()
    byText('OK')!.click()
    await tick()
    expect(w.emitted('update:modelValue')?.[0]?.[0]).toBe('15:45')
    expect(document.body.querySelector('.fixed.z-500')).toBeNull()
  })

  it('Cancel closes without a change', async () => {
    const w = await openPicker({ modelValue: '09:30' })
    byText('Cancel')!.click()
    await tick()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(document.body.querySelector('.fixed.z-500')).toBeNull()
  })

  it('with use24h false: 12-hour dial with AM/PM, and a 12-hour field', async () => {
    const w = await openPicker({ modelValue: '21:05', use24h: false })
    expect(byText('13')).toBeUndefined()
    expect(byText('PM')).toBeTruthy()
    expect(w.find('button').text()).toContain('9:05')
    expect(w.find('button').text()).toMatch(/PM/i)
  })
})

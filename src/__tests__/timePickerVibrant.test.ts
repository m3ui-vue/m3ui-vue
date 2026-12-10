import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTimePickerModal from '../components/MTimePickerModal.vue'

// Compose: VibrantTimePickerDialog + TimePicker(shapes) → vibrantColors(); the updated AM/PM toggle
// (isUpdatedTimepickerToggleEnabled, on by default): two ToggleButtons, primary-container when checked
afterEach(() => { document.body.innerHTML = '' })

async function open(props: Record<string, unknown>) {
  const w = mount(MTimePickerModal, { props: { modelValue: '14:30', show: true, ...props }, attachTo: document.body })
  await nextTick(); await nextTick()
  return { w, box: document.body.querySelector<HTMLElement>('[role="dialog"]')! }
}

describe('MTimePickerModal vibrant', () => {
  it('is a surface-container dialog without a headline, 12dp around', async () => {
    const { box } = await open({ vibrant: true, title: 'Pick' })
    expect(box.classList).toContain('bg-surface-container')
    expect(box.textContent).not.toContain('Pick')
    expect(box.querySelector('.p-3')).toBeTruthy()
  })
  it('puts the dial and the time fields on surface-container-lowest, 16dp round, the selected digits primary', async () => {
    const { box } = await open({ vibrant: true })
    expect(box.querySelector('.rounded-full.bg-surface-container-lowest')).toBeTruthy()
    const fields = [...box.querySelectorAll<HTMLElement>('button.text-display-large')]
    expect(fields).toHaveLength(2)
    for (const f of fields) expect(f.className).toMatch(/rounded-lg bg-surface-container-lowest/)
    expect(fields[0]!.classList).toContain('text-primary')
  })
  it('keeps the standard look without vibrant', async () => {
    const { box } = await open({})
    expect(box.classList).not.toContain('bg-surface-container')
    const fields = [...box.querySelectorAll<HTMLElement>('button.text-display-large')]
    expect(fields[0]!.className).toMatch(/rounded-sm bg-primary-container/)
  })
})

describe('the AM/PM toggle', () => {
  it('is two toggle buttons, the checked one primary-container, no border', async () => {
    const { box } = await open({})
    const group = box.querySelector('[role="radiogroup"][aria-label="Select AM or PM"]')!
    expect(group.className).not.toMatch(/border/)
    const [am, pm] = [...group.querySelectorAll<HTMLElement>('[role="radio"]')]
    expect(pm!.getAttribute('aria-checked')).toBe('true')
    expect(pm!.className).toMatch(/bg-primary-container/)
    expect(am!.className).toMatch(/bg-surface-container-lowest/)
    expect((group as HTMLElement).style.gap).toBe('4px')
  })
  it('8dp apart in a vibrant picker', async () => {
    const { box } = await open({ vibrant: true })
    expect((box.querySelector('[role="radiogroup"][aria-label="Select AM or PM"]') as HTMLElement).style.gap).toBe('8px')
  })
  it('switches the period', async () => {
    const { box } = await open({})
    const [am] = [...box.querySelectorAll<HTMLElement>('[role="radio"]')]
    am!.click()
    await nextTick()
    expect(am!.getAttribute('aria-checked')).toBe('true')
  })
})

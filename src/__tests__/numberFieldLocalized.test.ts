import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MNumberField from '../components/MNumberField.vue'
import { M3_LOCALE_KEY } from '../composables/useLocale'

const es = { global: { provide: { [M3_LOCALE_KEY as symbol]: { lang: 'es' } } } }

describe('MNumberField localized', () => {
  it("shows the app language's decimal separator and reads both separators", async () => {
    const w = mount(MNumberField, { props: { label: 'Width', modelValue: 6.4, localized: true }, ...es })
    const input = w.find('input')
    expect(input.attributes('type')).toBe('text')
    expect(input.attributes('inputmode')).toBe('decimal')
    expect((input.element as HTMLInputElement).value).toBe('6,4')
    await input.setValue('2,25')
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([2.25])
    await input.setValue('3.5')
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual([3.5])
    // Not a number: nothing emitted
    const n = w.emitted('update:modelValue')!.length
    await input.setValue('abc')
    expect(w.emitted('update:modelValue')!.length).toBe(n)
  })
  it('keeps the native number input by default', () => {
    const w = mount(MNumberField, { props: { label: 'Width', modelValue: 6.4 }, ...es })
    expect(w.find('input').attributes('type')).toBe('number')
  })
})

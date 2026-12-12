import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'

// `debounce`: the typed text shows at once, the list filters (and `debounced` fires) once typing pauses; closing the
// list forgets the query
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

const options = [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }, { label: 'Three', value: 3 }]
const shown = () => [...document.body.querySelectorAll('[role="option"], [data-option]')].map((o) => o.textContent!.replace('check', '').trim())

describe.each([
  ['MAutocomplete', MAutocomplete, null],
  ['MMultiAutocomplete', MMultiAutocomplete, []],
] as const)('%s', (_, Comp, value) => {
  it('filters after the pause, emits debounced, and starts over when reopened', async () => {
    vi.useFakeTimers()
    const w = mount(Comp as any, { props: { label: 'Pick', options, modelValue: value, debounce: 200 }, attachTo: document.body })
    const input = w.find('input:not([type=hidden])')
    ;(input.element as HTMLInputElement).focus()
    await input.trigger('focus')
    await nextTick()
    ;(input.element as HTMLInputElement).value = 'tw'
    await input.trigger('input')
    await nextTick()
    expect(shown()).toEqual(['One', 'Two', 'Three'])
    expect(w.emitted('debounced')).toBeUndefined()
    vi.advanceTimersByTime(250)
    await nextTick()
    expect(shown()).toEqual(['Two'])
    expect(w.emitted('debounced')?.at(-1)).toEqual(['tw'])

    await input.trigger('keydown', { key: 'Escape' })
    await nextTick()
    await input.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(shown()).toEqual(['One', 'Two', 'Three'])
  })

  it('filters at once without debounce', async () => {
    const w = mount(Comp as any, { props: { label: 'Pick', options, modelValue: value }, attachTo: document.body })
    const input = w.find('input:not([type=hidden])')
    ;(input.element as HTMLInputElement).focus()
    await input.trigger('focus')
    ;(input.element as HTMLInputElement).value = 'th'
    await input.trigger('input')
    await nextTick()
    expect(shown()).toEqual(['Three'])
  })
})

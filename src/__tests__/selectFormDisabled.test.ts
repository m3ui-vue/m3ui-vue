import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MForm from '../components/MForm.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'

// A select disabled by its MForm looks and reads disabled everywhere, as one with its own `disabled` prop: no clear
// button, a dimmed arrow, and (MMultiAutocomplete) a disabled, dimmed input
afterEach(() => { document.body.innerHTML = '' })

const options = [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }]

describe.each([
  ['MMultiSelect', MMultiSelect],
  ['MMultiAutocomplete', MMultiAutocomplete],
] as const)('%s inside a disabled MForm', (_, Comp) => {
  it('dims its arrow and drops the clear button', async () => {
    const w = mount(MForm, {
      props: { disabled: true },
      slots: { default: () => h(Comp as any, { label: 'Pick', options, modelValue: [1], clearable: true }) },
      attachTo: document.body,
    })
    await nextTick()
    expect(w.find('[aria-label="Clear"]').exists()).toBe(false)
    const arrow = w.findAll('.material-symbols-outlined').find((i) => /arrow_drop|expand/.test(i.text()))!
    expect(arrow.classes()).toContain('text-on-surface/38')
    if (Comp === MMultiAutocomplete) {
      const input = w.find('input:not([type=hidden])')
      expect(input.attributes('aria-disabled')).toBe('true')
      expect(input.classes()).toContain('text-on-surface/38')
    }
  })
})

// MSlider's thumbs are divs, which a native <fieldset disabled> doesn't reach: they follow the form themselves
describe('MSlider inside a disabled MForm', async () => {
  const { default: MSlider } = await import('../components/MSlider.vue')
  it.each([
    ['single', 30],
    ['range', [20, 60]],
  ] as const)('%s: its thumbs leave the tab order and read disabled', async (_, value) => {
    const w = mount(MForm, {
      props: { disabled: true },
      slots: { default: () => h(MSlider, { modelValue: value as any, label: 'Volume' }) },
      attachTo: document.body,
    })
    await nextTick()
    const thumbs = w.findAll('[role="slider"]')
    expect(thumbs.length).toBeGreaterThan(0)
    for (const t of thumbs) {
      expect(t.attributes('tabindex')).toBe('-1')
      expect(t.attributes('aria-disabled')).toBe('true')
    }
  })
})

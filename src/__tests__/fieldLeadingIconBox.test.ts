import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MTextField from '../components/MTextField.vue'

// The leading icon's box is a flex box, as tall as the 24px icon: an inline icon in a block box gets the line's
// height (~31px), so centering that box (density, multiline) left the icon 3.5px above the field's middle
describe('field leading icon box', () => {
  for (const density of ['comfortable', 'compact'] as const) {
    it(`${density}: the centered box is a flex box`, () => {
      const w = mount(MTextField, { props: { modelValue: '', label: 'L', leadingIcon: 'search', density } })
      const box = w.find('.material-symbols-outlined').element.parentElement!
      expect(box.classList.contains('top-1/2')).toBe(true)
      expect(box.classList.contains('flex')).toBe(true)
    })
  }
})

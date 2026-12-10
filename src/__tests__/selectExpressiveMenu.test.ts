import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'

// Compose's ExposedDropdownMenuSample: standaloneGroupShape (16dp) on surface-container-low, options shaped by
// MenuDefaults.itemShape(index, count), the selected one 12dp all round on tertiary-container with a check
const options = [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }, { label: 'Three', value: 3 }]
let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null; document.body.innerHTML = '' })

async function openList(C: unknown, props: Record<string, unknown>, how: 'click' | 'focus') {
  w = mount(C as never, { props: { options, label: 'L', ...props }, attachTo: document.body })
  const t = w.find(how === 'click' ? '[aria-haspopup="listbox"]' : 'input')
  if (how === 'click') await t.trigger('click')
  else { await t.trigger('focus'); await t.trigger('click') }
  await nextTick(); await nextTick()
  return [...document.body.querySelectorAll<HTMLElement>('[data-option], [role="option"]')]
}

const cases: [string, unknown, Record<string, unknown>, 'click' | 'focus'][] = [
  ['MSelect', MSelect, { modelValue: 2 }, 'click'],
  ['MMultiSelect', MMultiSelect, { modelValue: [2], searchable: false }, 'click'],
  ['MAutocomplete', MAutocomplete, { modelValue: 2 }, 'focus'],
  ['MMultiAutocomplete', MMultiAutocomplete, { modelValue: [2] }, 'focus'],
]

describe('select family expressive menu', () => {
  for (const [name, C, props, how] of cases) {
    it(`${name}: expressive by default (16dp surface-container-low, shaped options, selected tertiary-container)`, async () => {
      const opts = await openList(C, props, how)
      expect(opts.length).toBe(3)
      const panel = opts[0]!.closest('.fixed') as HTMLElement
      expect(panel.className).toContain('rounded-lg')
      expect(panel.className).toContain('bg-surface-container-low')
      expect(opts[0]!.style.borderRadius).toBe('12px 12px 4px 4px')
      expect(opts[2]!.style.borderRadius).toBe('4px 4px 12px 12px')
      expect(opts[1]!.style.borderRadius).toBe('12px')
      expect(opts[1]!.className).toContain('bg-tertiary-container')
      expect(opts[1]!.textContent).toContain('check')
      expect(opts[0]!.textContent).not.toContain('check')
    })
    it(`${name}: expressiveMenu false keeps the baseline menu`, async () => {
      const opts = await openList(C, { ...props, expressiveMenu: false }, how)
      const panel = opts[0]!.closest('.fixed') as HTMLElement
      expect(panel.className).toContain('rounded-xs')
      expect(opts[1]!.style.borderRadius).toBe('')
      expect(opts[1]!.className).not.toContain('bg-tertiary-container')
    })
  }
  it('MMultiSelect baseline menu: the checkbox is only a look, not focusable', async () => {
    await openList(MMultiSelect, { modelValue: [2], searchable: false, expressiveMenu: false }, 'click')
    expect(document.body.querySelector('[role="listbox"] [inert] input')).not.toBeNull()
  })
})

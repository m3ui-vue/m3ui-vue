import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MTextField from '../components/MTextField.vue'
import MTextFieldGroup from '../components/MTextFieldGroup.vue'

// Compose's ExpressiveConnectedTextFieldsSample: 12dp outer corners, 4dp where two fields meet; a field showing a
// message below it breaks the block
afterEach(() => { document.body.innerHTML = '' })
const tick = async () => { await nextTick(); await nextTick() }

function setup(n: number, err = ref<string | undefined>(undefined)) {
  const C = defineComponent({
    setup: () => () => h(MTextFieldGroup, null, () => Array.from({ length: n }, (_, i) =>
      h(MTextField, { modelValue: '', label: `F${i}`, tonal: true, error: i === 0 ? err.value : undefined }))),
  })
  const w = mount(C, { attachTo: document.body })
  const radii = () => w.findAll('input').map((i) => (i.element as HTMLElement).style.borderRadius)
  return { w, radii, err }
}

describe('MTextFieldGroup', () => {
  it('rounds the block, not the joins', async () => {
    const { radii } = setup(3)
    await tick()
    expect(radii()).toEqual(['12px 12px 4px 4px', '4px', '4px 4px 12px 12px'])
  })

  it('a field outside a group has no inline shape', () => {
    const w = mount(MTextField, { props: { modelValue: '', label: 'L', tonal: true } })
    expect((w.find('input').element as HTMLElement).style.borderRadius).toBe('')
  })

  it('an error message below a field breaks the block there', async () => {
    const { radii, err } = setup(2)
    await tick()
    expect(radii()).toEqual(['12px 12px 4px 4px', '4px 4px 12px 12px'])
    err.value = 'Text is invalid'
    await tick(); await new Promise((r) => setTimeout(r, 0)); await tick()
    expect(radii()).toEqual(['12px', '12px'])
  })
})

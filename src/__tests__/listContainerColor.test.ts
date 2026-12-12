import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import MList from '../components/MList.vue'
import MListItem from '../components/MListItem.vue'

const rows = (props: Record<string, unknown>, items = [{ value: 'a' }, { value: 'b' }]) =>
  mount(MList, { props, slots: { default: () => items.map((p) => h(MListItem, { ...p, headline: String(p.value) })) } })
    .findAll('.mli-row').map((r) => r.element as HTMLElement)

describe('MList containerColor', () => {
  it('segmented: surface-container by default, the role or CSS color when set', () => {
    expect(rows({ segmented: true })[0]!.style.backgroundColor).toBe('')
    expect(rows({ segmented: true })[0]!.className).toContain('bg-surface-container')
    expect(rows({ segmented: true, containerColor: 'surface-container-lowest' })[0]!.style.backgroundColor).toBe('var(--color-surface-container-lowest)')
    expect(rows({ segmented: true, containerColor: '#fafafa' })[1]!.style.backgroundColor).toBe('#fafafa')
  })

  it('plain lists take it too', () => {
    expect(rows({ containerColor: 'surface-container-high' })[0]!.style.backgroundColor).toBe('var(--color-surface-container-high)')
  })

  it('selected items keep the selected container', () => {
    const [a, b] = rows({ segmented: true, selectable: true, selected: 'a', containerColor: 'surface-container-high' })
    expect(a!.style.backgroundColor).toBe('')
    expect(a!.className).toContain('bg-secondary-container')
    expect(b!.style.backgroundColor).toBe('var(--color-surface-container-high)')
  })
})

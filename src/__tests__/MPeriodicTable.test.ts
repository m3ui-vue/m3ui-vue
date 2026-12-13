import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MPeriodicTable from '../components/MPeriodicTable.vue'
import { M3_LOCALE_KEY } from '../composables/useLocale'
import { esLocale } from '../locales'
import { elementPosition, loadElementNames, loadElements } from '../composables/elements'

describe('elements', () => {
  it('places every element from its atomic number', () => {
    expect(elementPosition(1)).toMatchObject({ period: 1, group: 1, row: 1, col: 1 })
    expect(elementPosition(2)).toMatchObject({ period: 1, group: 18, col: 18 })
    expect(elementPosition(5)).toMatchObject({ period: 2, group: 13, block: 'p' })
    expect(elementPosition(26)).toMatchObject({ period: 4, group: 8, block: 'd' })
    expect(elementPosition(57)).toMatchObject({ period: 6, group: null, block: 'f', row: 9, col: 3 })
    expect(elementPosition(71)).toMatchObject({ row: 9, col: 17 })
    expect(elementPosition(72)).toMatchObject({ period: 6, group: 4, row: 6 })
    expect(elementPosition(103)).toMatchObject({ row: 10, col: 17 })
    expect(elementPosition(118)).toMatchObject({ period: 7, group: 18, block: 'p' })
    // No two elements share a cell
    const cells = new Set(Array.from({ length: 118 }, (_, i) => { const p = elementPosition(i + 1); return `${p.row},${p.col}` }))
    expect(cells.size).toBe(118)
  })

  it('loads the data and localized names', async () => {
    const all = await loadElements()
    expect(all).toHaveLength(118)
    const fe = all[25]!
    expect(fe).toMatchObject({ z: 26, symbol: 'Fe', name: 'Iron', category: 'transition-metal', state: 'solid', group: 8, period: 4 })
    expect(all[0]!.state).toBe('gas')
    expect(all[78]!.symbol).toBe('Au')
    expect(all.filter((e) => e.category === 'lanthanide')).toHaveLength(15)
    const es = await loadElementNames('es-AR')
    expect(es![25]).toBe('Hierro')
    expect(await loadElementNames('en')).toBeNull()
    const ja = await loadElementNames('ja')
    expect(ja![0]).toBe('水素')
  })
})

describe('MPeriodicTable', () => {
  afterEach(() => { document.body.innerHTML = '' })

  async function mountTable(props: Record<string, unknown> = {}, locale?: unknown) {
    const w = mount(MPeriodicTable, {
      props,
      attachTo: document.body,
      global: locale ? { provide: { [M3_LOCALE_KEY as symbol]: locale } } : {},
    })
    await flushPromises()
    await nextTick()
    return w
  }

  it('renders the 118 cells with the f-block rows, and selects with a click (v-model)', async () => {
    const w = await mountTable()
    const cells = w.findAll('.m3-periodic-cell')
    expect(cells).toHaveLength(118)
    expect(cells[0]!.text()).toContain('H')
    const fe = w.find('[data-z="26"]')
    expect(fe.attributes('aria-label')).toContain('Iron')
    await fe.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual([26])
    expect((w.emitted('select')![0]![0] as { symbol: string }).symbol).toBe('Fe')
    expect(w.find('.m3-periodic-inset').text()).toContain('Iron')
    expect(w.find('.m3-periodic-details').text()).toContain('[Ar]4s2 3d6')
    // The f-block sits in its own rows
    expect(w.find('[data-z="58"]').attributes('style')).toContain('grid-row: 10')
  })

  it('uses the app language for names and numbers', async () => {
    const w = await mountTable({ modelValue: 79 }, esLocale)
    expect(w.find('[data-z="79"]').attributes('aria-label')).toContain('Oro')
    expect(w.find('.m3-periodic-details').text()).toContain('Masa atómica')
    expect(w.find('.m3-periodic-details').text()).toContain('196,967')
  })

  it('searches by name, symbol or number and dims the rest', async () => {
    const w = await mountTable({ query: 'oxy' })
    expect(w.find('[data-z="8"]').classes()).not.toContain('is-dim')
    expect(w.find('[data-z="1"]').classes()).toContain('is-dim')
    await w.setProps({ query: '79' })
    expect(w.find('[data-z="79"]').classes()).not.toContain('is-dim')
    expect(w.find('[data-z="7"]').classes()).toContain('is-dim')
  })

  it('colors by a property as a heat map, with a scale legend', async () => {
    const w = await mountTable({ colorBy: 'electronegativity' })
    const f = w.find('[data-z="9"]').attributes('style')!
    const cs = w.find('[data-z="55"]').attributes('style')!
    // Fluorine at the top of the ramp (dark tone, light text), cesium near the bottom (happy-dom drops color-mix
    // backgrounds, so read the text color)
    expect(f).toContain('var(--color-on-primary)')
    expect(cs).toContain('var(--color-on-surface)')
    // Unknown values are outlined, not colored
    expect(w.find('[data-z="2"]').classes()).toContain('is-unknown')
    expect(w.find('.m3-periodic-ramp').exists()).toBe(true)
  })

  it('moves focus through the grid with the arrow keys', async () => {
    const w = await mountTable()
    const h = w.find('[data-z="1"]')
    expect(h.attributes('tabindex')).toBe('0')
    await h.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement?.getAttribute('data-z')).toBe('2')
    await w.find('[data-z="2"]').trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement?.getAttribute('data-z')).toBe('10')
    await w.find('[data-z="10"]').trigger('keydown', { key: 'Home' })
    expect(document.activeElement?.getAttribute('data-z')).toBe('3')
    await w.find('[data-z="3"]').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')![0]).toEqual([3])
  })

  it('filters by category from the legend', async () => {
    const w = await mountTable()
    const chip = w.findAll('button').find((b) => b.text().includes('Noble gas'))!
    await chip.trigger('click')
    expect(w.emitted('update:categories')![0]).toEqual([['noble-gas']])
    expect(w.find('[data-z="10"]').classes()).not.toContain('is-dim')
    expect(w.find('[data-z="11"]').classes()).toContain('is-dim')
  })
})

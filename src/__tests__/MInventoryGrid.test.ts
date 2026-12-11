import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MInventoryGrid from '../components/MInventoryGrid.vue'
import { INVENTORY_RARITY_COLORS } from '../index'
import { resolveDrop, cellsAt, type InventoryItem } from '../composables/_inventoryGrid'

const RULES = { rows: 3, cols: 4, maxStack: 20 }

describe('inventory rules', () => {
  const items: InventoryItem[] = [
    { id: 'sword', slot: 0 },
    { id: 'potion', slot: 1, quantity: 5 },
    { id: 'potion', slot: 2, quantity: 18 },
    { id: 'shield', slot: 4, w: 2, h: 2 },
  ]

  it('covers every cell of a multi-cell item and refuses one sticking out', () => {
    expect(cellsAt(items[3]!, 4, 3, 4)).toEqual([4, 5, 8, 9])
    expect(cellsAt(items[3]!, 3, 3, 4)).toBeNull()
    expect(cellsAt(items[3]!, 8, 3, 4)).toBeNull()
  })

  it('moves to an empty slot', () => {
    const r = resolveDrop(items, 0, 3, RULES)!
    expect(r.kind).toBe('move')
    expect(r.items[0]!.slot).toBe(3)
  })

  it('swaps with a single item', () => {
    const r = resolveDrop(items, 0, 1, RULES)!
    expect(r.kind).toBe('swap')
    expect(r.items.map((i) => [i.id, i.slot])).toEqual([['sword', 1], ['potion', 0], ['potion', 2], ['shield', 4]])
  })

  it('stacks equal ids up to the limit, leaving the rest behind', () => {
    const r = resolveDrop(items, 1, 2, RULES)!
    expect(r.kind).toBe('stack')
    expect(r.items.find((i) => i.slot === 2)!.quantity).toBe(20)
    expect(r.items.find((i) => i.slot === 1)!.quantity).toBe(3)
    const all = resolveDrop([{ id: 'a', slot: 0, quantity: 2 }, { id: 'a', slot: 1, quantity: 3 }], 0, 1, RULES)!
    expect(all.items).toEqual([{ id: 'a', slot: 1, quantity: 5 }])
  })

  it('refuses a drop over two items, and a swap that does not fit back', () => {
    // The shield over the sword and the first potion
    expect(resolveDrop(items, 3, 0, RULES)).toBeNull()
    // The sword onto the shield: the shield can't go back to slot 0 over the potion
    expect(resolveDrop(items, 0, 4, RULES)).toBeNull()
  })

  it('asks accept for both items of a swap', () => {
    const accept = (it: InventoryItem, slot: number) => !(it.id === 'potion' && slot === 0)
    expect(resolveDrop(items, 0, 1, { ...RULES, accept })).toBeNull()
    expect(resolveDrop(items, 0, 3, { ...RULES, accept })!.kind).toBe('move')
  })
})

const CELL = 50
const GAP = 4
const PITCH = CELL + GAP

function host(initial: InventoryItem[], extra: Record<string, unknown> = {}) {
  const items = ref(initial)
  const w = mount(
    {
      setup: () => () =>
        h(MInventoryGrid, {
          modelValue: items.value,
          'onUpdate:modelValue': (v: InventoryItem[]) => (items.value = v),
          rows: 3,
          cols: 4,
          cellSize: CELL,
          gap: GAP,
          ...extra,
        }),
    },
    { attachTo: document.body },
  )
  const grid = w.findComponent(MInventoryGrid)
  ;(grid.element as HTMLElement).getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 4 * PITCH - GAP, bottom: 3 * PITCH - GAP, width: 4 * PITCH - GAP, height: 3 * PITCH - GAP, x: 0, y: 0, toJSON() {} }) as DOMRect
  return { w, grid, items }
}

const pe = (type: string, x: number, y: number, pointerType = 'mouse') =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType, button: 0, bubbles: true })

let mounted: VueWrapper | null = null
afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
})

describe('MInventoryGrid', () => {
  it('renders a labelled grid of slots with the items placed on them', () => {
    const { w, grid } = host([{ id: 'gem', name: 'Ruby', slot: 5, quantity: 3, icon: 'diamond', rarity: 'epic' }])
    mounted = w
    expect(grid.attributes('role')).toBe('grid')
    const cells = grid.findAll('[role="gridcell"]')
    expect(cells).toHaveLength(12)
    expect(cells[5]!.attributes('aria-label')).toBe('Row 2, column 2: Ruby, 3')
    expect(cells[0]!.attributes('aria-label')).toBe('Row 1, column 1: Empty')
    const item = grid.get('[data-inventory-key="gem@5"]')
    expect(item.attributes('style')).toContain(`inset-inline-start: ${PITCH}px`)
    expect(item.attributes('style')).toContain(`top: ${PITCH}px`)
    expect(item.text()).toContain('3')
  })

  it('drags an item to an empty slot with the mouse', async () => {
    const { w, grid, items } = host([{ id: 'axe', name: 'Axe', slot: 0 }])
    mounted = w
    const item = grid.get('[data-inventory-key="axe@0"]').element
    item.dispatchEvent(pe('pointerdown', 10, 10))
    window.dispatchEvent(pe('pointermove', 12, 10)) // under the threshold
    window.dispatchEvent(pe('pointermove', 10 + 2 * PITCH, 10 + PITCH))
    await nextTick()
    expect(grid.get('[data-target-kind]').attributes('data-target-kind')).toBe('move')
    window.dispatchEvent(pe('pointerup', 10 + 2 * PITCH, 10 + PITCH))
    await flushPromises()
    expect(items.value[0]!.slot).toBe(6)
    expect(grid.emitted('move')![0]![0]).toMatchObject({ from: 0, to: 6, kind: 'move' })
    expect(grid.find('[data-inventory-key="axe@6"]').exists()).toBe(true)
  })

  it('swaps and stacks on drop', async () => {
    const { w, grid, items } = host([
      { id: 'arrow', slot: 0, quantity: 10 },
      { id: 'arrow', slot: 1, quantity: 5 },
      { id: 'bow', slot: 2 },
    ], { maxStack: 99 })
    mounted = w
    let el = grid.get('[data-inventory-key="arrow@0"]').element
    el.dispatchEvent(pe('pointerdown', 10, 10))
    window.dispatchEvent(pe('pointermove', 10 + PITCH, 10))
    window.dispatchEvent(pe('pointerup', 10 + PITCH, 10))
    await flushPromises()
    expect(items.value).toEqual([{ id: 'arrow', slot: 1, quantity: 15 }, { id: 'bow', slot: 2 }])

    el = grid.get('[data-inventory-key="bow@2"]').element
    el.dispatchEvent(pe('pointerdown', 10 + 2 * PITCH, 10))
    window.dispatchEvent(pe('pointermove', 10 + PITCH, 10))
    window.dispatchEvent(pe('pointerup', 10 + PITCH, 10))
    await flushPromises()
    expect(items.value.map((i) => [i.id, i.slot])).toEqual([['arrow', 2], ['bow', 1]])
    expect(grid.emitted('move')!.map((e) => (e[0] as { kind: string }).kind)).toEqual(['stack', 'swap'])
  })

  it('a finger needs a long press, and a swipe before it scrolls instead', async () => {
    vi.useFakeTimers()
    const { w, grid, items } = host([{ id: 'key', slot: 0 }])
    mounted = w
    const el = grid.get('[data-inventory-key="key@0"]').element
    el.dispatchEvent(pe('pointerdown', 10, 10, 'touch'))
    window.dispatchEvent(pe('pointermove', 10, 40, 'touch'))
    window.dispatchEvent(pe('pointerup', 10, 40, 'touch'))
    await flushPromises()
    expect(grid.emitted('update:modelValue')).toBeUndefined()

    el.dispatchEvent(pe('pointerdown', 10, 10, 'touch'))
    vi.advanceTimersByTime(400)
    window.dispatchEvent(pe('pointermove', 10 + PITCH, 10, 'touch'))
    window.dispatchEvent(pe('pointerup', 10 + PITCH, 10, 'touch'))
    await flushPromises()
    expect(items.value[0]!.slot).toBe(1)
  })

  it('refuses slots accept says no to', async () => {
    const { w, grid, items } = host([{ id: 'ring', slot: 0 }], { accept: (_: InventoryItem, slot: number) => slot !== 1 })
    mounted = w
    const el = grid.get('[data-inventory-key="ring@0"]').element
    el.dispatchEvent(pe('pointerdown', 10, 10))
    window.dispatchEvent(pe('pointermove', 10 + PITCH, 10))
    await nextTick()
    expect(grid.get('[data-target-kind]').attributes('data-target-kind')).toBe('blocked')
    window.dispatchEvent(pe('pointerup', 10 + PITCH, 10))
    await flushPromises()
    expect(items.value[0]!.slot).toBe(0)
    expect(grid.emitted('reject')![0]![0]).toMatchObject({ slot: 1 })
  })

  it('moves with the keyboard: grab, arrows, drop, with announcements', async () => {
    const { w, grid, items } = host([{ id: 'map', name: 'Map', slot: 0 }])
    mounted = w
    const cells = () => grid.findAll('[role="gridcell"]')
    expect(cells()[0]!.attributes('tabindex')).toBe('0')
    ;(cells()[0]!.element as HTMLElement).focus()
    await grid.trigger('keydown', { key: ' ' })
    expect(grid.text()).toContain('Map picked up')
    expect(cells()[0]!.attributes('aria-selected')).toBe('true')
    await grid.trigger('keydown', { key: 'ArrowRight' })
    await grid.trigger('keydown', { key: 'ArrowDown' })
    expect(grid.text()).toContain('Row 2, column 2.')
    expect(document.activeElement).toBe(cells()[5]!.element)
    await grid.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(items.value[0]!.slot).toBe(5)
    expect(grid.text()).toContain('Map placed in row 2, column 2.')
  })

  it('Escape puts a carried item back without emitting', async () => {
    const { w, grid } = host([{ id: 'map', slot: 0 }])
    mounted = w
    ;(grid.findAll('[role="gridcell"]')[0]!.element as HTMLElement).focus()
    await grid.trigger('keydown', { key: 'Enter' })
    await grid.trigger('keydown', { key: 'ArrowRight' })
    await grid.trigger('keydown', { key: 'Escape' })
    expect(grid.emitted('update:modelValue')).toBeUndefined()
    expect(grid.text()).toContain('Move cancelled.')
  })

  it('arrow keys mirror in right to left, and so does a drag', async () => {
    const items = ref<InventoryItem[]>([{ id: 'orb', slot: 0 }])
    const w = mount(
      { setup: () => () => h('div', { dir: 'rtl' }, [h(MInventoryGrid, { modelValue: items.value, 'onUpdate:modelValue': (v: InventoryItem[]) => (items.value = v), rows: 2, cols: 3, cellSize: CELL, gap: GAP })]) },
      { attachTo: document.body },
    )
    mounted = w
    const grid = w.findComponent(MInventoryGrid)
    ;(grid.element as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, right: 3 * PITCH, bottom: 2 * PITCH, width: 3 * PITCH, height: 2 * PITCH, x: 0, y: 0, toJSON() {} }) as DOMRect
    ;(grid.findAll('[role="gridcell"]')[0]!.element as HTMLElement).focus()
    await grid.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(grid.findAll('[role="gridcell"]')[1]!.element)
    // Slot 0 is at the right edge: dragging left moves to the next column
    const el = grid.get('[data-inventory-key="orb@0"]').element
    el.dispatchEvent(pe('pointerdown', 3 * PITCH - 10, 10))
    window.dispatchEvent(pe('pointermove', 3 * PITCH - 10 - 2 * PITCH, 10))
    window.dispatchEvent(pe('pointerup', 3 * PITCH - 10 - 2 * PITCH, 10))
    await flushPromises()
    expect(items.value[0]!.slot).toBe(2)
  })

  it('emits item-click and item-contextmenu', async () => {
    const { w, grid } = host([{ id: 'scroll', slot: 3 }])
    mounted = w
    await grid.get('[data-inventory-key="scroll@3"]').trigger('click')
    expect((grid.emitted('item-click')![0]![0] as { item: InventoryItem }).item.id).toBe('scroll')
    await grid.findAll('[role="gridcell"]')[3]!.trigger('contextmenu')
    expect((grid.emitted('item-contextmenu')![0]![0] as { item: InventoryItem }).item.id).toBe('scroll')
  })

  it('item-contextmenu carries the item\'s box, to place a keyboard-opened menu', async () => {
    const { w, grid } = host([{ id: 'scroll', slot: 3 }])
    mounted = w
    const box = { left: 180, top: 0, right: 228, bottom: 48, width: 48, height: 48, x: 180, y: 0, toJSON() {} } as DOMRect
    ;(grid.get('[data-inventory-key="scroll@3"]').element as HTMLElement).getBoundingClientRect = () => box
    // The context-menu key goes to the focused slot
    await grid.findAll('[role="gridcell"]')[3]!.trigger('contextmenu')
    expect((grid.emitted('item-contextmenu')![0]![0] as { rect: DOMRect }).rect).toBe(box)
  })

  it('cellSize="fit" fills the container\'s width with whole-pixel slots', async () => {
    let fire: (() => void) | null = null
    let observed: Element | null = null
    class RO { constructor(cb: () => void) { fire = cb } observe(el: Element) { observed = el } disconnect() { observed = null } }
    vi.stubGlobal('ResizeObserver', RO)
    try {
      const { w, grid } = host([{ id: 'gem', slot: 5 }], { cellSize: 'fit' })
      mounted = w
      await nextTick()
      const root = grid.element as HTMLElement
      expect(observed).toBe(root)
      expect(root.style.width).toBe('100%')
      Object.defineProperty(root, 'clientWidth', { configurable: true, value: 401 })
      fire!()
      await nextTick()
      // (401 - 3 gaps of 4) / 4 = 97.25 → 97
      const cells = grid.findAll('[role="gridcell"]')
      expect(cells[1]!.attributes('style')).toContain('width: 97px')
      expect(cells[1]!.attributes('style')).toContain(`inset-inline-start: ${97 + GAP}px`)
      expect(root.style.height).toBe(`${3 * 97 + 2 * GAP}px`)
      expect(grid.get('[data-inventory-key="gem@5"]').attributes('style')).toContain(`top: ${97 + GAP}px`)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('draws the #cell slot in every slot, telling which are empty', () => {
    const items = ref<InventoryItem[]>([{ id: 'helm', slot: 0 }, { id: 'armor', slot: 2, w: 1, h: 2 }])
    const w = mount(
      {
        setup: () => () =>
          h(MInventoryGrid, { modelValue: items.value, rows: 2, cols: 3 }, {
            cell: ({ slot, row, col, empty }: { slot: number; row: number; col: number; empty: boolean }) =>
              h('i', { class: 'ph' }, `${slot}:${row},${col}:${empty ? 'empty' : 'full'}`),
          }),
      },
      { attachTo: document.body },
    )
    mounted = w
    const cells = w.findAll('[role="gridcell"]')
    expect(cells[0]!.get('.ph').text()).toBe('0:0,0:full')
    expect(cells[1]!.get('.ph').text()).toBe('1:0,1:empty')
    // Under a two-cell item, both are taken
    expect(cells[5]!.get('.ph').text()).toBe('5:1,2:full')
    expect(cells[4]!.get('[data-inventory-cell]').attributes('aria-hidden')).toBe('true')
    // The slot's accessible name still says what's on it
    expect(cells[1]!.attributes('aria-label')).toBe('Row 1, column 2: Empty')
  })

  it('renders the #item slot and the tooltip on keyboard focus', async () => {
    const items = ref<InventoryItem[]>([{ id: 'elixir', name: 'Elixir', slot: 0, quantity: 2 }])
    const w = mount(
      {
        setup: () => () =>
          h(MInventoryGrid, { modelValue: items.value, rows: 1, cols: 2 }, {
            item: ({ item, quantity }: { item: InventoryItem; quantity: number }) => h('b', { class: 'custom' }, `${item.name} x${quantity}`),
            tooltip: ({ item }: { item: InventoryItem }) => h('p', { class: 'tip' }, `Restores 50 HP (${item.name})`),
          }),
      },
      { attachTo: document.body },
    )
    mounted = w
    expect(w.get('.custom').text()).toBe('Elixir x2')
    const cell = w.findAll('[role="gridcell"]')[0]!.element as HTMLElement
    cell.matches = ((sel: string) => sel === ':focus-visible') as typeof cell.matches
    cell.focus()
    await flushPromises()
    expect(document.body.querySelector('.tip')?.textContent).toContain('Restores 50 HP')
  })

  it('disabled turns moving off', async () => {
    const { w, grid } = host([{ id: 'coin', slot: 0 }], { disabled: true })
    mounted = w
    const el = grid.get('[data-inventory-key="coin@0"]').element
    el.dispatchEvent(pe('pointerdown', 10, 10))
    window.dispatchEvent(pe('pointermove', 10 + PITCH, 10))
    window.dispatchEvent(pe('pointerup', 10 + PITCH, 10))
    ;(grid.findAll('[role="gridcell"]')[0]!.element as HTMLElement).focus()
    await grid.trigger('keydown', { key: ' ' })
    await flushPromises()
    expect(grid.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('MInventoryGrid without a v-model listener', () => {
  it('springs the item back home when the parent keeps the list', async () => {
    const w = mount(MInventoryGrid, { props: { modelValue: [{ id: 'x', slot: 0 }], rows: 1, cols: 3, cellSize: CELL, gap: GAP }, attachTo: document.body })
    ;(w.element as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, right: 3 * PITCH, bottom: PITCH, width: 3 * PITCH, height: PITCH, x: 0, y: 0, toJSON() {} }) as DOMRect
    const el = w.get('[data-inventory-key="x@0"]').element as HTMLElement
    el.dispatchEvent(pe('pointerdown', 10, 10))
    window.dispatchEvent(pe('pointermove', 10 + PITCH, 10))
    expect(el.style.transform).toBe(`translate(${PITCH}px, 0px)`)
    window.dispatchEvent(pe('pointerup', 10 + PITCH, 10))
    await flushPromises()
    expect(w.emitted('update:modelValue')).toHaveLength(1)
    // Inline end state is home; the spring plays over it
    expect(el.style.transform).toBe('')
    w.unmount()
  })

  it('exports the rarity colors it paints with', () => {
    expect(INVENTORY_RARITY_COLORS.legendary).toBe('#fb8c00')
    const { w, grid } = host([{ id: 'crown', slot: 0, rarity: 'legendary' }])
    mounted = w
    expect(grid.get('[data-inventory-face]').attributes('style')).toContain(INVENTORY_RARITY_COLORS.legendary)
  })
})

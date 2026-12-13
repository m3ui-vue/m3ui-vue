import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MEquipmentPanel, { type EquipmentItem } from '../components/MEquipmentPanel.vue'
import MInventoryGrid from '../components/MInventoryGrid.vue'
import type { InventoryItem } from '../composables/_inventoryGrid'

let mounted: VueWrapper | null = null
afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
})

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect
const pe = (type: string, x: number, y: number, id = 1, pointerType = 'mouse') =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: id, pointerType, button: 0, bubbles: true })

// ── MEquipmentPanel ↔ MInventoryGrid ──────────────────────────────────────

describe('MEquipmentPanel', () => {
  const SLOTS = [
    { id: 'head', label: 'Head', accept: ['helm'], side: 'start' as const },
    { id: 'hand', label: 'Main hand', accept: ['weapon'], side: 'end' as const },
  ]

  function setup() {
    const inv = ref<InventoryItem[]>([{ id: 'sword', name: 'Sword', type: 'weapon', slot: 0 }, { id: 'cap', name: 'Cap', type: 'helm', slot: 1 }])
    const eq = ref<Record<string, EquipmentItem | null | undefined>>({ hand: { id: 'axe', name: 'Axe', type: 'weapon' } })
    const w = mount({
      setup: () => () => h('div', [
        h(MInventoryGrid, { modelValue: inv.value, rows: 1, cols: 4, cellSize: 50, gap: 0, dragGroup: 'g', 'onUpdate:modelValue': (v: InventoryItem[]) => (inv.value = v) }),
        h(MEquipmentPanel, { slots: SLOTS, modelValue: eq.value, dragGroup: 'g', 'onUpdate:modelValue': (v: typeof eq.value) => (eq.value = v) }),
      ]),
    }, { attachTo: document.body })
    mounted = w
    const grid = w.findComponent(MInventoryGrid)
    const panel = w.findComponent(MEquipmentPanel)
    ;(grid.element as HTMLElement).getBoundingClientRect = () => rect(0, 0, 200, 50)
    ;(panel.element as HTMLElement).getBoundingClientRect = () => rect(0, 100, 300, 100)
    ;(panel.get('[data-slot="head"]').element as HTMLElement).getBoundingClientRect = () => rect(10, 120, 56, 56)
    ;(panel.get('[data-slot="hand"]').element as HTMLElement).getBoundingClientRect = () => rect(200, 120, 56, 56)
    return { w, grid, panel, inv, eq }
  }

  it('equips from the inventory, swapping the old item back into its place', async () => {
    const { grid, panel, inv, eq } = setup()
    grid.get('[data-inventory-key="sword@0"]').element.dispatchEvent(pe('pointerdown', 25, 25))
    window.dispatchEvent(pe('pointermove', 100, 100))
    window.dispatchEvent(pe('pointermove', 220, 140))
    await nextTick()
    expect(panel.get('[data-slot="hand"]').attributes('data-state')).toBe('over')
    window.dispatchEvent(pe('pointerup', 220, 140))
    await flushPromises()
    expect(eq.value.hand?.id).toBe('sword')
    expect(inv.value.map((i) => [i.id, i.slot])).toEqual([['cap', 1], ['axe', 0]])
    expect(panel.emitted('equip')![0]![0]).toMatchObject({ slot: { id: 'hand' }, item: { id: 'sword' }, previous: { id: 'axe' } })
    expect(grid.emitted('transfer')![0]![0]).toMatchObject({ direction: 'out', displaced: { id: 'axe' } })
  })

  it('refuses a slot that does not take the item', async () => {
    const { grid, inv, eq } = setup()
    grid.get('[data-inventory-key="cap@1"]').element.dispatchEvent(pe('pointerdown', 75, 25))
    window.dispatchEvent(pe('pointermove', 150, 100))
    window.dispatchEvent(pe('pointermove', 220, 140))
    window.dispatchEvent(pe('pointerup', 220, 140))
    await flushPromises()
    expect(eq.value.hand?.id).toBe('axe')
    expect(inv.value).toHaveLength(2)
  })

  it('unequips into the inventory and with Delete', async () => {
    const { panel, inv, eq } = setup()
    panel.get('[data-equipped="axe"]').element.dispatchEvent(pe('pointerdown', 220, 140))
    window.dispatchEvent(pe('pointermove', 180, 100))
    window.dispatchEvent(pe('pointermove', 175, 25))
    window.dispatchEvent(pe('pointerup', 175, 25))
    await flushPromises()
    expect(eq.value.hand).toBeNull()
    expect(inv.value.find((i) => i.id === 'axe')?.slot).toBe(3)
    expect(panel.emitted('unequip')![0]![0]).toMatchObject({ item: { id: 'axe' } })
  })
})

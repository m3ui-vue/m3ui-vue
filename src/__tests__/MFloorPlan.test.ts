import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MFloorPlan, { type FloorTable } from '../components/MFloorPlan.vue'

const base = (): FloorTable[] => [
  { id: 1, label: 'T1', x: 100, y: 100, seats: 4, status: 'occupied', badge: 12 },
  { id: 2, label: 'T2', x: 300, y: 100, shape: 'round', seats: 6 },
]
function setup(props: Record<string, unknown> = {}) {
  const w = mount(MFloorPlan, {
    props: { tables: base(), 'onUpdate:tables': (v: FloorTable[]) => w.setProps({ tables: v }), ...props },
    attachTo: document.body,
  })
  return w
}
/** requestAnimationFrame run by hand: `step()` runs one 16ms frame, `flush()` frames until none is asked for */
function manualFrames() {
  const q = new Map<number, FrameRequestCallback>()
  let id = 0
  let now = 1000
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (q.set(++id, cb), id))
  vi.stubGlobal('cancelAnimationFrame', (i: number) => q.delete(i))
  const step = () => {
    now += 16
    const due = [...q.values()]
    q.clear()
    due.forEach((f) => f(now))
  }
  return { step, flush: (max = 400) => { for (let i = 0; i < max && q.size; i++) step() } }
}
afterEach(() => vi.unstubAllGlobals())
const table = (w: ReturnType<typeof setup>, label: string) => w.findAll('[role="button"]').find((b) => b.attributes('aria-label')!.startsWith(label))!

describe('MFloorPlan', () => {
  it('draws tables with their status, seats and badge', () => {
    const w = setup()
    expect(table(w, 'T1').attributes('aria-label')).toBe('T1, Occupied, 4 seats, 12')
    expect(table(w, 'T1').attributes('style')).toContain('--color-primary-container')
    // chairs: 4 + 6
    expect(w.findAll('.m3-floor-chair').length).toBe(10)
  })
  it('a click opens a table in service mode, without moving it', async () => {
    const w = setup()
    await table(w, 'T2').trigger('click')
    expect(w.emitted('table-click')![0]![0]).toMatchObject({ id: 2 })
    table(w, 'T2').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 0, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 50, clientY: 0, pointerId: 1 }))
    expect(w.emitted('move')).toBeUndefined()
  })
  it('editable: a drag moves the selected tables, snapped to the grid, and emits move', async () => {
    const w = setup({ editable: true, grid: 20, selection: [1, 2], 'onUpdate:selection': (v: unknown) => w.setProps({ selection: v as number[] }) })
    table(w, 'T1').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 33, clientY: 47, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 33, clientY: 47, pointerId: 1 }))
    await nextTick()
    expect(w.emitted('move')![0]![0]).toEqual([{ id: 1, x: 140, y: 140 }, { id: 2, x: 340, y: 140 }])
    expect((w.props('tables') as FloorTable[])[0]).toMatchObject({ x: 140, y: 140 })
  })
  it('editable + selectable multiple: a click toggles a table in the selection, a drag moves that table alone', async () => {
    const w = setup({ editable: true, selectable: 'multiple', dragMerged: true, merges: [{ id: 'm', tables: [1, 2] }], grid: 20, selection: [], 'onUpdate:selection': (v: unknown) => w.setProps({ selection: v as number[] }) })
    const press = (label: string, dx = 0) => {
      table(w, label).element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 1 }))
      if (dx) window.dispatchEvent(new PointerEvent('pointermove', { clientX: dx, clientY: 0, pointerId: 1 }))
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: dx, clientY: 0, pointerId: 1 }))
    }
    // A press alone doesn't change the selection; the click toggles
    press('T1')
    expect(w.props('selection')).toEqual([])
    await table(w, 'T1').trigger('click')
    await table(w, 'T2').trigger('click')
    expect(w.props('selection')).toEqual([1, 2])
    await table(w, 'T1').trigger('click')
    expect(w.props('selection')).toEqual([2])
    // A drag moves only the table pressed: not the rest of the selection, nor its merge (dragMerged); the selection stays
    await table(w, 'T1').trigger('click')
    expect(w.props('selection')).toEqual([2, 1])
    await new Promise((r) => setTimeout(r))
    press('T2', 40)
    await nextTick()
    expect((w.props('tables') as FloorTable[]).map((t) => t.x)).toEqual([100, 340])
    await new Promise((r) => setTimeout(r))
    press('T1', 60)
    await nextTick()
    expect((w.props('tables') as FloorTable[]).map((t) => t.x)).toEqual([160, 340])
    expect(w.props('selection')).toEqual([2, 1])
  })
  it('tableSnap cell: a dropped table sits in the middle of a grid square, and arrows keep it there', async () => {
    const w = setup({ editable: true, grid: 20, tableSnap: 'cell', selection: [1], 'onUpdate:selection': (v: unknown) => w.setProps({ selection: v as number[] }) })
    table(w, 'T1').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 33, clientY: 47, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 33, clientY: 47, pointerId: 1 }))
    await nextTick()
    expect((w.props('tables') as FloorTable[])[0]).toMatchObject({ x: 130, y: 150 })
    await table(w, 'T1').trigger('keydown', { key: 'ArrowRight' })
    expect((w.props('tables') as FloorTable[])[0]).toMatchObject({ x: 150, y: 150 })
  })
  it('editable: arrows nudge by the grid, and tables stay inside the plan', async () => {
    const w = setup({ editable: true, grid: 10 })
    await table(w, 'T1').trigger('keydown', { key: 'ArrowLeft' })
    expect((w.props('tables') as FloorTable[])[0]).toMatchObject({ x: 90 })
    for (let i = 0; i < 20; i++) await table(w, 'T1').trigger('keydown', { key: 'ArrowUp', shiftKey: true })
    expect((w.props('tables') as FloorTable[])[0]!.y).toBe(36)
  })
  it('draws merged tables as one group', () => {
    const w = setup({ merges: [{ id: 'm', tables: [1, 2], label: 'T1 + T2' }] })
    expect(w.text()).toContain('T1 + T2')
  })
})

describe('MFloorPlan zones, walls and decor', () => {
  const down = (el: Element, x: number, y: number) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 3 }))
  const moveUp = (x: number, y: number) => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 3 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, pointerId: 3 }))
  }
  function plan(props: Record<string, unknown>) {
    const w = mount(MFloorPlan, { props: { editable: true, grid: 10, ...props }, attachTo: document.body })
    for (const k of ['areas', 'walls', 'decor']) (w.vm as any)[`onUpdate:${k}`] = null
    return w
  }
  it('draws a wall corner by corner, Enter ends it', async () => {
    const w = plan({ tool: 'wall' })
    const root = w.element as HTMLElement
    down(root, 10, 10)
    down(root, 200, 12)
    down(root, 200, 300)
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect((w.emitted('update:walls')!.at(-1)![0] as any[])[0].points).toEqual([[10, 10], [200, 10], [200, 300]])
  })
  it('drags out a zone, snapped', async () => {
    const w = plan({ tool: 'area' })
    down(w.element, 20, 20)
    moveUp(203, 118)
    await nextTick()
    expect((w.emitted('update:areas')!.at(-1)![0] as any[])[0]).toMatchObject({ x: 20, y: 20, width: 180, height: 100 })
  })
  it('moves decor and deletes what is picked', async () => {
    const w = plan({ decor: [{ id: 'p', kind: 'plant', x: 100, y: 100 }], 'onUpdate:decor': (v: unknown) => w.setProps({ decor: v as any }) })
    const plant = w.find('[aria-label="Plant"]').element
    down(plant, 0, 0)
    moveUp(41, 19)
    await nextTick()
    expect((w.props('decor') as any[])[0]).toMatchObject({ x: 140, y: 120 })
    w.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    await nextTick()
    expect(w.props('decor')).toEqual([])
  })
})

describe('MFloorPlan editing comforts', () => {
  const down = (el: Element, x: number, y: number, o: Record<string, unknown> = {}) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 5, ...o }))
  const moveUp = (x: number, y: number) => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 5 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, pointerId: 5 }))
  }
  const key = (w: { element: Element }, k: string, o: Record<string, unknown> = {}) => w.element.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }))
  function plan(props: Record<string, unknown> = {}) {
    const w: any = mount(MFloorPlan, {
      props: {
        editable: true,
        grid: 10,
        tables: base(),
        merges: [{ id: 'm', tables: [1, 2] }],
        ...props,
        ...Object.fromEntries(['tables', 'areas', 'walls', 'decor', 'merges', 'selection', 'picked'].map((k) => [`onUpdate:${k}`, (v: unknown) => w.setProps({ [k]: v })])),
      },
      attachTo: document.body,
    })
    return w
  }
  it('undoes and redoes a drag', async () => {
    const w = plan()
    down(table(w, 'T1').element, 0, 0)
    moveUp(40, 0)
    await nextTick()
    expect(w.props('tables')[0].x).toBe(140)
    key(w, 'z', { ctrlKey: true })
    await nextTick()
    expect(w.props('tables')[0].x).toBe(100)
    key(w, 'z', { ctrlKey: true, shiftKey: true })
    await nextTick()
    expect(w.props('tables')[0].x).toBe(140)
  })
  it('Delete removes the selected tables and their merge; Ctrl+D duplicates', async () => {
    const w = plan({ selection: [2] })
    key(w, 'd', { ctrlKey: true })
    await nextTick()
    expect(w.props('tables')).toHaveLength(3)
    expect(w.props('tables')[2]).toMatchObject({ label: 'T2', x: 320, y: 120 })
    await w.setProps({ selection: [2] })
    key(w, 'Delete')
    await nextTick()
    expect(w.props('tables').map((t: FloorTable) => t.id)).not.toContain(2)
    expect(w.props('merges')).toEqual([])
  })
  it('resizes a zone by its top-left corner, keeping the opposite one', async () => {
    const w = plan({ areas: [{ id: 'z', x: 100, y: 100, width: 200, height: 100 }], picked: { kind: 'area', id: 'z' } })
    down(w.find('[data-corner="nw"]').element, 0, 0)
    moveUp(-40, -20)
    await nextTick()
    expect(w.props('areas')[0]).toMatchObject({ x: 60, y: 80, width: 240, height: 120 })
  })
  it('resizes turned decor along its own axes, keeping the opposite corner', async () => {
    // A window turned to stand upright: its length runs down the plan, so dragging the handle down lengthens it
    const w = plan({ decor: [{ id: 'win', kind: 'window', x: 200, y: 200, width: 80, height: 10, rotation: 90 }], picked: { kind: 'decor', id: 'win' } })
    down(w.find('[data-resize]').element, 0, 0)
    moveUp(0, 40)
    await nextTick()
    const d = (w.props('decor') as any[])[0]
    expect(d).toMatchObject({ width: 120, height: 10 })
    // Its far end (the top, at y 160) stays put: the middle moved half the growth
    expect(d.x).toBeCloseTo(200)
    expect(d.y).toBeCloseTo(220)
  })
  it('resizes unturned decor from its corner, the opposite one staying put', async () => {
    const w = plan({ decor: [{ id: 'd', kind: 'door', x: 100, y: 100, width: 60, height: 14 }], picked: { kind: 'decor', id: 'd' } })
    down(w.find('[data-resize]').element, 0, 0)
    moveUp(20, 0)
    await nextTick()
    expect((w.props('decor') as any[])[0]).toMatchObject({ x: 110, y: 100, width: 80, height: 14 })
  })
  it('subgrid: walls, zones and decor snap halfway between the points, tables to the grid', async () => {
    const w = plan({ subgrid: 2, decor: [{ id: 'p', kind: 'plant', x: 100, y: 100 }] })
    down(w.find('[aria-label="Plant"]').element, 0, 0)
    moveUp(6, 0)
    await nextTick()
    expect((w.props('decor') as any[])[0]).toMatchObject({ x: 105, y: 100 })
    down(table(w, 'T1').element, 0, 0)
    moveUp(6, 0)
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ x: 110 })
  })
  it('arrows move the picked zone, decor or a wall\'s picked corner', async () => {
    const w = plan({
      subgrid: 2,
      areas: [{ id: 'z', x: 100, y: 100, width: 100, height: 100 }],
      walls: [{ id: 'w', points: [[0, 0], [100, 0]] }],
      picked: { kind: 'area', id: 'z' },
    })
    key(w, 'ArrowRight')
    await nextTick()
    key(w, 'ArrowDown', { shiftKey: true })
    await nextTick()
    expect(w.props('areas')[0]).toMatchObject({ x: 105, y: 125 })
    await w.setProps({ picked: { kind: 'wall', id: 'w', vertex: 1 } })
    key(w, 'ArrowLeft')
    await nextTick()
    expect(w.props('walls')[0].points).toEqual([[0, 0], [95, 0]])
  })
  it('a door and a window look different, and a door can be flipped', async () => {
    const w = plan({ decor: [{ id: 'd', kind: 'door', x: 100, y: 100 }, { id: 'v', kind: 'window', x: 300, y: 100, flip: true }] })
    const door = w.find('[aria-label="Door"]')
    const win = w.find('[aria-label="Window"]')
    expect(door.find('.m3-floor-door-swing').exists()).toBe(true)
    expect(win.find('.m3-floor-window-pane').exists()).toBe(true)
    expect(win.find('.m3-floor-door-swing').exists()).toBe(false)
    await w.setProps({ decor: [{ id: 'd', kind: 'door', x: 100, y: 100, flip: true }] })
    expect((w.find('[aria-label="Door"] svg').element as SVGElement).style.transform).toBe('scaleX(-1)')
  })
  it('a double-click adds a corner to a wall; Delete removes a picked corner', async () => {
    const w = plan({ walls: [{ id: 'w', points: [[0, 0], [200, 0]] }] })
    const path = w.find('svg path').element
    path.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 100, clientY: 0 }))
    await nextTick()
    expect(w.props('walls')[0].points).toEqual([[0, 0], [100, 0], [200, 0]])
    expect(w.props('picked')).toEqual({ kind: 'wall', id: 'w', vertex: 1 })
    key(w, 'Delete')
    await nextTick()
    expect(w.props('walls')[0].points).toEqual([[0, 0], [200, 0]])
  })
  it('rotates the picked table by its handle in 15° steps', async () => {
    const w = plan({ selection: [1] })
    const h = w.find('[data-rotate]').element
    // The table's center is (100, 100) at scale 1; pointing right of it is 90°
    h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 40, pointerId: 6 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 160, clientY: 98, pointerId: 6 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 160, clientY: 98, pointerId: 6 }))
    await nextTick()
    expect(w.props('tables')[0].rotation).toBe(90)
  })
})

import MFloorPlanToolbar from '../components/MFloorPlanToolbar.vue'
import MFloorPlanInspector from '../components/MFloorPlanInspector.vue'
import { defineComponent, h, ref as vref } from 'vue'

describe('MFloorPlan family', () => {
  it('draws decor kinds of yours, and the #decor slot replaces their inside', () => {
    const w = mount(MFloorPlan, {
      props: { decor: [{ id: 'tv', kind: 'tv', x: 100, y: 100 }], decorKinds: { tv: { label: 'TV', icon: 'tv', width: 80, height: 20, shape: 'bar', color: '#000' } } },
      slots: { decor: '<template #decor="{ item, kind }"><b class="mine">{{ kind.label }}:{{ item.id }}</b></template>' },
    })
    const el = w.find('[aria-label="TV"]')
    expect(el.attributes('style')).toContain('width: 80px')
    expect(w.find('.mine').text()).toBe('TV:tv')
  })
  it('in service, selectable multiple + merge() joins tables; canMerge can refuse', async () => {
    const w: any = mount(MFloorPlan, {
      props: {
        tables: base(),
        selectable: 'multiple',
        canMerge: (ids: (string | number)[]) => (ids.includes(3) ? 'Table 3 has an open bill' : true),
        'onUpdate:selection': (v: unknown) => w.setProps({ selection: v }),
        'onUpdate:merges': (v: unknown) => w.setProps({ merges: v }),
      },
    })
    await table(w, 'T1').trigger('click')
    await table(w, 'T2').trigger('click')
    expect(w.props('selection')).toEqual([1, 2])
    const m = w.vm.merge()
    expect(m).toMatchObject({ tables: [1, 2], label: 'T1 + T2' })
    expect(w.emitted('merge')).toHaveLength(1)
    expect(w.vm.merge([1, 3])).toBeNull()
    expect(w.emitted('merge-refused')![0]).toEqual([[1, 2, 3], 'Table 3 has an open bill'])
    w.vm.split(1)
    expect(w.emitted('split')).toHaveLength(1)
  })
  it('the toolbar adds tables and undoes, and the inspector edits from outside the plan', async () => {
    const App = defineComponent({
      setup() {
        const plan = vref()
        const tables = vref<FloorTable[]>(base())
        return () => [
          h(MFloorPlan, { ref: plan, editable: true, tables: tables.value, 'onUpdate:tables': (v: FloorTable[]) => (tables.value = v) }),
          h(MFloorPlanToolbar, { plan: plan.value }),
          h(MFloorPlanInspector, { plan: plan.value }),
        ]
      },
    })
    const w = mount(App, { attachTo: document.body })
    await nextTick()
    await w.find('[aria-label="Add a table"]').trigger('click')
    await nextTick()
    const item = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Round · 2'))!
    item.click()
    await nextTick()
    expect(w.findAll('.m3-floor-plan [role="button"]')).toHaveLength(3)
    // The new table is selected: the inspector shows it, and renaming it goes into the tables
    const field = w.find('.m3-floor-plan-inspector input')
    await field.setValue('Window seat')
    expect(w.find('.m3-floor-plan').text()).toContain('Window seat')
    await w.find('[aria-label="Undo"]').trigger('click')
    await w.find('[aria-label="Undo"]').trigger('click')
    expect(w.findAll('.m3-floor-plan [role="button"]')).toHaveLength(2)
    w.unmount()
  })
})

describe('MFloorPlan by touch', () => {
  const touch = (type: string, el: EventTarget, x: number, y: number) =>
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 9, pointerType: 'touch' }))
  function plan(props: Record<string, unknown> = {}) {
    const w: any = mount(MFloorPlan, {
      props: { editable: true, grid: 10, tables: base(), ...props, ...Object.fromEntries(['tables', 'selection', 'walls'].map((k) => [`onUpdate:${k}`, (v: unknown) => w.setProps({ [k]: v })])) },
      attachTo: document.body,
    })
    return w
  }
  it('holding a table down adds it to the selection; a tap still picks only it', async () => {
    vi.useFakeTimers()
    const w = plan({ selection: [1] })
    touch('pointerdown', table(w, 'T2').element, 0, 0)
    vi.advanceTimersByTime(500)
    touch('pointerup', window, 0, 0)
    await nextTick()
    expect(w.props('selection')).toEqual([1, 2])
    await table(w, 'T2').trigger('click')
    expect(w.props('selection')).toEqual([1, 2])
    vi.useRealTimers()
  })
  it('dragging an unpicked table with a finger picks it and moves it', async () => {
    const w = plan({ selection: [1] })
    touch('pointerdown', table(w, 'T2').element, 0, 0)
    touch('pointermove', window, 40, 0)
    touch('pointerup', window, 40, 0)
    await nextTick()
    expect(w.props('selection')).toEqual([2])
    expect(w.props('tables')[1].x).toBe(340)
  })
  it('a wall being drawn can be finished from the context (the toolbar\'s Done)', async () => {
    const w = plan({ tool: 'wall' })
    const down = (x: number, y: number) => w.element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 3 }))
    down(0, 0)
    down(100, 0)
    await nextTick()
    expect(w.vm.context.drawingWall.value).toBe(true)
    w.vm.context.finishWall()
    await nextTick()
    expect(w.props('walls')[0].points).toEqual([[0, 0], [100, 0]])
  })
})

describe('MFloorPlan merges across the room', () => {
  it('draws touching tables in one outline and tables apart in their own, joined by a line', () => {
    const tables: FloorTable[] = [
      { id: 1, label: '1', x: 100, y: 100, seats: 4 },
      { id: 2, label: '2', x: 172, y: 100, seats: 4 },
      { id: 3, label: '3', x: 700, y: 400, seats: 4 },
      { id: 4, label: '4', x: 400, y: 250, seats: 4 },
    ]
    const w = mount(MFloorPlan, { props: { tables, merges: [{ id: 'm', tables: [1, 2, 3], label: '1 + 2 + 3' }] } })
    // 1 and 2 touch: one outline; 3 is apart: its own; 4 (between them) isn't covered
    expect(w.findAll('.m3-floor-merge')).toHaveLength(2)
    expect(w.findAll('.m3-floor-merge-link')).toHaveLength(1)
    expect(w.findAll('.m3-floor-merge-label')).toHaveLength(1)
  })
})

describe('MFloorPlan dragMerged', () => {
  it('a merged table drags its merge along', async () => {
    const w: any = mount(MFloorPlan, {
      props: { editable: true, grid: 10, dragMerged: true, tables: base(), merges: [{ id: 'm', tables: [1, 2] }], 'onUpdate:tables': (v: FloorTable[]) => w.setProps({ tables: v }) },
      attachTo: document.body,
    })
    table(w, 'T1').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 4 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 20, clientY: 30, pointerId: 4 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 20, clientY: 30, pointerId: 4 }))
    await nextTick()
    expect(w.props('tables').map((t: FloorTable) => [t.x, t.y])).toEqual([[120, 130], [320, 130]])
  })
})

describe('MFloorPlan rotatable', () => {
  it('has no rotate handle when rotatable is off', () => {
    const on = mount(MFloorPlan, { props: { editable: true, tables: base(), selection: [1] } })
    const off = mount(MFloorPlan, { props: { editable: true, tables: base(), selection: [1], rotatable: false } })
    expect(on.findAll('[data-rotate]')).toHaveLength(1)
    expect(off.findAll('[data-rotate]')).toHaveLength(0)
    // decor only: the picked decor turns, a selected table doesn't
    const decorOnly = mount(MFloorPlan, { props: { editable: true, tables: base(), selection: [1], rotatable: ['decor'], decor: [{ id: 'p', kind: 'plant', x: 50, y: 50 }], picked: { kind: 'decor', id: 'p' } } })
    expect(decorOnly.findAll('[data-rotate]')).toHaveLength(1)
    expect(decorOnly.find('[aria-label="Plant"] [data-rotate]').exists()).toBe(true)
  })
})

describe('MFloorPlanToolbar without table presets', () => {
  it('hides Add a table when tables is empty', () => {
    const w = mount(MFloorPlanToolbar, { props: { plan: { context: { kinds: { value: {} }, picked: { value: null }, selection: { value: [] }, tool: { value: 'select' }, drawingWall: { value: false }, canUndo: { value: false }, canRedo: { value: false } } } as any, tables: [] } })
    expect(w.find('[aria-label="Add a table"]').exists()).toBe(false)
  })
})

describe('MFloorPlan 1.3.6', () => {
  const down = (el: Element, x: number, y: number, o: Record<string, unknown> = {}) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 7, ...o }))
  const move = (x: number, y: number) => window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 7 }))
  const up = (x: number, y: number) => window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, pointerId: 7 }))
  const moveUp = (x: number, y: number) => {
    move(x, y)
    up(x, y)
  }
  const key = (w: { element: Element }, k: string, o: Record<string, unknown> = {}) => w.element.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }))
  function plan(props: Record<string, unknown> = {}) {
    const w: any = mount(MFloorPlan, {
      props: {
        editable: true,
        grid: 10,
        tables: base(),
        ...props,
        ...Object.fromEntries(['tables', 'areas', 'walls', 'decor', 'merges', 'selection', 'picked', 'zoom', 'tool'].map((k) => [`onUpdate:${k}`, (v: unknown) => w.setProps({ [k]: v })])),
      },
      attachTo: document.body,
    })
    return w
  }

  it('cellSize: tables by column and row, a drag steps a cell and gives cells back', async () => {
    const w = plan({ cellSize: 50, width: 500, height: 300, tables: [{ id: 1, label: 'A', x: 2, y: 1, shape: 'square', width: 40, height: 40 }] })
    // Drawn in the middle of cell (2, 1): 125, 75
    expect(table(w, 'A').element.parentElement!.style.left).toBe('125px')
    down(table(w, 'A').element, 0, 0)
    moveUp(48, 0)
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ x: 3, y: 1 })
    expect(w.emitted('move')!.at(-1)![0]).toEqual([{ id: 1, x: 3, y: 1 }])
    table(w, 'A').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ x: 3, y: 2 })
    // Kept inside the plan's cells
    w.vm.addTable({ label: 'B', x: 9, y: 5 })
    await nextTick()
    expect(w.props('tables')[1]).toMatchObject({ x: 9, y: 5 })
  })
  it('tableOrigin corner: x / y are the top-left corner', async () => {
    const w = plan({ tableOrigin: 'corner', tables: [{ id: 1, label: 'A', x: 100, y: 100, width: 60, height: 40, shape: 'rect' }] })
    expect(table(w, 'A').element.parentElement!.style.left).toBe('130px')
    down(table(w, 'A').element, 0, 0)
    moveUp(20, 10)
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ x: 120, y: 110 })
  })
  it('zoomable: Ctrl + wheel zooms about the pointer, and a drag then moves a table half as far', async () => {
    const w = plan({ zoomable: true })
    // happy-dom's WheelEvent drops ctrlKey from its init
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -347, clientX: 0, clientY: 0 })
    Object.defineProperty(wheel, 'ctrlKey', { value: true })
    w.element.dispatchEvent(wheel)
    await nextTick()
    expect(w.props('zoom')).toBeCloseTo(2, 1)
    await w.setProps({ zoom: 2 })
    down(table(w, 'T1').element, 0, 0)
    moveUp(40, 0)
    await nextTick()
    expect(w.props('tables')[0].x).toBe(120)
    // The buttons: back to the whole plan (on a spring: the zoom is set once it settles)
    const frames = manualFrames()
    await w.find('[aria-label="Whole plan"]').trigger('click')
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBe(1)
  })
  it('a background image sits under the plan, in plan units', () => {
    const w = plan({ backgroundImage: 'plan.png', backgroundBox: { x: 10, y: 20, width: 300, height: 200 }, backgroundOpacity: 0.3 })
    const img = w.find('img[data-floor-bg]').element as HTMLImageElement
    expect(img.style.left).toBe('10px')
    expect(img.style.width).toBe('300px')
    expect(img.style.opacity).toBe('0.3')
  })
  it("floorDrag select: a mouse drag on empty floor selects the tables it touches", async () => {
    const w = plan({ floorDrag: 'select' })
    down(w.find('.m3-floor-view').element, 50, 50)
    move(250, 200)
    await nextTick()
    expect(w.find('.m3-floor-marquee').exists()).toBe(true)
    up(250, 200)
    await nextTick()
    expect(w.props('selection')).toEqual([1])
    expect(w.find('.m3-floor-marquee').exists()).toBe(false)
  })
  it('transferable: in service a table carried onto another emits transfer; canTransfer can refuse', async () => {
    const w = plan({ editable: false, transferable: true })
    down(table(w, 'T1').element, 100, 100)
    move(200, 100)
    await nextTick()
    expect(w.find('.m3-floor-carry').exists()).toBe(true)
    moveUp(300, 100)
    await nextTick()
    const [from, to] = w.emitted('transfer')![0] as FloorTable[]
    expect([from!.id, to!.id]).toEqual([1, 2])
    // The tables stay where they are
    expect(w.props('tables')[0].x).toBe(100)
    await w.setProps({ canTransfer: () => 'Busy' })
    down(table(w, 'T1').element, 100, 100)
    move(200, 100)
    moveUp(300, 100)
    await nextTick()
    expect(w.emitted('transfer-refused')![0]![2]).toBe('Busy')
  })
  it('resizes the selected table by its handle, about its middle', async () => {
    const w = plan({ selection: [1] })
    down(w.find('[data-table-resize]').element, 0, 0)
    moveUp(10, 5)
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ x: 100, y: 100, width: 92, height: 82 })
  })
  it('draws a zone of any shape corner by corner, and closes it on its first corner', async () => {
    const w = plan({ tool: 'polygon', tables: [] })
    for (const [x, y] of [[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200], [0, 0]]) down(w.element, x!, y!)
    await nextTick()
    const a = (w.props('areas') as any[])[0]
    expect(a.points).toHaveLength(6)
    expect(a).toMatchObject({ x: 0, y: 0, width: 200, height: 200 })
  })
  it('a double-click on a zone gives it a corner; corners drag, snap to walls, and Delete removes them', async () => {
    const w = plan({ tables: [], areas: [{ id: 'z', x: 100, y: 100, width: 200, height: 100 }], walls: [{ id: 'w', points: [[403, 97], [500, 97]] }], picked: { kind: 'area', id: 'z' } })
    const zone = w.find('.m3-floor-view > div.m3-floor-zone')
    zone.element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 200, clientY: 100 }))
    await nextTick()
    let a = (w.props('areas') as any[])[0]
    expect(a.points).toEqual([[100, 100], [200, 100], [300, 100], [300, 200], [100, 200]])
    expect(w.props('picked')).toEqual({ kind: 'area', id: 'z', vertex: 1 })
    // Dragged near the wall's off-grid corner, it lands on it
    down(w.find('[data-zone-corner="2"]').element, 300, 100)
    moveUp(401, 99)
    await nextTick()
    a = (w.props('areas') as any[])[0]
    expect(a.points[2]).toEqual([403, 97])
    expect(a.width).toBe(303)
    key(w, 'Delete')
    await nextTick()
    expect((w.props('areas') as any[])[0].points).toHaveLength(4)
  })
  it('a finger draws a wall where it lifts, a second tap on the last corner ends it, and undo takes a corner back', async () => {
    const w = plan({ tool: 'wall', tables: [] })
    const t = { pointerType: 'touch' }
    const fup = (x: number, y: number) => window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch' }))
    const fmove = (x: number, y: number) => window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch' }))
    // Lands at the first corner, drags to the second: shown while dragging, placed on release
    down(w.element, 20, 20, t)
    fmove(120, 22)
    await nextTick()
    expect(w.find('path.stroke-primary[stroke-dasharray]').exists()).toBe(true)
    fup(120, 22)
    // A tap places a corner; undo takes it back
    down(w.element, 120, 200, t)
    fup(120, 200)
    w.vm.undo()
    // Tapping the last corner again ends the wall
    down(w.element, 121, 19, t)
    fup(121, 19)
    await nextTick()
    expect(w.props('walls')[0].points).toEqual([[20, 20], [120, 20]])
    expect(w.vm.context.drawingWall.value).toBe(false)
  })
  it('a pinch drops the corner a finger was placing; zoomed in, one finger still draws', async () => {
    const w = plan({ tool: 'wall', tables: [], zoomable: true })
    down(w.element, 20, 20, { pointerType: 'touch' })
    down(w.element, 200, 200, { pointerType: 'touch', pointerId: 8 })
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 20, clientY: 20, pointerId: 7, pointerType: 'touch' }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200, pointerId: 8, pointerType: 'touch' }))
    expect(w.vm.context.drawingWall.value).toBe(false)
    await w.setProps({ zoom: 2 })
    down(w.element, 20, 20, { pointerType: 'touch' })
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 20, clientY: 20, pointerId: 7, pointerType: 'touch' }))
    expect(w.vm.context.drawingWall.value).toBe(true)
  })
  it('a finger dragging a wall\'s corner keeps the page from scrolling (SVG shapes ignore touch-action)', async () => {
    const w = plan({ tables: [], walls: [{ id: 'w', points: [[100, 100], [200, 100]] }], picked: { kind: 'wall', id: 'w' } })
    const tm = () => {
      const ev = new Event('touchmove', { bubbles: true, cancelable: true }) as TouchEvent
      Object.defineProperty(ev, 'touches', { value: [{}] })
      w.element.dispatchEvent(ev)
      return ev.defaultPrevented
    }
    expect(tm()).toBe(false)
    down(w.findAll('circle').at(-1)!.element, 200, 100, { pointerType: 'touch' })
    expect(tm()).toBe(true)
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 260, clientY: 100, pointerId: 7, pointerType: 'touch' }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 260, clientY: 100, pointerId: 7, pointerType: 'touch' }))
    await nextTick()
    expect(w.props('walls')[0].points[1]).toEqual([260, 100])
    expect(tm()).toBe(false)
  })
  it('corners land on the plan\'s edges and corners, and walls, zones and decor stop there', async () => {
    const w = plan({ tool: 'wall', tables: [], width: 400, height: 300 })
    down(w.element, 3, 296)
    down(w.element, 398, 297)
    key(w, 'Enter')
    await nextTick()
    expect(w.props('walls')[0].points).toEqual([[0, 300], [400, 300]])
    // A corner dragged past the edge stays on it
    await w.setProps({ tool: 'select', walls: [{ id: 'w', points: [[100, 100], [200, 100]] }], picked: { kind: 'wall', id: 'w' } })
    const corner = w.findAll('circle').at(-1)!.element
    down(corner, 200, 100)
    moveUp(520, -40)
    await nextTick()
    expect(w.props('walls')[0].points[1]).toEqual([400, 0])
    // The whole wall stops at the edge
    down(w.find('path.m3-floor-wall').element, 150, 100)
    moveUp(150, 600)
    await nextTick()
    expect(w.props('walls')[0].points.map((p: number[]) => p[1])).toEqual([300, 200])
    // Decor too
    await w.setProps({ decor: [{ id: 'p', kind: 'plant', x: 100, y: 100 }] })
    down(w.find('[aria-label="Plant"]').element, 0, 0)
    moveUp(-500, 0)
    await nextTick()
    expect(w.props('decor')[0].x).toBe(20)
  })
  it('zoomed in, a drag near the view\'s edge scrolls the plan and brings what it holds along', async () => {
    const w = plan({ tables: [], zoomable: true, width: 400, height: 300, zoom: 2, decor: [{ id: 'p', kind: 'plant', x: 100, y: 100 }] })
    ;(w.element as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300, x: 0, y: 0, toJSON() {} }) as DOMRect
    Object.defineProperty(w.element, 'clientWidth', { value: 400 })
    window.dispatchEvent(new Event('resize'))
    const plant = w.find('[aria-label="Plant"]').element
    down(plant, 200, 200)
    move(300, 200)
    move(395, 200)
    await new Promise((r) => setTimeout(r, 150))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 395, clientY: 200, pointerId: 7 }))
    await nextTick()
    // Without scrolling it would have moved (395 - 200) / 2 ≈ 97.5; the view scrolled, so it went farther
    expect(w.props('decor')[0].x).toBeGreaterThan(220)
  })
  it('a wall being drawn joins another wall\'s corner nearby', async () => {
    const w = plan({ tool: 'wall', tables: [], walls: [{ id: 'w', points: [[33, 47], [33, 200]] }] })
    down(w.element, 35, 45)
    down(w.element, 200, 50)
    key(w, 'Enter')
    await nextTick()
    expect((w.props('walls') as any[])[1].points).toEqual([[33, 47], [200, 50]])
  })
  it('overlap: warn outlines tables on top of each other; prevent undoes the move', async () => {
    const w = plan({ tables: [{ id: 1, label: 'A', x: 100, y: 100 }, { id: 2, label: 'B', x: 130, y: 100 }, { id: 3, label: 'C', x: 400, y: 100 }] })
    expect(table(w, 'A').classes()).toContain('m3-floor-overlap')
    expect(table(w, 'C').classes()).not.toContain('m3-floor-overlap')
    await w.setProps({ overlap: 'prevent' })
    down(table(w, 'C').element, 0, 0)
    moveUp(-260, 0)
    await nextTick()
    expect(w.props('tables')[2].x).toBe(400)
  })
  it('seatNumbers: chairs numbered, taken ones colored, a click in service emits seat-click', async () => {
    const w = plan({ editable: false, seatNumbers: true, tables: [{ id: 1, label: 'A', x: 100, y: 100, seats: 4, activeSeats: [2] }] })
    const chairs = w.findAll('[data-seat]')
    expect(chairs.map((c) => c.text())).toEqual(['1', '2', '3', '4'])
    expect(chairs[1]!.classes()).toContain('m3-floor-chair-taken')
    await chairs[2]!.trigger('click')
    expect(w.emitted('seat-click')![0]!.slice(0, 2)).toEqual([expect.objectContaining({ id: 1 }), 3])
  })
  it('measure: the picked wall\'s sides in your unit', () => {
    const w = plan({ measure: { unit: 'm', per: 100 }, walls: [{ id: 'w', points: [[0, 0], [300, 0], [300, 150]] }], picked: { kind: 'wall', id: 'w' } })
    expect(w.findAll('.m3-floor-measure').map((m: any) => m.text())).toEqual(['3.00 m', '1.50 m'])
  })
  it("measure: a size says its unit once, and its label moves off a table it would cover", () => {
    // The plant's label would go under it, on table 1: it goes above instead
    const w = plan({
      measure: { unit: 'm', per: 100, decimals: 1 },
      tables: [{ id: 1, label: '1', x: 100, y: 160, seats: 0 }],
      decor: [{ id: 'p', kind: 'plant', x: 100, y: 100, width: 40, height: 40 }],
      picked: { kind: 'decor', id: 'p' },
    })
    const m = w.find('.m3-floor-measure')
    expect(m.text()).toBe('0.4 × 0.4 m')
    expect(parseFloat((m.element as HTMLElement).style.top)).toBeLessThan(100)
  })
  it('v-model:fullscreen: bound, the zoom pill gets a button that flips it; unbound, none', async () => {
    const w = plan({ zoomable: true })
    expect(w.find('[data-floor-fullscreen]').exists()).toBe(false)
    await w.setProps({ fullscreen: false, 'onUpdate:fullscreen': (v: boolean) => w.setProps({ fullscreen: v }) })
    const b = w.find('[data-floor-fullscreen]')
    expect(b.attributes('aria-label')).toBe('Full screen')
    await b.trigger('click')
    expect(w.emitted('update:fullscreen')![0]).toEqual([true])
    expect(w.find('[data-floor-fullscreen]').attributes('aria-label')).toBe('Exit full screen')
    // The pill sits above the measure labels (z-20)
    expect(w.find('.m3-floor-zoom').classes()).toContain('z-30')
  })
  it('toSVG draws zones, walls, decor and tables', () => {
    const w = plan({ areas: [{ id: 'z', x: 0, y: 0, width: 100, height: 100, label: 'Hall' }], walls: [{ id: 'w', points: [[0, 0], [100, 0]] }], decor: [{ id: 'd', kind: 'door', x: 50, y: 0 }] })
    const svg = w.vm.toSVG() as string
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('>Hall</text>')
    expect(svg).toContain('<polyline')
    expect(svg).toContain('>T1</text>')
    expect(svg).toContain('A60 60')
  })
  it('duplicating near the edge keeps the copy inside the plan', async () => {
    const w = plan({ width: 400, height: 300, tables: [], decor: [{ id: 'p', kind: 'plant', x: 390, y: 290 }], areas: [{ id: 'z', x: 300, y: 200, width: 100, height: 100 }], picked: { kind: 'decor', id: 'p' } })
    w.vm.duplicate()
    await nextTick()
    const copy = (w.props('decor') as any[])[1]
    expect(copy.x).toBeLessThanOrEqual(380)
    expect(copy.y).toBeLessThanOrEqual(280)
    await w.setProps({ picked: { kind: 'area', id: 'z' } })
    w.vm.duplicate()
    await nextTick()
    const z = (w.props('areas') as any[])[1]
    expect(z.x + z.width).toBeLessThanOrEqual(400)
    expect(z.y + z.height).toBeLessThanOrEqual(300)
  })
})

describe('MFloorPlan zoom and tables', () => {
  it('tables don\'t slide when the plan zooms, only when they move', async () => {
    vi.useFakeTimers()
    const w: any = mount(MFloorPlan, { props: { tables: base(), zoomable: true, zoom: 1, 'onUpdate:zoom': (v: number) => w.setProps({ zoom: v }) }, attachTo: document.body })
    const wrap = () => table(w, 'T1').element.parentElement!
    expect(wrap().className).toContain('transition-[left,top,opacity]')
    await w.setProps({ zoom: 2 })
    expect(wrap().style.left).toBe('200px')
    expect(wrap().className).not.toContain('transition-[left,top,opacity]')
    vi.advanceTimersByTime(200)
    await nextTick()
    expect(wrap().className).toContain('transition-[left,top,opacity]')
    vi.useRealTimers()
  })
})

describe('MFloorPlan cellSize and bigger tables', () => {
  it('a table resized by cell keeps its cell and covers the next ones; dragged, it lands on whole cells', async () => {
    const w: any = mount(MFloorPlan, {
      props: { editable: true, grid: 50, cellSize: 50, width: 500, height: 300, selection: [1], tables: [{ id: 1, label: 'A', x: 2, y: 1, shape: 'square', width: 40, height: 40 }], 'onUpdate:tables': (v: FloorTable[]) => w.setProps({ tables: v }) },
      attachTo: document.body,
    })
    const wrap = () => table(w, 'A').element.parentElement!
    // A one-cell table sits in the middle of its cell
    expect(wrap().style.left).toBe('125px')
    w.find('[data-table-resize]').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 8 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 0, pointerId: 8 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 60, clientY: 0, pointerId: 8 }))
    await nextTick()
    // Two cells wide: still in cell (2, 1), covering cells 2 and 3
    expect(w.props('tables')[0]).toMatchObject({ x: 2, y: 1, width: 100, height: 40 })
    expect(wrap().style.left).toBe('150px')
    table(w, 'A').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 8 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 70, clientY: 0, pointerId: 8 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 70, clientY: 0, pointerId: 8 }))
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ x: 3, y: 1 })
    expect(wrap().style.left).toBe('200px')
  })
})

describe('MFloorPlan resizeSnap', () => {
  const drag = (el: Element, dx: number, dy: number) => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 12 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: dx, clientY: dy, pointerId: 12 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: dx, clientY: dy, pointerId: 12 }))
  }
  function plan(props: Record<string, unknown>) {
    const w: any = mount(MFloorPlan, {
      props: { editable: true, ...props, ...Object.fromEntries(['tables', 'decor'].map((k) => [`onUpdate:${k}`, (v: unknown) => w.setProps({ [k]: v })])) },
      attachTo: document.body,
    })
    return w
  }
  it('grid: a table by cell grows by whole cells, keeping its margin', async () => {
    const w = plan({ grid: 50, cellSize: 50, resizeSnap: 'grid', selection: [1], tables: [{ id: 1, label: 'A', x: 1, y: 1, width: 40, height: 40 }] })
    drag(w.find('[data-table-resize]').element, 62, 10)
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ width: 90, height: 40 })
  })
  it('subgrid: a table about its middle grows a step on each side; free follows the pointer', async () => {
    const w = plan({ grid: 20, subgrid: 2, resizeSnap: 'subgrid', selection: [1], tables: [{ id: 1, label: 'A', x: 100, y: 100, width: 60, height: 60 }] })
    drag(w.find('[data-table-resize]').element, 13, 3)
    await nextTick()
    // Pulled 13 (26 in all, both sides): 20, one step of 10 per side
    expect(w.props('tables')[0]).toMatchObject({ width: 80, height: 60 })
    await w.setProps({ resizeSnap: 'free' })
    drag(w.find('[data-table-resize]').element, 7, 0)
    await nextTick()
    expect(w.props('tables')[0]).toMatchObject({ width: 94 })
  })
  it('decor steps too, from its fixed corner', async () => {
    const w = plan({ grid: 20, resizeSnap: 'grid', decor: [{ id: 'd', kind: 'door', x: 100, y: 100, width: 60, height: 14 }], picked: { kind: 'decor', id: 'd' } })
    drag(w.find('[data-resize]').element, 27, 2)
    await nextTick()
    expect((w.props('decor') as any[])[0]).toMatchObject({ width: 80, height: 14 })
  })
})

describe('MFloorPlan service: highlight, focus, keyboard, context menu, stats', () => {
  it('highlight dims the other tables; focusTable pulses the table and focuses it', async () => {
    const w: any = setup({ highlight: [2] })
    expect(table(w, 'T1').element.parentElement!.className).toContain('m3-floor-dimmed')
    expect(table(w, 'T2').element.parentElement!.className).not.toContain('m3-floor-dimmed')
    const got = await w.vm.focusTable(1)
    await nextTick()
    expect(got).toMatchObject({ id: 1 })
    expect(table(w, 'T1').classes()).toContain('m3-floor-pulse')
    expect(document.activeElement).toBe(table(w, 'T1').element)
    expect(await w.vm.focusTable('nope')).toBeNull()
    w.unmount()
  })

  it('outside editing the tables are one tab stop and the arrows go to the nearest table that way', async () => {
    const w = setup({ tables: [...base(), { id: 3, label: 'T3', x: 100, y: 300 }] })
    const stops = () => w.findAll('[data-floor-table]').filter((t) => t.attributes('tabindex') === '0')
    expect(stops().length).toBe(1)
    ;(table(w, 'T1').element as HTMLElement).focus()
    await table(w, 'T1').trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(table(w, 'T2').element)
    await table(w, 'T2').trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(table(w, 'T3').element)
    await nextTick()
    expect(stops().map((t) => t.attributes('data-floor-table'))).toEqual(['3'])
    // While editing every table is a stop, and the arrows move them
    await w.setProps({ editable: true })
    expect(stops().length).toBe(3)
    w.unmount()
  })

  it('table-contextmenu: a right click, the browser menu kept closed; not for a finger while editing', async () => {
    const onMenu = vi.fn()
    const w = setup({ onTableContextmenu: onMenu })
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    table(w, 'T2').element.dispatchEvent(e)
    expect(onMenu.mock.calls[0]![0]).toMatchObject({ id: 2 })
    expect(e.defaultPrevented).toBe(true)
    await w.setProps({ editable: true })
    table(w, 'T2').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'touch', pointerId: 9 }))
    window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 9 }))
    table(w, 'T2').element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    expect(onMenu).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('stats count tables and seats per status; MFloorPlanLegend highlights a status', async () => {
    const { default: MFloorPlanLegend } = await import('../components/MFloorPlanLegend.vue')
    const w: any = mount(MFloorPlan, {
      props: { tables: [...base(), { id: 3, label: 'T3', x: 100, y: 300, seats: 2, status: 'occupied', activeSeats: [1] }], highlight: null, 'onUpdate:highlight': (v: unknown) => w.setProps({ highlight: v }) },
      attachTo: document.body,
    })
    expect(w.vm.stats).toMatchObject({ tables: 3, seats: 12, taken: 1 })
    expect(w.vm.stats.byStatus.occupied).toEqual({ tables: 2, seats: 6, ids: [1, 3] })
    // T2 has no status: it counts as the plain-looking one (free)
    expect(w.vm.stats.byStatus.free).toEqual({ tables: 1, seats: 6, ids: [2] })
    expect(w.vm.stats.byStatus.bill).toEqual({ tables: 0, seats: 0, ids: [] })
    const legend = mount(MFloorPlanLegend, { props: { plan: w.vm, interactive: true, seats: true }, attachTo: document.body })
    expect(legend.text()).toContain('Occupied2')
    expect(legend.text()).toContain('1 of 12 seats taken')
    const occupied = legend.findAll('button').find((b) => b.text().includes('Occupied'))!
    await occupied.trigger('click')
    expect(w.props('highlight')).toEqual([1, 3])
    expect(occupied.attributes('aria-pressed')).toBe('true')
    await occupied.trigger('click')
    expect(w.props('highlight')).toBeNull()
    legend.unmount()
    w.unmount()
  })
})

describe('MFloorPlan editing: arrange, shortcuts, locks, guides', () => {
  const three = (): FloorTable[] => [
    { id: 1, label: 'A', x: 100, y: 100, width: 40, height: 40 },
    { id: 2, label: 'B', x: 230, y: 160, width: 40, height: 40 },
    { id: 3, label: 'C', x: 400, y: 220, width: 40, height: 40 },
  ]
  const edit = (props: Record<string, unknown> = {}) => {
    const w: any = mount(MFloorPlan, {
      props: { editable: true, grid: 0, tables: three(), selection: [], 'onUpdate:tables': (v: FloorTable[]) => w.setProps({ tables: v }), 'onUpdate:selection': (v: unknown) => w.setProps({ selection: v }), ...props },
      attachTo: document.body,
    })
    return w
  }
  const xy = (w: any) => (w.props('tables') as FloorTable[]).map((t) => [t.x, t.y])

  it('align lines the selected tables up; distribute spaces them evenly; a locked one stays', async () => {
    const w = edit({ selection: [1, 2, 3] })
    w.vm.align('top')
    await nextTick()
    expect(xy(w)).toEqual([[100, 100], [230, 100], [400, 100]])
    w.vm.distribute('x')
    await nextTick()
    expect(xy(w).map((p: number[]) => p[0])).toEqual([100, 250, 400])
    await w.setProps({ tables: (w.props('tables') as FloorTable[]).map((t) => (t.id === 3 ? { ...t, locked: true } : t)) })
    w.vm.align('right')
    await nextTick()
    expect(xy(w).map((p: number[]) => p[0])).toEqual([400, 400, 400])
    w.unmount()
  })

  it('Ctrl+A selects all, Escape clears, Ctrl+C / Ctrl+V pastes copies at the pointer, R turns', async () => {
    const w = edit()
    const key = (k: string, extra: Record<string, unknown> = {}) => w.trigger('keydown', { key: k, ...extra })
    await key('a', { ctrlKey: true })
    expect(w.props('selection')).toEqual([1, 2, 3])
    await key('Escape')
    expect(w.props('selection')).toEqual([])
    await w.setProps({ selection: [1] })
    await key('c', { ctrlKey: true })
    w.element.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 500, clientY: 400 }))
    await key('v', { ctrlKey: true })
    const tables = w.props('tables') as FloorTable[]
    expect(tables.length).toBe(4)
    expect(tables[3]).toMatchObject({ label: 'A', x: 500, y: 400 })
    expect(w.props('selection')).toEqual([tables[3]!.id])
    await key('r')
    expect((w.props('tables') as FloorTable[])[3]!.rotation).toBe(15)
    await key('R', { shiftKey: true })
    expect((w.props('tables') as FloorTable[])[3]!.rotation).toBe(0)
    w.unmount()
  })

  it('a locked table is picked but not dragged, nudged or deleted, and shows a lock', async () => {
    const w = edit({ tables: three().map((t) => (t.id === 1 ? { ...t, locked: true } : t)) })
    expect(table(w, 'A').find('.m3-floor-lock').exists()).toBe(true)
    table(w, 'A').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 0, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 60, clientY: 0, pointerId: 1 }))
    await nextTick()
    expect(w.props('selection')).toEqual([1])
    expect(w.emitted('move')).toBeUndefined()
    await table(w, 'A').trigger('keydown', { key: 'ArrowRight' })
    await w.trigger('keydown', { key: 'Delete' })
    expect(xy(w)[0]).toEqual([100, 100])
    expect((w.props('tables') as FloorTable[]).length).toBe(3)
    w.unmount()
  })

  it('guides: a dragged table snaps to another one\'s line and the guide shows while dragging', async () => {
    const run = async (guides: boolean) => {
      const w = edit({ guides, tables: [{ id: 1, label: 'A', x: 100, y: 100, width: 40, height: 40 }, { id: 2, label: 'B', x: 205, y: 300, width: 40, height: 40 }] })
      table(w, 'B').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0, pointerId: 1 }))
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: -100, clientY: 0, pointerId: 1 }))
      await nextTick()
      const lines = w.findAll('.m3-floor-guide').length
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: -100, clientY: 0, pointerId: 1 }))
      await nextTick()
      const x = (w.props('tables') as FloorTable[])[1]!.x
      w.unmount()
      return { lines, x }
    }
    expect(await run(true)).toMatchObject({ x: 100 })
    expect((await run(true)).lines).toBeGreaterThan(0)
    expect(await run(false)).toEqual({ lines: 0, x: 105 })
  })
})

describe('MFloorPlan on a phone: minScale and touch targets', () => {
  // A 300px-wide component: the 1000-unit plan would fit at 0.3 px per unit
  async function phone(props: Record<string, unknown> = {}, width = 300) {
    const cw = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList?.contains('m3-floor-plan') ? width : 0
    })
    const w: any = setup(props)
    cw.mockRestore()
    Object.defineProperty(w.element, 'clientWidth', { value: width, configurable: true })
    await nextTick()
    return w
  }
  const far = (): FloorTable[] => [...base(), { id: 3, label: 'T3', x: 900, y: 300, seats: 4 }]
  const panOf = (w: any) => {
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec((w.find('.m3-floor-view').element as HTMLElement).style.transform)
    return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 }
  }
  const drag = (el: Element, x0: number, x1: number, pointerType = 'mouse') => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x0, clientY: 100, pointerId: 3, pointerType }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: (x0 + x1) / 2, clientY: 100, pointerId: 3, pointerType }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: x1, clientY: 100, pointerId: 3, pointerType }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: x1, clientY: 100, pointerId: 3, pointerType }))
  }

  it('without minScale the plan fits the width, however small', async () => {
    const w = await phone()
    expect((table(w, 'T1').element.parentElement as HTMLElement).style.left).toBe('30px')
    expect((w.element as HTMLElement).style.aspectRatio).toBe('1000 / 600')
  })
  it('minScale: a narrow component draws the plan at minScale, as tall as the plan at that scale', async () => {
    const w = await phone({ minScale: 0.6 })
    expect((table(w, 'T1').element.parentElement as HTMLElement).style.left).toBe('60px')
    expect((table(w, 'T1').element as HTMLElement).style.width).toBe('43.2px')
    expect((w.element as HTMLElement).style.aspectRatio).toBe('300 / 360')
    // Sideways drags pan the plan, upright ones scroll the page
    expect((w.element as HTMLElement).style.touchAction).toBe('pan-y pinch-zoom')
  })
  it('minScale is where the plan starts, not a floor: zoomable, it zooms out to the whole plan, and Fit goes there', async () => {
    const w = await phone({ minScale: 0.6, zoomable: true, viewHeight: 360 })
    const pill = w.find('.m3-floor-zoom [role="toolbar"]')
    const [, out, fit] = pill.findAll('button')
    // At minScale the plan is bigger than the box: it can zoom out and fit
    expect(out!.attributes('disabled')).toBeUndefined()
    expect(fit!.attributes('disabled')).toBeUndefined()
    w.setProps({ zoom: 0.1 })
    await nextTick()
    await nextTick()
    // Held at the whole plan: 0.3 px per unit (the width's fit), half of minScale
    expect(w.emitted('update:zoom')?.at(-1)?.[0] ?? w.props('zoom')).toBeGreaterThanOrEqual(0.1)
    expect((table(w, 'T1').element as HTMLElement).style.width).toBe('21.6px')
    expect(pill.findAll('button')[1]!.attributes('disabled')).toBeDefined()
    expect(pill.findAll('button')[2]!.attributes('disabled')).toBeDefined()
  })
  it('minScale: a component wide enough fits the plan as before', async () => {
    const w = await phone({ minScale: 0.6 }, 800)
    expect((table(w, 'T1').element.parentElement as HTMLElement).style.left).toBe('80px')
    expect((w.element as HTMLElement).style.aspectRatio).toBe('1000 / 600')
    expect((w.element as HTMLElement).style.touchAction).toBe('')
  })
  it('minScale: a drag on empty floor pans the plan, kept within it', async () => {
    const w = await phone({ minScale: 0.6 })
    drag(w.element, 200, 100)
    await nextTick()
    expect(panOf(w)).toEqual({ x: -100, y: 0 })
    // The plan is 600px wide in a 300px view: it stops at its right edge
    drag(w.element, 250, -900)
    await nextTick()
    expect(panOf(w)).toEqual({ x: -300, y: 0 })
    drag(w.element, 0, 2000)
    await nextTick()
    expect(panOf(w)).toEqual({ x: 0, y: 0 })
  })
  it('minScale: a finger swiping on a table pans too (service)', async () => {
    const w = await phone({ minScale: 0.6 })
    drag(table(w, 'T2').element, 200, 150, 'touch')
    await nextTick()
    expect(panOf(w).x).toBe(-50)
    expect(w.emitted('table-click')).toBeUndefined()
  })
  it('minScale: a mouse drag from a table pans without opening it; a plain click still opens it', async () => {
    const w = await phone({ minScale: 0.6 })
    drag(table(w, 'T2').element, 200, 120)
    table(w, 'T2').element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(panOf(w).x).toBe(-80)
    expect(w.emitted('table-click')).toBeUndefined()
    await new Promise((r) => setTimeout(r))
    await table(w, 'T2').trigger('click')
    expect(w.emitted('table-click')).toHaveLength(1)
  })
  it('minScale: a sideways wheel pans; an upright one is left to the page', async () => {
    const w = await phone({ minScale: 0.6 })
    const side = new WheelEvent('wheel', { deltaX: 80, cancelable: true, bubbles: true })
    w.element.dispatchEvent(side)
    await nextTick()
    expect(panOf(w).x).toBe(-80)
    expect(side.defaultPrevented).toBe(true)
    const up = new WheelEvent('wheel', { deltaY: 80, cancelable: true, bubbles: true })
    w.element.dispatchEvent(up)
    expect(up.defaultPrevented).toBe(false)
  })
  it('minScale: focusTable and the arrows bring a table out of view into it', async () => {
    const w = await phone({ minScale: 0.6, tables: far() })
    expect(panOf(w)).toEqual({ x: 0, y: 0 })
    const frames = manualFrames()
    await w.vm.focusTable(3)
    frames.flush()
    await nextTick()
    // T3's middle is at 540px: centered (150 - 540) and kept within the plan
    expect(panOf(w).x).toBe(-300)
    // A table in view stays where it is
    await w.vm.focusTable(3)
    frames.flush()
    await nextTick()
    expect(panOf(w).x).toBe(-300)
    // Home goes back to the first table, off view to the left now
    table(w, 'T3').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    frames.flush()
    await nextTick()
    expect(panOf(w).x).toBe(0)
  })
  it('tables (and seats with seatNumbers) take at least 48px of touch', async () => {
    const w = await phone({ seatNumbers: true })
    expect(table(w, 'T1').classes()).toContain('pointer-coarse:after:min-w-12')
    expect(w.find('.m3-floor-chair').classes()).toContain('pointer-coarse:after:min-h-12')
    // Chairs that can't be tapped get none
    expect((await phone()).find('.m3-floor-chair').classes()).not.toContain('pointer-coarse:after:min-h-12')
  })
  it('with a finger, the table nearest the touch takes it where two tables\' touch areas overlap', async () => {
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)
    const tables: FloorTable[] = [
      { id: 'a', label: 'A', x: 100, y: 100, width: 40, height: 40 },
      { id: 'b', label: 'B', x: 160, y: 100, width: 40, height: 40 },
    ]
    const w: any = setup({ tables })
    mm.mockRestore()
    const tap = async (el: Element, x: number) => {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: 100, pointerId: 4, pointerType: 'touch' }))
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: 100, pointerId: 4, pointerType: 'touch' }))
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: 100 }))
      await nextTick()
    }
    // A's touch area reaches 4px past it on each side; B, drawn later, would take a touch 5px off its edge
    await tap(table(w, 'B').element, 135)
    expect(w.emitted('table-click')!.at(-1)![0]).toMatchObject({ id: 'b' })
    await tap(table(w, 'B').element, 124)
    expect(w.emitted('table-click')!.at(-1)![0]).toMatchObject({ id: 'a' })
    // On a table itself, that table
    await tap(table(w, 'A').element, 110)
    expect(w.emitted('table-click')!.at(-1)![0]).toMatchObject({ id: 'a' })
  })
})

describe('MFloorPlan 2.2.0: floorDrag, animated view, grid always, bounds, no scrolling', () => {
  // A 500px-wide component: the 1000 × 600 plan is drawn at 0.5 px per unit, 500 × 300
  async function plan(props: Record<string, unknown> = {}) {
    const cw = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList?.contains('m3-floor-plan') ? 500 : 0
    })
    const w: any = mount(MFloorPlan, {
      props: {
        editable: true,
        tables: base(),
        ...props,
        ...Object.fromEntries(['tables', 'selection', 'picked', 'zoom'].map((k) => [`onUpdate:${k}`, (v: unknown) => w.setProps({ [k]: v })])),
      },
      attachTo: document.body,
    })
    cw.mockRestore()
    Object.defineProperty(w.element, 'clientWidth', { value: 500, configurable: true })
    await nextTick()
    return w
  }
  const view = (w: any) => w.find('.m3-floor-view').element as HTMLElement
  const panOf = (w: any) => {
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(view(w).style.transform)
    return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 }
  }
  const ev = (type: string, x: number, y: number, o: Record<string, unknown> = {}) =>
    new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 9, ...o })
  const drag = (el: Element, from: [number, number], to: [number, number], o: Record<string, unknown> = {}) => {
    el.dispatchEvent(ev('pointerdown', ...from, o))
    window.dispatchEvent(ev('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, o))
    window.dispatchEvent(ev('pointermove', ...to, o))
    window.dispatchEvent(ev('pointerup', ...to, o))
  }

  it('floorDrag pan (default): a mouse drag on the floor pans the view instead of selecting; a click deselects', async () => {
    const w = await plan({ zoomable: true, zoom: 2, selection: [2] })
    const p0 = panOf(w)
    drag(view(w), [200, 150], [140, 110])
    await nextTick()
    expect(panOf(w)).toEqual({ x: p0.x - 60, y: p0.y - 40 })
    expect(w.find('.m3-floor-marquee').exists()).toBe(false)
    expect(w.props('selection')).toEqual([2])
    // A click without moving clears the selection
    view(w).dispatchEvent(ev('pointerdown', 100, 100))
    window.dispatchEvent(ev('pointerup', 100, 100))
    await nextTick()
    expect(w.props('selection')).toEqual([])
  })
  it('floorDrag pan: Shift + drag adds to the selection with a rectangle; the cursor says which', async () => {
    const w = await plan({ floorDrag: 'pan', zoomable: true, zoom: 1, selection: [2] })
    // Nothing to pan at zoom 1: no grab cursor, and a plain drag does nothing; with fitDragSelect it selects
    expect(w.classes()).not.toContain('cursor-grab')
    drag(view(w), [10, 10], [80, 80])
    await nextTick()
    expect(w.props('selection')).toEqual([2])
    expect(w.emitted('update:selection')).toBeUndefined()
    await w.setProps({ fitDragSelect: true })
    drag(view(w), [10, 10], [80, 80])
    await nextTick()
    expect(w.props('selection')).toEqual([1])
    await w.setProps({ selection: [2] })
    // T1 sits at (100, 100) plan units: 50px
    view(w).dispatchEvent(ev('pointerdown', 10, 10, { shiftKey: true }))
    window.dispatchEvent(ev('pointermove', 80, 80))
    await nextTick()
    expect(w.find('.m3-floor-marquee').exists()).toBe(true)
    expect(w.classes()).toContain('cursor-crosshair')
    window.dispatchEvent(ev('pointerup', 80, 80))
    await nextTick()
    expect(w.props('selection')).toEqual([2, 1])
    expect(w.find('.m3-floor-marquee').exists()).toBe(false)
    await w.setProps({ zoom: 2 })
    expect(w.classes()).toContain('cursor-grab')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }))
    await nextTick()
    expect(w.classes()).toContain('cursor-crosshair')
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }))
    await nextTick()
    expect(w.classes()).toContain('cursor-grab')
  })
  it('floorDrag pan: a finger held still then dragged selects with a rectangle; moving first pans', async () => {
    vi.useFakeTimers()
    try {
      const w = await plan({ floorDrag: 'pan', zoomable: true, zoom: 2, pan: undefined })
      const touch = { pointerType: 'touch' }
      view(w).dispatchEvent(ev('pointerdown', 10, 10, touch))
      vi.advanceTimersByTime(460)
      await nextTick()
      // The long press shows a dot at once
      expect(w.find('.m3-floor-marquee').exists()).toBe(true)
      window.dispatchEvent(ev('pointermove', 400, 280, touch))
      window.dispatchEvent(ev('pointerup', 400, 280, touch))
      await nextTick()
      expect(w.props('selection')!.length).toBeGreaterThan(0)
      expect(w.find('.m3-floor-marquee').exists()).toBe(false)
      // Moving before the long press pans, and no rectangle comes later
      const p0 = panOf(w)
      view(w).dispatchEvent(ev('pointerdown', 200, 150, touch))
      window.dispatchEvent(ev('pointermove', 170, 150, touch))
      vi.advanceTimersByTime(600)
      window.dispatchEvent(ev('pointerup', 170, 150, touch))
      await nextTick()
      expect(panOf(w).x).toBe(p0.x - 30)
      expect(w.find('.m3-floor-marquee').exists()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
  it("floorDrag select (before 2.2.0's default): a mouse drag on the floor selects", async () => {
    const w = await plan({ zoomable: true, zoom: 2, floorDrag: 'select' })
    view(w).dispatchEvent(ev('pointerdown', 5, 5))
    window.dispatchEvent(ev('pointermove', 60, 60))
    await nextTick()
    expect(w.find('.m3-floor-marquee').exists()).toBe(true)
    window.dispatchEvent(ev('pointerup', 60, 60))
  })
  it('the zoom buttons spring: the plan layer scales until it settles, then the zoom is set once', async () => {
    const frames = manualFrames()
    const w = await plan({ zoomable: true, zoom: 1, editable: false })
    await w.find('[aria-label="Zoom in"]').trigger('click')
    frames.step()
    frames.step()
    frames.step()
    await nextTick()
    // Halfway: the zoom not set yet, the layer scaled over the plan as laid out, its edge kept 1px on screen
    expect(w.props('zoom')).toBe(1)
    expect(view(w).style.transform).toMatch(/scale\(1\.\d+\)/)
    expect(view(w).style.getPropertyValue('--m3-floor-k')).not.toBe('')
    // A second click goes on from where the first was headed: 1.5 × 1.5
    await w.find('[aria-label="Zoom in"]').trigger('click')
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBeCloseTo(2.25, 5)
    expect(view(w).style.transform).not.toContain('scale')
    expect(w.emitted('update:zoom')).toHaveLength(1)
  })
  it('a gesture stops the animation where it was', async () => {
    const frames = manualFrames()
    const w = await plan({ zoomable: true, zoom: 1, editable: false })
    await w.find('[aria-label="Zoom in"]').trigger('click')
    frames.step()
    frames.step()
    frames.step()
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 10 })
    w.element.dispatchEvent(wheel)
    await nextTick()
    const z = w.props('zoom')
    expect(z).toBeGreaterThan(1)
    expect(z).toBeLessThan(1.5)
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBe(z)
  })
  it('with reduced motion the buttons zoom at once', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    try {
      manualFrames()
      const w = await plan({ zoomable: true, zoom: 1, editable: false })
      await w.find('[aria-label="Zoom in"]').trigger('click')
      expect(w.props('zoom')).toBe(1.5)
    } finally {
      delete document.documentElement.dataset.m3Motion
    }
  })
  it("showGrid 'always' draws the grid in service too; true only while editing", async () => {
    const grid = (w: any) => view(w).style.backgroundImage
    expect(grid(await plan({ editable: false, grid: 50 }))).toBe('')
    expect(grid(await plan({ editable: false, grid: 50, showGrid: 'always' }))).toContain('radial-gradient')
    expect(grid(await plan({ editable: true, grid: 50 }))).toContain('radial-gradient')
    expect(grid(await plan({ editable: true, grid: 50, showGrid: false }))).toBe('')
  })
  it('a zone that is not picked is floor: a drag pans and leaves it put, a click picks it, then it drags', async () => {
    const room = { id: 'z', x: 0, y: 0, width: 1000, height: 600 }
    const w = await plan({ zoomable: true, zoom: 2, tables: [], areas: [room], 'onUpdate:areas': (v: unknown) => w.setProps({ areas: v }) })
    const zone = w.find('[data-floor-zone="z"]')
    expect(zone.classes()).not.toContain('touch-none')
    const p0 = panOf(w)
    drag(zone.element, [200, 150], [150, 150])
    await nextTick()
    expect(panOf(w).x).toBe(p0.x - 50)
    expect(w.props('areas')[0]).toEqual(room)
    await new Promise((r) => setTimeout(r))
    await zone.trigger('click')
    expect(w.props('picked')).toEqual({ kind: 'area', id: 'z' })
    expect(w.find('[data-floor-zone="z"]').classes()).toContain('touch-none')
    expect(w.find('[data-floor-zone="z"] .m3-floor-sel').exists()).toBe(true)
  })
  it('keys: + / − / 0 zoom, V / W / Z / P pick a tool; Space + drag pans over a table', async () => {
    const frames = manualFrames()
    const w = await plan({ zoomable: true, zoom: 1, tool: 'select', 'onUpdate:tool': (v: unknown) => w.setProps({ tool: v }) })
    const key = (k: string, o: Record<string, unknown> = {}) => w.element.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }))
    key('+')
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBe(1.5)
    key('0')
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBe(1)
    key('w')
    await nextTick()
    expect(w.props('tool')).toBe('wall')
    key('v')
    await nextTick()
    expect(w.props('tool')).toBe('select')
    await w.setProps({ zoom: 2 })
    w.element.dispatchEvent(new PointerEvent('pointerenter'))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
    await nextTick()
    expect(w.classes()).toContain('cursor-grab')
    const p0 = panOf(w)
    drag(table(w, 'T1').element, [50, 50], [20, 50])
    await nextTick()
    expect(panOf(w).x).toBe(p0.x - 30)
    expect(w.props('tables')[0]).toMatchObject({ x: 100, y: 100 })
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }))
  })
  it('Alt while dragging leaves the grid', async () => {
    const w = await plan({ grid: 20 })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }))
    drag(table(w, 'T1').element, [50, 50], [57.5, 50])
    await nextTick()
    expect(w.props('tables')[0].x).toBeCloseTo(115, 5)
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }))
    drag(table(w, 'T1').element, [50, 50], [57.5, 50])
    await nextTick()
    expect(w.props('tables')[0].x % 20).toBe(0)
  })
  it('a double-click on the floor zooms in about the pointer (Shift: out)', async () => {
    const frames = manualFrames()
    const w = await plan({ zoomable: true, zoom: 1, editable: false })
    view(w).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 100, clientY: 100 }))
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBe(2)
    view(w).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 100, clientY: 100, shiftKey: true }))
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBe(1)
  })
  it("tables' corners scale with the plan; the selection ring is the plan's own", async () => {
    const w = await plan({ zoomable: true, zoom: 1, selection: [1] })
    const el = table(w, 'T1').element as HTMLElement
    expect(el.classList.contains('m3-floor-table-corners')).toBe(true)
    const short1 = parseFloat(el.style.getPropertyValue('--m3-floor-short'))
    await w.setProps({ zoom: 2 })
    expect(parseFloat((table(w, 'T1').element as HTMLElement).style.getPropertyValue('--m3-floor-short'))).toBeCloseTo(short1 * 2, 5)
    expect(table(w, 'T1').find('.m3-floor-sel').exists()).toBe(true)
    expect(table(w, 'T2').find('.m3-floor-sel').exists()).toBe(false)
  })
  it('#zoom-controls replaces the zoom toolbar, and the context zooms too', async () => {
    const frames = manualFrames()
    const w = await plan({ zoomable: true, zoom: 1 }, )
    expect(w.find('.m3-floor-zoom [aria-label="Zoom in"]').exists()).toBe(true)
    const custom: any = mount(MFloorPlan, {
      props: { zoomable: true, tables: base() },
      slots: { 'zoom-controls': `<template #zoom-controls="z"><button class="mine" :disabled="!z.canZoomIn" @click="z.zoomIn">{{ z.zoom }}</button></template>` },
      attachTo: document.body,
    })
    expect(custom.find('.mine').text()).toBe('1')
    expect(custom.find('.m3-floor-zoom [aria-label="Zoom in"]').exists()).toBe(false)
    w.vm.context.zoomIn()
    frames.flush()
    await nextTick()
    expect(w.props('zoom')).toBe(1.5)
    expect(w.vm.context.canZoomOut.value).toBe(true)
  })
  it('the plan is never scrolled: a scroll the browser makes to show something focused is put back', async () => {
    const w = await plan({ zoomable: true, zoom: 2 })
    const el = w.element as HTMLElement
    el.scrollTop = 219
    el.scrollLeft = 64
    el.dispatchEvent(new Event('scroll'))
    expect(el.scrollTop).toBe(0)
    expect(el.scrollLeft).toBe(0)
  })
})

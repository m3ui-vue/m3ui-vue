import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MFloorPlan, { type FloorTable } from '../components/MFloorPlan.vue'
import { floorDecorName, useFloorPlan, useFloorPlanContext, type FloorPlanContext } from '../composables/useFloorPlan'
import { defaultLocale } from '../composables/useLocale'
import { esLocale } from '../locales'

const base = (): FloorTable[] => [
  { id: 1, label: '1', x: 100, y: 100, seats: 4 },
  { id: 2, label: '7', x: 300, y: 100, shape: 'round', seats: 6 },
]

function setup(props: Record<string, unknown> = {}) {
  let ctx!: FloorPlanContext
  const Probe = defineComponent({ setup() { ctx = useFloorPlan(); return () => null } })
  const w: any = mount(MFloorPlan, {
    props: {
      tables: base(),
      editable: true,
      width: 800,
      height: 600,
      ...Object.fromEntries(['tables', 'selection', 'decor', 'merges'].map((k) => [`onUpdate:${k}`, (v: unknown) => w.setProps({ [k]: v })])),
      ...props,
    },
    slots: { overlay: () => h(Probe) },
    attachTo: document.body,
  })
  return { w, ctx: () => ctx }
}

describe('useFloorPlan', () => {
  it('throws outside an MFloorPlan', () => {
    const Lone = defineComponent({ setup() { useFloorPlan(); return () => null } })
    expect(() => mount(Lone)).toThrow(/inside <MFloorPlan>/)
  })

  it('gives the plan state to a component in its slots', async () => {
    const { w, ctx } = setup()
    await nextTick()
    const c = ctx()
    expect(c.tables.value.map((t) => t.id)).toEqual([1, 2])
    expect(c.editable.value).toBe(true)
    expect(c.size.value).toEqual({ width: 800, height: 600 })
    expect(c.canUndo.value).toBe(false)
    expect(Object.keys(c.kinds.value)).toEqual(expect.arrayContaining(['door', 'window', 'plant']))
    w.unmount()
  })

  it('addTable numbers after the highest label, centers and selects it; undo takes it back', async () => {
    const { w, ctx } = setup()
    const c = ctx()
    const t = c.addTable()
    await nextTick()
    expect(t.label).toBe('8')
    expect(w.emitted('update:tables')!.at(-1)![0]).toHaveLength(3)
    expect(c.selection.value).toEqual([t.id])
    expect(c.canUndo.value).toBe(true)
    c.undo()
    await nextTick()
    expect(w.emitted('update:tables')!.at(-1)![0]).toHaveLength(2)
    expect(c.canRedo.value).toBe(true)
    c.redo()
    await nextTick()
    expect(w.emitted('update:tables')!.at(-1)![0]).toHaveLength(3)
    w.unmount()
  })

  it('update edits one table, removeTables deletes, duplicate copies the selection', async () => {
    const { w, ctx } = setup()
    const c = ctx()
    c.update('table', 1, { label: 'Window' })
    await nextTick()
    expect((w.emitted('update:tables')!.at(-1)![0] as FloorTable[]).find((t) => t.id === 1)!.label).toBe('Window')
    c.selection.value = [2]
    c.duplicate()
    await nextTick()
    const after = w.emitted('update:tables')!.at(-1)![0] as FloorTable[]
    expect(after).toHaveLength(3)
    expect(after.filter((t) => t.shape === 'round' && t.seats === 6)).toHaveLength(2)
    c.removeTables([1])
    await nextTick()
    expect((w.emitted('update:tables')!.at(-1)![0] as FloorTable[]).map((t) => t.id)).not.toContain(1)
    w.unmount()
  })

  it('tableSize: its own size, or the default for its shape and seats', async () => {
    const { w, ctx } = setup()
    const c = ctx()
    expect(c.tableSize({ id: 'a', x: 0, y: 0, seats: 2 })).toEqual({ w: 72, h: 72 })
    expect(c.tableSize({ id: 'r', x: 0, y: 0, shape: 'round', seats: 10 })).toEqual({ w: 120, h: 120 })
    expect(c.tableSize({ id: 'b', x: 0, y: 0, shape: 'rect', seats: 8 })).toEqual({ w: 180, h: 72 })
    expect(c.tableSize({ id: 'c', x: 0, y: 0, width: 123, height: 45 })).toEqual({ w: 123, h: 45 })
    w.unmount()
  })

  it('addDecor picks the new item, removeSelected deletes what is picked', async () => {
    const { w, ctx } = setup({ decor: [] })
    const c = ctx()
    const d = c.addDecor('plant')
    await nextTick()
    expect(c.picked.value).toEqual({ kind: 'decor', id: d.id })
    expect(w.emitted('update:decor')!.at(-1)![0]).toHaveLength(1)
    c.removeSelected()
    await nextTick()
    expect(w.emitted('update:decor')!.at(-1)![0]).toHaveLength(0)
    w.unmount()
  })
})

describe('floorDecorName', () => {
  it('a built-in kind in the app language, unless renamed; custom kinds by label or key', () => {
    expect(floorDecorName('door', {}, defaultLocale)).toBe('Door')
    expect(floorDecorName('door', { door: { label: 'Door' } as never }, { ...defaultLocale, ...esLocale })).toBe('Puerta')
    expect(floorDecorName('door', { door: { label: 'Main entrance' } as never }, defaultLocale)).toBe('Main entrance')
    expect(floorDecorName('bar', { bar: { label: 'Bar counter' } as never }, defaultLocale)).toBe('Bar counter')
    expect(floorDecorName('unknown', {}, defaultLocale)).toBe('unknown')
  })
})

describe('useFloorPlanContext', () => {
  it("finds the plan from its ref outside it, or the enclosing one inside its slots; null until there's one", async () => {
    let outside: ReturnType<typeof useFloorPlanContext> | undefined
    let inside: ReturnType<typeof useFloorPlanContext> | undefined
    const Mine = defineComponent({ props: { plan: Object }, setup(p) { const c = useFloorPlanContext(() => p.plan as never); if (p.plan === undefined) inside = c; return () => null } })
    const App = defineComponent({
      setup() {
        const plan = ref()
        outside = useFloorPlanContext(plan)
        return () => h(MFloorPlan, { ref: plan, tables: base() }, { overlay: () => h(Mine) })
      },
    })
    const w = mount(App)
    await nextTick()
    expect(inside!.value!.tables.value).toHaveLength(2)
    expect(outside!.value).toBe(inside!.value)
    expect(mount(defineComponent({ setup() { const c = useFloorPlanContext(); return () => h('i', String(c.value)) } })).text()).toBe('null')
    w.unmount()
  })
})

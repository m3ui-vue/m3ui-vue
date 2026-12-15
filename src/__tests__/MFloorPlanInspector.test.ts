import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import MFloorPlan, { type FloorArea, type FloorDecor, type FloorMeasure, type FloorTable, type FloorWall } from '../components/MFloorPlan.vue'
import MFloorPlanInspector from '../components/MFloorPlanInspector.vue'
import MButtonGroup from '../components/MButtonGroup.vue'
import MNumberField from '../components/MNumberField.vue'
import MSlider from '../components/MSlider.vue'
import MTextField from '../components/MTextField.vue'
import type { FloorPlanContext } from '../composables/useFloorPlan'

afterEach(() => {
  document.body.innerHTML = ''
})

/** A context of the plan's, enough for the inspector, with `update` recorded */
function fakeContext(o: {
  tables?: FloorTable[]
  areas?: FloorArea[]
  walls?: FloorWall[]
  decor?: FloorDecor[]
  selection?: (string | number)[]
  picked?: FloorPlanContext['picked']['value']
  measure?: FloorMeasure
} = {}) {
  const update = vi.fn()
  const ctx = {
    tables: ref(o.tables ?? []),
    areas: ref(o.areas ?? []),
    walls: ref(o.walls ?? []),
    decor: ref(o.decor ?? []),
    merges: ref([]),
    selection: ref(o.selection ?? []),
    picked: ref(o.picked ?? null),
    kinds: computed(() => ({ plant: { label: 'Plant', icon: 'potted_plant', width: 30, height: 30 } })),
    measure: computed(() => o.measure),
    tableSize: () => ({ w: 80, h: 60 }),
    update,
    duplicate: vi.fn(),
    removeSelected: vi.fn(),
    merge: vi.fn(),
    split: vi.fn(),
  } as unknown as FloorPlanContext
  return { ctx, update }
}

const row = (w: ReturnType<typeof mount>, path: string) => w.find(`[data-property-path="${path}"]`)
const action = (w: ReturnType<typeof mount>, name: string) => w.find(`[data-floor-action="${name}"]`)

describe('MFloorPlanInspector', () => {
  const t: FloorTable = { id: 1, label: 'T1', x: 0, y: 0, seats: 4, shape: 'square', rotation: 30 }

  it('a table: a header with its name and actions, then label, seats, shape, size and angle', () => {
    const { ctx } = fakeContext({ tables: [t], selection: [1] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(w.find('h2').text()).toBe('Table T1')
    expect(['lock', 'duplicate', 'delete', 'close'].every((a) => action(w, a).exists())).toBe(true)
    expect(row(w, 'label').findComponent(MTextField).props()).toMatchObject({ modelValue: 'T1', label: 'Label' })
    expect(row(w, 'seats').findComponent(MNumberField).props('modelValue')).toBe(4)
    expect(row(w, 'shape').findComponent(MButtonGroup).props('modelValue')).toBe('square')
    expect(row(w, 'width').findComponent(MNumberField).props('modelValue')).toBe(80)
    expect(row(w, 'height').findComponent(MNumberField).props('modelValue')).toBe(60)
    // 30° is no right angle: none of them marked, the value beside the label
    expect(row(w, 'rotation').findComponent(MButtonGroup).props('modelValue')).toBe(null)
    expect(row(w, 'rotation').text()).toContain('30°')
  })

  it('editing seats or shape clears the size, one update each', async () => {
    const { ctx, update } = fakeContext({ tables: [t], selection: [1] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    row(w, 'seats').findComponent(MNumberField).vm.$emit('update:modelValue', 6)
    await nextTick()
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenLastCalledWith('table', 1, { seats: 6, width: undefined, height: undefined })
    row(w, 'shape').findComponent(MButtonGroup).vm.$emit('update:modelValue', 'round')
    await nextTick()
    expect(update).toHaveBeenCalledTimes(2)
    expect(update).toHaveBeenLastCalledWith('table', 1, { shape: 'round', width: undefined, height: undefined })
    // A cleared seat count is 0
    row(w, 'seats').findComponent(MNumberField).vm.$emit('update:modelValue', null)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('table', 1, { seats: 0, width: undefined, height: undefined })
  })

  it('editing width sets both sides (the other from tableSize); clearing it clears both', async () => {
    const { ctx, update } = fakeContext({ tables: [t], selection: [1] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    row(w, 'width').findComponent(MNumberField).vm.$emit('update:modelValue', 100)
    await nextTick()
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenLastCalledWith('table', 1, { width: 100, height: 60 })
    row(w, 'height').findComponent(MNumberField).vm.$emit('update:modelValue', 90)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('table', 1, { height: 90, width: 80 })
    row(w, 'height').findComponent(MNumberField).vm.$emit('update:modelValue', null)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('table', 1, { height: undefined, width: undefined })
  })

  it('with a measure, sizes show and are typed in its unit (its step), and are kept in plan units', async () => {
    const { ctx, update } = fakeContext({ tables: [t], selection: [1], measure: { unit: 'm', per: 100 } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    const width = row(w, 'width').findComponent(MNumberField)
    expect(width.props()).toMatchObject({ modelValue: 0.8, min: 0.2, step: 0.01, suffix: 'm', label: 'Width' })
    width.vm.$emit('update:modelValue', 1.5)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('table', 1, { width: 150, height: 60 })
    // Cells: half a cell a step
    const cells = fakeContext({ tables: [t], selection: [1], measure: { unit: 'cells', per: 40, decimals: 1, step: 0.5 } })
    const wc = mount(MFloorPlanInspector, { props: { plan: cells.ctx } })
    expect(row(wc, 'width').findComponent(MNumberField).props()).toMatchObject({ modelValue: 2, step: 0.5, suffix: 'cells' })
  })

  it('the angle: right angles in one tap, 15° turns beside them', async () => {
    const { ctx, update } = fakeContext({ decor: [{ id: 'p', kind: 'plant', x: 0, y: 0, rotation: 90 }], picked: { kind: 'decor', id: 'p' } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(row(w, 'rotation').findComponent(MButtonGroup).props('modelValue')).toBe(90)
    row(w, 'rotation').findComponent(MButtonGroup).vm.$emit('update:modelValue', 180)
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { rotation: 180 })
    await action(w, 'turn-left').trigger('click')
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { rotation: 75 })
    await action(w, 'turn-right').trigger('click')
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { rotation: 105 })
  })

  it('a zone: 48px swatches, size hidden for a zone of any shape (with the hint)', async () => {
    const a: FloorArea = { id: 'z', x: 0, y: 0, width: 200, height: 100, label: 'Bar', color: 'tertiary' }
    const { ctx, update } = fakeContext({ areas: [a], picked: { kind: 'area', id: 'z' }, measure: { unit: 'm', per: 100 } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx, zoneColors: ['secondary', 'tertiary', '#ff0000'] } })
    expect(w.find('h2').text()).toBe('Bar')
    const swatches = row(w, 'color').findAll('button')
    expect(swatches).toHaveLength(3)
    expect(swatches[0]!.classes()).toContain('size-12')
    expect(swatches.map((b) => b.attributes('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(swatches[0]!.find('span').attributes('style')).toContain('var(--color-secondary)')
    expect(row(w, 'color').find('[role="group"]').attributes('aria-labelledby')).toBe(row(w, 'color').find('span').attributes('id'))
    await swatches[2]!.trigger('click')
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenLastCalledWith('area', 'z', { color: '#ff0000' })
    row(w, 'width').findComponent(MNumberField).vm.$emit('update:modelValue', 3)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('area', 'z', { width: 300 })
    // Cleared: keeps the width it had
    row(w, 'height').findComponent(MNumberField).vm.$emit('update:modelValue', null)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('area', 'z', { height: 100 })
    expect(w.text()).not.toContain('Drag its corners')

    const poly: FloorArea = { ...a, points: [[0, 0], [100, 0], [50, 80]] }
    const p = fakeContext({ areas: [poly], picked: { kind: 'area', id: 'z' } })
    const wp = mount(MFloorPlanInspector, { props: { plan: p.ctx } })
    expect(row(wp, 'width').exists()).toBe(false)
    expect(row(wp, 'height').exists()).toBe(false)
    expect(wp.text()).toContain('Drag its corners')
  })

  it('a wall: a thickness slider from 2 to 30, no duplicate', async () => {
    const { ctx, update } = fakeContext({ walls: [{ id: 'w', points: [[0, 0], [100, 0]] }], picked: { kind: 'wall', id: 'w' } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    const s = row(w, 'thickness').findComponent(MSlider)
    expect(s.props()).toMatchObject({ modelValue: 8, min: 2, max: 30, step: 1 })
    expect(action(w, 'duplicate').exists()).toBe(false)
    s.vm.$emit('update:modelValue', 12)
    await nextTick()
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenLastCalledWith('wall', 'w', { thickness: 12 })
  })

  it('decor: an emptied label is undefined, size falls back to its kind, a door flips', async () => {
    const { ctx, update } = fakeContext({ decor: [{ id: 'p', kind: 'plant', x: 0, y: 0, label: 'Fern' }], picked: { kind: 'decor', id: 'p' } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(row(w, 'width').findComponent(MNumberField).props('modelValue')).toBe(30)
    expect(action(w, 'flip').exists()).toBe(false)
    await row(w, 'label').find('input').setValue('')
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { label: undefined })
    row(w, 'width').findComponent(MNumberField).vm.$emit('update:modelValue', 50)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { width: 50 })
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('lock says what it does; locked, a line says so', async () => {
    const { ctx, update } = fakeContext({ areas: [{ id: 'z', x: 0, y: 0, width: 10, height: 10 }], picked: { kind: 'area', id: 'z' } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(action(w, 'lock').attributes('aria-label')).toBe('Lock')
    await action(w, 'lock').trigger('click')
    expect(update).toHaveBeenLastCalledWith('area', 'z', { locked: true })
    ctx.areas.value = [{ id: 'z', x: 0, y: 0, width: 10, height: 10, locked: true }]
    await nextTick()
    expect(action(w, 'lock').attributes('aria-label')).toBe('Unlock')
    expect(w.text()).toContain("Locked: it doesn't move")
  })

  it('delete takes the whole item even with a corner picked; close lets go of the pick or the selection', async () => {
    const { ctx } = fakeContext({ walls: [{ id: 'w', points: [[0, 0], [50, 0], [100, 0]] }], picked: { kind: 'wall', id: 'w', vertex: 1 } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    // Delete corner is its own button
    expect(w.text()).toContain('Delete the corner')
    await action(w, 'delete').trigger('click')
    expect(ctx.picked.value).toEqual({ kind: 'wall', id: 'w' })
    expect(ctx.removeSelected).toHaveBeenCalledTimes(1)
    await action(w, 'close').trigger('click')
    expect(ctx.picked.value).toBe(null)
    const s = fakeContext({ tables: [t], selection: [1] })
    const ws = mount(MFloorPlanInspector, { props: { plan: s.ctx } })
    await action(ws, 'close').trigger('click')
    expect(s.ctx.selection.value).toEqual([])
  })

  it('several tables: merge, duplicate, delete', async () => {
    const { ctx } = fakeContext({ tables: [t, { ...t, id: 2, label: 'T2' }], selection: [1, 2] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(w.find('h2').text()).toBe('2 tables picked')
    expect(action(w, 'lock').exists()).toBe(false)
    await w.findAll('button').find((b) => b.text().includes('Merge'))!.trigger('click')
    expect(ctx.merge).toHaveBeenCalledWith([1, 2])
  })

  it('placement: overlay shows only with something picked, as a card; on a phone it collapses', async () => {
    const { ctx } = fakeContext({ tables: [t] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx, placement: 'overlay', mobile: true } })
    expect(w.find('section').exists()).toBe(false)
    ctx.selection.value = [1]
    await nextTick()
    expect(w.find('section').classes()).toEqual(expect.arrayContaining(['rounded-3xl', 'w-full']))
    expect(action(w, 'close').exists()).toBe(false)
    await action(w, 'collapse').trigger('click')
    expect(row(w, 'label').exists()).toBe(false)
    expect(w.find('h2').exists()).toBe(true)
    // A new pick opens it again
    ctx.selection.value = []
    await nextTick()
    ctx.selection.value = [1]
    await nextTick()
    expect(row(w, 'label').exists()).toBe(true)
    // side: always there, saying what to do
    const side = mount(MFloorPlanInspector, { props: { plan: fakeContext({ tables: [t] }).ctx, placement: 'side' } })
    expect(side.find('section').classes()).toContain('bg-surface-container-high')
    expect(side.text()).toContain('Pick a table')
    // A plan without tables doesn't ask for one
    const bare = mount(MFloorPlanInspector, { props: { plan: fakeContext().ctx, placement: 'side' } })
    expect(bare.text()).toContain('Pick a zone, a wall or decor')
    // inline: no card
    expect(mount(MFloorPlanInspector, { props: { plan: fakeContext().ctx } }).find('section').classes()).not.toContain('rounded-3xl')
  })

  it('the kind slots still sit below the fields, with update', async () => {
    const { ctx, update } = fakeContext({ tables: [t], selection: [1] })
    const w = mount(MFloorPlanInspector, {
      props: { plan: ctx },
      slots: { table: '<template #table="{ table, update }"><button class="mine" @click="update({ seats: 9 })">{{ table.label }}</button></template>' },
    })
    await w.find('.mine').trigger('click')
    expect(update).toHaveBeenLastCalledWith('table', 1, { seats: 9 })
  })
})

describe('MFloorPlanInspector on a real plan', () => {
  it('a size edit is one undo step', async () => {
    const App = defineComponent({
      setup() {
        const plan = ref()
        const tables = ref<FloorTable[]>([{ id: 1, label: 'T1', x: 100, y: 100, seats: 4, shape: 'square' }])
        return { plan, tables, render: () => [
          h(MFloorPlan, { ref: plan, editable: true, tables: tables.value, selection: [1], 'onUpdate:tables': (v: FloorTable[]) => (tables.value = v) }),
          h(MFloorPlanInspector, { plan: plan.value }),
        ] }
      },
      render() { return this.render() },
    })
    const w = mount(App, { attachTo: document.body })
    await nextTick()
    const vm = w.vm as unknown as { plan: { context: FloorPlanContext }; tables: FloorTable[] }
    const before = vm.tables[0]!
    const size = vm.plan.context.tableSize(before)
    row(w, 'width').findComponent(MNumberField).vm.$emit('update:modelValue', 120)
    await nextTick()
    expect(vm.tables[0]).toMatchObject({ width: 120, height: size.h })
    vm.plan.context.undo()
    await nextTick()
    expect(vm.tables[0]).toEqual(before)
    expect(vm.plan.context.canUndo.value).toBe(false)
    w.unmount()
  })
})

describe('MFloorPlanInspector tonal', () => {
  it('passes tonal to its fields', async () => {
    const { ctx } = fakeContext({ tables: [{ id: 1, label: 'T1', x: 100, y: 100 }], selection: [1] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx, tonal: true } })
    expect(w.findAllComponents(MNumberField).every((f) => f.props('tonal'))).toBe(true)
    await w.setProps({ tonal: false })
    expect(w.findComponent(MTextField).props('tonal')).toBe(false)
  })
})

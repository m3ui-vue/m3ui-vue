import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import MFloorPlan, { type FloorArea, type FloorDecor, type FloorMeasure, type FloorTable, type FloorWall } from '../components/MFloorPlan.vue'
import MFloorPlanInspector from '../components/MFloorPlanInspector.vue'
import MPropertyGrid from '../components/MPropertyGrid.vue'
import MNumberField from '../components/MNumberField.vue'
import MSegmentedButton from '../components/MSegmentedButton.vue'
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

describe('MFloorPlanInspector draws its fields with MPropertyGrid', () => {
  const t: FloorTable = { id: 1, label: 'T1', x: 0, y: 0, seats: 4, shape: 'square', rotation: 30 }

  it('a table: label, seats, shape, size and angle, in one grid with the locale labels', () => {
    const { ctx } = fakeContext({ tables: [t], selection: [1] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(w.findAllComponents(MPropertyGrid)).toHaveLength(1)
    expect(row(w, 'label').find('label').text()).toBe('Label')
    expect(row(w, 'label').findComponent(MTextField).props('modelValue')).toBe('T1')
    expect(row(w, 'seats').findComponent(MNumberField).props('modelValue')).toBe(4)
    expect(row(w, 'shape').findComponent(MSegmentedButton).props('modelValue')).toBe('square')
    expect(row(w, 'width').findComponent(MNumberField).props('modelValue')).toBe(80)
    expect(row(w, 'height').findComponent(MNumberField).props('modelValue')).toBe(60)
    const angle = row(w, 'rotation').findComponent(MSlider)
    expect(angle.props()).toMatchObject({ modelValue: 30, min: 0, max: 345, step: 15 })
    expect(row(w, 'rotation').text()).toContain('30°')
  })

  it('editing seats or shape clears the size, one update each', async () => {
    const { ctx, update } = fakeContext({ tables: [t], selection: [1] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    row(w, 'seats').findComponent(MNumberField).vm.$emit('update:modelValue', 6)
    await nextTick()
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenLastCalledWith('table', 1, { seats: 6, width: undefined, height: undefined })
    row(w, 'shape').findComponent(MSegmentedButton).vm.$emit('update:modelValue', 'round')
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

  it('with a measure, sizes show and are typed in its unit, and are kept in plan units', async () => {
    const { ctx, update } = fakeContext({ tables: [t], selection: [1], measure: { unit: 'm', per: 100 } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(row(w, 'width').find('label').text()).toBe('Width (m)')
    const width = row(w, 'width').findComponent(MNumberField)
    expect(width.props()).toMatchObject({ modelValue: 0.8, min: 0.2, step: 0.01 })
    width.vm.$emit('update:modelValue', 1.5)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('table', 1, { width: 150, height: 60 })
  })

  it('a zone: swatches in the color row, size hidden for a zone of any shape (with the hint)', async () => {
    const a: FloorArea = { id: 'z', x: 0, y: 0, width: 200, height: 100, label: 'Bar', color: 'tertiary' }
    const { ctx, update } = fakeContext({ areas: [a], picked: { kind: 'area', id: 'z' }, measure: { unit: 'm', per: 100 } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx, zoneColors: ['secondary', 'tertiary', '#ff0000'] } })
    const swatches = row(w, 'color').findAll('button')
    expect(swatches).toHaveLength(3)
    expect(swatches.map((b) => b.attributes('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(swatches[0]!.attributes('style')).toContain('var(--color-secondary)')
    expect(row(w, 'color').find('[role="group"]').attributes('aria-labelledby')).toBe(row(w, 'color').find('label').attributes('id'))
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
    expect(wp.find('p.text-body-small').exists()).toBe(true)
  })

  it('a wall: a thickness slider from 2 to 30', async () => {
    const { ctx, update } = fakeContext({ walls: [{ id: 'w', points: [[0, 0], [100, 0]] }], picked: { kind: 'wall', id: 'w' } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    const s = row(w, 'thickness').findComponent(MSlider)
    expect(s.props()).toMatchObject({ modelValue: 8, min: 2, max: 30, step: 1 })
    s.vm.$emit('update:modelValue', 12)
    await nextTick()
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenLastCalledWith('wall', 'w', { thickness: 12 })
  })

  it('decor: an emptied label is undefined, size falls back to its kind, the angle turns it', async () => {
    const { ctx, update } = fakeContext({ decor: [{ id: 'p', kind: 'plant', x: 0, y: 0, label: 'Fern' }], picked: { kind: 'decor', id: 'p' } })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx } })
    expect(row(w, 'width').findComponent(MNumberField).props('modelValue')).toBe(30)
    await row(w, 'label').find('input').setValue('')
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { label: undefined })
    row(w, 'rotation').findComponent(MSlider).vm.$emit('update:modelValue', 45)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { rotation: 45 })
    row(w, 'width').findComponent(MNumberField).vm.$emit('update:modelValue', 50)
    await nextTick()
    expect(update).toHaveBeenLastCalledWith('decor', 'p', { width: 50 })
    expect(update).toHaveBeenCalledTimes(3)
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
  it('passes tonal to its property grid', async () => {
    const { ctx } = fakeContext({ tables: [{ id: 1, label: 'T1', x: 100, y: 100 }], selection: [1] })
    const w = mount(MFloorPlanInspector, { props: { plan: ctx, tonal: true } })
    expect(w.findComponent(MPropertyGrid).props('tonal')).toBe(true)
    await w.setProps({ tonal: false })
    expect(w.findComponent(MPropertyGrid).props('tonal')).toBe(false)
  })
})

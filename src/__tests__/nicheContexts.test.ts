import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, shallowRef } from 'vue'
import { FILTER_OPERATORS, createGroup, createRule, isComplete, matchesFilter, createFilter } from '../composables/filterBuilder'
import MDrawCanvas from '../components/MDrawCanvas.vue'
import { useDrawing, type DrawContext } from '../composables/useDrawing'
import type { DrawItem } from '../composables/drawGeometry'
import { useMapFilter } from '../composables/useMapFilter'
import type { MapContext } from '../composables/useMap'

describe('filterBuilder helpers', () => {
  it('a new rule takes its type\'s first operator, or the field\'s own list', () => {
    expect(createRule({ key: 'name', label: 'Name' })).toMatchObject({ field: 'name', operator: 'contains' })
    expect(createRule({ key: 'age', label: 'Age', type: 'number' }).operator).toBe('equals')
    expect(createRule({ key: 'tag', label: 'Tag', type: 'select' }).operator).toBe('in')
    expect(createRule({ key: 'ok', label: 'Ok', type: 'boolean' }).operator).toBe('isTrue')
    expect(createRule({ key: 'x', label: 'X', operators: ['endsWith'] }).operator).toBe('endsWith')
    const a = createRule({ key: 'x', label: 'X' })
    const b = createRule({ key: 'x', label: 'X' })
    expect(a.id).not.toBe(b.id)
  })

  it('every type offers its operators, the first being the default', () => {
    expect(Object.keys(FILTER_OPERATORS).sort()).toEqual(['boolean', 'date', 'number', 'select', 'text'])
    expect(FILTER_OPERATORS.number).toContain('between')
    expect(FILTER_OPERATORS.text).not.toContain('between')
  })

  it('an empty group, nested in a filter, matches every row', () => {
    const g = createGroup('or')
    expect(g).toMatchObject({ combinator: 'or', rules: [] })
    const f = createFilter()
    f.rules.push(g)
    expect(matchesFilter({ a: 1 }, f)).toBe(true)
  })

  it('isComplete: valueless operators always; between with either end; others with a value', () => {
    expect(isComplete({ id: '1', field: 'f', operator: 'isEmpty' })).toBe(true)
    expect(isComplete({ id: '1', field: 'f', operator: 'isTrue' })).toBe(true)
    expect(isComplete({ id: '1', field: 'f', operator: 'contains' })).toBe(false)
    expect(isComplete({ id: '1', field: 'f', operator: 'contains', value: '' })).toBe(false)
    expect(isComplete({ id: '1', field: 'f', operator: 'equals', value: 0 })).toBe(true)
    expect(isComplete({ id: '1', field: 'f', operator: 'in', value: [] })).toBe(false)
    expect(isComplete({ id: '1', field: 'f', operator: 'in', value: ['a'] })).toBe(true)
    expect(isComplete({ id: '1', field: 'f', operator: 'between', value: [null, 5] })).toBe(true)
    expect(isComplete({ id: '1', field: 'f', operator: 'between', value: ['', null] })).toBe(false)
    expect(isComplete({ id: '1', field: 'f', operator: 'between', value: 5 })).toBe(false)
  })
})

describe('useDrawing', () => {
  it('throws outside an MDrawCanvas', () => {
    const Lone = defineComponent({ setup() { useDrawing(); return () => null } })
    expect(() => mount(Lone)).toThrow(/inside <MDrawCanvas>/)
  })

  it('a toolbar of your own drives the canvas: tool, color, undo, clear, delete, SVG export', async () => {
    let ctx!: DrawContext
    const Probe = defineComponent({ setup() { ctx = useDrawing(); return () => null } })
    const items: DrawItem[] = [
      { id: 'r', type: 'shape', shape: 'rect', from: [0, 0], to: [10, 10], size: 2, color: '#f00' },
      { id: 't', type: 'text', at: [20, 20], text: 'hi', size: 12, color: '#000' },
    ]
    const w: any = mount(MDrawCanvas, {
      props: { modelValue: items, 'onUpdate:modelValue': (v: DrawItem[]) => w.setProps({ modelValue: v }) },
      slots: { default: () => h(Probe) },
      attachTo: document.body,
    })
    await nextTick()
    expect(ctx.items.value.map((i) => i.id)).toEqual(['r', 't'])
    ctx.tool.value = 'rect'
    ctx.color.value = '#00f'
    expect(ctx.canUndo.value).toBe(false)
    const svg = ctx.exportSvg({ background: false })
    expect(svg).toMatch(/^<svg/)
    expect(svg).toContain('>hi<')

    ctx.selection.value = ['r']
    ctx.deleteSelection()
    await nextTick()
    expect((w.props('modelValue') as DrawItem[]).map((i) => i.id)).toEqual(['t'])
    expect(ctx.canUndo.value).toBe(true)
    ctx.undo()
    await nextTick()
    expect((w.props('modelValue') as DrawItem[]).map((i) => i.id)).toEqual(['r', 't'])
    ctx.redo()
    await nextTick()
    expect(w.props('modelValue')).toHaveLength(1)
    ctx.clear()
    await nextTick()
    expect(w.props('modelValue')).toEqual([])
    const z = ctx.zoom.value
    ctx.zoomIn()
    await nextTick()
    expect(ctx.zoom.value).toBeGreaterThan(z)
    w.unmount()
  })
})

describe('useMapFilter', () => {
  function fakeMap() {
    const filters = new Map<string, unknown>([['parks', ['==', 'kind', 'park']]])
    const layers: Record<string, { source: string; sourceLayer?: string }> = { parks: { source: 'osm', sourceLayer: 'landuse' }, roads: { source: 'osm' } }
    return {
      getLayer: (id: string) => layers[id],
      getFilter: (id: string) => filters.get(id),
      setFilter: vi.fn((id: string, f: unknown) => filters.set(id, f)),
      querySourceFeatures: vi.fn(() => [
        { properties: { name: 'b', size: 3 } }, { properties: { name: 'a', size: 10 } }, { properties: { name: 'b', size: 2 } }, { properties: {} },
      ]),
      filters,
    }
  }
  function use(map: ReturnType<typeof fakeMap>) {
    let api!: ReturnType<typeof useMapFilter>
    const ctx = { map: shallowRef(map), maplibre: shallowRef({}), styleVersion: shallowRef(0), model: shallowRef(), layerState: {}, activeTool: shallowRef(null) } as unknown as MapContext
    mount(defineComponent({ setup() { api = useMapFilter(() => ctx); return () => null } }))
    return api
  }

  it('throws without an MMap or a source', () => {
    expect(() => mount(defineComponent({ setup() { useMapFilter(); return () => null } }))).toThrow(/inside <MMap>/)
  })

  it('combines a filter with the style\'s own, and null brings the style\'s back', () => {
    const map = fakeMap()
    const { setFilter } = use(map)
    setFilter('parks', ['>', 'area', 5])
    expect(map.filters.get('parks')).toEqual(['all', ['==', 'kind', 'park'], ['>', 'area', 5]])
    // A second filter replaces the first, still on top of the style's
    setFilter('parks', ['<', 'area', 2])
    expect(map.filters.get('parks')).toEqual(['all', ['==', 'kind', 'park'], ['<', 'area', 2]])
    setFilter('parks', null)
    expect(map.filters.get('parks')).toEqual(['==', 'kind', 'park'])
    // A layer without a filter of its own
    setFilter('roads', ['==', 'oneway', true])
    expect(map.filters.get('roads')).toEqual(['==', 'oneway', true])
    setFilter('roads', null)
    expect(map.filters.get('roads')).toBeNull()
    // An unknown layer is left alone
    setFilter('nope', ['==', 'a', 1])
    expect(map.setFilter).toHaveBeenCalledTimes(5)
  })

  it('valuesOf lists the distinct values of a property, sorted, from the layer\'s source layer', () => {
    const map = fakeMap()
    const { valuesOf } = use(map)
    expect(valuesOf('parks', 'name')).toEqual(['a', 'b'])
    expect(valuesOf('parks', 'size')).toEqual([2, 3, 10])
    expect(map.querySourceFeatures).toHaveBeenCalledWith('osm', { sourceLayer: 'landuse' })
    expect(valuesOf('nope', 'name')).toEqual([])
  })
})

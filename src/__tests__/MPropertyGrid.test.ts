import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick, ref, toRaw } from 'vue'
import MPropertyGrid, { type PropertyField } from '../components/MPropertyGrid.vue'
import MSwitch from '../components/MSwitch.vue'
import MSlider from '../components/MSlider.vue'
import MSegmentedButton from '../components/MSegmentedButton.vue'
import MColorPicker from '../components/MColorPicker.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MSelect from '../components/MSelect.vue'
import MNumberField from '../components/MNumberField.vue'
import MTextField from '../components/MTextField.vue'
import { getPath, inferSchema, setPath, buildNodes } from '../composables/_propertyGrid'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

type Obj = Record<string, unknown>

function setup(initial: Obj, extra: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
  const model = ref<Obj>(initial)
  const changes: [string, unknown, unknown][] = []
  const wrapper = mount(() => h(MPropertyGrid, {
    modelValue: model.value,
    'onUpdate:modelValue': (v: Obj) => (model.value = v),
    onChange: (k: string, v: unknown, o: unknown) => changes.push([k, v, o]),
    ...extra,
  }, slots as never), { attachTo: document.body })
  return { wrapper, model, changes }
}

const row = (w: ReturnType<typeof mount>, path: string) => w.find(`[data-property-path="${path}"]`)

describe('MPropertyGrid', () => {
  it('renders each schema type with its editor (comfortable)', () => {
    const schema: PropertyField[] = [
      { key: 'name', type: 'text' },
      { key: 'size', type: 'number', unit: 'px' },
      { key: 'on', type: 'boolean' },
      { key: 'kind', type: 'select', options: ['a', 'b'] },
      { key: 'fill', type: 'color' },
      { key: 'opacity', type: 'slider', min: 0, max: 1, step: 0.1 },
      { key: 'when', type: 'date' },
      { key: 'align', type: 'segmented', options: [{ label: 'Left', value: 'l' }, { label: 'Right', value: 'r' }] },
      { key: 'pos', type: 'vector' },
      { key: 'id', type: 'readonly' },
    ]
    const { wrapper } = setup({ name: 'Box', size: 4, on: true, kind: 'a', fill: '#ff0000', opacity: 0.5, when: '2026-01-02', align: 'l', pos: { x: 1, y: 2 }, id: 'abc' }, { schema })
    expect(row(wrapper, 'name').findComponent(MTextField).exists()).toBe(true)
    expect(row(wrapper, 'size').findComponent(MNumberField).exists()).toBe(true)
    expect(row(wrapper, 'on').findComponent(MSwitch).exists()).toBe(true)
    expect(row(wrapper, 'kind').findComponent(MSelect).exists()).toBe(true)
    expect(row(wrapper, 'fill').findComponent(MColorPicker).exists()).toBe(true)
    expect(row(wrapper, 'opacity').findComponent(MSlider).exists()).toBe(true)
    expect(row(wrapper, 'when').findComponent(MDatePicker).exists()).toBe(true)
    expect(row(wrapper, 'align').findComponent(MSegmentedButton).exists()).toBe(true)
    expect(row(wrapper, 'pos').findAllComponents(MNumberField)).toHaveLength(2)
    expect(row(wrapper, 'id').find('output').text()).toBe('abc')
    // Labels name the editors
    const label = row(wrapper, 'name').find('label')
    expect(label.text()).toBe('Name')
    expect(wrapper.find(`#${label.attributes('for')}`).element.tagName).toBe('INPUT')
  })

  it('compact density draws design-tool boxes and edits numbers, vectors, selects and colors', async () => {
    const schema: PropertyField[] = [
      { key: 'w', type: 'number', min: 0 },
      { key: 'pos', type: 'vector', components: ['x', 'y'] },
      { key: 'kind', type: 'select', options: [{ label: 'One', value: 1 }, { label: 'Two', value: 2 }] },
      { key: 'fill', type: 'color' },
    ]
    const { wrapper, model } = setup({ w: 10, pos: { x: 1, y: 2 }, kind: 1, fill: '#112233' }, { schema, density: 'compact' })
    expect(wrapper.find('.m3-property-grid').classes()).toContain('[--m3-min-interactive-size:0px]')
    const w = row(wrapper, 'w').find('input')
    await w.setValue('-5')
    expect(model.value.w).toBe(0) // clamped to min
    await row(wrapper, 'pos').find('input[data-component="y"]').setValue('7')
    expect(model.value.pos).toEqual({ x: 1, y: 7 })
    await row(wrapper, 'kind').find('select').setValue('1')
    expect(model.value.kind).toBe(2)
    const hex = row(wrapper, 'fill').find('input[type="text"]')
    await hex.setValue('abcdef')
    await hex.trigger('change')
    expect(model.value.fill).toBe('#abcdef')
  })

  it('infers a schema from a plain object', () => {
    const fields = inferSchema({ title: 'Hi', size: 3, on: false, color: '#aabbcc', born: '2020-05-01', pos: { x: 1, y: 2 }, box: { w: 3, h: 4 }, style: { radius: 2 }, tags: ['a'], stops: [{ at: 0 }] })
    const types = Object.fromEntries(fields.map((f) => [f.key, f.type]))
    expect(types).toEqual({ title: 'text', size: 'number', on: 'boolean', color: 'color', born: 'date', pos: 'vector', box: 'vector', style: 'object', tags: 'array', stops: 'array' })
    expect(fields.find((f) => f.key === 'pos')!.components).toEqual(['x', 'y'])
    expect(fields.find((f) => f.key === 'style')!.fields![0]).toMatchObject({ key: 'radius', label: 'Radius', type: 'number' })

    const { wrapper } = setup({ fontSize: 12, style: { radius: 2 }, tags: ['a', 'b'] })
    expect(row(wrapper, 'fontSize').find('label').text()).toBe('Font size')
    expect(row(wrapper, 'style').find('button[aria-expanded]').text()).toContain('Style')
    expect(row(wrapper, 'style.radius').exists()).toBe(true)
    expect(row(wrapper, 'tags.1').exists()).toBe(true)
  })

  it('updates nested paths immutably and emits change', async () => {
    const original = { name: 'a', style: { fill: '#000000', stroke: { width: 1 } }, other: { keep: true } }
    const frozen = JSON.parse(JSON.stringify(original))
    const { wrapper, model, changes } = setup(original, { density: 'compact' })
    await row(wrapper, 'style.stroke.width').find('input').setValue('3')
    expect(original).toEqual(frozen)
    expect(model.value).not.toBe(original)
    expect(getPath(model.value, 'style.stroke.width')).toBe(3)
    expect(toRaw(model.value).other).toBe(original.other) // untouched branches are shared
    expect(changes).toEqual([['style.stroke.width', 3, 1]])

    const arr = { list: [{ a: 1 }, { a: 2 }] }
    const next = setPath(arr, 'list.1.a', 5)
    expect(arr.list[1]!.a).toBe(2)
    expect(next.list[1]!.a).toBe(5)
    expect(next.list[0]).toBe(arr.list[0])
  })

  it('hidden and disabled can be functions of the model', async () => {
    const schema: PropertyField[] = [
      { key: 'shadow', type: 'boolean' },
      { key: 'blur', type: 'number', hidden: (m) => !m.shadow },
      { key: 'locked', type: 'boolean' },
      { key: 'x', type: 'number', disabled: (m) => !!m.locked },
    ]
    const { wrapper } = setup({ shadow: false, blur: 4, locked: true, x: 0 }, { schema, density: 'compact' })
    expect(row(wrapper, 'blur').exists()).toBe(false)
    expect(row(wrapper, 'x').find('input').attributes('disabled')).toBeDefined()
    await row(wrapper, 'shadow').find('input').setValue(true)
    expect(row(wrapper, 'blur').exists()).toBe(true)
    await row(wrapper, 'locked').find('input').setValue(false)
    expect(row(wrapper, 'x').find('input').attributes('disabled')).toBeUndefined()
  })

  it('groups are collapsible sections with headings and regions', async () => {
    const schema: PropertyField[] = [
      { key: 'a', type: 'text', group: 'Layout' },
      { key: 'b', type: 'text', group: 'Style' },
      { key: 'c', type: 'text', group: 'Layout' },
    ]
    const { wrapper } = setup({ a: '', b: '', c: '' }, { schema, collapsed: ['Style'] })
    const groups = wrapper.findAll('[data-property-group]')
    expect(groups.map((g) => g.attributes('data-property-group'))).toEqual(['Layout', 'Style'])
    expect(groups[0]!.findAll('[data-property-path]').map((r) => r.attributes('data-property-path'))).toEqual(['a', 'c'])
    const btn = groups[0]!.find('h3 button')
    expect(btn.attributes('aria-expanded')).toBe('true')
    const region = wrapper.find(`#${btn.attributes('aria-controls')}`)
    expect(region.attributes('role')).toBe('region')
    expect(region.attributes('aria-labelledby')).toBe(btn.attributes('id'))
    expect(groups[1]!.find('button').attributes('aria-expanded')).toBe('false')
    expect(groups[1]!.find('.m3-collapse__body').attributes('inert')).toBeDefined()
    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('false')
    expect(region.classes()).not.toContain('m3-collapse--open')
  })

  it('search filters properties by label or key, keeping matching sections', async () => {
    const schema: PropertyField[] = [
      { key: 'width', type: 'number', group: 'Size' },
      { key: 'height', type: 'number', group: 'Size' },
      { key: 'color', type: 'color', group: 'Fill' },
      { key: 'font', type: 'object', fields: [{ key: 'family', type: 'text' }, { key: 'weight', type: 'number' }] },
    ]
    const { wrapper } = setup({ width: 1, height: 2, color: '#000000', font: { family: 'Roboto', weight: 400 } }, { schema, searchable: true, density: 'compact' })
    const input = wrapper.find('.m3-property-grid__search input')
    await input.setValue('eigh')
    const paths = () => wrapper.findAll('.m3-property-grid__row').map((r) => r.attributes('data-property-path'))
    expect(paths()).toEqual(['height', 'font.weight'])
    expect(wrapper.find('[data-property-group="Fill"]').exists()).toBe(false)
    await input.setValue('size') // a group's name shows all of it
    expect(paths()).toEqual(['width', 'height'])
    await input.setValue('zzz')
    expect(wrapper.text()).toContain('No results')
  })

  it('resets a property to its default when it differs', async () => {
    const { wrapper, model, changes } = setup({ radius: 8, name: 'x' }, { defaults: { radius: 4, name: 'x' }, density: 'compact' })
    expect(row(wrapper, 'name').find('[data-property-action="reset"]').exists()).toBe(false)
    const reset = row(wrapper, 'radius').find('[data-property-action="reset"]')
    expect(reset.attributes('aria-label')).toBe('Reset to default')
    await reset.trigger('click')
    expect(model.value.radius).toBe(4)
    expect(changes).toEqual([['radius', 4, 8]])
    expect(row(wrapper, 'radius').find('[data-property-action="reset"]').exists()).toBe(false)
  })

  it('readonly shows values without editors, nested sections included', () => {
    const { wrapper } = setup({ id: 7, ok: true, user: { name: 'Ana', tags: ['a'] }, fill: '#ff0000' }, { readonly: true, defaults: { id: 1 } })
    expect(wrapper.findAll('input')).toHaveLength(0)
    expect(row(wrapper, 'id').find('output').text()).toBe('7')
    expect(row(wrapper, 'user.name').find('output').text()).toBe('Ana')
    expect(row(wrapper, 'user.tags.0').find('output').text()).toBe('a')
    expect(wrapper.find('[data-property-action]').exists()).toBe(false)
  })

  it('arrays add, remove and reorder items', async () => {
    const { wrapper, model } = setup({ tags: ['a', 'b', 'c'] }, { density: 'compact' })
    await row(wrapper, 'tags.0').find('[data-property-action="down"]').trigger('click')
    expect(model.value.tags).toEqual(['b', 'a', 'c'])
    await row(wrapper, 'tags.2').find('[data-property-action="remove"]').trigger('click')
    expect(model.value.tags).toEqual(['b', 'a'])
    await row(wrapper, 'tags').find('[data-property-action="add"]').trigger('click')
    expect(model.value.tags).toEqual(['b', 'a', ''])
    expect(row(wrapper, 'tags.0').find('[data-property-action="up"]').attributes('disabled')).toBeDefined()
  })

  it('custom editors through #field-<path> and #field', async () => {
    const schema: PropertyField[] = [
      { key: 'rating', type: 'number' },
      { key: 'icon', type: 'custom' },
    ]
    const { wrapper, model } = setup({ rating: 2, icon: 'star' }, { schema }, {
      'field-rating': (s: { value: number; update: (v: unknown) => void; id: string }) =>
        h('button', { class: 'mine', id: s.id, onClick: () => s.update(s.value + 1) }, `★${s.value}`),
      field: (s: { path: string; value: string }) => h('span', { class: 'custom' }, `${s.path}=${s.value}`),
    })
    expect(row(wrapper, 'rating').findComponent(MNumberField).exists()).toBe(false)
    await row(wrapper, 'rating').find('.mine').trigger('click')
    expect(model.value.rating).toBe(3)
    expect(row(wrapper, 'icon').find('.custom').text()).toBe('icon=star')
  })

  it('validate shows a message and marks the editor invalid', async () => {
    const schema: PropertyField[] = [{ key: 'w', type: 'number', validate: (v) => ((v as number) > 10 ? 'Too wide' : true) }]
    const { wrapper } = setup({ w: 5 }, { schema, density: 'compact' })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await row(wrapper, 'w').find('input').setValue('20')
    expect(wrapper.find('[role="alert"]').text()).toBe('Too wide')
    expect(row(wrapper, 'w').find('input').attributes('aria-invalid')).toBe('true')
  })

  it('stacks labels over editors when the grid itself is narrow', async () => {
    let width = 600
    const callbacks: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { callbacks.push(cb) }
      observe() {}
      disconnect() {}
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => width)
    const { wrapper } = setup({ a: 'x' })
    await nextTick()
    const root = wrapper.find('.m3-property-grid')
    expect(root.classes()).not.toContain('m3-property-grid--stacked')
    expect(row(wrapper, 'a').classes()).toContain('grid-cols-[var(--m3-property-grid-label-width)_minmax(0,1fr)_auto]')
    width = 200
    callbacks.forEach((cb) => cb())
    await nextTick()
    expect(root.classes()).toContain('m3-property-grid--stacked')
    expect(row(wrapper, 'a').classes()).toContain('grid-cols-[minmax(0,1fr)_auto]')
  })

  it('labelWidth sets the label column', () => {
    const { wrapper } = setup({ a: 1 }, { labelWidth: 96 })
    expect((wrapper.find('.m3-property-grid').element as HTMLElement).style.getPropertyValue('--m3-property-grid-label-width')).toBe('96px')
  })

  it('buildNodes skips hidden fields and gathers groups where they first appear', () => {
    const nodes = buildNodes([
      { key: 'a', group: 'G' },
      { key: 'b' },
      { key: 'c', group: 'G' },
      { key: 'd', hidden: true },
    ], { a: 1, b: 2, c: 3, d: 4 })
    expect(nodes.map((n) => n.id)).toEqual(['group:G', 'field:b'])
  })
})

describe('MPropertyGrid slider units', () => {
  it('a comfortable slider with a unit shows its value with the unit beside the track', async () => {
    const { wrapper, model } = setup({ angle: 90, opacity: 5 }, { schema: [
      { key: 'angle', type: 'slider', min: 0, max: 345, step: 15, unit: '°' },
      { key: 'opacity', type: 'slider', min: 0, max: 10, unit: 'px' },
    ] })
    expect(row(wrapper, 'angle').find('.m3-property-grid__slider-value').text()).toBe('90°')
    expect(row(wrapper, 'opacity').find('.m3-property-grid__slider-value').text()).toBe('5 px')
    // The slider's own readout (no unit) is off, so the value shows once
    expect(row(wrapper, 'angle').findComponent(MSlider).props('showValue')).toBe(false)
    row(wrapper, 'angle').findComponent(MSlider).vm.$emit('update:modelValue', 180)
    await nextTick()
    expect(model.value.angle).toBe(180)
    expect(row(wrapper, 'angle').find('.m3-property-grid__slider-value').text()).toBe('180°')
  })

  it('without a unit the slider keeps its own readout', () => {
    const { wrapper } = setup({ v: 3 }, { schema: [{ key: 'v', type: 'slider' }] })
    expect(row(wrapper, 'v').findComponent(MSlider).props('showValue')).toBe(true)
    expect(row(wrapper, 'v').find('.m3-property-grid__slider-value').exists()).toBe(false)
  })
})

describe('MPropertyGrid expressive fields', () => {
  it('passes variant and tonal to its fields (vector ones too); compact boxes take 12dp corners', () => {
    const schema: PropertyField[] = [
      { key: 'name', type: 'text' },
      { key: 'size', type: 'number' },
      { key: 'when', type: 'date' },
      { key: 'pos', type: 'vector', components: ['x', 'y'] },
    ]
    const { wrapper } = setup({ name: 'a', size: 1, when: '2026-01-01', pos: { x: 1, y: 2 } }, { schema, variant: 'filled', tonal: true })
    const text = wrapper.findComponent(MTextField)
    expect(text.props('variant')).toBe('filled')
    expect(text.props('tonal')).toBe(true)
    for (const n of wrapper.findAllComponents(MNumberField)) expect(n.props('tonal')).toBe(true)
    expect(wrapper.findComponent(MDatePicker).props('tonal')).toBe(true)
    wrapper.unmount()
    const compact = setup({ name: 'a' }, { schema: [{ key: 'name', type: 'text' }], density: 'compact', tonal: true })
    expect(compact.wrapper.find('.m3-property-grid__box').classes()).toContain('rounded-md')
  })

  it('defaults to outlined, not tonal', () => {
    const { wrapper } = setup({ name: 'a' }, { schema: [{ key: 'name', type: 'text' }] })
    expect(wrapper.findComponent(MTextField).props('variant')).toBe('outlined')
    expect(wrapper.findComponent(MTextField).props('tonal')).toBe(false)
  })
})

describe('MPropertyGrid as an object inspector', () => {
  function setupMany(initial: Obj[], extra: Record<string, unknown> = {}) {
    const objects = ref<Obj[]>(initial)
    const changes: [string, unknown, unknown][] = []
    const wrapper = mount(() => h(MPropertyGrid, {
      objects: objects.value,
      'onUpdate:objects': (v: Obj[]) => (objects.value = v),
      onChange: (k: string, v: unknown, o: unknown) => changes.push([k, v, o]),
      ...extra,
    }), { attachTo: document.body })
    return { wrapper, objects, changes }
  }

  it('meta tunes inferred properties by path: an enum, units and limits, array items by *', async () => {
    const { wrapper, model } = setup({ kind: 'b', size: 12, stops: [{ color: '#ff0000' }, { color: '#00ff00' }] }, {
      density: 'compact',
      meta: {
        kind: { type: 'select', options: ['a', 'b', 'c'], label: 'Kind of thing' },
        size: { unit: 'px', min: 4, max: 20 },
        'stops.*.color': { label: 'Stop color' },
      },
    })
    expect(row(wrapper, 'kind').find('label').text()).toBe('Kind of thing')
    await row(wrapper, 'kind').find('select').setValue('2')
    expect(model.value.kind).toBe('c')
    expect(row(wrapper, 'size').text()).toContain('px')
    await row(wrapper, 'size').find('input').setValue('99')
    expect(model.value.size).toBe(20)
    expect(row(wrapper, 'stops.1.color').find('label').text()).toBe('Stop color')
  })

  it('edits several objects: shared values show, differing ones read as mixed', async () => {
    const a = { name: 'A', w: 10, visible: true, pos: { x: 1, y: 2 }, note: 'same' }
    const b = { name: 'B', w: 10, visible: false, pos: { x: 1, y: 5 }, note: 'same' }
    const { wrapper, objects, changes } = setupMany([a, b], { density: 'compact' })
    const name = row(wrapper, 'name').find('input')
    expect((name.element as HTMLInputElement).value).toBe('')
    expect(name.attributes('placeholder')).toBe('—')
    expect(wrapper.find(`#${name.attributes('aria-describedby')!.split(' ').pop()}`).text()).toBe('Mixed')
    expect((row(wrapper, 'w').find('input').element as HTMLInputElement).value).toBe('10')
    expect(row(wrapper, 'w').find('.sr-only').exists()).toBe(false)
    // A switch has no placeholder: the row draws the dash
    expect(row(wrapper, 'visible').find('.m3-property-grid__mixed').text()).toBe('—')
    expect(row(wrapper, 'note').find('.m3-property-grid__mixed').exists()).toBe(false)
    // A vector: the shared component shows, the other is mixed
    expect((row(wrapper, 'pos').find('input[data-component="x"]').element as HTMLInputElement).value).toBe('1')
    expect(row(wrapper, 'pos').find('input[data-component="y"]').attributes('placeholder')).toBe('—')

    await name.setValue('Both')
    expect(objects.value.map((o) => o.name)).toEqual(['Both', 'Both'])
    expect(changes.at(-1)).toEqual(['name', 'Both', undefined])
    expect(a.name).toBe('A') // never mutated
    // Changing x leaves each object's own y
    await row(wrapper, 'pos').find('input[data-component="x"]').setValue('9')
    expect(objects.value.map((o) => o.pos)).toEqual([{ x: 9, y: 2 }, { x: 9, y: 5 }])
    await row(wrapper, 'w').find('input').setValue('12')
    expect(objects.value.map((o) => o.w)).toEqual([12, 12])
    expect(changes.at(-1)).toEqual(['w', 12, 10])
  })

  it('several objects: an object unchanged by an edit keeps its identity; differing arrays are one mixed row', () => {
    const a = { on: true, tags: ['x'] }
    const b = { on: false, tags: ['x', 'y'] }
    const c = { on: true, tags: ['x'] }
    const { wrapper, objects } = setupMany([a, b, c], { density: 'compact' })
    expect(row(wrapper, 'tags').find('output').text()).toContain('—')
    expect(row(wrapper, 'tags.0').exists()).toBe(false)
    const grid = wrapper.findComponent(MPropertyGrid)
    ;(grid.vm as unknown as { set: (p: string, v: unknown) => void }).set('on', true)
    expect(toRaw(objects.value[0])).toBe(a)
    expect(toRaw(objects.value[2])).toBe(c)
    expect(objects.value[1]).toEqual({ on: true, tags: ['x', 'y'] })
  })

  it('several objects in comfortable density: text fields take the mixed placeholder, the rest a dash beside them', () => {
    const { wrapper } = setupMany([{ name: 'A', size: 1 }, { name: 'B', size: 2 }])
    expect(row(wrapper, 'name').findComponent(MTextField).props('placeholder')).toBe('—')
    expect(row(wrapper, 'name').find('.m3-property-grid__mixed').exists()).toBe(false)
    expect(row(wrapper, 'size').find('.m3-property-grid__mixed').text()).toBe('—')
  })

  it('readonly inspector of several objects shows mixed values as a dash', () => {
    const { wrapper } = setupMany([{ id: 1, kind: 'a' }, { id: 2, kind: 'a' }], { readonly: true })
    const out = row(wrapper, 'id').find('output')
    expect(out.text()).toBe('—')
    expect(wrapper.find(`#${out.attributes('aria-describedby')}`).text()).toBe('Mixed')
    expect(row(wrapper, 'kind').find('output').text()).toBe('a')
  })

  it('drillable opens a nested object or array on its own, with breadcrumbs back', async () => {
    const path = ref('')
    const model = ref<Obj>({ name: 'Doc', style: { fill: '#ff0000', stroke: { width: 2 } }, layers: [{ title: 'Bg' }, { title: 'Text' }] })
    const wrapper = mount(() => h(MPropertyGrid, {
      modelValue: model.value,
      'onUpdate:modelValue': (v: Obj) => (model.value = v),
      drillable: true,
      path: path.value,
      'onUpdate:path': (p: string) => (path.value = p),
      density: 'compact',
    }), { attachTo: document.body })
    expect(wrapper.find('nav').exists()).toBe(false)
    const open = row(wrapper, 'style').find('[data-property-action="open"]')
    expect(open.attributes('aria-label')).toBe('Open Style')
    await open.trigger('click')
    expect(path.value).toBe('style')
    expect(row(wrapper, 'name').exists()).toBe(false)
    expect(row(wrapper, 'style.fill').exists()).toBe(true)
    const nav = wrapper.find('nav')
    expect(nav.attributes('aria-label')).toBe('Property path')
    expect(nav.findAll('[data-property-crumb]').map((c) => c.text())).toEqual(['Properties', 'Style'])
    expect(nav.find('[aria-current="location"]').text()).toBe('Style')

    await row(wrapper, 'style.stroke').find('[data-property-action="open"]').trigger('click')
    expect(path.value).toBe('style.stroke')
    await row(wrapper, 'style.stroke.width').find('input').setValue('5')
    expect(getPath(model.value, 'style.stroke.width')).toBe(5)
    expect(wrapper.find('nav').findAll('[data-property-crumb]').map((c) => c.text())).toEqual(['Properties', 'Style', 'Stroke'])

    await wrapper.find('nav [data-property-crumb="style"]').trigger('click')
    expect(path.value).toBe('style')
    await wrapper.find('nav [data-property-crumb=""]').trigger('click')
    expect(path.value).toBe('')
    expect(wrapper.find('nav').exists()).toBe(false)

    // An array keeps its section (with add); an item of it opens too
    path.value = 'layers.1'
    await nextTick()
    expect(wrapper.find('nav').findAll('[data-property-crumb]').map((c) => c.text())).toEqual(['Properties', 'Layers', '2'])
    expect(row(wrapper, 'layers.1.title').exists()).toBe(true)
    expect(row(wrapper, 'layers.0.title').exists()).toBe(false)
    path.value = 'layers'
    await nextTick()
    expect(row(wrapper, 'layers').find('[data-property-action="add"]').exists()).toBe(true)
    // A path that leads nowhere falls back to the root
    path.value = 'nope.deep'
    await nextTick()
    expect(wrapper.find('nav').exists()).toBe(false)
    expect(row(wrapper, 'name').exists()).toBe(true)
  })

  it('drillable follows schema keys that are dot paths, and rootLabel names the root', async () => {
    const schema: PropertyField[] = [{ key: 'a.b', type: 'object', label: 'Deep', fields: [{ key: 'c', type: 'number' }] }]
    const { wrapper } = setup({ a: { b: { c: 1 } } }, { schema, drillable: true, path: 'a.b', rootLabel: 'Layer' })
    expect(wrapper.find('nav').findAll('[data-property-crumb]').map((c) => c.text())).toEqual(['Layer', 'Deep'])
    expect(row(wrapper, 'a.b.c').exists()).toBe(true)
  })

  it('without the new props nothing changes: no breadcrumbs, no open buttons, no mixed marks', () => {
    const { wrapper } = setup({ style: { fill: '#000000' }, on: true })
    expect(wrapper.find('nav').exists()).toBe(false)
    expect(wrapper.find('[data-property-action="open"]').exists()).toBe(false)
    expect(wrapper.find('.m3-property-grid__mixed').exists()).toBe(false)
  })
})

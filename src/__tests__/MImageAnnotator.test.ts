import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MImageAnnotator from '../components/MImageAnnotator.vue'
import type { ImageAnnotation } from '../composables/imageAnnotations'

// A 400 × 200 image in a 400 × 200 view: one px of the image is one on screen, and 0.25 is x = 100 or y = 50
let wrapper: VueWrapper | undefined
const saved = ['clientWidth', 'clientHeight'].map((k) => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k)] as const)
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 400 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 200 })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  for (const [k, d] of saved) {
    if (d) Object.defineProperty(HTMLElement.prototype, k, d)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k]
  }
  vi.useRealTimers()
})

const labels = [{ id: 'cat', name: 'Cat' }, { id: 'dog', name: 'Dog', color: '#0a0' }]
const box = (over: Record<string, unknown> = {}): ImageAnnotation => ({ id: 'b', type: 'box', label: 'cat', x: 0.25, y: 0.25, width: 0.25, height: 0.5, ...over }) as ImageAnnotation
const tri = (): ImageAnnotation => ({ id: 't', type: 'polygon', points: [[0.5, 0.1], [0.9, 0.1], [0.5, 0.9]] })

async function setup(initial: ImageAnnotation[] = [], props: Record<string, unknown> = {}, slots: Record<string, (p: never) => unknown> = {}) {
  const value = ref(initial)
  const selected = ref<string | null>((props.selected as string) ?? null)
  const tool = ref((props.tool as string) ?? 'select')
  const log: [string, ImageAnnotation][] = []
  const Parent = defineComponent({
    setup: () => () => h(MImageAnnotator, {
      src: 'a.jpg', imageWidth: 400, imageHeight: 200, labels, ...props,
      modelValue: value.value, 'onUpdate:modelValue': (v: ImageAnnotation[]) => (value.value = v),
      selected: selected.value, 'onUpdate:selected': (v: string | null) => (selected.value = v),
      tool: tool.value as 'select', 'onUpdate:tool': (v: string) => (tool.value = v),
      onCreate: (a: ImageAnnotation) => log.push(['create', a]),
      onChange: (a: ImageAnnotation) => log.push(['change', a]),
      onDelete: (a: ImageAnnotation) => log.push(['delete', a]),
    }, slots),
  })
  wrapper = mount(Parent, { attachTo: document.body })
  // The first frame writes the view
  await new Promise((r) => setTimeout(r, 40))
  await nextTick()
  const stage = wrapper.find('.m3-image-annotator-stage').element as HTMLElement
  const api = wrapper.findComponent(MImageAnnotator).vm as unknown as {
    undo(): void; redo(): void; clear(): void; add(a: unknown): string; update(id: string, p: object): void; remove(id: string): void
  }
  return { value, selected, tool, log, stage, api }
}
const settle = async () => { await new Promise((r) => setTimeout(r)); await nextTick() }
const pe = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
  new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, ...init })
async function drag(target: Element, from: [number, number], to: [number, number], init: PointerEventInit = {}) {
  target.dispatchEvent(pe('pointerdown', ...from, init))
  window.dispatchEvent(pe('pointermove', ...to, init))
  window.dispatchEvent(pe('pointerup', ...to, init))
  target.dispatchEvent(pe('click', ...to, init))
  await settle()
}
const click = (stage: Element, x: number, y: number, init: PointerEventInit = {}) => drag(stage, [x, y], [x, y], init)
const grip = (sel: string) => document.querySelector(`[data-grip="${sel}"]`)!
const shape = (id: string) => document.querySelector(`[data-annotation="${id}"]`)! as SVGElement
async function key(target: Element, k: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
  await settle()
}

describe('MImageAnnotator: drawing', () => {
  it('draws a box, in 0–1 coordinates, with the current label, and selects it', async () => {
    const { value, selected, tool, log, stage } = await setup([], { tool: 'box' })
    await drag(stage, [100, 50], [200, 150])
    expect(value.value).toHaveLength(1)
    expect(value.value[0]).toMatchObject({ type: 'box', label: 'cat', x: 0.25, y: 0.25, width: 0.25, height: 0.5 })
    expect(selected.value).toBe(value.value[0]!.id)
    expect(tool.value).toBe('select')
    expect(log.map((l) => l[0])).toEqual(['create'])
    expect(document.activeElement).toBe(shape(selected.value!))
  })
  it('keeps to the image, takes Shift for a square, and ignores a click', async () => {
    const { value, stage } = await setup([], { tool: 'box', keepTool: true })
    await drag(stage, [300, 100], [900, 900])
    expect(value.value[0]).toMatchObject({ x: 0.75, y: 0.5, width: 0.25, height: 0.5 })
    await drag(stage, [10, 10], [60, 30], { shiftKey: true })
    expect(value.value[1]).toMatchObject({ width: 0.125, height: 0.25 })
    await click(stage, 20, 150)
    expect(value.value).toHaveLength(2)
  })
  it('draws a polygon by clicks, closed on its first corner', async () => {
    const { value, stage } = await setup([], { tool: 'polygon' })
    for (const [x, y] of [[100, 50], [200, 50], [200, 150]] as const) await click(stage, x, y)
    expect(document.querySelectorAll('[data-draft] circle')).toHaveLength(3)
    await click(stage, 104, 53)
    expect(value.value[0]).toMatchObject({ type: 'polygon', points: [[0.25, 0.25], [0.5, 0.25], [0.5, 0.75]] })
  })
  it('closes it with Enter, takes corners back with undo, drops it with Escape', async () => {
    const { value, stage, api } = await setup([], { tool: 'polygon', keepTool: true })
    for (const [x, y] of [[100, 50], [200, 50], [200, 150], [10, 10]] as const) await click(stage, x, y)
    api.undo()
    await key(stage, 'Enter')
    expect(value.value).toHaveLength(1)
    expect((value.value[0] as { points: unknown[] }).points).toHaveLength(3)
    await click(stage, 10, 10)
    await key(stage, 'Escape')
    expect(document.querySelector('[data-draft]')).toBeNull()
    expect(value.value).toHaveLength(1)
  })
  it('places points and simplifies freehand lines', async () => {
    const { value, stage, tool } = await setup([], { tool: 'point' })
    await click(stage, 200, 100)
    expect(value.value[0]).toMatchObject({ type: 'point', x: 0.5, y: 0.5 })
    tool.value = 'freehand'
    await nextTick()
    stage.dispatchEvent(pe('pointerdown', 0, 0))
    for (let x = 4; x <= 100; x += 4) window.dispatchEvent(pe('pointermove', x, 0))
    window.dispatchEvent(pe('pointerup', 100, 0))
    await settle()
    expect(value.value[1]).toMatchObject({ type: 'freehand', points: [[0, 0], [0.25, 0]] })
  })
  it('Escape drops a drag; so does a second finger, which zooms', async () => {
    const { value, stage } = await setup([], { tool: 'box' })
    stage.dispatchEvent(pe('pointerdown', 100, 50))
    window.dispatchEvent(pe('pointermove', 200, 150))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    window.dispatchEvent(pe('pointerup', 200, 150))
    await settle()
    expect(value.value).toEqual([])
    const t1 = { pointerType: 'touch', pointerId: 5 }
    const t2 = { pointerType: 'touch', pointerId: 6, isPrimary: false }
    stage.dispatchEvent(pe('pointerdown', 150, 100, t1))
    window.dispatchEvent(pe('pointermove', 160, 100, t1))
    stage.dispatchEvent(pe('pointerdown', 260, 100, t2))
    window.dispatchEvent(pe('pointermove', 360, 100, t2))
    window.dispatchEvent(pe('pointerup', 160, 100, t1))
    window.dispatchEvent(pe('pointerup', 360, 100, t2))
    await new Promise((r) => setTimeout(r, 40))
    expect(value.value).toEqual([])
    expect((document.querySelector('.m3-image-annotator-content') as HTMLElement).style.transform).toMatch(/scale\(2\)/)
  })
})

describe('MImageAnnotator: editing', () => {
  it('selects by click, the smallest shape, and deselects on nothing', async () => {
    const { selected, stage } = await setup([box({ id: 'in', x: 0.3, y: 0.4, width: 0.05, height: 0.1 }), box()])
    await click(stage, 130, 90)
    expect(selected.value).toBe('in')
    await click(stage, 180, 140)
    expect(selected.value).toBe('b')
    expect(shape('b').getAttribute('aria-selected')).toBe('true')
    await click(stage, 380, 190)
    expect(selected.value).toBeNull()
  })
  it('moves, stopping at the image, and commits once', async () => {
    const { value, log, stage } = await setup([box()])
    await drag(stage, [150, 100], [190, 110])
    expect(value.value[0]).toMatchObject({ x: 0.35, y: 0.3, width: 0.25 })
    expect(log.map((l) => l[0])).toEqual(['change'])
    await drag(stage, [190, 110], [-900, 110])
    expect(value.value[0]).toMatchObject({ x: 0 })
  })
  it('resizes from its handles and rotates', async () => {
    const { value } = await setup([box()], { selected: 'b', rotatable: true })
    await drag(grip('bottom-right'), [200, 150], [240, 160])
    expect(value.value[0]).toMatchObject({ x: 0.25, y: 0.25 })
    expect((value.value[0] as { width: number }).width).toBeCloseTo(0.35)
    expect((value.value[0] as { height: number }).height).toBeCloseTo(0.55)
    // Around its center (170, 105): from above it to its right
    await drag(grip('rotate'), [170, 40], [230, 105])
    expect((value.value[0] as { rotation: number }).rotation).toBe(90)
  })
  it('edits polygon corners: drag, add, remove down to three', async () => {
    const { value } = await setup([tri()], { selected: 't' })
    const pts = () => (value.value[0] as { points: [number, number][] }).points
    await drag(document.querySelector('[data-vertex="0"]')!, [200, 20], [180, 40])
    expect(pts()[0]).toEqual([0.45, 0.2])
    await drag(document.querySelector('[data-after="0"]')!, [270, 30], [280, 60])
    expect(pts()).toHaveLength(4)
    expect(pts()[1]).toEqual([0.7, 0.3])
    await click(document.querySelector('[data-vertex="1"]')!, 280, 60, { altKey: true })
    expect(pts()).toHaveLength(3)
    await click(document.querySelector('[data-vertex="1"]')!, 280, 60, { altKey: true })
    expect(pts()).toHaveLength(3)
  })
  it('removes a corner with a double click', async () => {
    const { value } = await setup([{ ...tri(), points: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]] } as ImageAnnotation], { selected: 't' })
    await click(document.querySelector('[data-vertex="2"]')!, 360, 180)
    await click(document.querySelector('[data-vertex="2"]')!, 360, 180)
    expect((value.value[0] as { points: unknown[] }).points).toEqual([[0.1, 0.1], [0.9, 0.1], [0.1, 0.9]])
  })
  it('undoes and redoes by annotation, keeping what the app changed on others', async () => {
    const { value, stage, api } = await setup([box(), tri()])
    await drag(stage, [120, 100], [160, 100])
    value.value = value.value.map((a) => (a.id === 't' ? { ...a, note: 'from the app' } : a))
    await nextTick()
    await key(stage, 'z', { ctrlKey: true })
    expect(value.value[0]).toMatchObject({ x: 0.25 })
    expect(value.value[1]).toMatchObject({ note: 'from the app' })
    await key(stage, 'Z', { ctrlKey: true, shiftKey: true })
    expect(value.value[0]).toMatchObject({ x: 0.35 })
    api.clear()
    await nextTick()
    expect(value.value).toEqual([])
    api.undo()
    await nextTick()
    expect(value.value.map((a) => a.id)).toEqual(['b', 't'])
  })
  it('merges quick changes of the same field into one step, and never mutates the model', async () => {
    const first = Object.freeze([Object.freeze(box())]) as unknown as ImageAnnotation[]
    const { value, api } = await setup(first)
    api.update('b', { note: 'H' })
    api.update('b', { note: 'Hi' })
    api.update('b', { label: 'dog' })
    api.undo()
    api.undo()
    await nextTick()
    expect(value.value).toEqual([box()])
  })
  it('locked ones can be selected, not changed', async () => {
    const { value, selected, stage } = await setup([box({ locked: true })])
    await drag(stage, [150, 100], [152, 100])
    expect(selected.value).toBe('b')
    expect(document.querySelector('[data-grip]')).toBeNull()
    await key(shape('b'), 'Delete')
    await key(shape('b'), 'ArrowRight')
    expect(value.value).toEqual([box({ locked: true })])
  })
})

describe('MImageAnnotator: keyboard', () => {
  it('draws a box with the crosshair', async () => {
    const { value, tool, stage } = await setup()
    await key(stage, 'b')
    expect(tool.value).toBe('box')
    await key(stage, 'ArrowRight') // shows it in the middle
    await key(stage, 'Enter')
    await key(stage, 'ArrowRight', { shiftKey: true })
    await key(stage, 'ArrowDown', { shiftKey: true })
    await key(stage, 'Enter')
    expect(value.value[0]).toMatchObject({ type: 'box', x: 0.5, y: 0.5, width: 0.1, height: 0.2 })
  })
  it('draws a polygon and a point too', async () => {
    const { value, stage } = await setup([], { tool: 'polygon' })
    await key(stage, 'Enter')
    await key(stage, 'Enter')
    await key(stage, 'ArrowRight', { shiftKey: true })
    await key(stage, 'Enter')
    await key(stage, 'ArrowDown', { shiftKey: true })
    await key(stage, 'Enter')
    await key(stage, 'Enter') // the same place again closes it
    expect(value.value[0]).toMatchObject({ type: 'polygon', points: [[0.5, 0.5], [0.6, 0.5], [0.6, 0.7]] })
    await key(shape(value.value[0]!.id), 'k')
    expect(document.activeElement).toBe(stage)
    await key(stage, 'Enter')
    await key(stage, 'Enter')
    expect(value.value[1]).toMatchObject({ type: 'point', x: 0.5, y: 0.5 })
  })
  it('Space held with a drawing tool pans instead of drawing', async () => {
    const { value, stage } = await setup([], { tool: 'box' })
    await key(stage, ' ')
    await drag(stage, [100, 50], [200, 150])
    expect(value.value).toEqual([])
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }))
    await drag(stage, [100, 50], [200, 150])
    expect(value.value).toHaveLength(1)
  })
  it('selects, moves, resizes, relabels and deletes', async () => {
    const { value, selected, stage } = await setup([box()], { rotatable: true })
    await key(shape('b'), 'Enter')
    expect(selected.value).toBe('b')
    await key(shape('b'), 'ArrowRight', { shiftKey: true })
    expect((value.value[0] as { x: number }).x).toBeCloseTo(0.275)
    await key(shape('b'), 'ArrowDown', { ctrlKey: true, shiftKey: true })
    expect((value.value[0] as { height: number }).height).toBeCloseTo(0.55)
    await key(grip('left'), 'ArrowLeft')
    expect((value.value[0] as { width: number }).width).toBeCloseTo(0.2525)
    await key(shape('b'), ']')
    expect((value.value[0] as { rotation: number }).rotation).toBe(1)
    await key(shape('b'), '2')
    expect(value.value[0]).toMatchObject({ label: 'dog' })
    await key(shape('b'), 'Delete')
    expect(value.value).toEqual([])
    expect(selected.value).toBeNull()
    expect(document.activeElement).toBe(stage)
  })
  it('moves, adds and deletes corners from their handles', async () => {
    const { value } = await setup([tri()], { selected: 't' })
    await key(document.querySelector('[data-vertex="1"]')!, 'ArrowLeft', { shiftKey: true })
    expect((value.value[0] as { points: number[][] }).points[1]![0]).toBeCloseTo(0.875)
    await key(document.querySelector('[data-after="2"]')!, 'Enter')
    expect((value.value[0] as { points: number[][] }).points).toHaveLength(4)
    expect((document.activeElement as HTMLElement).dataset.vertex).toBe('3')
    await key(document.activeElement!, 'Delete')
    expect((value.value[0] as { points: number[][] }).points).toHaveLength(3)
  })
  it('leaves Escape alone when it has nothing to do with it', async () => {
    const { stage } = await setup([box()], { selected: 'b' })
    const outer = vi.fn()
    document.body.addEventListener('keydown', outer)
    await key(stage, 'Escape')
    expect(outer).not.toHaveBeenCalled()
    await key(stage, 'Escape')
    expect(outer).toHaveBeenCalledOnce()
    document.body.removeEventListener('keydown', outer)
  })
})

describe('MImageAnnotator: around it', () => {
  it('readonly selects and shows the popover, changes nothing', async () => {
    const { value, selected, stage } = await setup([box({ note: 'Crack' })], { readonly: true, tool: 'box' }, { popover: (p: { annotation: ImageAnnotation }) => h('p', { id: 'pop' }, p.annotation.note) })
    expect(document.querySelector('[data-tool]')).toBeNull()
    await click(stage, 150, 100)
    expect(selected.value).toBe('b')
    expect(document.querySelector('#pop')!.textContent).toBe('Crack')
    await drag(stage, [150, 100], [190, 100])
    await key(shape('b'), 'Delete')
    await key(shape('b'), 'ArrowRight')
    expect(value.value).toEqual([box({ note: 'Crack' })])
    expect(document.querySelector('[data-grip]')).toBeNull()
  })
  it('the popover updates its annotation; Enter goes into it and Escape back', async () => {
    const { value, selected } = await setup([box()], { selected: 'b' }, {
      popover: (p: { annotation: ImageAnnotation; update: (x: object) => void }) => h('input', { id: 'note', value: p.annotation.note, onInput: (e: Event) => p.update({ note: (e.target as HTMLInputElement).value }) }),
    })
    await key(shape('b'), 'Enter')
    const input = document.querySelector<HTMLInputElement>('#note')!
    expect(document.activeElement).toBe(input)
    input.value = 'Hello'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await key(input, 'Backspace')
    expect(value.value).toEqual([box({ note: 'Hello' })])
    await key(input, 'Escape')
    expect(document.activeElement).toBe(shape('b'))
    expect(selected.value).toBe('b')
  })
  it('the toolbar picks tools and labels, undoes and deletes', async () => {
    const { value, tool, stage } = await setup([box()])
    const button = (sel: string) => document.querySelector<HTMLElement>(sel)!
    button('[data-tool="polygon"]').click()
    await nextTick()
    expect(tool.value).toBe('polygon')
    expect(button('[data-tool="polygon"]').getAttribute('aria-pressed')).toBe('true')
    tool.value = 'select'
    await nextTick()
    await click(stage, 150, 100)
    button('[data-label="dog"] button').click()
    await nextTick()
    expect(value.value[0]).toMatchObject({ label: 'dog' })
    button('[aria-label="Delete"]').click()
    await nextTick()
    expect(value.value).toEqual([])
    button('[aria-label="Undo"]').click()
    await nextTick()
    expect(value.value[0]).toMatchObject({ label: 'dog' })
  })
  it('lists the annotations: select, hide, delete', async () => {
    const { value, selected } = await setup([box(), tri()], { list: true })
    const rows = () => [...document.querySelectorAll('[data-annotator-list] li')]
    expect(rows().map((r) => r.textContent!.includes('Cat') || r.textContent!.includes('Polygon'))).toEqual([true, true])
    rows()[1]!.querySelector('button')!.click()
    await nextTick()
    expect(selected.value).toBe('t')
    rows()[0]!.querySelectorAll('button')[1]!.click()
    await nextTick()
    expect(value.value[0]).toMatchObject({ hidden: true })
    expect(shape('b')).toBeNull()
    rows()[0]!.querySelectorAll('button')[2]!.click()
    await settle()
    expect(value.value.map((a) => a.id)).toEqual(['t'])
  })
  it('names every shape and handle, tags them, and says when the image fails', async () => {
    const { stage } = await setup([box({ note: 'Asleep' })], { selected: 'b', rotatable: true })
    expect(shape('b').getAttribute('aria-label')).toBe('Cat, Box 1. Asleep')
    for (const g of document.querySelectorAll('[data-grip]')) expect(g.getAttribute('aria-label')).toBeTruthy()
    expect(document.querySelector('.m3-image-annotator-tag')!.textContent).toContain('Cat')
    stage.querySelector('img')!.dispatchEvent(new Event('error'))
    await nextTick()
    expect(stage.querySelector('[role="alert"]')).toBeTruthy()
  })
  it('works without a v-model, labels or image', async () => {
    wrapper = mount(MImageAnnotator, { attachTo: document.body })
    await key(wrapper.find('.m3-image-annotator-stage').element, 'b')
    await key(wrapper.find('.m3-image-annotator-stage').element, 'Enter')
    ;(wrapper.vm as unknown as { add(a: object): string }).add({ type: 'point', x: 0.5, y: 0.5 })
    expect(wrapper.emitted('update:modelValue')).toHaveLength(1)
  })
  it('disabled only shows them', async () => {
    const { value, selected, stage } = await setup([box()], { disabled: true })
    await drag(stage, [150, 100], [190, 100])
    await click(stage, 150, 100)
    expect(selected.value).toBeNull()
    expect(value.value).toEqual([box()])
    expect(document.querySelectorAll('[tabindex]')).toHaveLength(0)
  })
  it('reads a Blob, and lets go of its URL', async () => {
    const make = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    const drop = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    await setup([], { src: new Blob(['x']) })
    expect(document.querySelector('img')!.getAttribute('src')).toBe('blob:x')
    wrapper!.unmount()
    wrapper = undefined
    expect(drop).toHaveBeenCalledWith('blob:x')
    make.mockRestore()
    drop.mockRestore()
  })
})

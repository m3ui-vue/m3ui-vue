import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MInfiniteCanvas from '../components/MInfiniteCanvas.vue'
import type { InfiniteCanvasItem } from '../components/MInfiniteCanvas.vue'
import { gridPattern, minimapFrame, viewWorldRect } from '../composables/_canvasView'

const W = 400
const H = 300
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('m3-infinite-canvas') ? W : 0
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('m3-infinite-canvas') ? H : 0
  })
  document.documentElement.dataset.m3Motion = 'reduce'
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  delete document.documentElement.dataset.m3Motion
  document.body.innerHTML = ''
})

const ITEMS: InfiniteCanvasItem[] = [
  { id: 'a', x: 10, y: 10, w: 50, h: 40, label: 'Alpha' },
  { id: 'b', x: 100, y: 100, w: 60, h: 60, label: 'Bravo' },
  { id: 'c', x: 5000, y: 5000, w: 80, h: 80, label: 'Far' },
]

function make(props: Record<string, unknown> = {}, slots: Record<string, any> = {}) {
  return mount(MInfiniteCanvas, {
    props: { items: ITEMS, ...props },
    slots,
    attachTo: document.body,
  })
}
const root = (w: ReturnType<typeof make>) => w.get('.m3-infinite-canvas').element as HTMLElement
const lastView = (w: ReturnType<typeof make>) => w.emitted('update:view')!.at(-1)![0] as { x: number; y: number; zoom: number }
const itemEl = (w: ReturnType<typeof make>, id: string) => w.get(`[data-id="${id}"]`).element as HTMLElement

function pointer(target: EventTarget, type: string, x: number, y: number, extra: PointerEventInit = {}) {
  const e = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, ...extra })
  target.dispatchEvent(e)
  return e
}
function wheel(init: WheelEventInit) {
  const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })
  for (const k of ['ctrlKey', 'metaKey', 'shiftKey', 'clientX', 'clientY'] as const) {
    Object.defineProperty(e, k, { value: init[k] ?? (k.endsWith('Key') ? false : 0) })
  }
  return e
}
function key(target: EventTarget, k: string, init: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(e)
  return e
}

describe('canvas view helpers', () => {
  it('viewWorldRect is the world area in view, grown by a margin in view px', () => {
    expect(viewWorldRect({ x: -100, y: 50, zoom: 2 }, { width: 400, height: 300 })).toEqual({ x: 50, y: -25, width: 200, height: 150 })
    expect(viewWorldRect({ x: 0, y: 0, zoom: 2 }, { width: 400, height: 300 }, 20)).toEqual({ x: -10, y: -10, width: 220, height: 170 })
  })
  it('gridPattern doubles the spacing until it is at least minGap and wraps the offset into a tile', () => {
    const g = gridPattern({ x: -5, y: 37, zoom: 0.1 }, 24)
    expect(g.gap).toBeCloseTo(19.2)
    expect(g.x).toBeCloseTo(14.2)
    expect(g.y).toBeCloseTo(37 - 19.2)
    expect(g.r).toBe(0.6)
  })
  it('minimapFrame keeps the minimap aspect and covers the view and every block', () => {
    const f = minimapFrame([{ x: 0, y: 0, width: 100, height: 100 }], { x: 200, y: 0, width: 100, height: 50 }, 200, 100)
    expect(f.width / f.height).toBeCloseTo(2)
    expect(f.x).toBeLessThanOrEqual(0)
    expect(f.x + f.width).toBeGreaterThanOrEqual(300)
  })
})

describe('MInfiniteCanvas', () => {
  it('renders items at their world position inside a transformed, labelled, focusable canvas', async () => {
    const w = make()
    await frame()
    const el = root(w)
    expect(el.getAttribute('role')).toBe('group')
    expect(el.getAttribute('aria-label')).toBe('Infinite canvas')
    expect(el.getAttribute('tabindex')).toBe('0')
    expect(w.get('[role="listbox"]').attributes('aria-multiselectable')).toBe('true')
    const a = itemEl(w, 'a')
    expect(a.getAttribute('role')).toBe('option')
    expect(a.getAttribute('aria-label')).toBe('Alpha')
    expect(a.style.transform).toBe('translate(10px, 10px)')
    expect(a.style.width).toBe('50px')
    expect((w.get('.m3-infinite-canvas-world').element as HTMLElement).style.transform).toBe('translate(0px, 0px) scale(1)')
    w.unmount()
  })

  it('renders the #item slot with item and selected', async () => {
    const w = make({ selected: ['b'] }, {
      item: ({ item, selected }: { item: InfiniteCanvasItem; selected: boolean }) => h('span', { class: 'card' }, `${item.label}:${selected}`),
    })
    await frame()
    expect(w.findAll('.card').map((c) => c.text())).toEqual(['Alpha:false', 'Bravo:true'])
    w.unmount()
  })

  it('culls items far from the view and renders them once the view gets there', async () => {
    const w = make()
    await frame()
    expect(w.find('[data-id="c"]').exists()).toBe(false)
    expect(w.find('[data-id="a"]').exists()).toBe(true)
    ;(w.vm as any).panTo({ x: 5040, y: 5040 }, { animate: false })
    await frame()
    await nextTick()
    expect(w.find('[data-id="c"]').exists()).toBe(true)
    expect(w.find('[data-id="a"]').exists()).toBe(false)
    w.unmount()
  })

  it('renders every item with cull off', async () => {
    const w = make({ cull: false })
    await frame()
    expect(w.findAll('[data-canvas-item]')).toHaveLength(3)
    w.unmount()
  })

  it('a plain wheel zooms at the cursor; wheel="pan" pans', async () => {
    const w = make()
    root(w).dispatchEvent(wheel({ deltaY: -30, clientX: 100, clientY: 50 }))
    await frame()
    const vp = lastView(w)
    expect(vp.zoom).toBeCloseTo(Math.exp(0.3), 6)
    expect((100 - vp.x) / vp.zoom).toBeCloseTo(100, 6)
    w.unmount()

    const p = make({ wheel: 'pan' })
    root(p).dispatchEvent(wheel({ deltaX: 0, deltaY: 40 }))
    await frame()
    expect(lastView(p)).toEqual({ x: 0, y: -40, zoom: 1 })
    p.unmount()
  })

  it('draws the background as CSS variables that follow the view', async () => {
    const w = make({ background: 'lines', gridSize: 20 })
    await frame()
    const el = root(w)
    expect(el.dataset.background).toBe('lines')
    expect(el.style.getPropertyValue('--m3-ic-gap')).toBe('20px')
    ;(w.vm as any).setView({ x: 33, y: -7, zoom: 2 }, { animate: false })
    await frame()
    expect(el.style.getPropertyValue('--m3-ic-gap')).toBe('40px')
    expect(el.style.getPropertyValue('--m3-ic-x')).toBe('33px')
    expect(el.style.getPropertyValue('--m3-ic-y')).toBe('33px')
    expect(el.style.getPropertyValue('--m3-ic-px')).toBe('0.5px')
    w.unmount()
  })

  it('a drag on empty space draws a selection box that selects what it touches, live', async () => {
    const w = make()
    await frame()
    const el = root(w)
    pointer(el, 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 70, 70)
    await nextTick()
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a'])
    expect(w.find('.m3-infinite-canvas-marquee').exists()).toBe(true)
    pointer(window, 'pointermove', 200, 200)
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a', 'b'])
    pointer(window, 'pointerup', 200, 200)
    await nextTick()
    expect(w.find('.m3-infinite-canvas-marquee').exists()).toBe(false)
    // The view didn't move
    expect(w.emitted('update:view')!.every(([v]) => (v as any).x === 0 && (v as any).y === 0)).toBe(true)
    w.unmount()
  })

  it('the selection box works in world units when zoomed', async () => {
    const w = make({ view: { x: 0, y: 0, zoom: 2 } })
    await frame()
    pointer(root(w), 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 150, 150) // world 75, 75: only Alpha
    pointer(window, 'pointerup', 150, 150)
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a'])
    w.unmount()
  })

  it('clicking an item selects it; Shift adds, Ctrl toggles, a click on empty space clears', async () => {
    const w = make()
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20)
    pointer(window, 'pointerup', 20, 20)
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a'])
    await nextTick()
    expect(itemEl(w, 'a').getAttribute('aria-selected')).toBe('true')
    pointer(itemEl(w, 'b'), 'pointerdown', 120, 120, { shiftKey: true })
    pointer(window, 'pointerup', 120, 120, { shiftKey: true })
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a', 'b'])
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20, { ctrlKey: true })
    pointer(window, 'pointerup', 20, 20, { ctrlKey: true })
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['b'])
    pointer(root(w), 'pointerdown', 300, 250)
    pointer(window, 'pointerup', 300, 250)
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual([])
    w.unmount()
  })

  it('selectable=false: no selection by click or box', async () => {
    const w = make({ selectable: false })
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20)
    pointer(window, 'pointerup', 20, 20)
    pointer(root(w), 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 200, 200)
    pointer(window, 'pointerup', 200, 200)
    expect(w.emitted('update:selected')).toBeUndefined()
    w.unmount()
  })

  it('drags a draggable item, in world units, and emits update:items and move on drop', async () => {
    const w = make({ draggable: true, view: { x: 0, y: 0, zoom: 2 } })
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 40, 40)
    pointer(window, 'pointermove', 60, 80)
    await nextTick()
    expect(itemEl(w, 'a').style.transform).toBe('translate(20px, 30px)')
    expect(w.emitted('drag')!.at(-1)![0]).toEqual({ ids: ['a'], dx: 10, dy: 20 })
    pointer(window, 'pointerup', 60, 80)
    const items = w.emitted('update:items')!.at(-1)![0] as InfiniteCanvasItem[]
    expect(items.find((i) => i.id === 'a')).toMatchObject({ x: 20, y: 30 })
    expect(items.find((i) => i.id === 'b')).toBe(ITEMS[1])
    expect(w.emitted('move')!.at(-1)![0]).toEqual({ ids: ['a'], dx: 10, dy: 20 })
    // The dragged item got selected; the view never moved
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a'])
    expect(lastView(w)).toEqual({ x: 0, y: 0, zoom: 2 })
    w.unmount()
  })

  it('snapToGrid puts the dragged item on the grid', async () => {
    const w = make({ draggable: true, snapToGrid: true, gridSize: 24 })
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20)
    pointer(window, 'pointermove', 37, 29) // a → 27, 19 → snapped 24, 24
    pointer(window, 'pointerup', 37, 29)
    expect((w.emitted('update:items')!.at(-1)![0] as InfiniteCanvasItem[])[0]).toMatchObject({ x: 24, y: 24 })
    w.unmount()
  })

  it('dragging a selected item moves the whole selection; an item can opt out of dragging', async () => {
    const items = [...ITEMS.slice(0, 2), { id: 'd', x: 0, y: 200, w: 20, h: 20, draggable: false }]
    const w = make({ items, draggable: true, selected: ['a', 'b', 'd'] })
    await frame()
    pointer(itemEl(w, 'b'), 'pointerdown', 120, 120)
    pointer(window, 'pointermove', 130, 125)
    pointer(window, 'pointerup', 130, 125)
    expect(w.emitted('move')!.at(-1)![0]).toEqual({ ids: ['a', 'b'], dx: 10, dy: 5 })
    const out = w.emitted('update:items')!.at(-1)![0] as InfiniteCanvasItem[]
    expect(out.map((i) => [i.x, i.y])).toEqual([[20, 15], [110, 105], [0, 200]])
    w.unmount()
  })

  it('without draggable, dragging an item does nothing (and does not select it)', async () => {
    const w = make()
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20)
    pointer(window, 'pointermove', 80, 80)
    pointer(window, 'pointerup', 80, 80)
    expect(w.emitted('update:items')).toBeUndefined()
    expect(w.emitted('update:selected')).toBeUndefined()
    w.unmount()
  })

  it('Escape while dragging puts the items back', async () => {
    const w = make({ draggable: true })
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20)
    pointer(window, 'pointermove', 80, 80)
    await nextTick()
    key(document, 'Escape')
    await nextTick()
    expect(itemEl(w, 'a').style.transform).toBe('translate(10px, 10px)')
    pointer(window, 'pointerup', 80, 80)
    expect(w.emitted('update:items')).toBeUndefined()
    w.unmount()
  })

  it('a finger on a draggable item drags it instead of panning', async () => {
    const w = make({ draggable: true })
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20, { pointerType: 'touch' })
    pointer(window, 'pointermove', 60, 20, { pointerType: 'touch' })
    pointer(window, 'pointerup', 60, 20, { pointerType: 'touch' })
    await frame()
    expect(w.emitted('move')!.at(-1)![0]).toEqual({ ids: ['a'], dx: 40, dy: 0 })
    expect(lastView(w)).toEqual({ x: 0, y: 0, zoom: 1 })
    w.unmount()
  })

  it('a finger on empty space pans', async () => {
    const w = make()
    await frame()
    pointer(root(w), 'pointerdown', 200, 200, { pointerType: 'touch' })
    pointer(window, 'pointermove', 250, 180, { pointerType: 'touch' })
    pointer(window, 'pointerup', 250, 180, { pointerType: 'touch' })
    await frame()
    expect(lastView(w)).toMatchObject({ x: 50, y: -20 })
    w.unmount()
  })

  it('the middle button pans, even over an item, without selecting', async () => {
    const w = make({ draggable: true })
    await frame()
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20, { button: 1, buttons: 4 })
    pointer(window, 'pointermove', 60, 50, { buttons: 4 })
    pointer(window, 'pointerup', 60, 50)
    await frame()
    expect(lastView(w)).toMatchObject({ x: 40, y: 30, zoom: 1 })
    expect(w.emitted('update:items')).toBeUndefined()
    expect(w.emitted('update:selected')).toBeUndefined()
    w.unmount()
  })

  it('Space + drag pans instead of drawing a box', async () => {
    const w = make()
    await frame()
    const el = root(w)
    el.focus()
    const down = key(el, ' ')
    expect(down.defaultPrevented).toBe(true)
    await nextTick()
    expect(el.dataset.pannable).toBe('')
    pointer(el, 'pointerdown', 100, 100)
    pointer(window, 'pointermove', 130, 100)
    pointer(window, 'pointerup', 130, 100)
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }))
    await frame()
    expect(lastView(w)).toMatchObject({ x: 30, y: 0 })
    expect(w.emitted('update:selected')).toBeUndefined()
    w.unmount()
  })

  it('panOnDrag: a plain drag on empty space pans, Shift + drag selects', async () => {
    const w = make({ panOnDrag: true })
    await frame()
    const el = root(w)
    pointer(el, 'pointerdown', 300, 250)
    pointer(window, 'pointermove', 280, 250)
    pointer(window, 'pointerup', 280, 250)
    await frame()
    expect(lastView(w)).toMatchObject({ x: -20, y: 0 })
    pointer(el, 'pointerdown', 0, 0, { shiftKey: true })
    pointer(window, 'pointermove', 50, 50, { shiftKey: true })
    pointer(window, 'pointerup', 50, 50, { shiftKey: true })
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a'])
    w.unmount()
  })

  it('keyboard: arrows pan, + zooms, 0 goes home', async () => {
    const w = make()
    await frame()
    const el = root(w)
    key(el, 'ArrowRight')
    await frame()
    expect(lastView(w)).toMatchObject({ x: -48, y: 0 })
    key(el, '+')
    await frame()
    expect(lastView(w).zoom).toBeCloseTo(1.25)
    key(el, '0')
    await frame()
    expect(lastView(w)).toEqual({ x: 0, y: 0, zoom: 1 })
    w.unmount()
  })

  it('keyboard: Ctrl+A selects all, Delete emits the selection, Escape clears it', async () => {
    const w = make()
    await frame()
    const el = root(w)
    key(el, 'a', { ctrlKey: true })
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a', 'b', 'c'])
    key(el, 'Delete')
    expect(w.emitted('delete')!.at(-1)![0]).toEqual(['a', 'b', 'c'])
    const esc = key(el, 'Escape')
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual([])
    expect(esc.defaultPrevented).toBe(false)
    // Nothing selected: Delete does nothing
    key(el, 'Backspace')
    expect(w.emitted('delete')).toHaveLength(1)
    w.unmount()
  })

  it('Enter / Space on a focused item selects it', async () => {
    const w = make()
    await frame()
    const a = itemEl(w, 'a')
    expect(a.getAttribute('tabindex')).toBe('0')
    key(a, 'Enter')
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a'])
    key(itemEl(w, 'b'), ' ', { shiftKey: true })
    expect(w.emitted('update:selected')!.at(-1)![0]).toEqual(['a', 'b'])
    w.unmount()
  })

  it('v-model:view jumps the view; min/max zoom clamp it', async () => {
    const w = make({ maxZoom: 3 })
    await frame()
    await w.setProps({ view: { x: 10, y: 20, zoom: 2 } })
    await frame()
    expect(lastView(w)).toEqual({ x: 10, y: 20, zoom: 2 })
    ;(w.vm as any).setZoom(10)
    await frame()
    expect(lastView(w).zoom).toBe(3)
    w.unmount()
  })

  it('fit() fits all items and zoomTo(id) fits one, capped at zoom 2', async () => {
    const w = make({ items: ITEMS.slice(0, 2), fitPadding: 0 })
    await frame()
    ;(w.vm as any).fit()
    await frame()
    // Items span 10..160 × 10..160: 150 world px fit in 300 px of height
    expect(lastView(w).zoom).toBeCloseTo(2)
    ;(w.vm as any).zoomTo('a')
    await frame()
    const vp = lastView(w)
    expect(vp.zoom).toBe(2)
    // Alpha's center (35, 30) is at the view's center
    expect(35 * vp.zoom + vp.x).toBeCloseTo(W / 2)
    expect(30 * vp.zoom + vp.y).toBeCloseTo(H / 2)
    w.unmount()
  })

  it('fitOnMount starts fitted', async () => {
    const w = make({ items: ITEMS.slice(0, 2), fitOnMount: true, fitPadding: 0 })
    await frame()
    expect(lastView(w).zoom).toBeCloseTo(2)
    w.unmount()
  })

  it('screenToWorld maps a client point through the view', async () => {
    const w = make({ view: { x: 100, y: 50, zoom: 2 } })
    await frame()
    expect((w.vm as any).screenToWorld(300, 250)).toEqual({ x: 100, y: 100 })
    w.unmount()
  })

  it('shows a minimap whose press moves the view there, without starting a box', async () => {
    const w = make({ minimap: true })
    await frame()
    const mm = w.get('.m3-infinite-canvas-minimap')
    const svg = mm.get('svg')
    expect(svg.attributes('aria-label')).toBe('Canvas overview')
    expect(mm.findAll('rect').length).toBe(4) // 3 items + the view
    const el = svg.element as unknown as SVGSVGElement
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 140, right: 200, bottom: 140, x: 0, y: 0, toJSON() {} }) as DOMRect
    const [x, y, fw, fh] = svg.attributes('viewBox')!.split(' ').map(Number)
    pointer(el, 'pointerdown', 100, 70)
    pointer(el, 'pointerup', 100, 70)
    await frame()
    const vp = lastView(w)
    // The frame's center is now at the view's center
    expect((W / 2 - vp.x) / vp.zoom).toBeCloseTo(x! + fw! / 2, 3)
    expect((H / 2 - vp.y) / vp.zoom).toBeCloseTo(y! + fh! / 2, 3)
    expect(w.emitted('update:selected')).toBeUndefined()
    w.unmount()
  })

  it('disabled: no panning, selection or focus', async () => {
    const w = make({ disabled: true, draggable: true })
    await frame()
    const el = root(w)
    expect(el.getAttribute('tabindex')).toBeNull()
    el.dispatchEvent(wheel({ deltaY: -30, clientX: 100, clientY: 50 }))
    pointer(itemEl(w, 'a'), 'pointerdown', 20, 20)
    pointer(window, 'pointermove', 80, 80)
    pointer(window, 'pointerup', 80, 80)
    pointer(el, 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 200, 200)
    pointer(window, 'pointerup', 200, 200)
    await frame()
    expect(w.emitted('update:selected')).toBeUndefined()
    expect(w.emitted('update:items')).toBeUndefined()
    expect(lastView(w)).toEqual({ x: 0, y: 0, zoom: 1 })
    w.unmount()
  })

  it('stays physical in a right-to-left page', async () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      const w = make({ draggable: true })
      await frame()
      expect(itemEl(w, 'a').style.transform).toBe('translate(10px, 10px)')
      pointer(itemEl(w, 'a'), 'pointerdown', 20, 20)
      pointer(window, 'pointermove', 50, 20)
      pointer(window, 'pointerup', 50, 20)
      expect(w.emitted('move')!.at(-1)![0]).toEqual({ ids: ['a'], dx: 30, dy: 0 })
      key(root(w), 'ArrowRight')
      await frame()
      expect(lastView(w).x).toBe(-48)
      w.unmount()
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })
})

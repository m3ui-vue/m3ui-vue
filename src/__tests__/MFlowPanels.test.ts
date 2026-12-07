import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MFlow from '../components/MFlow.vue'
import MFlowControls from '../components/MFlowControls.vue'
import MFlowMinimap from '../components/MFlowMinimap.vue'
import type { FlowNode, FlowViewport } from '../composables/useFlow'

// happy-dom has no layout: an 800×600 canvas, 180×60 nodes, the minimap 200×140 at the page's corner
beforeEach(() => {
  // Viewport changes land at once instead of springing over frames
  document.documentElement.dataset.m3Motion = 'reduce'
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = (w: number, hh: number) => ({ left: 0, top: 0, x: 0, y: 0, width: w, height: hh, right: w, bottom: hh, toJSON() {} }) as DOMRect
    if (this.classList.contains('m3-flow')) return r(800, 600)
    if (this.tagName.toLowerCase() === 'svg' && this.closest('.m3-flow-minimap')) return r(200, 140)
    return r(0, 0)
  })
})
afterEach(() => {
  delete document.documentElement.dataset.m3Motion
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const N = (id: string, x: number, y: number): FlowNode => ({ id, position: { x, y }, data: { label: id.toUpperCase() } })

async function flow(props: Record<string, unknown> = {}, controls: Record<string, unknown> = {}) {
  const w = mount(MFlow, {
    props: { nodes: [N('a', 0, 0), N('b', 300, 0)], edges: [{ id: 'e1', source: 'a', target: 'b' }], animate: false, ...props },
    slots: { default: () => [h(MFlowControls, controls), h(MFlowMinimap)] },
    attachTo: document.body,
  })
  await flushPromises()
  await nextTick()
  return w
}
const button = (w: ReturnType<typeof mount>, label: string) => w.find(`.m3-flow-controls button[aria-label="${label}"]`)
const lastViewport = (w: ReturnType<typeof mount>) => (w.emitted('update:viewport') as FlowViewport[][]).at(-1)![0]!

describe('MFlowControls', () => {
  it('zooms in and out, and disables zoom in at maxZoom', async () => {
    const w = await flow({ viewport: { x: 0, y: 0, zoom: 1 }, maxZoom: 2 })
    await button(w, 'Zoom in').trigger('click')
    await flushPromises()
    const z = lastViewport(w).zoom
    expect(z).toBeGreaterThan(1)
    await button(w, 'Zoom out').trigger('click')
    await flushPromises()
    expect(lastViewport(w).zoom).toBeLessThan(z)
    await w.setProps({ viewport: { x: 0, y: 0, zoom: 2 } })
    expect(button(w, 'Zoom in').attributes('disabled')).toBeDefined()
  })

  it('locks and unlocks the flow', async () => {
    const w = await flow()
    await button(w, 'Lock').trigger('click')
    expect(w.emitted('update:locked')!.at(-1)).toEqual([true])
    expect(button(w, 'Unlock').exists()).toBe(true)
  })

  it('shows delete only with something deletable selected, and deletes it', async () => {
    const w = await flow({ selection: { nodes: [], edges: [] } })
    expect(button(w, 'Delete').exists()).toBe(false)
    await w.setProps({ selection: { nodes: ['b'], edges: [] } })
    await button(w, 'Delete').trigger('click')
    await flushPromises()
    const nodes = (w.emitted('update:nodes') as FlowNode[][][]).at(-1)![0]!
    expect(nodes.map((n) => n.id)).toEqual(['a'])
    // Its edge goes with it
    expect((w.emitted('update:edges') as unknown[][]).at(-1)![0]).toEqual([])
  })

  it('history adds undo and redo, enabled once there is something to undo', async () => {
    const w = await flow({}, { history: true })
    expect(button(w, 'Undo').attributes('disabled')).toBeDefined()
    await w.setProps({ selection: { nodes: ['b'], edges: [] } })
    await button(w, 'Delete').trigger('click')
    await flushPromises()
    expect(button(w, 'Undo').attributes('disabled')).toBeUndefined()
    await button(w, 'Undo').trigger('click')
    await flushPromises()
    expect((w.emitted('update:nodes') as FlowNode[][][]).at(-1)![0]!.map((n) => n.id)).toEqual(['a', 'b'])
  })
})

describe('MFlowMinimap', () => {
  it('draws every node and frames the view', async () => {
    const w = await flow()
    const svg = w.find('.m3-flow-minimap svg')
    expect(svg.attributes('aria-label')).toBe('Mini map')
    // Two node blocks + the view outline
    expect(svg.findAll('rect')).toHaveLength(3)
    expect(svg.find('rect').attributes('width')).toBe('180')
  })

  it('a click centers the view on that point', async () => {
    const w = await flow({ viewport: { x: 0, y: 0, zoom: 1 } })
    const svg = w.find('.m3-flow-minimap svg').element as SVGSVGElement
    const [bx, by, bw, bh] = svg.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number]
    // A point near its top left corner (20, 14 of 200 × 140), in flow coordinates
    const cx = bx + bw * 0.1
    const cy = by + bh * 0.1
    svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 14, pointerId: 1 }))
    svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 20, clientY: 14, pointerId: 1 }))
    svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 20, clientY: 14, pointerId: 1 }))
    await flushPromises()
    const v = lastViewport(w)
    // The canvas' center (400, 300) shows that point
    expect((400 - v.x) / v.zoom).toBeCloseTo(cx, 0)
    expect((300 - v.y) / v.zoom).toBeCloseTo(cy, 0)
  })
})

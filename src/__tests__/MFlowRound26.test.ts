import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MFlow from '../components/MFlow.vue'
import MFlowControls from '../components/MFlowControls.vue'
import MFlowNode from '../components/MFlowNode.vue'
import { levelFor, resolvePadding } from '../composables/_flowView'
import type { FlowContext, FlowEdge, FlowNode } from '../composables/useFlow'
import { createM3UI } from '../plugin'

// The canvas is 800×600 at the page's corner, every node 180×60
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = (x: number, y: number, w: number, hh: number) => ({ left: x, top: y, x, y, width: w, height: hh, right: x + w, bottom: y + hh, toJSON() {} }) as DOMRect
    if (this.classList.contains('m3-flow')) return r(0, 0, 800, 600)
    if (this.classList.contains('m3-flow-handle')) return this.className.includes('right-0') ? r(175, 25, 10, 10) : r(-5, 25, 10, 10)
    return r(0, 0, 0, 0)
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const N = (id: string, x: number, y: number, extra: Partial<FlowNode> = {}): FlowNode => ({ id, position: { x, y }, data: { label: id.toUpperCase() }, ...extra })
async function flow(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}, global = {}) {
  const w = mount(MFlow, { props: { nodes: [N('a', 0, 0), N('b', 300, 0)], edges: [{ id: 'e1', source: 'a', target: 'b' }], animate: false, ...props }, slots: slots as never, attachTo: document.body, global })
  await flushPromises()
  await nextTick()
  return w
}
const api = (w: { vm: unknown }) => w.vm as FlowContext & { viewport: { x: number; y: number; zoom: number } }
const view = (w: ReturnType<typeof mount>) => w.emitted('update:viewport')!.at(-1)![0] as { x: number; y: number; zoom: number }
const pointer = (el: EventTarget, type: string, x = 0, y = 0, extra: Record<string, unknown> = {}) =>
  el.dispatchEvent(new PointerEvent(type, { bubbles: type !== 'pointerleave', cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, ...extra }))
const q = (w: ReturnType<typeof mount>, s: string) => w.find(s).element as HTMLElement

describe('padding', () => {
  const size = { width: 800, height: 600 }
  it('is per side, as a fraction, px or %, and leaves a tenth of the view at least', () => {
    expect(resolvePadding(0.1, size, 0)).toEqual({ left: 80, right: 80, top: 60, bottom: 60 })
    expect(resolvePadding('24px', size, 0)).toEqual({ left: 24, right: 24, top: 24, bottom: 24 })
    expect(resolvePadding({ right: '240px', top: '10%' }, size, 0.05)).toEqual({ left: 40, right: 240, top: 60, bottom: 30 })
    const big = resolvePadding(0.6, size, 0)
    expect(big.left).toBeCloseTo(360)
    expect(big.right).toBeCloseTo(360)
  })
  it('fitView with a padding of 0.6 still gets closer to one node', async () => {
    const w = await flow({ nodes: [N('a', 0, 0), N('b', 5000, 0)] })
    api(w).fitView({ nodes: ['a'], padding: 0.6, animate: false })
    // The 80 px left over 180 of node
    expect(view(w).zoom).toBeCloseTo(80 / 180)
  })
  it('centers in what a panel leaves free, with fitView and setCenter', async () => {
    const w = await flow()
    api(w).fitView({ nodes: ['a'], padding: { left: 0, top: 0, bottom: 0, right: '220px' }, maxZoom: 1, animate: false })
    expect(view(w)).toEqual({ zoom: 1, x: 290 - 90, y: 300 - 30 })
    api(w).setCenter(0, 0, { zoom: 2, padding: { right: '220px' }, animate: false })
    expect(view(w)).toEqual({ zoom: 2, x: 290, y: 300 })
    api(w).setCenter(0, 0, { animate: false })
    expect(view(w)).toEqual({ zoom: 2, x: 400, y: 300 })
  })
  it('the fit button and ! use the padding of fitOptions; fitView() from code does not', async () => {
    const w = await flow({ minZoom: 1, maxZoom: 1, fitOptions: { padding: { right: '400px', left: 0 } } }, { default: () => h(MFlowControls) })
    const center = () => 480 / 2 + view(w).x
    await w.find('[aria-label="Fit view"], .m3-flow-controls button:nth-child(3)').trigger('click')
    await vi.waitFor(() => expect(center()).toBeCloseTo(200))
    api(w).fitView({ animate: false })
    expect(center()).toBeCloseTo(400)
    await w.trigger('keydown', { key: '!' })
    await vi.waitFor(() => expect(center()).toBeCloseTo(200))
  })
})

describe('pointer enter and leave', () => {
  const log = (w: ReturnType<typeof mount>) => Object.entries(w.emitted()).filter(([k]) => /-pointer(enter|leave)$/.test(k)).flatMap(([k, v]) => (v as unknown[][]).map((a) => `${k}:${(a[0] as { id: string }).id}`)).sort()
  it('the innermost node wins, and its group is told again on the way back', async () => {
    const w = await flow({ nodes: [N('g', 0, 0, { type: 'group' }), N('c', 20, 40, { parentId: 'g' })], edges: [] })
    pointer(q(w, '[data-flow-node="g"]'), 'pointerover')
    expect(log(w)).toEqual(['node-pointerenter:g'])
    pointer(q(w, '[data-flow-node="c"]'), 'pointerover')
    pointer(q(w, '[data-flow-node="g"]'), 'pointerover')
    pointer(w.element, 'pointerleave')
    expect(log(w)).toEqual(['node-pointerenter:c', 'node-pointerenter:g', 'node-pointerenter:g', 'node-pointerleave:c', 'node-pointerleave:g', 'node-pointerleave:g'])
  })
  it('edges too, their label included, once', async () => {
    const w = await flow({ edges: [{ id: 'e1', source: 'a', target: 'b', label: 'x' }] })
    pointer(q(w, 'g[data-flow-edge="e1"] path'), 'pointerover')
    pointer(q(w, '.m3-flow-edge-label span'), 'pointerover')
    expect(log(w)).toEqual(['edge-pointerenter:e1'])
  })
  it('nothing while a node is dragged; what is under the pointer once it ends', async () => {
    const w = await flow()
    vi.useFakeTimers()
    const [a, b] = [q(w, '[data-flow-node="a"]'), q(w, '[data-flow-node="b"]')]
    document.elementFromPoint = () => b
    pointer(a, 'pointerover')
    pointer(a, 'pointerdown', 90, 30)
    pointer(window, 'pointermove', 190, 30)
    pointer(b, 'pointerover', 190, 30)
    expect(log(w)).toEqual(['node-pointerenter:a'])
    pointer(window, 'pointerup', 190, 30)
    vi.advanceTimersByTime(150)
    expect(log(w)).toEqual(['node-pointerenter:a', 'node-pointerenter:b', 'node-pointerleave:a'])
  })
})

describe('edges', () => {
  const three = (over: Partial<FlowEdge>) => ({ edges: [{ id: 'e1', source: 'a', target: 'b', label: 'x', ...over }] })
  it('quiet fades the edge and its label and stands still, unless selected', async () => {
    const w = await flow(three({ emphasis: 'quiet', animated: true }))
    expect(q(w, 'g.m3-flow-edge').dataset.emphasis).toBe('quiet')
    expect(q(w, '.m3-flow-edge-label').dataset.emphasis).toBe('quiet')
    expect(w.find('.m3-flow-edge-animated').exists()).toBe(false)
    await w.setProps({ selection: { nodes: [], edges: ['e1'] } })
    expect(q(w, 'g.m3-flow-edge').dataset.emphasis).toBeUndefined()
  })
  it('strong is thicker and drawn over the rest, back in its place while selected', async () => {
    const w = await flow(three({ emphasis: 'strong' }))
    expect(q(w, '.m3-flow-edges-strong .m3-flow-edge-line').style.strokeWidth).toBe('3.5px')
    expect(q(w, 'g.m3-flow-edge > .m3-flow-edge-line').style.visibility).toBe('hidden')
    await w.setProps({ selection: { nodes: [], edges: ['e1'] } })
    expect(w.find('.m3-flow-edges-strong').exists()).toBe(false)
    expect(q(w, 'g.m3-flow-edge > .m3-flow-edge-line').style.visibility).toBe('')
  })
  it('dots take their gap and time from flowDensity and flowSpeed; a negative speed runs back', async () => {
    const w = await flow(three({ animated: 'dots', flowDensity: 5, flowSpeed: -40 }))
    const s = q(w, '.m3-flow-edge-dots')
    expect(s.getAttribute('style')).toContain('0.01 19.99')
    expect(s.style.getPropertyValue('--m3-flow-gap')).toBe('20px')
    expect(s.style.getPropertyValue('--m3-flow-duration')).toBe('500ms')
    expect(s.classList.contains('m3-flow-edge-reverse')).toBe(true)
  })
  it('dashes keep their pace without flowSpeed', async () => {
    const w = await flow(three({ animated: true }))
    expect(q(w, '.m3-flow-edge-animated').style.getPropertyValue('--m3-flow-duration')).toBe('400ms')
  })
})

describe('routing="avoid"', () => {
  const nodes = [N('a', 0, 0), N('wall', 300, 0), N('b', 600, 0)]
  const edges: FlowEdge[] = [{ id: 'e1', source: 'a', target: 'b', type: 'step' }]
  const ys = (d: string) => [...d.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]))
  it('goes around a node, again when it moves, and leaves an edge with a route alone', async () => {
    const w = await flow({ nodes, edges, routing: 'avoid' })
    const d = () => w.find('.m3-flow-edge path').attributes('d')!
    expect(ys(d()).some((y) => y >= 80 || y <= -20)).toBe(true)
    await w.setProps({ nodes: [nodes[0], N('wall', 300, 400), nodes[2]] })
    await nextTick()
    expect(new Set(ys(d()))).toEqual(new Set([30]))
    await w.setProps({ nodes, edges: [{ ...edges[0], route: [250, 200, 580] }] })
    await nextTick()
    expect(ys(d())).toContain(200)
  })
  it('is off by default', async () => {
    const w = await flow({ nodes, edges })
    expect(new Set(ys(w.find('.m3-flow-edge path').attributes('d')!))).toEqual(new Set([30]))
  })
  it("doesn't avoid the group an end is in", async () => {
    const w = await flow({ nodes: [N('g', 0, 0, { type: 'group', width: 300, height: 200 }), N('a', 20, 40, { parentId: 'g' }), N('b', 600, 40)], edges, routing: 'avoid' })
    expect(new Set(ys(w.find('.m3-flow-edge path').attributes('d')!))).toEqual(new Set([70]))
  })
})

describe('levels', () => {
  it('changes at its zooms, with some slack on the way back', () => {
    expect(levelFor(0.1, false, undefined)).toBe('near')
    expect(levelFor(0.39, true, 'mid')).toBe('far')
    expect(levelFor(0.41, true, 'far')).toBe('far')
    expect(levelFor(0.41, true, 'mid')).toBe('mid')
    expect(levelFor(0.75, true, 'mid')).toBe('near')
    expect(levelFor(0.5, { mid: 0.45, far: 0.2 }, undefined)).toBe('near')
  })
  it('reaches the slots and MFlowNode, which keeps its detail in place', async () => {
    const w = await flow({ levels: true, viewport: { x: 0, y: 0, zoom: 0.5 }, nodes: [N('a', 0, 0, { data: { label: 'A', icon: 'bolt', status: 'success' } }), N('b', 300, 0, { type: 'own' })] }, { 'node-own': ({ level }: { level: string }) => h('i', level) })
    expect(w.find('i').text()).toBe('mid')
    expect(w.find('.m3-flow-card-glance').text()).toContain('A')
    expect(w.find('.m3-flow-card-detail').exists()).toBe(true)
    await w.setProps({ viewport: { x: 0, y: 0, zoom: 0.3 } })
    expect(w.find('i').text()).toBe('far')
    expect(w.find('.m3-flow-card-glance').text()).not.toContain('A')
    expect(w.find('.m3-flow-card-glance .bg-success').exists()).toBe(true)
    await w.setProps({ levels: false })
    expect(w.find('i').text()).toBe('near')
  })
})

describe('MFlowNode expressive', () => {
  it('is off by default, on by prop or with createM3UI({ expressive })', async () => {
    expect(mount(MFlowNode, { props: { icon: 'bolt' } }).find('.m3-shape-icon').exists()).toBe(false)
    expect(mount(MFlowNode, { props: { icon: 'bolt', expressive: true } }).find('.m3-shape-icon').exists()).toBe(true)
    expect(mount(MFlowNode, { props: { icon: 'bolt' }, global: { plugins: [createM3UI({ expressive: true })] } }).find('.m3-shape-icon').exists()).toBe(true)
  })
})

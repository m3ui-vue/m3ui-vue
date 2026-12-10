import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MFlow from '../components/MFlow.vue'
import MFlowMinimap from '../components/MFlowMinimap.vue'
import type { FlowNode, FlowViewport } from '../composables/useFlow'

beforeEach(() => {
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

describe('MFlowMinimap', () => {
  it('holds its framing during a drag, and fits the flow again after it', async () => {
    const w: any = mount(MFlow, {
      props: {
        nodes: [N('a', 0, 0), N('b', 300, 0)],
        edges: [],
        animate: false,
        viewport: { x: 0, y: 0, zoom: 1 },
        'onUpdate:viewport': (v: FlowViewport) => w.setProps({ viewport: v }),
        'onUpdate:nodes': (v: FlowNode[]) => w.setProps({ nodes: v }),
      },
      slots: { default: () => h(MFlowMinimap) },
      attachTo: document.body,
    })
    await flushPromises()
    await nextTick()
    const svg = w.find('.m3-flow-minimap svg').element as SVGSVGElement
    const viewBox = () => svg.getAttribute('viewBox')!.split(' ').map(Number)
    const before = viewBox()
    const ev = (type: string, x: number, y: number) => svg.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1 }))
    ev('pointerdown', 20, 14)
    await flushPromises()
    ev('pointermove', 30, 20)
    await flushPromises()
    // Frozen while dragging, so the point under the pointer doesn't slide
    expect(viewBox()).toEqual(before)
    ev('pointerup', 30, 20)
    await flushPromises()
    // A node far away: the minimap widens to show it
    await w.setProps({ nodes: [N('a', 0, 0), N('b', 300, 0), N('c', 5000, 0)] })
    await flushPromises()
    await nextTick()
    const after = viewBox()
    expect(after[0]! + after[2]!).toBeGreaterThan(5000)
    w.unmount()
  })
})

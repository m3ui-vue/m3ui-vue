import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MFlow from '../components/MFlow.vue'
import MFlowHandle from '../components/MFlowHandle.vue'
import { createM3UI } from '../plugin'
import type { FlowNode } from '../composables/useFlow'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const N = (id: string, extra: Partial<FlowNode> = {}): FlowNode => ({ id, type: 'custom', position: { x: 0, y: 0 }, data: {}, ...extra })

async function flowWith(slot: string, props: Record<string, unknown> = {}, nodes = [N('a')]) {
  const w = mount(MFlow, {
    props: { nodes, edges: [], animate: false, ...props },
    slots: { 'node-custom': `<template #node-custom>${slot}</template>` },
    global: { components: { MFlowHandle } },
    attachTo: document.body,
  })
  await flushPromises()
  return w
}
const handles = (w: ReturnType<typeof mount>) => w.findAll('.m3-flow-handle')

describe('MFlowHandle', () => {
  it('a source sits on the right and a target on the left in a horizontal flow', async () => {
    const w = await flowWith('<MFlowHandle type="target" /><MFlowHandle type="source" />')
    const [t, s] = handles(w)
    expect(t!.attributes('data-flow-handle')).toBe('target')
    expect(t!.classes()).toContain('left-0')
    expect(s!.attributes('data-flow-handle')).toBe('source')
    expect(s!.classes()).toContain('right-0')
    expect(s!.attributes('aria-hidden')).toBe('true')
  })

  it('a vertical flow puts them at the bottom and top', async () => {
    const w = await flowWith('<MFlowHandle type="target" /><MFlowHandle type="source" />', { direction: 'vertical' })
    const [t, s] = handles(w)
    expect(t!.classes()).toContain('top-0')
    expect(s!.classes()).toContain('bottom-0')
  })

  it('position picks the side; auto sits in the middle', async () => {
    const w = await flowWith('<MFlowHandle position="bottom" /><MFlowHandle position="auto" />')
    const [b, a] = handles(w)
    expect(b!.classes()).toContain('bottom-0')
    expect(a!.classes()).toEqual(expect.arrayContaining(['top-1/2', 'left-1/2']))
  })

  it('carries its id', async () => {
    const w = await flowWith('<MFlowHandle id="out-1" />')
    expect(handles(w)[0]!.attributes('data-handle-id')).toBe('out-1')
  })

  it('is connectable unless the handle, the node or the flow says no', async () => {
    const yes = await flowWith('<MFlowHandle />')
    expect(handles(yes)[0]!.attributes('data-flow-connectable')).toBe('true')
    yes.unmount()
    const own = await flowWith('<MFlowHandle :connectable="false" />')
    expect(handles(own)[0]!.attributes('data-flow-connectable')).toBe('false')
    own.unmount()
    const flowOff = await flowWith('<MFlowHandle />', { nodesConnectable: false })
    expect(handles(flowOff)[0]!.attributes('data-flow-connectable')).toBe('false')
    flowOff.unmount()
    const nodeOff = await flowWith('<MFlowHandle />', {}, [N('a', { connectable: false })])
    expect(handles(nodeOff)[0]!.attributes('data-flow-connectable')).toBe('false')
  })

  it('outside a flow it still renders, inert', () => {
    const w = mount(MFlowHandle)
    expect(w.classes()).toContain('m3-flow-handle')
    expect(w.attributes('data-flow-connectable')).toBe('false')
  })

  it('expressive: off by default, on by prop, app-wide or from an expressive node', async () => {
    const bar = '.m3-flow-handle-bar'
    expect(mount(MFlowHandle).find(bar).exists()).toBe(false)
    expect(mount(MFlowHandle, { props: { expressive: true } }).find(bar).exists()).toBe(true)
    expect(mount(MFlowHandle, { global: { plugins: [createM3UI({ expressive: true })] } }).find(bar).exists()).toBe(true)
    const w = mount(MFlow, { props: { nodes: [{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } }], edges: [], animate: false }, global: { plugins: [createM3UI({ defaults: { MFlowNode: { expressive: true } } })] }, attachTo: document.body })
    await flushPromises()
    expect(w.findAll(bar)).toHaveLength(2)
  })

  it('expressive: a bar along its side that turns into a shape while a connection leaves from it', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion'), media: q, addEventListener() {}, removeEventListener() {} }))
    const w = await flowWith('<MFlowHandle expressive /><MFlowHandle id="b" position="bottom" expressive />')
    const [right, bottom] = handles(w)
    const bar = (h: typeof right) => (h!.find('.m3-flow-handle-bar').element as HTMLElement).style
    const shape = (h: typeof right) => (h!.find('.m3-flow-handle-shape').element as HTMLElement).style.transform
    expect([bar(right).width, bar(right).height]).toEqual(['6px', '14px'])
    expect([bar(bottom).width, bar(bottom).height]).toEqual(['14px', '6px'])
    expect(shape(right)).toBe('scale(0)')
    // The measured box is the plain dot's, whatever is drawn in it
    expect(right!.classes()).toContain('size-2.5')
    right!.element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 30 }))
    await flushPromises()
    expect(shape(right)).toBe('scale(1)')
    expect(shape(bottom)).toBe('scale(0)')
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 180, clientY: 30 }))
    await flushPromises()
    expect(shape(right)).toBe('scale(0)')
    vi.unstubAllGlobals()
  })
})

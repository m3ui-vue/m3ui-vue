import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import MFlow from '../components/MFlow.vue'
import MFlowNode from '../components/MFlowNode.vue'
import { useFlowNode } from '../composables/useFlow'
import type { FlowNode } from '../composables/useFlow'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(180)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = (x: number, y: number, w: number, hh: number) => ({ left: x, top: y, x, y, width: w, height: hh, right: x + w, bottom: y + hh, toJSON() {} }) as DOMRect
    return this.classList.contains('m3-flow') ? r(0, 0, 800, 600) : r(0, 0, 0, 0)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const pointer = (el: EventTarget, type: string, x: number, y: number) =>
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 }))

const nodes = (): FlowNode[] => [
  { id: 'a', type: 'card', position: { x: 0, y: 0 }, data: { label: 'Start', sub: 'Trigger' } },
  { id: 'b', type: 'card', position: { x: 300, y: 0 }, data: { label: 'End', sub: 'Action' } },
]

async function flow(props: Record<string, unknown> = {}, nodeProps: Record<string, unknown> = {}) {
  const seen: Record<string, ReturnType<typeof useFlowNode>> = {}
  const Status = defineComponent({
    props: { id: String },
    setup(p) {
      seen[p.id!] = useFlowNode()
      return () => h('button', { class: 'status' }, 'menu')
    },
  })
  const w: any = mount(MFlow, {
    props: { nodes: nodes(), edges: [], animate: false, 'onUpdate:selection': (v: unknown) => w.setProps({ selection: v }), ...props },
    slots: {
      'node-card': ({ node, data }: { node: FlowNode; data: { label: string; sub: string } }) =>
        h(MFlowNode, { label: data.label, subtitle: data.sub, icon: 'bolt', ...nodeProps }, { trailing: () => h(Status, { id: node.id }) }),
    },
    attachTo: document.body,
  })
  await flushPromises()
  await nextTick()
  return { w, seen }
}

describe('MFlowNode', () => {
  it('renders its label, subtitle and icon, with a handle each side of the flow direction', async () => {
    const { w } = await flow()
    const card = w.find('[data-flow-node="a"] .m3-flow-card')
    expect(card.text()).toContain('Start')
    expect(card.text()).toContain('Trigger')
    expect(card.find('.bg-primary-container .material-symbols-outlined').text()).toBe('bolt')
    const target = card.find('[data-flow-handle="target"]')
    const source = card.find('[data-flow-handle="source"]')
    expect(target.classes()).toContain('left-0')
    expect(source.classes()).toContain('right-0')
  })

  it('vertical flows put the handles top and bottom; the node\'s own positions win', async () => {
    const { w } = await flow({ direction: 'vertical' })
    const card = w.find('[data-flow-node="a"] .m3-flow-card')
    expect(card.find('[data-flow-handle="target"]').classes()).toContain('top-0')
    expect(card.find('[data-flow-handle="source"]').classes()).toContain('bottom-0')
    w.unmount()
    const own = await flow({}, { targetPosition: 'top', sourcePosition: 'bottom' })
    expect(own.w.find('[data-flow-node="a"] [data-flow-handle="source"]').classes()).toContain('bottom-0')
  })

  it('handles: "source" / "none" draw fewer handles', async () => {
    const { w } = await flow({}, { handles: 'source' })
    expect(w.findAll('[data-flow-node="a"] [data-flow-handle]').map((x: any) => x.attributes('data-flow-handle'))).toEqual(['source'])
    w.unmount()
    const none = await flow({}, { handles: 'none' })
    expect(none.w.findAll('[data-flow-node="a"] [data-flow-handle]')).toHaveLength(0)
  })

  it('gets the selected outline; useFlowNode gives slot content its node and state', async () => {
    const { w, seen } = await flow()
    expect(seen.a!.node.value.id).toBe('a')
    expect(seen.a!.selected.value).toBe(false)
    pointer(w.find('[data-flow-node="a"]').element, 'pointerdown', 10, 10)
    pointer(window, 'pointerup', 10, 10)
    await nextTick()
    expect(seen.a!.selected.value).toBe(true)
    expect(w.find('[data-flow-node="a"] .m3-flow-card').classes()).toContain('ring-primary')
    expect(w.find('[data-flow-node="b"] .m3-flow-card').classes()).not.toContain('ring-primary')
  })

  it('trailing content is marked so pressing it never drags the node', async () => {
    const { w } = await flow()
    const trailing = w.find('[data-flow-node="a"] .status')
    expect(trailing.element.closest('[data-flow-nodrag]')).not.toBeNull()
  })

  it('outside a flow it renders as a plain card, without handles; useFlowNode is null', () => {
    let state: unknown = 'unset'
    const Probe = defineComponent({ setup() { state = useFlowNode(); return () => null } })
    const w = mount(MFlowNode, { props: { label: 'Alone', variant: 'filled' }, slots: { default: () => h(Probe) } })
    expect(w.text()).toContain('Alone')
    expect(w.classes()).toContain('bg-surface-container-highest')
    expect(w.find('[data-flow-handle]').exists()).toBe(false)
    expect(state).toBeNull()
  })
})

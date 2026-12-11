import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref, type PropType } from 'vue'
import MConnectionLayer from '../components/MConnectionLayer.vue'
import MConnectionPort from '../components/MConnectionPort.vue'
import { acceptsKind, checkConnection, orient, type ConnectionPortInfo, type PortConnection } from '../composables/_connections'

// happy-dom has no layout: the layer is 600×400 at the page's corner, each port a 10×10 dot centered where POS says
const POS: Record<string, [number, number]> = { a: [100, 50], b: [100, 150], x: [400, 50], y: [400, 150], z: [400, 250] }
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = (x: number, y: number, w: number, hh: number) => ({ left: x, top: y, x, y, width: w, height: hh, right: x + w, bottom: y + hh, toJSON() {} }) as DOMRect
    if (this.classList.contains('m3-connection-layer')) return r(0, 0, 600, 400)
    const id = (this as HTMLElement).dataset?.connectionPort
    if (id && POS[id]) return r(POS[id]![0] - 5, POS[id]![1] - 5, 10, 10)
    return r(0, 0, 0, 0)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('dir')
})

type PortProps = { id: string; type?: 'source' | 'target' | 'both'; kind?: string; accepts?: string | string[]; max?: number; group?: string; connectable?: boolean; label?: string; position?: string }
const DEFAULT_PORTS: PortProps[] = [
  { id: 'a', type: 'source', label: 'Name', kind: 'text' },
  { id: 'b', type: 'source', label: 'Age', kind: 'number' },
  { id: 'x', type: 'target', label: 'Full name', kind: 'text' },
  { id: 'y', type: 'target', label: 'Years', kind: 'number', max: 1 },
]

function setup(opts: { ports?: PortProps[]; connections?: PortConnection[]; props?: Record<string, unknown> } = {}) {
  const model = ref<PortConnection[]>(opts.connections ?? [])
  const Host = defineComponent({
    props: { ports: { type: Array as PropType<PortProps[]>, required: true } },
    setup(p, { slots }) {
      return () => h(MConnectionLayer, {
        modelValue: model.value,
        'onUpdate:modelValue': (v: PortConnection[]) => (model.value = v),
        ...opts.props,
      }, { default: () => p.ports.map((pp) => h('div', { class: 'relative', key: pp.id }, [h(MConnectionPort, pp as any)])), ...slots })
    },
  })
  const w = mount(Host, { props: { ports: opts.ports ?? DEFAULT_PORTS }, attachTo: document.body })
  return { w, model, layer: () => w.findComponent(MConnectionLayer) }
}
const port = (w: ReturnType<typeof mount>, id: string) => w.find(`[data-connection-port="${id}"]`).element as HTMLElement
function pointer(target: EventTarget, type: string, x: number, y: number, pointerType = 'mouse') {
  target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType, bubbles: true, cancelable: true }))
}
async function dragPort(w: ReturnType<typeof mount>, from: string, to: [number, number]) {
  const [fx, fy] = POS[from]!
  pointer(port(w, from), 'pointerdown', fx, fy)
  pointer(window, 'pointermove', fx + 20, fy)
  pointer(window, 'pointermove', to[0], to[1])
  await nextTick()
}
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

describe('connection rules', () => {
  const P = (p: Partial<ConnectionPortInfo> & { id: string }): ConnectionPortInfo => ({ type: 'both', max: Infinity, connectable: true, label: p.id, side: 'auto', ...p })
  it('pairs complementary types and orients the wire', () => {
    expect(orient(P({ id: 'a', type: 'source' }), P({ id: 'b', type: 'source' }))).toBeNull()
    expect(orient(P({ id: 'a', type: 'target' }), P({ id: 'b', type: 'target' }))).toBeNull()
    const r = orient(P({ id: 't', type: 'target' }), P({ id: 's', type: 'source' }))!
    expect([r.source.id, r.target.id]).toEqual(['s', 't'])
    // A 'both' port a wire is drawn from is its source
    const both = orient(P({ id: 'j1' }), P({ id: 'j2' }))!
    expect([both.source.id, both.target.id]).toEqual(['j1', 'j2'])
    expect(orient(P({ id: 'a' }), P({ id: 'a' }))).toBeNull()
    expect(orient(P({ id: 'a', group: 'card' }), P({ id: 'b', group: 'card' }))).toBeNull()
  })
  it('kinds: own kind, accepted kinds, any', () => {
    expect(acceptsKind(P({ id: 't', kind: 'number' }), 'number')).toBe(true)
    expect(acceptsKind(P({ id: 't', kind: 'number' }), 'text')).toBe(false)
    expect(acceptsKind(P({ id: 't', kind: 'number', accepts: ['text'] }), 'text')).toBe(true)
    expect(acceptsKind(P({ id: 't', kind: 'number', accepts: ['*'] }), 'audio')).toBe(true)
    expect(acceptsKind(P({ id: 't' }), 'audio')).toBe(true)
    expect(acceptsKind(P({ id: 't', kind: 'number' }), undefined)).toBe(true)
  })
  it('no duplicates (either way), max per port, then the consumer rule', () => {
    const a = P({ id: 'a' })
    const b = P({ id: 'b', max: 1 })
    const c = P({ id: 'c' })
    expect(checkConnection(a, b, [])!.valid).toBe(true)
    expect(checkConnection(b, a, [{ source: 'a', target: 'b' }])!.valid).toBe(false)
    expect(checkConnection(c, b, [{ source: 'a', target: 'b' }])!.valid).toBe(false)
    expect(checkConnection(a, c, [], (conn) => conn.target !== 'c')!.valid).toBe(false)
    expect(checkConnection(a, P({ id: 'off', connectable: false }), [])).toBeNull()
  })
})

describe('MConnectionLayer', () => {
  it('draws a wire per connection between its ports, labelled by their labels', async () => {
    const { w } = setup({ connections: [{ source: 'a', target: 'x' }, { source: 'b', target: 'missing' }] })
    await flushPromises()
    const wires = w.findAll('[data-connection-wire]')
    expect(wires).toHaveLength(1)
    expect(wires[0]!.attributes('aria-label')).toBe('Connection from Name to Full name')
    // A source sits on its box's end side, so its wire leaves to the right
    expect(wires[0]!.find('.m3-connection-wire-line').attributes('d')).toMatch(/^M ?100,? ?50/)
    expect(port(w, 'a').getAttribute('aria-label')).toBe('Name')
  })

  it('drags a wire from a port to a compatible one and connects them', async () => {
    const { w, model, layer } = setup()
    await flushPromises()
    await dragPort(w, 'a', [395, 55])
    expect(w.find('.m3-connection-preview').exists()).toBe(true)
    // While drawing: the source is picked, the valid target highlighted, the wrong kind not
    expect(port(w, 'x').className).toContain('bg-primary')
    expect(port(w, 'y').className).not.toContain('bg-primary-container')
    pointer(window, 'pointerup', 395, 55)
    await nextTick()
    expect(model.value).toEqual([{ id: 'a->x', source: 'a', target: 'x' }])
    expect(layer().emitted('connect')![0]).toEqual([{ id: 'a->x', source: 'a', target: 'x' }])
    expect(layer().emitted('connect-start')![0]).toEqual([{ port: 'a' }])
    expect(layer().emitted('connect-end')![0]).toEqual([{ connection: { id: 'a->x', source: 'a', target: 'x' } }])
    expect(w.find('.m3-connection-preview').exists()).toBe(false)
  })

  it("won't connect to a port of the wrong kind, a full one, or one too far away", async () => {
    const { w, model, layer } = setup({ connections: [{ source: 'b', target: 'y' }] })
    await flushPromises()
    await dragPort(w, 'a', [400, 150])
    expect(port(w, 'y').className).toContain('border-error')
    pointer(window, 'pointerup', 400, 150)
    await dragPort(w, 'a', [300, 300])
    pointer(window, 'pointerup', 300, 300)
    await nextTick()
    expect(model.value).toHaveLength(1)
    expect(layer().emitted('connect')).toBeUndefined()
    expect(layer().emitted('connect-end')!.map((e) => (e[0] as { connection: unknown }).connection)).toEqual([null, null])
  })

  it('drawn from a target, the wire still runs source → target', async () => {
    const { w, model } = setup()
    await flushPromises()
    await dragPort(w, 'x', [102, 48])
    pointer(window, 'pointerup', 102, 48)
    await nextTick()
    expect(model.value).toEqual([{ id: 'a->x', source: 'a', target: 'x' }])
  })

  it('tap one port, then another: connected (touch friendly)', async () => {
    const { w, model } = setup()
    await flushPromises()
    pointer(port(w, 'b'), 'pointerdown', 100, 150, 'touch')
    pointer(window, 'pointerup', 101, 151, 'touch')
    await nextTick()
    expect(port(w, 'b').getAttribute('aria-pressed')).toBe('true')
    pointer(port(w, 'y'), 'pointerdown', 400, 150, 'touch')
    pointer(window, 'pointerup', 400, 150, 'touch')
    await nextTick()
    expect(model.value).toEqual([{ id: 'b->y', source: 'b', target: 'y' }])
    expect(port(w, 'b').getAttribute('aria-pressed')).toBe('false')
  })

  it('keyboard: Enter picks, Enter on the other end connects; announced', async () => {
    const { w, model } = setup()
    await flushPromises()
    key(port(w, 'a'), 'Enter')
    await flushPromises()
    expect(w.find('[aria-live]').text()).toContain('Name picked')
    // The wrong kind: announced, still picked
    key(port(w, 'y'), 'Enter')
    await flushPromises()
    expect(w.find('[aria-live]').text()).toBe("Name can't connect to Years")
    key(port(w, 'x'), ' ')
    await flushPromises()
    expect(model.value).toEqual([{ id: 'a->x', source: 'a', target: 'x' }])
    expect(w.find('[aria-live]').text()).toBe('Connected Name to Full name')
  })

  it('Escape cancels a picked port; the same port again cancels too', async () => {
    const { w } = setup()
    await flushPromises()
    key(port(w, 'a'), 'Enter')
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(port(w, 'a').getAttribute('aria-pressed')).toBe('false')
    expect(w.find('[aria-live]').text()).toBe('Connection cancelled')
    key(port(w, 'b'), 'Enter')
    key(port(w, 'b'), 'Enter')
    await nextTick()
    expect(port(w, 'b').getAttribute('aria-pressed')).toBe('false')
  })

  it('a wire: selected on focus, removed with Delete or its delete button', async () => {
    const { w, model, layer } = setup({ connections: [{ id: 'w1', source: 'a', target: 'x' }, { id: 'w2', source: 'b', target: 'y' }] })
    await flushPromises()
    const wire = w.find('[data-connection-wire="w1"]')
    expect(wire.attributes('tabindex')).toBe('0')
    await wire.trigger('focus')
    expect(wire.attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-connection-delete]').exists()).toBe(true)
    key(wire.element, 'Delete')
    await flushPromises()
    expect(model.value.map((c) => c.id)).toEqual(['w2'])
    expect(layer().emitted('disconnect')![0]).toEqual([{ id: 'w1', source: 'a', target: 'x' }])
    expect(w.find('[aria-live]').text()).toBe('Disconnected Name from Full name')
    await w.find('[data-connection-wire="w2"]').trigger('click')
    await w.find('[data-connection-delete]').trigger('click')
    expect(model.value).toEqual([])
  })

  it('Delete on a port removes its wires; undeletable wires stay', async () => {
    const ports: PortProps[] = [{ id: 'a', type: 'both' }, { id: 'x', type: 'both' }, { id: 'y', type: 'both' }]
    const { w, model } = setup({ ports, connections: [{ id: '1', source: 'a', target: 'x' }, { id: '2', source: 'a', target: 'y' }, { id: '3', source: 'x', target: 'y', deletable: false }] })
    await flushPromises()
    key(port(w, 'a'), 'Delete')
    key(port(w, 'y'), 'Delete')
    await nextTick()
    expect(model.value.map((c) => c.id)).toEqual(['3'])
    expect(w.find('[data-connection-wire="3"]').attributes('tabindex')).toBeUndefined()
  })

  it('group: ports of one card never connect to each other', async () => {
    const ports: PortProps[] = [{ id: 'a', type: 'both', group: 'card1' }, { id: 'b', type: 'both', group: 'card1' }, { id: 'x', type: 'both' }]
    const { w, model } = setup({ ports })
    await flushPromises()
    key(port(w, 'a'), 'Enter')
    key(port(w, 'b'), 'Enter')
    key(port(w, 'x'), 'Enter')
    await nextTick()
    expect(model.value).toEqual([{ id: 'a->x', source: 'a', target: 'x' }])
  })

  it('disabled: no drawing, no deleting', async () => {
    const { w, model } = setup({ connections: [{ id: 'w1', source: 'a', target: 'x' }], props: { disabled: true } })
    await flushPromises()
    await dragPort(w, 'b', [400, 150])
    pointer(window, 'pointerup', 400, 150)
    key(port(w, 'b'), 'Enter')
    key(port(w, 'y'), 'Enter')
    key(w.find('[data-connection-wire]').element, 'Delete')
    await nextTick()
    expect(model.value.map((c) => c.id)).toEqual(['w1'])
  })

  it('a port that is not connectable is dimmed and skipped', async () => {
    const ports = DEFAULT_PORTS.map((p) => (p.id === 'x' ? { ...p, connectable: false } : p))
    const { w, model } = setup({ ports })
    await flushPromises()
    expect(port(w, 'x').getAttribute('tabindex')).toBe('-1')
    expect(port(w, 'x').getAttribute('aria-disabled')).toBe('true')
    await dragPort(w, 'a', [400, 50])
    pointer(window, 'pointerup', 400, 50)
    expect(model.value).toEqual([])
  })

  it('#wire slot draws the wire itself', async () => {
    const custom = mount(defineComponent({
      setup: () => () => h(MConnectionLayer, { modelValue: [{ source: 'a', target: 'x', color: 'tertiary' }] }, {
        default: () => DEFAULT_PORTS.map((p) => h(MConnectionPort, p as any)),
        wire: ({ path, color }: { path: string; color: string }) => h('path', { class: 'my-wire', d: path, stroke: color }),
      }),
    }), { attachTo: document.body })
    await flushPromises()
    expect(custom.find('.my-wire').attributes('stroke')).toBe('var(--color-tertiary)')
    expect(custom.find('.m3-connection-wire-line').exists()).toBe(false)
  })

  it('RTL: a source on its end side sits on the left and its wire leaves leftwards', async () => {
    document.documentElement.setAttribute('dir', 'rtl')
    const { w } = setup({ connections: [{ source: 'a', target: 'x' }] })
    await flushPromises()
    expect(port(w, 'a').className).toContain('end-0')
    const d = w.find('.m3-connection-wire-line').attributes('d')!
    // Bezier: M sx,sy C c1x,c1y ...: the first control point is left of the source
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number)
    expect(nums[2]!).toBeLessThan(100)
  })

  it('wires below the content when asked', async () => {
    const { w } = setup({ props: { wires: 'below' } })
    await flushPromises()
    expect(w.find('svg').classes()).toContain('-z-10')
  })
})

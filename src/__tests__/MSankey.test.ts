import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MSankey from '../components/MSankey.vue'

// happy-dom has no layout
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 400 })
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 320 })

const links = [
  { source: 'coal', target: 'power', value: 30 },
  { source: 'gas', target: 'power', value: 20 },
  { source: 'power', target: 'homes', value: 35 },
  { source: 'power', target: 'loss', value: 15 },
]
const nodes = [{ id: 'coal', label: 'Coal' }, { id: 'gas', label: 'Gas' }, { id: 'power', label: 'Power plants' }, { id: 'homes', label: 'Homes' }, { id: 'loss', label: 'Losses', color: 'error' }]

let w: VueWrapper
const make = (props: Record<string, unknown> = {}, slots = {}) => (w = mount(MSankey, { props: { links, nodes, ...props }, slots, attachTo: document.body }))
const node = (label: string) => w.findAll('[data-sankey-node]').find((n) => n.attributes('aria-label')!.startsWith(label))!
const link = (text: string) => w.findAll('[data-sankey-link]').find((n) => n.attributes('aria-label')!.includes(text))!
const focused = () => document.activeElement?.getAttribute('aria-label')
const key = (k: string, o = {}) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }))
afterEach(() => {
  w?.unmount()
  vi.useRealTimers()
})

describe('MSankey', () => {
  it('draws nodes and links, named for screen readers, as one tab stop', () => {
    make()
    expect(w.attributes('role')).toBe('group')
    expect(w.attributes('aria-label')).toBe('Flow diagram. Nodes: 5, links: 4')
    expect(w.findAll('[data-sankey-node]')).toHaveLength(5)
    expect(node('Power').attributes('aria-label')).toBe('Power plants: 50, In: 50, Out: 50')
    expect(link('Coal').attributes('aria-label')).toBe('Coal to Power plants: 30')
    expect(w.findAll('[tabindex="0"]')).toHaveLength(1)
    expect(w.html()).not.toContain('NaN')
  })

  it('walks the flow with the arrows', async () => {
    make()
    ;(node('Coal').element as SVGElement).focus()
    await nextTick()
    expect(w.find('[data-chart-tip]').text()).toContain('Coal')
    key('ArrowRight')
    expect(focused()).toBe('Coal to Power plants: 30')
    key('ArrowRight')
    expect(focused()).toContain('Power plants')
    key('ArrowRight')
    key('ArrowDown')
    expect(focused()).toMatch(/^Power plants to (Losses|Homes)/)
    key('ArrowLeft')
    expect(focused()).toContain('Power plants:')
    key('Home')
    key('ArrowDown')
    expect(focused()).toMatch(/^Gas:/)
    await nextTick()
    expect(w.findAll('[tabindex="0"]')).toHaveLength(1)
    key('Escape')
    await nextTick()
    expect(w.find('[data-chart-tip]').exists()).toBe(false)
  })

  it('swaps the arrows when vertical', () => {
    make({ orientation: 'vertical' })
    ;(node('Coal').element as SVGElement).focus()
    key('ArrowDown')
    expect(focused()).toBe('Coal to Power plants: 30')
  })

  it('highlights everything connected on hover', async () => {
    make()
    await node('Homes').trigger('pointerenter', { pointerType: 'mouse' })
    expect(Number(link('Power plants to Homes').attributes('opacity'))).toBeGreaterThan(0.45)
    expect(Number(link('Coal').attributes('opacity'))).toBeGreaterThan(0.45)
    expect(link('Losses').attributes('opacity')).toBe('0.12')
    expect(node('Losses').attributes('opacity')).toBe('0.3')
    expect(w.emitted('hover')![0]).toEqual([{ type: 'node', node: nodes[3] }])
    await node('Homes').trigger('pointerleave')
    expect(node('Losses').attributes('opacity')).toBe('1')
    expect(w.emitted('hover')!.at(-1)).toEqual([null])
  })

  it('colors links by source, target, gradient or one color', async () => {
    make({ nodes: [{ id: 'coal', color: 'primary' }, { id: 'power', color: 'tertiary' }], links: [links[0]] })
    const path = () => w.find('[data-sankey-link] path').attributes('fill')
    expect(path()).toMatch(/^url\(#/)
    expect(w.findAll('linearGradient')).toHaveLength(1)
    await w.setProps({ linkColor: 'source' })
    expect(path()).toBe('var(--color-primary)')
    await w.setProps({ linkColor: 'target' })
    expect(path()).toBe('var(--color-tertiary)')
    await w.setProps({ linkColor: '#abcdef' })
    expect(path()).toBe('#abcdef')
  })

  it('selects with a click and Enter only when selectable', async () => {
    make()
    await node('Coal').trigger('click')
    expect(w.emitted('select')).toBeUndefined()
    await w.setProps({ selectable: true })
    expect(node('Coal').attributes('role')).toBe('button')
    await node('Coal').trigger('click')
    expect(w.emitted('select')![0]).toEqual([{ type: 'node', node: nodes[0] }])
    expect(w.emitted('update:selected')![0]).toEqual(['coal'])
    expect(node('Coal').attributes('aria-pressed')).toBe('true')
    expect(node('Gas').attributes('opacity')).toBe('0.3')
    await node('Coal').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:selected')![1]).toEqual([null])
    await link('Gas').trigger('click')
    expect(w.emitted('select')!.at(-1)).toEqual([{ type: 'link', link: links[1] }])
  })

  it('moves a node by dragging, and Escape puts it back', async () => {
    make({ draggable: true, selectable: true })
    const el = node('Homes')
    const send = (type: string, y: number) => window.dispatchEvent(new PointerEvent(type, { clientX: 0, clientY: y, pointerId: 1 }))
    await el.trigger('pointerdown', { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 100 })
    send('pointermove', 110)
    send('pointermove', 160)
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(w.emitted('move')).toBeUndefined()

    await el.trigger('pointerdown', { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 100 })
    send('pointermove', 110)
    send('pointermove', 160)
    send('pointerup', 160)
    // The click that ends the drag doesn't pick the node
    await el.trigger('click')
    expect(w.emitted('select')).toBeUndefined()
    const [moved, at] = w.emitted('move')![0] as [unknown, number]
    expect(moved).toEqual(nodes[3])
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThanOrEqual(1)
    expect(w.emitted('update:positions')![0]).toEqual([{ homes: at }])
  })

  it('moves a node with Shift and the arrows', async () => {
    make({ draggable: true })
    expect(node('Homes').attributes('aria-description')).toBeTruthy()
    await node('Losses').trigger('keydown', { key: 'ArrowUp', shiftKey: true })
    expect(w.emitted('move')).toHaveLength(1)
  })

  it('reports cycles', async () => {
    const back = { source: 'homes', target: 'coal', value: 2 }
    make({ links: [...links, back] })
    expect(w.emitted('cycle')).toEqual([[[back]]])
    await w.setProps({ links: [...links, back] })
    expect(w.emitted('cycle')).toHaveLength(1)
  })

  it('shows the empty state, one link and huge values', async () => {
    make({ links: [], nodes: [] })
    expect(w.text()).toContain('No data')
    await w.setProps({ links: [{ source: 1, target: 2, value: 1e15 }] })
    expect(w.findAll('[data-sankey-node]')).toHaveLength(2)
    expect(w.html()).not.toContain('NaN')
  })

  it('is a picture with a list when it is not interactive', () => {
    make({ interactive: false })
    expect(w.find('[tabindex]').exists()).toBe(false)
    expect(w.find('svg').attributes('aria-hidden')).toBe('true')
    expect(w.findAll('li').map((l) => l.text())).toContain('Coal to Power plants: 30')
  })

  it('formats values and takes slots', async () => {
    make({ format: (v: number) => `${v} TWh` }, {
      node: (s: { x: number }) => h('circle', { class: 'mine', cx: s.x }),
      label: (s: { formatted: string }) => h('b', s.formatted),
      tooltip: (s: { node?: { label?: string } }) => `tip ${s.node?.label}`,
    })
    expect(w.findAll('circle.mine')).toHaveLength(5)
    expect(w.find('[data-sankey-label] b').text()).toBe('30 TWh')
    await node('Coal').trigger('pointerenter', { pointerType: 'mouse' })
    expect(w.find('[data-chart-tip]').text()).toBe('tip Coal')
  })

  it('springs to new data, and an equal inline array restarts nothing', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    make()
    await w.setProps({ links: links.map((l) => ({ ...l })) })
    expect(raf).not.toHaveBeenCalled()
    await w.setProps({ links: links.map((l) => ({ ...l, value: l.value + (l.source === 'gas' ? 30 : 0) })) })
    expect(raf).toHaveBeenCalled()
    raf.mockRestore()
  })
})

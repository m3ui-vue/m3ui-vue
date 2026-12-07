import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MMasonry from '../components/MMasonry.vue'
import MFullscreen from '../components/MFullscreen.vue'
import MMapFeatureInfo from '../components/MMapFeatureInfo.vue'
import MDrawCanvas from '../components/MDrawCanvas.vue'
import MDrawLayers from '../components/MDrawLayers.vue'
import type { DrawItem, DrawLayer } from '../composables/drawGeometry'
import type { MapIdentifyResult } from '../composables/mapAdapters'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('MMasonry', () => {
  // A ResizeObserver the test fires by hand; item heights come from data-h
  let observers: { cb: ResizeObserverCallback; els: Set<Element> }[] = []
  beforeEach(() => {
    observers = []
    vi.stubGlobal('ResizeObserver', class {
      o: { cb: ResizeObserverCallback; els: Set<Element> }
      constructor(cb: ResizeObserverCallback) { this.o = { cb, els: new Set() }; observers.push(this.o) }
      observe(el: Element) { this.o.els.add(el) }
      unobserve(el: Element) { this.o.els.delete(el) }
      disconnect() { this.o.els.clear() }
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(416)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return Number(this.dataset.h ?? 0) })
  })
  const resized = (el: Element) => observers.forEach((o) => o.els.has(el) && o.cb([{ target: el } as ResizeObserverEntry], o as unknown as ResizeObserver))

  const items = (heights: number[]) => () => heights.map((hh, i) => h('div', { 'data-h': hh, key: i }, String(i)))

  it('puts each item in the shortest column', async () => {
    wrapper = mount(MMasonry, { props: { cols: 2, gap: 'md' }, slots: { default: items([100, 50, 30]) } })
    await nextTick()
    await nextTick()
    const [a, b, c] = wrapper.findAll('[data-h]').map((x) => (x.element as HTMLElement).style)
    expect([a!.left, a!.top, a!.width]).toEqual(['0px', '0px', '200px'])
    expect([b!.left, b!.top]).toEqual(['216px', '0px'])
    // The second column is shorter (50 + gap)
    expect([c!.left, c!.top]).toEqual(['216px', '66px'])
    expect((wrapper.element as HTMLElement).style.height).toBe('100px')
  })

  it('lays out again when an item grows after the layout (an image loading)', async () => {
    wrapper = mount(MMasonry, { props: { cols: 2, gap: 'md' }, slots: { default: items([100, 50, 30]) } })
    await nextTick()
    await nextTick()
    const second = wrapper.findAll('[data-h]')[1]!.element as HTMLElement
    second.dataset.h = '200'
    resized(second)
    const third = wrapper.findAll('[data-h]')[2]!.element as HTMLElement
    // Now the first column is the shorter one
    expect([third.style.left, third.style.top]).toEqual(['0px', '116px'])
    expect((wrapper.element as HTMLElement).style.height).toBe('200px')
  })
})

describe('MFullscreen', () => {
  it('covers the viewport, or its parent without fixed', async () => {
    wrapper = mount(MFullscreen, { props: { zIndex: 70 }, slots: { default: 'Hi' } })
    const style = (wrapper.element as HTMLElement).style
    expect([style.position, style.zIndex]).toEqual(['fixed', '70'])
    await wrapper.setProps({ fixed: false })
    expect((wrapper.element as HTMLElement).style.position).toBe('absolute')
  })
})

describe('MMapFeatureInfo', () => {
  const result = (title: string, fields: MapIdentifyResult['fields']) => ({ layer: { id: title, title }, feature: {}, fields }) as unknown as MapIdentifyResult

  it('lists each result under its layer, with an empty value marked', () => {
    wrapper = mount(MMapFeatureInfo, { props: { results: [result('Parks', [{ key: 'name', label: 'Name', value: 'Central' }, { key: 'area', label: 'Area', value: '' }])] } })
    expect(wrapper.text()).toContain('Parks')
    expect(wrapper.findAll('dt').map((d) => d.text())).toEqual(['Name', 'Area'])
    expect(wrapper.findAll('dd')[0]!.text()).toBe('Central')
    expect(wrapper.findAll('dd')[1]!.find('.italic').exists()).toBe(true)
  })

  it('the value slot renders a value its own way', () => {
    wrapper = mount(MMapFeatureInfo, {
      props: { results: [result('Sites', [{ key: 'url', label: 'Web', value: 'https://a.b' }])] },
      slots: { value: ({ field }: { field: { value: string } }) => h('a', { href: field.value }, 'link') },
    })
    expect(wrapper.find('dd a').attributes('href')).toBe('https://a.b')
  })
})

describe('MDrawLayers', () => {
  function setup(layers: DrawLayer[] = [], items: DrawItem[] = []) {
    const w = mount(MDrawCanvas, {
      props: {
        modelValue: items, layers,
        'onUpdate:modelValue': (v: DrawItem[]) => w.setProps({ modelValue: v }),
        'onUpdate:layers': (v: DrawLayer[]) => w.setProps({ layers: v }),
      },
      slots: { default: () => h(MDrawLayers) },
      attachTo: document.body,
    })
    return w
  }
  const rows = (w: VueWrapper) => w.findAll('.m3-draw-layers [aria-pressed]').map((b) => b.text())
  const stroke = (id: string, layer?: string): DrawItem => ({ id, type: 'stroke', pen: 'pen', color: '#000', size: 2, points: [[0, 0], [10, 10]], ...(layer && { layer }) }) as DrawItem

  it('turns the implicit layer real on the first add, top layer listed first and active', async () => {
    const w = setup()
    wrapper = w
    expect(rows(w)).toEqual(['Layer 1'])
    await w.find('button[aria-label="Add layer"]').trigger('click')
    const layers = w.props('layers') as DrawLayer[]
    expect(layers.map((l) => l.name)).toEqual(['Layer 1', 'Layer 2'])
    expect(rows(w)).toEqual(['Layer 2', 'Layer 1'])
    expect(w.find('.m3-draw-layers [aria-pressed="true"]').text()).toBe('Layer 2')
  })

  it('deleting a layer deletes what is on it; hiding and reordering patch the list', async () => {
    const w = setup([{ id: 'a', name: 'Back' }, { id: 'b', name: 'Front' }], [stroke('s1'), stroke('s2', 'b')])
    wrapper = w
    // Front is listed first: its row's delete
    await w.findAll('button[aria-label="Delete layer"]')[0]!.trigger('click')
    await nextTick()
    expect((w.props('layers') as DrawLayer[]).map((l) => l.id)).toEqual(['a'])
    expect((w.props('modelValue') as DrawItem[]).map((i) => i.id)).toEqual(['s1'])
    // The last layer can't be deleted
    expect(w.find('button[aria-label="Delete layer"]').exists()).toBe(false)
    await w.find('button[aria-label="Add layer"]').trigger('click')
    await w.findAll('button[aria-label="Hide layer"]')[1]!.trigger('click')
    expect((w.props('layers') as DrawLayer[])[0]!.visible).toBe(false)
    await w.findAll('button[aria-label="Move layer up"]')[1]!.trigger('click')
    expect((w.props('layers') as DrawLayer[]).map((l) => l.name)).toEqual(['Layer 2', 'Back'])
  })

  it('renames on double click; Enter keeps it, an empty name does not', async () => {
    const w = setup([{ id: 'a', name: 'Back' }])
    wrapper = w
    await w.find('.m3-draw-layers [aria-pressed]').trigger('dblclick')
    const input = w.find('.m3-draw-layers input')
    ;(input.element as HTMLInputElement).value = '  Sky '
    await input.trigger('keydown', { key: 'Enter' })
    expect((w.props('layers') as DrawLayer[])[0]!.name).toBe('Sky')
    await w.find('.m3-draw-layers [aria-pressed]').trigger('dblclick')
    const again = w.find('.m3-draw-layers input')
    ;(again.element as HTMLInputElement).value = '   '
    await again.trigger('keydown', { key: 'Enter' })
    expect((w.props('layers') as DrawLayer[])[0]!.name).toBe('Sky')
  })
})

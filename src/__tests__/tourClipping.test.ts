import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, withDirectives, type Component } from 'vue'
import MTour, { type TourStep } from '../components/MTour.vue'
import MDialog from '../components/MDialog.vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'
import MTreeSelect from '../components/MTreeSelect.vue'
import MCascader from '../components/MCascader.vue'
import MAddressField from '../components/MAddressField.vue'
import MMentionField from '../components/MMentionField.vue'
import { vTourStep } from '../directives/vTourStep'
import { clippersOf, visibleBounds } from '../composables/_clipping'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const settled = () => wait(700)
const frames = () => wait(50)
const made: HTMLElement[] = []
const wrappers: VueWrapper[] = []

interface Rect { left: number; top: number; width: number; height: number }
/** Gives `el` a place (happy-dom has no layout); `border` and `bar` (a scrollbar) come off its padding box */
function place(el: HTMLElement, at: Rect, { border = 0, bar = 0 } = {}) {
  el.getBoundingClientRect = () => ({ ...at, right: at.left + at.width, bottom: at.top + at.height, x: at.left, y: at.top, toJSON() {} }) as DOMRect
  el.getClientRects = () => [el.getBoundingClientRect()] as unknown as DOMRectList
  const define = (name: string, get: () => number) => Object.defineProperty(el, name, { configurable: true, get })
  define('offsetWidth', () => at.width)
  define('offsetHeight', () => at.height)
  define('clientLeft', () => border)
  define('clientTop', () => border)
  define('clientWidth', () => at.width - border * 2 - bar)
  define('clientHeight', () => at.height - border * 2)
  return at
}
function box(id: string, at: Rect, style = '', parent: Element = document.body, opts = {}) {
  const el = document.createElement('div')
  el.id = id
  el.setAttribute('style', style)
  parent.appendChild(el)
  el.scrollIntoView = vi.fn()
  made.push(el)
  return { el, at: place(el, { ...at }, opts) }
}
const SCROLL = 'overflow-x: auto; overflow-y: auto'
const card = () => document.querySelector<HTMLElement>('.m3-tour-card')!
const ring = () => document.querySelector<HTMLElement>('.m3-tour-ring')!
const scrim = () => document.querySelector<HTMLElement>('.m3-tour-scrim')!
const px = (v: string) => parseFloat(v)
const ringBox = () => {
  const s = ring().style
  return s.display === 'none' ? null : { left: px(s.left), top: px(s.top), width: px(s.width), height: px(s.height) }
}
const cardAt = () => card().style.transform.match(/-?[\d.]+(?=px)/g)!.map(Number)
/** How many holes the scrim has (its path starts with the window's own outline) */
const holes = () => (scrim().style.clipPath.match(/M/g) ?? []).length - 1

async function tour(steps: TourStep[], props: Record<string, unknown> = {}) {
  const w = mount(MTour, { props: { modelValue: true, steps, ...props }, attachTo: document.body })
  wrappers.push(w)
  await settled()
  return w
}

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount())
  made.splice(0).forEach((el) => el.remove())
  vi.restoreAllMocks()
})

describe('MTour: targets inside scroll containers', () => {
  const modes: [string, Record<string, unknown>][] = [['tour', {}], ['tutorial', { mode: 'tutorial' }]]

  it.each(modes)('%s: closes the ring on the visible part of a target taller than its container', async (_, props) => {
    const pane = box('pane', { left: 200, top: 100, width: 400, height: 300 }, SCROLL, document.body, { border: 2, bar: 10 })
    const { el } = box('t', { left: 220, top: 200, width: 500, height: 900 }, '', pane.el)
    await tour([{ target: '#t', title: 'One' }], props)
    // Inside the borders (2) and the scrollbar (10)
    expect(ringBox()).toEqual({ left: 216, top: 196, width: 372, height: 202 })
    if (!props.mode) {
      expect(holes()).toBe(1)
      expect(scrim().style.clipPath).toContain('M224 196h')
    } else expect(scrim()).toBeNull()
    expect(el.scrollIntoView).not.toHaveBeenCalled()
  })

  it('in an MDialog that scrolls', async () => {
    const w = mount(MDialog, { props: { modelValue: true, title: 'Hours' }, slots: { default: () => h('div', { id: 'days' }), actions: () => h('button', 'Save') }, attachTo: document.body })
    wrappers.push(w)
    await nextTick()
    const days = document.getElementById('days')!
    const body = days.closest<HTMLElement>('.overflow-y-auto')!
    // The class's styles aren't there in a test
    body.style.overflowX = body.style.overflowY = 'auto'
    place(body, { left: 200, top: 150, width: 400, height: 300 })
    place(days, { left: 224, top: 160, width: 352, height: 900 })
    await tour([{ target: '#days', title: 'One' }])
    const r = ringBox()!
    expect(r.top + r.height).toBe(450)
    expect(r.top).toBe(156)
  })

  it('scrolls to the start of a target taller than its container, and to the middle of one that fits', async () => {
    const pane = box('pane', { left: 200, top: 100, width: 400, height: 300 }, SCROLL)
    const tall = box('tall', { left: 220, top: -500, width: 100, height: 700 }, '', pane.el)
    const small = box('small', { left: 220, top: 600, width: 100, height: 40 }, '', pane.el)
    await tour([{ target: '#tall', title: 'One' }])
    expect(tall.el.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
    wrappers.pop()!.unmount()
    await tour([{ target: '#small', title: 'One' }])
    expect(small.el.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))
  })

  it.each(modes)('%s: hides the ring once the target is scrolled out, keeps the card by that edge, and brings it back', async (_, props) => {
    const pane = box('pane', { left: 200, top: 300, width: 400, height: 200 }, SCROLL)
    const t = box('t', { left: 300, top: 400, width: 100, height: 40 }, '', pane.el)
    await tour([{ target: '#t', title: 'One' }], props)
    expect(ringBox()).toEqual({ left: 296, top: 396, width: 108, height: 48 })
    // Half out through the top
    t.at.top = 280
    await frames()
    expect(ringBox()).toEqual({ left: 296, top: 300, width: 108, height: 24 })
    const near = cardAt()
    t.at.top = 200
    await frames()
    expect(ringBox()).toBeNull()
    if (!props.mode) expect(scrim().style.clipPath).toBe('none')
    expect(card().querySelector<HTMLElement>('.rotate-45')!.style.display).toBe('none')
    const edge = cardAt()
    // 12 under the pane's top edge, however far the target goes
    expect(edge).toEqual([near[0], 312])
    t.at.top = -3000
    await frames()
    expect(cardAt()).toEqual(edge)
    t.at.top = 400
    await frames()
    expect(ringBox()).toEqual({ left: 296, top: 396, width: 108, height: 48 })
    if (!props.mode) expect(holes()).toBe(1)
  })

  it('clips on the axis with overflow only', async () => {
    const pane = box('pane', { left: 200, top: 100, width: 100, height: 100 }, 'overflow-x: clip; overflow-y: visible')
    box('t', { left: 250, top: 150, width: 200, height: 200 }, '', pane.el)
    await tour([{ target: '#t', title: 'One' }])
    expect(ringBox()).toEqual({ left: 246, top: 146, width: 54, height: 208 })
  })

  it('does not clip a fixed target by a container it escapes', async () => {
    const pane = box('pane', { left: 0, top: 0, width: 50, height: 50 }, SCROLL)
    box('t', { left: 300, top: 300, width: 100, height: 40 }, 'position: fixed', pane.el)
    await tour([{ target: '#t', title: 'One' }])
    expect(ringBox()).toEqual({ left: 296, top: 296, width: 108, height: 48 })
  })

  it('cuts by nested containers, also when the inner one is out of the outer', async () => {
    const outer = box('outer', { left: 100, top: 100, width: 400, height: 300 }, SCROLL)
    const inner = box('inner', { left: 120, top: 250, width: 300, height: 300 }, SCROLL, outer.el)
    box('t', { left: 140, top: 200, width: 100, height: 600 }, '', inner.el)
    await tour([{ target: '#t', title: 'One' }])
    expect(ringBox()).toEqual({ left: 136, top: 250, width: 108, height: 150 })
    inner.at.top = 900
    await frames()
    expect(ringBox()).toBeNull()
  })

  it('cuts the other targets of the step too', async () => {
    const pane = box('pane', { left: 200, top: 100, width: 400, height: 300 }, SCROLL)
    box('a', { left: 220, top: 120, width: 100, height: 40 }, '', pane.el)
    const b = box('b', { left: 400, top: 380, width: 100, height: 40 }, '', pane.el)
    await tour([{ target: ['#a', '#b'], title: 'One', shape: 'rect' }])
    expect(holes()).toBe(2)
    // From 376 to the pane's edge (400), its corners included
    expect(scrim().style.clipPath).toContain('M404 376h92a8 8 0 0 1 8 8v8')
    b.at.top = 500
    await frames()
    expect(holes()).toBe(1)
  })

  it.each(['circle', 'pill'] as const)('%s: rounds what is left at most to a pill', async (shape) => {
    const pane = box('pane', { left: 200, top: 100, width: 400, height: 300 }, SCROLL)
    box('t', { left: 300, top: 380, width: 100, height: 100 }, '', pane.el)
    await tour([{ target: '#t', title: 'One', shape }])
    expect(ringBox()).toEqual({ left: 296, top: 376, width: 108, height: 24 })
    expect(ring().style.borderRadius).toBe('12px')
  })

  it('docked: the card goes by what is visible of the target', async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(400)
    // Cut at 300, clear of the bottom, though the target itself reaches past the window's
    const pane = box('pane', { left: 0, top: 100, width: 400, height: 200 }, SCROLL)
    box('t', { left: 20, top: 120, width: 300, height: 2000 }, '', pane.el)
    await tour([{ target: '#t', title: 'One' }])
    expect(ringBox()).toEqual({ left: 16, top: 116, width: 308, height: 184 })
    expect(cardAt()[1]).toBe(window.innerHeight - 220 - 8)
  })

  it('right to left: a scrollbar on the left', async () => {
    document.documentElement.dir = 'rtl'
    try {
      const pane = box('pane', { left: 200, top: 100, width: 400, height: 300 }, SCROLL, document.body, { bar: 10 })
      // Browsers count it in clientLeft
      Object.defineProperty(pane.el, 'clientLeft', { configurable: true, get: () => 10 })
      box('t', { left: 150, top: 150, width: 300, height: 40 }, '', pane.el)
      await tour([{ target: '#t', title: 'One', placement: 'start' }])
      expect(ringBox()).toEqual({ left: 210, top: 146, width: 244, height: 48 })
      // start is the right one
      expect(cardAt()[0]).toBe(454 + 12)
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })
})

describe('clippersOf', () => {
  const at = { left: 0, top: 0, width: 100, height: 100 }
  const ids = (el: Element) => clippersOf(el).map((c) => c.el.id)

  it('follows the containing blocks of absolute and fixed elements', () => {
    const outer = box('outer', at, `${SCROLL}; position: relative`)
    const mid = box('mid', at, SCROLL, outer.el)
    expect(ids(box('plain', at, '', mid.el).el)).toEqual(['mid', 'outer'])
    expect(ids(box('abs', at, 'position: absolute', mid.el).el)).toEqual(['outer'])
    expect(ids(box('fixed', at, 'position: fixed', mid.el).el)).toEqual([])
    const moved = box('moved', at, `${SCROLL}; transform: translateX(1px)`, mid.el)
    expect(ids(box('held', at, 'position: fixed', moved.el).el)).toEqual(['moved', 'mid', 'outer'])
  })

  it('stops at the top layer', () => {
    const outer = box('outer', at, SCROLL)
    const top = box('top', at, SCROLL, outer.el)
    const matches = top.el.matches.bind(top.el)
    top.el.matches = (s: string) => s === ':modal' || (!s.startsWith(':') && matches(s))
    expect(ids(box('t', at, '', top.el).el)).toEqual(['top'])
    expect(ids(top.el)).toEqual([])
  })

  it('reads styles once, not on every frame, and again when the parent changes', () => {
    const a = box('a', at, SCROLL)
    const b = box('b', at, SCROLL)
    const { el } = box('t', at, '', a.el)
    const styles = vi.spyOn(window, 'getComputedStyle')
    visibleBounds(el, { left: 0, top: 0, right: 500, bottom: 500 })
    const reads = styles.mock.calls.length
    visibleBounds(el, { left: 0, top: 0, right: 500, bottom: 500 })
    expect(styles.mock.calls.length).toBe(reads)
    b.el.appendChild(el)
    expect(ids(el)).toEqual(['b'])
  })

  it('measures inside a scaled container (a dialog opening)', () => {
    const pane = box('pane', at, SCROLL, document.body, { border: 10 })
    pane.at.width = pane.at.height = 50
    Object.defineProperty(pane.el, 'offsetWidth', { value: 100 })
    Object.defineProperty(pane.el, 'offsetHeight', { value: 100 })
    Object.defineProperty(pane.el, 'clientWidth', { value: 80 })
    Object.defineProperty(pane.el, 'clientHeight', { value: 80 })
    const { el } = box('t', at, '', pane.el)
    expect(visibleBounds(el, { left: 0, top: 0, right: 500, bottom: 500 })).toEqual({ left: 5, top: 5, right: 45, bottom: 45 })
  })
})

describe('v-tour-step on fields with a dropdown', () => {
  const fields: [string, Component, Record<string, unknown>][] = [
    ['MSelect', MSelect, { modelValue: null, options: [], label: 'L' }],
    ['MMultiSelect', MMultiSelect, { modelValue: [], options: [], label: 'L' }],
    ['MAutocomplete', MAutocomplete, { modelValue: null, options: [], label: 'L' }],
    ['MMultiAutocomplete', MMultiAutocomplete, { modelValue: [], options: [], label: 'L' }],
    ['MTreeSelect', MTreeSelect, { modelValue: null, items: [], label: 'L' }],
    ['MCascader', MCascader, { modelValue: null, options: [], label: 'L' }],
    ['MAddressField', MAddressField, { label: 'L' }],
    ['MMentionField', MMentionField, { modelValue: '', label: 'L', sources: [] }],
  ]
  it.each(fields)('%s takes the name on its root', (_, component, props) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const Host = defineComponent({ render: () => h('main', [withDirectives(h(component, props), [[vTourStep, 'here']])]) })
    const w = mount(Host, { attachTo: document.body })
    wrappers.push(w)
    expect(w.element.firstElementChild!.getAttribute('data-tour')).toBe('here')
    expect(warn.mock.calls.flat().join(' ')).not.toContain('non-element root')
  })
})

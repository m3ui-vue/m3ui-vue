import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MZoomable from '../components/MZoomable.vue'

const W = 400
const H = 300
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('m3-zoomable') ? W : 0
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('m3-zoomable') ? H : 0
  })
  // Programmatic moves jump instead of springing, so their end state is checkable right away
  document.documentElement.dataset.m3Motion = 'reduce'
})
afterEach(() => {
  vi.restoreAllMocks()
  delete document.documentElement.dataset.m3Motion
  document.body.innerHTML = ''
})

function make(props: Record<string, unknown> = {}) {
  return mount(MZoomable, {
    props: { contentWidth: 800, contentHeight: 600, ...props },
    slots: { default: () => h('div', { class: 'thing' }, 'content') },
    attachTo: document.body,
  })
}
const lastViewport = (w: ReturnType<typeof make>) => {
  const e = w.emitted('update:viewport') as { x: number; y: number; zoom: number }[][]
  return e[e.length - 1]![0]!
}
// happy-dom's WheelEvent drops the MouseEvent fields (ctrlKey, clientX...): set them on the instance
function wheel(init: WheelEventInit) {
  const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })
  for (const k of ['ctrlKey', 'metaKey', 'shiftKey', 'clientX', 'clientY'] as const) {
    Object.defineProperty(e, k, { value: init[k] ?? (k.endsWith('Key') ? false : 0) })
  }
  return e
}
function pointer(target: EventTarget, type: string, x: number, y: number, extra: PointerEventInit = {}) {
  const e = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, ...extra })
  target.dispatchEvent(e)
  return e
}

describe('MZoomable', () => {
  it('renders its content transformed, focusable and labelled', async () => {
    const w = make()
    await frame()
    const root = w.get('.m3-zoomable')
    expect(root.attributes('role')).toBe('group')
    expect(root.attributes('aria-label')).toBe('Zoomable view')
    expect(root.attributes('tabindex')).toBe('0')
    expect(w.get('.thing').text()).toBe('content')
    expect((w.get('.m3-zoomable-content').element as HTMLElement).style.transform).toBe('translate(0px, 0px) scale(1)')
    w.unmount()
  })

  it('ctrl + wheel zooms at the cursor, keeping the point under it', async () => {
    const w = make()
    const root = w.get('.m3-zoomable').element
    const e = wheel({ deltaY: -30, ctrlKey: true, clientX: 100, clientY: 50 })
    root.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    await frame()
    const vp = lastViewport(w)
    expect(vp.zoom).toBeCloseTo(Math.exp(0.3), 6)
    // Content point (100, 50) is still at view (100, 50)
    expect((100 - vp.x) / vp.zoom).toBeCloseTo(100, 6)
    expect((50 - vp.y) / vp.zoom).toBeCloseTo(50, 6)
    expect(w.emitted('update:zoom')!.at(-1)![0]).toBeCloseTo(Math.exp(0.3), 6)
    w.unmount()
  })

  it('a plain wheel pans by default, zooms with wheel="zoom", and is left to the page with wheel="page"', async () => {
    const w = make()
    const root = w.get('.m3-zoomable').element
    root.dispatchEvent(wheel({ deltaX: 10, deltaY: 30 }))
    await frame()
    expect(lastViewport(w)).toEqual({ x: -10, y: -30, zoom: 1 })
    w.unmount()

    const z = make({ wheel: 'zoom' })
    z.get('.m3-zoomable').element.dispatchEvent(wheel({ deltaY: 30 }))
    await frame()
    expect(lastViewport(z).zoom).toBeCloseTo(Math.exp(-0.3), 6)
    z.unmount()

    const p = make({ wheel: 'page' })
    const e = wheel({ deltaY: 30 })
    p.get('.m3-zoomable').element.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(false)
    p.unmount()
  })

  it('a wheel pan that bounds block goes to the page', async () => {
    const w = make({ bounds: 'contain' })
    const e = wheel({ deltaY: -30 })
    w.get('.m3-zoomable').element.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(false)
    w.unmount()
  })

  it('zooms with + / -, resets with 0 and pans with the arrows', async () => {
    const w = make()
    const root = w.get('.m3-zoomable')
    await root.trigger('keydown', { key: '+' })
    await frame()
    let vp = lastViewport(w)
    expect(vp.zoom).toBeCloseTo(1.5)
    // At the center: content point (133.33, 100) stays at view (200, 150)
    expect((200 - vp.x) / vp.zoom).toBeCloseTo(200)
    await root.trigger('keydown', { key: '-' })
    await frame()
    expect(lastViewport(w).zoom).toBeCloseTo(1)
    await root.trigger('keydown', { key: 'ArrowLeft' })
    await frame()
    vp = lastViewport(w)
    expect(vp.x).toBeCloseTo(48)
    await root.trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    await frame()
    expect(lastViewport(w).y).toBeCloseTo(-192)
    await root.trigger('keydown', { key: '0' })
    await frame()
    expect(lastViewport(w)).toEqual({ x: 0, y: 0, zoom: 1 })
    w.unmount()
  })

  it('clamps zoom to minZoom / maxZoom', async () => {
    const w = make({ minZoom: 0.5, maxZoom: 2 })
    const root = w.get('.m3-zoomable')
    for (let i = 0; i < 5; i++) await root.trigger('keydown', { key: '+' })
    await frame()
    expect(lastViewport(w).zoom).toBe(2)
    for (let i = 0; i < 8; i++) await root.trigger('keydown', { key: '-' })
    await frame()
    expect(lastViewport(w).zoom).toBe(0.5)
    w.unmount()
  })

  it('a mouse drag pans, and the click that ends it is swallowed', async () => {
    const onClick = vi.fn()
    const w = mount(MZoomable, {
      props: { contentWidth: 800, contentHeight: 600, inertia: false },
      slots: { default: () => h('button', { class: 'b', onClick }, 'x') },
      attachTo: document.body,
    })
    const btn = w.get('.b').element
    pointer(btn, 'pointerdown', 10, 10)
    pointer(window, 'pointermove', 12, 11)
    await frame()
    expect(w.emitted('update:viewport')!.length).toBe(1) // only the initial one: inside the slop
    pointer(window, 'pointermove', 60, 30)
    await nextTick()
    expect(w.get('.m3-zoomable').attributes('data-panning')).toBe('')
    pointer(window, 'pointerup', 60, 30)
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await frame()
    expect(lastViewport(w)).toEqual({ x: 50, y: 20, zoom: 1 })
    expect(onClick).not.toHaveBeenCalled()
    w.unmount()
  })

  it('panButton="middle" ignores the left button; panModifier needs its key', async () => {
    const w = make({ panButton: 'middle' })
    const root = w.get('.m3-zoomable').element
    pointer(root, 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 50, 50)
    pointer(window, 'pointerup', 50, 50)
    await frame()
    expect(lastViewport(w)).toEqual({ x: 0, y: 0, zoom: 1 })
    pointer(root, 'pointerdown', 0, 0, { button: 1, pointerId: 2 })
    pointer(window, 'pointermove', 30, 40, { pointerId: 2 })
    pointer(window, 'pointerup', 30, 40, { pointerId: 2 })
    await frame()
    expect(lastViewport(w)).toEqual({ x: 30, y: 40, zoom: 1 })
    w.unmount()

    const s = make({ panModifier: 'shift', inertia: false })
    const r = s.get('.m3-zoomable').element
    pointer(r, 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 50, 50)
    pointer(window, 'pointerup', 50, 50)
    pointer(r, 'pointerdown', 0, 0, { shiftKey: true, pointerId: 3 })
    pointer(window, 'pointermove', 20, 0, { pointerId: 3 })
    pointer(window, 'pointerup', 20, 0, { pointerId: 3 })
    await frame()
    expect(lastViewport(s)).toEqual({ x: 20, y: 0, zoom: 1 })
    s.unmount()
  })

  it('two fingers pinch around their midpoint and pan with it', async () => {
    const w = make()
    const root = w.get('.m3-zoomable').element
    const t = (id: number): PointerEventInit => ({ pointerId: id, pointerType: 'touch' })
    pointer(root, 'pointerdown', 100, 100, t(1))
    pointer(root, 'pointerdown', 200, 100, t(2))
    // Fingers 100 → 200 apart: zoom 2; midpoint from (150, 100) to (200, 100)
    pointer(window, 'pointermove', 300, 100, t(2))
    await frame()
    const vp = lastViewport(w)
    expect(vp.zoom).toBeCloseTo(2)
    expect(vp.x).toBeCloseTo(200 - 150 * 2)
    expect(vp.y).toBeCloseTo(100 - 100 * 2)
    // The page doesn't pan under the fingers
    const tm = new Event('touchmove', { bubbles: true, cancelable: true })
    root.dispatchEvent(tm)
    expect(tm.defaultPrevented).toBe(true)
    // Lifting one finger: the other keeps panning
    pointer(window, 'pointerup', 300, 100, t(2))
    pointer(window, 'pointermove', 120, 130, t(1))
    await frame()
    const after = lastViewport(w)
    expect(after.zoom).toBeCloseTo(2)
    expect(after.x).toBeCloseTo(vp.x + 20)
    expect(after.y).toBeCloseTo(vp.y + 30)
    pointer(window, 'pointerup', 120, 130, t(1))
    w.unmount()
  })

  it('exposes zoomTo, panTo, panBy, fit and reset', async () => {
    const w = make({ minZoom: 0.1 })
    const vm = w.vm as unknown as {
      zoomTo: (z: number, a?: { x: number; y: number }) => void
      panTo: (p: { x: number; y: number }, o?: { zoom?: number }) => void
      panBy: (dx: number, dy: number) => void
      fit: (o?: { padding?: number }) => void
      reset: () => void
      zoomIn: () => void
      zoomOut: () => void
      getViewport: () => { x: number; y: number; zoom: number }
    }
    vm.zoomTo(2, { x: 0, y: 0 })
    expect(vm.getViewport()).toEqual({ x: 0, y: 0, zoom: 2 })
    vm.panTo({ x: 100, y: 100 })
    expect(vm.getViewport()).toEqual({ x: 200 - 200, y: 150 - 200, zoom: 2 })
    vm.panBy(10, -10)
    expect(vm.getViewport()).toEqual({ x: 10, y: -60, zoom: 2 })
    vm.fit()
    // 800 × 600 in 400 × 300: zoom 0.5, flush
    expect(vm.getViewport()).toEqual({ x: 0, y: 0, zoom: 0.5 })
    vm.zoomIn()
    expect(vm.getViewport().zoom).toBeCloseTo(0.75)
    vm.zoomOut()
    expect(vm.getViewport().zoom).toBeCloseTo(0.5)
    vm.reset()
    expect(vm.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 })
    w.unmount()
  })

  it('animates programmatic zooms on a spring, keeping the anchor still on the way', async () => {
    delete document.documentElement.dataset.m3Motion
    const w = make()
    const vm = w.vm as unknown as { zoomTo: (z: number, a?: { x: number; y: number }) => void; getViewport: () => { x: number; y: number; zoom: number } }
    vm.zoomTo(3, { x: 100, y: 80 })
    await frame()
    await frame()
    const mid = vm.getViewport()
    expect(mid.zoom).toBeGreaterThan(1)
    expect(mid.zoom).toBeLessThan(3)
    expect((100 - mid.x) / mid.zoom).toBeCloseTo(100, 6)
    expect((80 - mid.y) / mid.zoom).toBeCloseTo(80, 6)
    // The spring runs on real time: wait for it (DefaultSpatial settles in about half a second)
    for (let i = 0; i < 100 && vm.getViewport().zoom !== 3; i++) await new Promise((r) => setTimeout(r, 20))
    expect(vm.getViewport()).toEqual({ x: 100 - 100 * 3, y: 80 - 80 * 3, zoom: 3 })
    w.unmount()
  })

  it('flings after a quick pan with inertia', async () => {
    delete document.documentElement.dataset.m3Motion
    const w = make()
    const root = w.get('.m3-zoomable').element
    const t0 = performance.now()
    const at = (type: string, target: EventTarget, x: number, dt: number) => {
      const e = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 0, pointerId: 1, pointerType: 'touch', button: 0 })
      Object.defineProperty(e, 'timeStamp', { value: t0 + dt })
      target.dispatchEvent(e)
    }
    at('pointerdown', root, 0, 0)
    at('pointermove', window, 20, 10)
    at('pointermove', window, 60, 20)
    at('pointermove', window, 100, 30)
    at('pointerup', window, 100, 30)
    const released = (w.vm as unknown as { getViewport: () => { x: number } }).getViewport().x
    expect(released).toBe(100)
    for (let i = 0; i < 5; i++) await frame()
    expect((w.vm as unknown as { getViewport: () => { x: number } }).getViewport().x).toBeGreaterThan(released)
    w.unmount()
  })

  it('fitContent starts fitted and reset() fits again', async () => {
    const w = make({ fitContent: true, fitPadding: 0 })
    await frame()
    expect(lastViewport(w)).toEqual({ x: 0, y: 0, zoom: 0.5 })
    const vm = w.vm as unknown as { zoomTo: (z: number) => void; reset: () => void; getViewport: () => unknown }
    vm.zoomTo(3)
    vm.reset()
    expect(vm.getViewport()).toEqual({ x: 0, y: 0, zoom: 0.5 })
    w.unmount()
  })

  it('fitContent wins over a v-model:zoom\'s starting value and reports the fitted zoom', async () => {
    const w = make({ fitContent: true, zoom: 1 })
    await frame()
    expect(lastViewport(w).zoom).toBe(0.5)
    expect(w.emitted('update:zoom')!.at(-1)![0]).toBe(0.5)
    w.unmount()
  })

  it('bounds="contain" keeps the content covering the view', async () => {
    const w = make({ bounds: 'contain' })
    const root = w.get('.m3-zoomable').element
    pointer(root, 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 100, 100)
    pointer(window, 'pointerup', 100, 100)
    await frame()
    // Dragging right/down from the top-left corner can't open a gap
    expect(w.emitted('update:viewport')!.length).toBe(1)
    pointer(root, 'pointerdown', 0, 0, { pointerId: 2 })
    pointer(window, 'pointermove', -1000, -1000, { pointerId: 2 })
    pointer(window, 'pointerup', -1000, -1000, { pointerId: 2 })
    await frame()
    expect(lastViewport(w)).toEqual({ x: -400, y: -300, zoom: 1 })
    w.unmount()
  })

  it('v-model:viewport jumps there and v-model:zoom zooms at the center', async () => {
    const w = make({ viewport: { x: 5, y: 6, zoom: 1.5 } })
    await frame()
    expect((w.get('.m3-zoomable-content').element as HTMLElement).style.transform).toBe('translate(5px, 6px) scale(1.5)')
    await w.setProps({ viewport: { x: -20, y: 10, zoom: 2 } })
    await frame()
    expect(lastViewport(w)).toEqual({ x: -20, y: 10, zoom: 2 })
    await w.setProps({ zoom: 4 })
    await frame()
    const vp = lastViewport(w)
    expect(vp.zoom).toBe(4)
    // The center's content point (110, 70) stayed at the center
    expect((200 - vp.x) / vp.zoom).toBeCloseTo(110)
    expect((150 - vp.y) / vp.zoom).toBeCloseTo(70)
    w.unmount()
  })

  it('built-in controls zoom and disable at the limits', async () => {
    const w = make({ controls: true, maxZoom: 1.5 })
    const buttons = w.findAll('button')
    expect(buttons.map((b) => b.attributes('aria-label'))).toEqual(['Zoom in', 'Zoom out', 'Reset zoom'])
    await buttons[0]!.trigger('click')
    await frame()
    await nextTick()
    expect(lastViewport(w).zoom).toBe(1.5)
    expect(w.findAll('button')[0]!.attributes('disabled')).toBeDefined()
    w.unmount()
  })

  it('announces the zoom level politely once it settles', async () => {
    const w = make()
    await w.get('.m3-zoomable').trigger('keydown', { key: '+' })
    await frame()
    await new Promise((r) => setTimeout(r, 450))
    const live = w.get('[aria-live="polite"]')
    expect(live.text()).toBe('Zoom 150%')
    w.unmount()
  })

  it('disabled: no tab stop, no wheel or keyboard handling', async () => {
    const w = make({ disabled: true })
    const root = w.get('.m3-zoomable')
    expect(root.attributes('tabindex')).toBeUndefined()
    const e = wheel({ deltaY: -30, ctrlKey: true })
    root.element.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(false)
    await root.trigger('keydown', { key: '+' })
    await frame()
    expect(w.emitted('update:zoom')).toBeUndefined()
    w.unmount()
  })
})

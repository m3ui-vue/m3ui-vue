import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MListDetail from '../components/MListDetail.vue'
import MSupportingPane from '../components/MSupportingPane.vue'

// happy-dom has no layout: every element reports the size below, and resizing fires the
// mocked ResizeObserver callbacks the way the browser would.
let size = { w: 1000, h: 800 }
const observers = new Set<() => void>()
class FakeResizeObserver {
  constructor(private cb: () => void) {}
  observe() { observers.add(this.cb) }
  disconnect() { observers.delete(this.cb) }
}
async function resize(w: number, h = 800) {
  size = { w, h }
  observers.forEach((cb) => cb())
  await nextTick()
}
const settle = async () => {
  await nextTick()
  await nextTick()
}
let reduced = true

beforeEach(() => {
  size = { w: 1000, h: 800 }
  reduced = true
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  // Reduced motion: the resize spring jumps, so the size is there right away
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => size.w)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size.h)
  localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  observers.clear()
})

const slots = {
  list: '<p class="list">list</p>',
  detail: `<template #detail="{ levitated }"><p class="detail">{{ levitated }}</p></template>`,
  extra: '<p class="ex">extra</p>',
}
const listDetail = (props = {}) => mount(MListDetail, { props: { detailAdapt: 'levitate', ...props }, slots, attachTo: document.body })
const paneOf = (w: { find: (s: string) => { element: Element } }, cls: string) => w.find(`.${cls}`).element.parentElement as HTMLElement

const pointer = (type: string, x: number, y: number) =>
  new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, pointerId: 1, pointerType: 'touch' })
async function drag(el: HTMLElement, dx: number, dy: number) {
  el.dispatchEvent(pointer('pointerdown', 300, 500))
  el.dispatchEvent(pointer('pointermove', 300 + dx / 2, 500 + dy / 2))
  el.dispatchEvent(pointer('pointermove', 300 + dx, 500 + dy))
  el.dispatchEvent(pointer('pointerup', 300 + dx, 500 + dy))
  await settle()
}
async function tap(el: HTMLElement) {
  el.dispatchEvent(pointer('pointerdown', 300, 500))
  el.dispatchEvent(pointer('pointerup', 300, 500))
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await settle()
}

describe('drag to resize a levitated pane (DragToResizeState)', () => {
  it('docked to the bottom: the handle drags its height past the touch slop, within 48px and the layout', async () => {
    const w = listDetail({ showDetail: true, levitateResize: 'bottom', levitateAlign: 'bottom' })
    await resize(700)
    await settle()
    const detail = paneOf(w, 'detail')
    // Its preferred height, written by the resize state; the width stays the template's
    expect(detail.style.height).toBe('420px')
    expect(detail.style.width).toBe('360px')
    const handle = detail.querySelector('[data-levitate-handle]') as HTMLElement
    expect(handle).toBeTruthy()
    expect(handle.getAttribute('role')).toBe('button')
    // clickToResize's semantics: the next state's action, the current state
    expect(handle.getAttribute('aria-label')).toBe('Expand')
    expect(handle.getAttribute('aria-description')).toBe('Partially expanded')

    // Up 100px: the pane grows by the 92px past the 8px touch slop (docked bottom: against the pointer)
    await drag(handle, 0, -100)
    expect(detail.style.height).toBe('512px')
    // Far down: no smaller than ThreePaneScaffoldDefaults.MinPaneHeight
    await drag(handle, 0, 1000)
    expect(detail.style.height).toBe('48px')
    expect(handle.getAttribute('aria-description')).toBe('Collapsed')
    expect(handle.getAttribute('aria-label')).toBe('Partially expand')
    // Far up: no larger than the layout
    await drag(handle, 0, -2000)
    expect(detail.style.height).toBe('800px')
    expect(handle.getAttribute('aria-description')).toBe('Expanded')
    w.unmount()
  })

  it('a click goes expanded → collapsed → default (the last dragged size) → expanded; Enter too', async () => {
    const w = listDetail({ showDetail: true, levitateResize: 'bottom', levitateMinSize: 100 })
    await resize(700)
    await settle()
    const detail = paneOf(w, 'detail')
    const handle = detail.querySelector('[data-levitate-handle]') as HTMLElement
    await drag(handle, 0, -50) // 420 + 42
    expect(detail.style.height).toBe('462px')
    await tap(handle)
    expect(detail.style.height).toBe('800px')
    await tap(handle)
    expect(detail.style.height).toBe('100px')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    expect(detail.style.height).toBe('462px')
    expect(handle.getAttribute('aria-description')).toBe('Partially expanded')
    w.unmount()
  })

  it('an animated click keeps its target state while the size moves (no flip back at an end of the range)', async () => {
    reduced = false
    // As in a browser, a frame gets the time it was scheduled at: the animation's first frame has no time to move,
    // so it applies the size it starts from
    let clock = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
      setTimeout(() => {
        cb(clock)
        clock += 16
      }, 16) as unknown as number)
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
    const w = listDetail({ showDetail: true, levitateResize: 'bottom', levitateMinSize: 100 })
    await resize(700)
    await settle()
    const detail = paneOf(w, 'detail')
    const handle = detail.querySelector('[data-levitate-handle]') as HTMLElement
    await drag(handle, 0, -50) // 462
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    await tap(handle) // → expanded
    await wait(700)
    expect(detail.style.height).toBe('800px')
    await tap(handle) // → collapsed: its first frame is still at the maximum
    await wait(20)
    expect(handle.getAttribute('aria-description')).toBe('Collapsed')
    await wait(700)
    expect(detail.style.height).toBe('100px')
    await tap(handle) // → default (the dragged size): its first frame is still at the minimum
    await wait(20)
    expect(handle.getAttribute('aria-description')).toBe('Partially expanded')
    await wait(700)
    expect(detail.style.height).toBe('462px')
    await tap(handle) // → expanded again
    await wait(700)
    expect(detail.style.height).toBe('800px')
    w.unmount()
  })

  it('from the untouched default state a click changes the size at once; later ones animate', async () => {
    reduced = false
    const w = listDetail({ showDetail: true, levitateResize: 'bottom' })
    await resize(700)
    await settle()
    const detail = paneOf(w, 'detail')
    const handle = detail.querySelector('[data-levitate-handle]') as HTMLElement
    await tap(handle)
    // DragToResizeState.animateTo: State.Default -> size = targetSize
    expect(detail.style.height).toBe('800px')
    await tap(handle)
    // Expanded -> collapsed animates (animate()'s spring), so it hasn't got there yet
    expect(detail.style.height).toBe('800px')
    await new Promise((r) => setTimeout(r, 120))
    const h = parseFloat(detail.style.height)
    expect(h).toBeLessThan(800)
    expect(h).toBeGreaterThan(48)
    w.unmount()
  })

  it('docked to the start: the width follows the pointer (mirrored right to left); clears when back in the row', async () => {
    const w = listDetail({ showDetail: true, levitateResize: 'start', levitateAlign: 'start' })
    await resize(700)
    await settle()
    const detail = paneOf(w, 'detail')
    expect(detail.style.width).toBe('360px')
    expect(detail.style.height).toBe('420px')
    const handle = detail.querySelector('[data-levitate-handle]') as HTMLElement
    await drag(handle, 100, 0)
    expect(detail.style.width).toBe('452px')
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      await drag(handle, 100, 0)
      expect(detail.style.width).toBe('360px')
    } finally {
      document.documentElement.removeAttribute('dir')
    }
    // Two panes: back beside the list, with no size of its own
    await resize(1000)
    await settle()
    expect(detail.style.width).toBe('')
    expect(detail.querySelector('[data-levitate-handle]')).toBeNull()
    w.unmount()
  })

  it('without a handle the whole pane drags, leaving its controls alone; #levitate-handle replaces the look', async () => {
    const w = mount(MListDetail, {
      props: { detailAdapt: 'levitate', showDetail: true, levitateResize: 'bottom', levitateHandle: false, levitateScrim: false },
      slots: { ...slots, detail: '<p class="detail">detail <button class="b">b</button></p>' },
      attachTo: document.body,
    })
    await resize(700)
    await settle()
    const detail = paneOf(w, 'detail')
    expect(detail.querySelector('[data-levitate-handle]')).toBeNull()
    expect(detail.style.touchAction).toBe('pan-x')
    await drag(w.find('.detail').element as HTMLElement, 0, -50)
    expect(detail.style.height).toBe('462px')
    await drag(w.find('.b').element as HTMLElement, 0, -50)
    expect(detail.style.height).toBe('462px')
    w.unmount()

    const custom = mount(MSupportingPane, {
      props: { singlePane: 'levitate', open: true, levitateResize: 'bottom' },
      slots: {
        main: '<p class="main">main</p>',
        supporting: '<p class="sup">sup</p>',
        'levitate-handle': `<template #levitate-handle="{ state }"><i class="grip">{{ state }}</i></template>`,
      },
      attachTo: document.body,
    })
    await resize(500)
    await settle()
    expect(custom.find('[data-levitate-handle] .grip').text()).toBe('default')
    await tap(custom.find('[data-levitate-handle]').element as HTMLElement)
    expect(custom.find('.grip').text()).toBe('expanded')
    expect(paneOf(custom, 'sup').style.height).toBe('800px')
    custom.unmount()
  })
})

describe("levitating with two panes (levitateWhen 'always')", () => {
  it('MListDetail: the detail only levitates, the list fills the row', async () => {
    const w = listDetail({ detailLevitateWhen: 'always', resizable: true })
    await settle()
    const list = paneOf(w, 'list')
    const detail = paneOf(w, 'detail')
    // Not the current destination: hidden. The extra pane takes its partition, and the expansion handle sits
    // between the two panes shown (list and extra), the list at the room the extra pane leaves
    expect(detail.classList.contains('hidden')).toBe(true)
    expect(detail.hasAttribute('inert')).toBe(true)
    const handle = w.find('[role="separator"]').element as HTMLElement
    expect(handle.previousElementSibling).toBe(list)
    expect(list.style.width).toBe('616px')
    expect(paneOf(w, 'ex').className).toContain('flex-1')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await settle()
    expect(list.style.width).toBe('976px')
    expect(paneOf(w, 'ex').hasAttribute('inert')).toBe(true)
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    await settle()
    expect(list.style.width).toBe('0px')

    await w.setProps({ showDetail: true })
    await settle()
    expect(w.find('.detail').text()).toBe('true')
    expect(detail.style.width).toBe('360px')
    expect(Number(detail.style.zIndex)).toBeGreaterThan(200)
    expect(list.hasAttribute('inert')).toBe(true)
    // Narrowing keeps it levitated, as one pane
    await resize(700)
    await settle()
    expect(w.find('.detail').text()).toBe('true')
    w.unmount()
  })

  it("MListDetail: the default 'single-pane' still puts the detail beside the list", async () => {
    const w = listDetail({ showDetail: true })
    await settle()
    expect(w.find('.detail').text()).toBe('false')
    expect(paneOf(w, 'detail').className).toContain('flex-1')
    w.unmount()
  })

  it('MSupportingPane: the supporting pane floats over the whole layout while open', async () => {
    const w = mount(MSupportingPane, {
      props: { singlePane: 'levitate', supportingLevitateWhen: 'always' },
      slots: {
        main: '<p class="main">main</p>',
        supporting: `<template #supporting="{ levitated }"><p class="sup">{{ levitated }}</p></template>`,
      },
      attachTo: document.body,
    })
    await settle()
    expect(w.find('.sup').exists()).toBe(false)
    await w.setProps({ open: true })
    await settle()
    expect(w.find('.sup').text()).toBe('true')
    const pane = paneOf(w, 'sup')
    expect(pane.getAttribute('role')).toBe('region')
    expect(pane.getAttribute('aria-label')).toBe('Secondary pane')
    expect(pane.parentElement!.parentElement!.className).toContain('absolute inset-0')
    expect(w.classes()).toContain('relative')
    expect(paneOf(w, 'main').hasAttribute('inert')).toBe(true)
    // Staying open across the layout change
    await resize(500)
    await settle()
    expect(w.emitted('update:open')).toBeUndefined()
    expect(w.find('.sup').text()).toBe('true')
    w.unmount()
  })

  it('levitateLabel names the levitated pane', async () => {
    const w = listDetail({ showDetail: true, levitateLabel: 'Message' })
    await resize(700)
    await settle()
    expect(paneOf(w, 'detail').getAttribute('aria-label')).toBe('Message')
    // Beside the list: Compose's pane title again
    await resize(1000)
    await settle()
    expect(paneOf(w, 'detail').getAttribute('aria-label')).toBe('Primary pane')
    w.unmount()
  })

  it('each levitate pane has its own levitate-when', async () => {
    // The extra pane always levitates, the detail only alone
    const w = listDetail({ extraAdapt: 'levitate', extraLevitateWhen: 'always', showDetail: true, showExtra: true })
    await settle()
    const extra = paneOf(w, 'ex')
    const detail = paneOf(w, 'detail')
    // Two panes: the extra pane floats over list and detail, which stay side by side
    expect(Number(extra.style.zIndex)).toBeGreaterThan(200)
    expect(detail.className).toContain('flex-1')
    expect(detail.style.zIndex).toBe('')
    // And the other way round: the detail always levitates, the extra pane sits in the row
    const v = listDetail({ detailLevitateWhen: 'always', extraAdapt: 'levitate', showExtra: true })
    await settle()
    expect(paneOf(v, 'ex').style.zIndex).toBe('')
    expect(paneOf(v, 'ex').style.width).toBe('360px')
    w.unmount()
    v.unmount()
  })

  it('MListDetail: the partition a levitating detail leaves goes to the extra pane, the list fills the rest', async () => {
    const w = listDetail({ detailLevitateWhen: 'always' })
    await settle()
    const extra = paneOf(w, 'ex')
    expect(extra.classList.contains('hidden')).toBe(false)
    expect(extra.hasAttribute('inert')).toBe(false)
    expect(extra.style.width).toBe('360px')
    expect(paneOf(w, 'list').className).toContain('flex-1')
    // Opening the detail floats it over both
    await w.setProps({ showDetail: true })
    await settle()
    expect(w.find('.detail').text()).toBe('true')
    expect(extra.hasAttribute('inert')).toBe(true)
    w.unmount()
  })

  it('MSupportingPane: the partition a levitating supporting pane leaves goes to the extra pane', async () => {
    const w = mount(MSupportingPane, {
      props: { singlePane: 'levitate', supportingLevitateWhen: 'always' },
      slots: { main: '<p class="main">main</p>', supporting: '<p class="sup">sup</p>', extra: '<p class="ex">extra</p>' },
      attachTo: document.body,
    })
    await settle()
    const extra = paneOf(w, 'ex')
    expect(extra.style.display).not.toBe('none')
    expect(extra.style.width).toBe('360px')
    expect(extra.getAttribute('aria-label')).toBe('Tertiary pane')
    w.unmount()
  })
})

describe('pane titles (AnimatedPane paneTitle) on every interactable pane', () => {
  it('MListDetail: Secondary for the list, Primary for the detail; none on a hidden pane', async () => {
    const w = mount(MListDetail, { props: { showDetail: true }, slots, attachTo: document.body })
    await settle()
    expect(paneOf(w, 'list').getAttribute('role')).toBe('region')
    expect(paneOf(w, 'list').getAttribute('aria-label')).toBe('Secondary pane')
    expect(paneOf(w, 'detail').getAttribute('aria-label')).toBe('Primary pane')
    expect(paneOf(w, 'ex').hasAttribute('role')).toBe(false)
    await resize(700)
    await settle()
    expect(paneOf(w, 'list').hasAttribute('role')).toBe(false)
    expect(paneOf(w, 'detail').getAttribute('role')).toBe('region')
    w.unmount()
  })

  it('MSupportingPane: Primary for the main pane, Secondary for the supporting one', async () => {
    const w = mount(MSupportingPane, {
      slots: { main: '<p class="main">main</p>', supporting: '<p class="sup">sup</p>' },
      attachTo: document.body,
    })
    await settle()
    expect(paneOf(w, 'main').getAttribute('aria-label')).toBe('Primary pane')
    expect(paneOf(w, 'sup').getAttribute('role')).toBe('region')
    expect(paneOf(w, 'sup').getAttribute('aria-label')).toBe('Secondary pane')
    w.unmount()
  })
})

describe("Compose's pane expansion anchors", () => {
  const at = (type: string, clientX: number, t: number) => {
    const e = new PointerEvent(type, { clientX, button: 0, bubbles: true })
    Object.defineProperty(e, 'timeStamp', { value: t })
    return e
  }
  const dragX = async (handle: HTMLElement, dx: number) => {
    handle.dispatchEvent(at('pointerdown', 500, 1000))
    handle.dispatchEvent(at('pointermove', 500 + dx / 2, 1200))
    handle.dispatchEvent(at('pointermove', 500 + dx, 1400))
    handle.dispatchEvent(at('pointerup', 500 + dx, 1600))
    await nextTick()
  }

  it('MListDetail: Offset.fromStart / Proportion / Offset.fromEnd place the end of the list (the handle mid-spacer)', async () => {
    const anchors = [{ fromStart: 240 }, { proportion: 0.5 }, { fromEnd: 240 }]
    const w = mount(MListDetail, { props: { resizable: true, anchors, resizeKey: 'ld' }, slots, attachTo: document.body })
    await nextTick()
    const [list, handle] = Array.from(w.element.children) as HTMLElement[]
    // Compose's drag handle semantics: no state before an anchor is reached, the next anchor as the action
    expect(handle!.hasAttribute('aria-valuetext')).toBe(false)
    expect(handle!.getAttribute('aria-description')).toBe('Change pane split to 50 percent')
    // 360 - 100 = 260: closest to fromStart(240), the list ending 12px before it
    await dragX(handle!, -100)
    expect(handle!.getAttribute('aria-valuetext')).toBe('Current pane split, 240 pixels from start')
    expect(list!.style.width).toBe('228px')
    expect(w.emitted('resize')![0]).toEqual([{ fromStart: 240 }])
    await dragX(handle!, 280)
    expect(list!.style.width).toBe('488px')
    await dragX(handle!, 280)
    expect(list!.style.width).toBe('748px')
    w.unmount()
    // Remembered under resizeKey
    const again = mount(MListDetail, { props: { resizable: true, anchors, resizeKey: 'ld' }, slots, attachTo: document.body })
    await nextTick()
    expect((again.element.children[0] as HTMLElement).style.width).toBe('748px')
    again.unmount()
  })

  it('MSupportingPane: positions count from the start, where the main pane ends', async () => {
    const w = mount(MSupportingPane, {
      props: { resizable: true, anchors: [{ fromEnd: 300 }, { proportion: 0.25 }] },
      slots: { main: '<p class="main">main</p>', supporting: '<p class="sup">sup</p>' },
      attachTo: document.body,
    })
    await nextTick()
    const sup = paneOf(w, 'sup')
    const handle = w.find('[role="separator"]').element as HTMLElement
    const enter = async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await nextTick()
    }
    // PaneExpansionState.nextAnchor: the next handle position along the layout. From 628 (1000 - 360 - 12) that's
    // fromEnd(300) at 700, the supporting pane 300 - 12
    await enter()
    expect(sup.style.width).toBe('288px')
    expect(handle.getAttribute('aria-valuetext')).toBe('Current pane split, 300 pixels from end')
    expect(handle.getAttribute('aria-description')).toBe('Change pane split to 25 percent')
    // After the last position, the first: proportion 0.25 at 250, the supporting pane 1000 - 250 - 12
    await enter()
    expect(sup.style.width).toBe('738px')
    w.unmount()
  })
})

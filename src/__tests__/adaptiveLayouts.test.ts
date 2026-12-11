import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { widthSizeClass, heightSizeClass } from '../composables/useWindowSizeClass'
import MNavigationSuite from '../components/MNavigationSuite.vue'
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

beforeEach(() => {
  size = { w: 1000, h: 800 }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => size.w)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size.h)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  observers.clear()
})

describe('window size classes', () => {
  it('uses the androidx WindowSizeClass breakpoints', () => {
    expect([599, 600, 839, 840, 1199, 1200, 1599, 1600].map(widthSizeClass)).toEqual([
      'compact', 'medium', 'medium', 'expanded', 'expanded', 'large', 'large', 'extra-large',
    ])
    expect([479, 480, 899, 900].map(heightSizeClass)).toEqual(['compact', 'medium', 'medium', 'expanded'])
  })
})

const navItems = [
  { value: 'home', label: 'Home', icon: 'home' },
  { value: 'search', label: 'Search', icon: 'search' },
]

describe('MNavigationSuite', () => {
  const setup = (props = {}) =>
    mount(MNavigationSuite, {
      props: { modelValue: 'home', items: navItems, ...props },
      slots: { default: `<template #default="{ layout }"><p class="content">{{ layout }}</p></template>` },
      attachTo: document.body,
    })

  it('picks bar, landscape bar or rail from its own size, keeping the content element', async () => {
    const w = setup()
    await nextTick()
    expect(w.find('.content').text()).toBe('rail')
    expect(w.findComponent({ name: 'MNavigationRail' }).exists()).toBe(true)
    const content = w.find('.content').element

    await resize(400)
    expect(w.find('.content').text()).toBe('bar')
    expect(w.findComponent({ name: 'MNavigationRail' }).exists()).toBe(false)
    expect(w.findComponent({ name: 'MShortNavigationBar' }).props()).toMatchObject({ arrangement: 'equal', iconPosition: 'top' })

    await resize(800, 400)
    expect(w.find('.content').text()).toBe('bar-medium')
    expect(w.findComponent({ name: 'MShortNavigationBar' }).props()).toMatchObject({ arrangement: 'centered', iconPosition: 'start' })
    expect(w.find('.content').element).toBe(content)
    w.unmount()
  })

  it('layout forces a navigation and selection goes through v-model', async () => {
    const w = setup({ layout: 'rail-expanded' })
    await resize(400)
    expect(w.findComponent({ name: 'MNavigationRail' }).props('expanded')).toBe(true)
    w.findComponent({ name: 'MNavigationRail' }).vm.$emit('update:modelValue', 'search')
    expect(w.emitted('update:modelValue')![0]).toEqual(['search'])
    w.unmount()
  })
})

describe('MListDetail', () => {
  const setup = (props = {}) =>
    mount(MListDetail, {
      props: { ...props },
      slots: {
        list: `<template #list="{ twoPane }"><p class="list">{{ twoPane }}</p></template>`,
        detail: `<template #detail="{ back }"><button class="back" @click="back">back</button></template>`,
      },
      attachTo: document.body,
    })
  const panes = (w: ReturnType<typeof setup>) => w.element.children as HTMLCollectionOf<HTMLElement>

  it('shows both panes from 840px, with the list at 360px (412px from 1200px)', async () => {
    const w = setup()
    await nextTick()
    expect(w.find('.list').text()).toBe('true')
    expect(panes(w)[0]!.style.width).toBe('360px')
    expect(panes(w)[1]!.hasAttribute('inert')).toBe(false)
    await resize(1300)
    expect(panes(w)[0]!.style.width).toBe('412px')
    w.unmount()
  })

  it('one pane: shows the list or the detail, and back() returns to the list', async () => {
    const w = setup()
    await resize(700)
    expect(w.find('.list').text()).toBe('false')
    expect(panes(w)[1]!.hasAttribute('inert')).toBe(true)
    expect(panes(w)[0]!.hasAttribute('inert')).toBe(false)

    await w.setProps({ showDetail: true })
    expect(panes(w)[0]!.hasAttribute('inert')).toBe(true)
    expect(panes(w)[1]!.hasAttribute('inert')).toBe(false)
    await w.find('.back').trigger('click')
    expect(w.emitted('update:showDetail')![0]).toEqual([false])
    w.unmount()
  })
})

describe('MSupportingPane', () => {
  const setup = (props = {}) =>
    mount(MSupportingPane, {
      props: { ...props },
      slots: { main: '<p class="main">main</p>', supporting: '<p class="sup">sup</p>' },
      attachTo: document.body,
    })

  it('puts the supporting pane beside, then below the main one', async () => {
    const w = setup()
    await nextTick()
    expect(w.classes()).not.toContain('flex-col')
    expect((w.element.children[1] as HTMLElement).style.width).toBe('360px')
    await resize(500)
    expect(w.classes()).toContain('flex-col')
    expect(w.find('.sup').exists()).toBe(true)
    w.unmount()
  })

  it("singlePane='sheet' moves it into a bottom sheet and closes it once it fits again", async () => {
    const w = setup({ singlePane: 'sheet', open: true, 'onUpdate:open': (v: boolean) => w.setProps({ open: v }) })
    await resize(500)
    const sheet = w.findComponent({ name: 'MBottomSheet' })
    expect(sheet.exists()).toBe(true)
    expect(sheet.props('modelValue')).toBe(true)
    await resize(1000)
    expect(w.emitted('update:open')![0]).toEqual([false])
    expect(w.findComponent({ name: 'MBottomSheet' }).exists()).toBe(false)
    expect(w.find('.sup').exists()).toBe(true)
    w.unmount()
  })
})

describe('navigation items with `to`', () => {
  const linkItems = [
    { value: 'home', label: 'Home', icon: 'home', to: '/home' },
    { value: 'search', label: 'Search', icon: 'search' },
    { value: 'off', label: 'Off', icon: 'block', to: '/off', disabled: true },
  ]

  it('render as plain links without vue-router, buttons otherwise, and still update v-model', async () => {
    for (const [layout, name] of [['rail', 'MNavigationRail'], ['bar', 'MShortNavigationBar']] as const) {
      const w = mount(MNavigationSuite, { props: { modelValue: 'search', items: linkItems, layout } })
      const nav = w.findComponent({ name })
      const els = nav.findAll('nav a, nav button').filter((e) => e.text().match(/Home|Search|Off/))
      expect(els.map((e) => e.element.tagName)).toEqual(['A', 'BUTTON', 'BUTTON'])
      expect(els[0]!.attributes('href')).toBe('/home')
      await els[0]!.trigger('click')
      expect(w.emitted('update:modelValue')![0]).toEqual(['home'])
      w.unmount()
    }
  })

  it('render as RouterLink when vue-router is installed', () => {
    const RouterLink = { name: 'RouterLink', props: ['to'], template: '<a class="rl" :href="String(to)"><slot /></a>' }
    const w = mount(MNavigationSuite, {
      props: { modelValue: 'home', items: linkItems, layout: 'rail' },
      global: { components: { RouterLink } },
    })
    const links = w.findAllComponents({ name: 'RouterLink' })
    expect(links).toHaveLength(1)
    expect(links[0]!.props('to')).toBe('/home')
    w.unmount()
  })
})


describe('pane resizing', () => {
  // Reduced motion: the anchoring spring jumps, so the settled width is there right away
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    localStorage.clear()
  })

  const listDetail = (props = {}) =>
    mount(MListDetail, {
      props: { resizable: true, ...props },
      slots: { list: '<p class="list">list</p>', detail: '<p class="detail">detail</p>' },
      attachTo: document.body,
    })
  // Pointer events at given times (ms): synthetic ones are dispatched microseconds apart, a fling of millions of px/s
  const at = (type: string, clientX: number, t: number) => {
    const e = new PointerEvent(type, { clientX, button: 0, bubbles: true })
    Object.defineProperty(e, 'timeStamp', { value: t })
    return e
  }
  // A drag that stops before the release (no fling)
  const drag = async (handle: HTMLElement, dx: number) => {
    handle.dispatchEvent(at('pointerdown', 500, 1000))
    handle.dispatchEvent(at('pointermove', 500 + dx / 2, 1200))
    handle.dispatchEvent(at('pointermove', 500 + dx, 1400))
    handle.dispatchEvent(at('pointerup', 500 + dx, 1600))
    await nextTick()
  }

  it('puts a separator between the panes and settles a drag to the closest anchor', async () => {
    const w = listDetail()
    await nextTick()
    const [list, handle] = Array.from(w.element.children) as HTMLElement[]
    expect(handle!.getAttribute('role')).toBe('separator')
    // Compose's default drag handle content description
    expect(handle!.getAttribute('aria-label')).toBe('Pane expansion drag handle')
    expect(list!.style.width).toBe('360px')
    // 1000px wide, 976px for the panes: 360 + 100 = 460 is closest to '50%' (488)
    await drag(handle!, 100)
    expect(list!.style.width).toBe('488px')
    expect(w.emitted('resize')![0]).toEqual(['50%'])
    w.unmount()
  })

  it('a fling carries on before settling: the anchor closest to where it would stop', async () => {
    const w = listDetail()
    await nextTick()
    const [list, handle] = Array.from(w.element.children) as HTMLElement[]
    // 360 → 380 in 20ms, released while moving: 1000px/s, which coasts to ~630: '50%' (488), not the next anchor (412)
    handle!.dispatchEvent(at('pointerdown', 500, 1000))
    handle!.dispatchEvent(at('pointermove', 510, 1010))
    handle!.dispatchEvent(at('pointermove', 520, 1020))
    handle!.dispatchEvent(at('pointerup', 520, 1020))
    await nextTick()
    expect(list!.style.width).toBe('488px')
    // Resting 50ms before lifting is no fling (VelocityTracker's 40ms): 488 → 520 settles back to 488
    handle!.dispatchEvent(at('pointerdown', 500, 2000))
    handle!.dispatchEvent(at('pointermove', 516, 2050))
    handle!.dispatchEvent(at('pointermove', 532, 2080))
    handle!.dispatchEvent(at('pointerup', 532, 2130))
    await nextTick()
    expect(list!.style.width).toBe('488px')
    w.unmount()
  })

  it('the handle has a 48dp touch target, kept inside the layout at an edge', async () => {
    const w = listDetail()
    await nextTick()
    const handle = w.element.children[1] as HTMLElement
    const hit = () => handle.querySelector('span[aria-hidden]')!.className
    expect(hit()).toContain('-start-3 -end-3')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    await nextTick()
    expect(hit()).toContain('start-0 -end-6')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await nextTick()
    expect(hit()).toContain('-start-6 end-0')
    w.unmount()
  })

  it('a tap or Enter goes to the next wider anchor; collapsing a pane hides it', async () => {
    const w = listDetail()
    await nextTick()
    const [list, handle, detail] = Array.from(w.element.children) as HTMLElement[]
    await drag(handle!, 0)
    expect(list!.style.width).toBe('412px')
    handle!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    await nextTick()
    expect(list!.style.width).toBe('0px')
    expect(list!.hasAttribute('inert')).toBe(true)
    handle!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await nextTick()
    expect(list!.hasAttribute('inert')).toBe(false)
    expect(detail!.hasAttribute('inert')).toBe(true)
    w.unmount()
  })

  it('right to left, dragging toward the start widens the list', async () => {
    document.documentElement.setAttribute('dir', 'rtl')
    const w = listDetail()
    await nextTick()
    const [list, handle] = Array.from(w.element.children) as HTMLElement[]
    await drag(handle!, -100)
    expect(list!.style.width).toBe('488px')
    document.documentElement.removeAttribute('dir')
    w.unmount()
  })

  it('remembers the width under resizeKey', async () => {
    const w = listDetail({ resizeKey: 'mail' })
    await nextTick()
    const handle = w.element.children[1] as HTMLElement
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await nextTick()
    w.unmount()
    const again = listDetail({ resizeKey: 'mail' })
    await nextTick()
    await nextTick()
    expect((again.element.children[0] as HTMLElement).style.width).toBe('412px')
    again.unmount()
  })

  it('MSupportingPane resizes the supporting pane, which grows toward the start', async () => {
    const w = mount(MSupportingPane, {
      props: { resizable: true },
      slots: { main: '<p>main</p>', supporting: '<p>side</p>' },
      attachTo: document.body,
    })
    await nextTick()
    const [, handle, side] = Array.from(w.element.children) as HTMLElement[]
    expect(side!.style.width).toBe('360px')
    await drag(handle!, -100)
    expect(side!.style.width).toBe('488px')
    handle!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await nextTick()
    expect(side!.style.width).toBe('412px')
    w.unmount()
  })

  it('no handle with one pane', async () => {
    const w = listDetail()
    await resize(700)
    expect(w.find('[role=separator]').exists()).toBe(false)
    expect((w.element.children[0] as HTMLElement).style.width).toBe('')
    w.unmount()
  })
})

describe('extra pane', () => {
  const listDetail = (props = {}) =>
    mount(MListDetail, {
      props: { showExtra: true, ...props },
      slots: {
        list: '<p class="list">list</p>',
        detail: '<p class="detail">detail</p>',
        extra: `<template #extra="{ close }"><button class="close" @click="close">x</button></template>`,
      },
      attachTo: document.body,
    })
  const paneOf = (w: ReturnType<typeof listDetail>, cls: string) => w.find(`.${cls}`).element.parentElement as HTMLElement
  const shown = (el: HTMLElement) => !el.hasAttribute('inert') && !el.classList.contains('hidden') && !el.classList.contains('invisible')

  it('MListDetail: three panes from 1200px, the list gives way at 840px, alone below', async () => {
    const w = listDetail()
    await resize(1300)
    expect([shown(paneOf(w, 'list')), shown(paneOf(w, 'detail')), shown(paneOf(w, 'close'))]).toEqual([true, true, true])
    expect(paneOf(w, 'close').style.width).toBe('412px')
    await resize(1000)
    expect([shown(paneOf(w, 'list')), shown(paneOf(w, 'detail')), shown(paneOf(w, 'close'))]).toEqual([false, true, true])
    expect(paneOf(w, 'close').style.width).toBe('360px')
    await resize(500)
    expect([shown(paneOf(w, 'list')), shown(paneOf(w, 'detail')), shown(paneOf(w, 'close'))]).toEqual([false, false, true])
    await w.find('.close').trigger('click')
    expect(w.emitted('update:showExtra')![0]).toEqual([false])
    await w.setProps({ showExtra: false })
    expect(shown(paneOf(w, 'list'))).toBe(true)
    expect(shown(paneOf(w, 'close'))).toBe(false)
    w.unmount()
  })

  it('MListDetail: pane expansion only with two panes shown: none with three, between detail and extra at 840px', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    const w = listDetail({ resizable: true })
    // Three expanded panes: ThreePaneScaffold has no expansion handle
    await resize(1300)
    expect(w.find('[role=separator]').exists()).toBe(false)
    // Two: the list gave way, the handle sits between detail and extra; the detail takes the room the extra leaves
    await resize(1000)
    const handle = w.find('[role=separator]').element as HTMLElement
    const detail = paneOf(w, 'detail')
    expect(detail.className).toContain('order-first')
    expect(detail.style.width).toBe('616px')
    expect(paneOf(w, 'close').style.width).toBe('')
    expect(paneOf(w, 'close').className).toContain('flex-1')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await nextTick()
    // End gives the detail all of it: the extra pane is collapsed
    expect(detail.style.width).toBe('976px')
    expect(paneOf(w, 'close').hasAttribute('inert')).toBe(true)
    w.unmount()
  })

  it('three partitions: the extra pane is always expanded (calculateThreePaneScaffoldValue)', async () => {
    const w = listDetail({ showExtra: false })
    await resize(1300)
    expect([shown(paneOf(w, 'list')), shown(paneOf(w, 'detail')), shown(paneOf(w, 'close'))]).toEqual([true, true, true])
    await resize(1000)
    expect(shown(paneOf(w, 'close'))).toBe(false)
    w.unmount()
    const s = mount(MSupportingPane, {
      slots: { main: '<p class="main">main</p>', supporting: '<p class="sup">sup</p>', extra: '<p class="ex">extra</p>' },
      attachTo: document.body,
    })
    await resize(1300)
    expect(paneOf(s, 'ex').style.display).not.toBe('none')
    expect(paneOf(s, 'sup').classList.contains('hidden')).toBe(false)
    await resize(1000)
    expect(paneOf(s, 'ex').style.display).toBe('none')
    s.unmount()
  })

  it('MSupportingPane: with the supporting pane out, the handle resizes the extra pane against the main one', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    const s = mount(MSupportingPane, {
      props: { resizable: true, showExtra: true },
      slots: { main: '<p class="main">main</p>', supporting: '<p class="sup">sup</p>', extra: '<p class="ex">extra</p>' },
      attachTo: document.body,
    })
    await resize(1000)
    const handle = s.find('[role=separator]').element as HTMLElement
    const extra = paneOf(s, 'ex')
    expect(extra.style.width).toBe('360px')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    await nextTick()
    // Home moves the handle to the start: the extra pane takes everything, the main pane collapses
    expect(extra.style.width).toBe('976px')
    expect(paneOf(s, 'main').hasAttribute('inert')).toBe(true)
    s.unmount()
  })

  it('MSupportingPane: the supporting pane gives way with two panes', async () => {
    const w = mount(MSupportingPane, {
      props: { showExtra: true },
      slots: { main: '<p class="main">m</p>', supporting: '<p class="sup">s</p>', extra: '<p class="ex">e</p>' },
      attachTo: document.body,
    })
    await resize(1300)
    expect([shown(paneOf(w as never, 'main')), shown(paneOf(w as never, 'sup')), paneOf(w as never, 'ex').style.display]).toEqual([true, true, ''])
    await resize(1000)
    expect([shown(paneOf(w as never, 'main')), shown(paneOf(w as never, 'sup'))]).toEqual([true, false])
    await resize(500)
    expect([shown(paneOf(w as never, 'main')), shown(paneOf(w as never, 'sup')), paneOf(w as never, 'ex').style.display]).toEqual([false, false, ''])
    await w.setProps({ showExtra: false })
    expect(paneOf(w as never, 'ex').style.display).toBe('none')
    w.unmount()
  })
})

describe('levitated panes', () => {
  const finish = (el: Element) => el.getAnimations().forEach((a) => a.finish())
  const settle = async () => {
    await nextTick()
    await nextTick()
  }
  const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

  const listDetail = (props = {}) =>
    mount(MListDetail, {
      props: { detailAdapt: 'levitate', ...props },
      slots: {
        list: '<p class="list">list</p>',
        detail: `<template #detail="{ levitated }"><p class="detail">{{ levitated }}</p></template>`,
        extra: '<p class="ex">extra</p>',
      },
      attachTo: document.body,
    })
  const paneOf = (w: { find: (s: string) => { element: Element } }, cls: string) => w.find(`.${cls}`).element.parentElement as HTMLElement

  it('MListDetail: one pane, the detail floats over the list with a scrim, on the modal layer', async () => {
    const w = listDetail()
    await resize(700)
    await w.setProps({ showDetail: true })
    await settle()
    const list = paneOf(w, 'list')
    const detail = paneOf(w, 'detail')
    // The list stays the pane under it instead of hiding, but under the scrim it isn't interactable
    // (ThreePaneScaffoldValue.isInteractable: no focus, out of the accessibility tree)
    expect(list.classList.contains('m3-ld-list-hidden')).toBe(false)
    expect(list.hasAttribute('inert')).toBe(true)
    expect(list.getAttribute('aria-hidden')).toBe('true')
    expect(detail.hasAttribute('inert')).toBe(false)
    // Compose's pane title for the primary pane
    expect(detail.getAttribute('role')).toBe('region')
    expect(detail.getAttribute('aria-label')).toBe('Primary pane')
    expect(w.find('.detail').text()).toBe('true')
    // Compose's default levitated size (360×420dp), centered, above the scrim
    expect(detail.style.width).toBe('360px')
    expect(detail.style.height).toBe('420px')
    expect(detail.className).toContain('my-auto mx-auto')
    expect(Number(detail.style.zIndex)).toBeGreaterThan(200)
    const scrim = detail.previousElementSibling as HTMLElement
    expect(scrim.className).toContain('bg-scrim/32')
    // Fades in (PaneMotion.EnterAsModal)
    expect(detail.getAnimations().length).toBeGreaterThan(0)
    finish(detail)
    finish(scrim)

    scrim.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(w.emitted('update:showDetail')![0]).toEqual([false])
    await w.setProps({ showDetail: false })
    await settle()
    // Fades out in place, then goes back to its hidden spot
    expect(detail.hasAttribute('inert')).toBe(true)
    expect(detail.style.width).toBe('360px')
    finish(detail)
    finish(scrim)
    await settle()
    expect(detail.classList.contains('m3-ld-detail-hidden')).toBe(true)
    expect(detail.style.width).toBe('')
    expect(w.find('.bg-scrim\\/32').exists()).toBe(false)

    // Escape dismisses it too
    await w.setProps({ showDetail: true })
    await settle()
    escape()
    expect(w.emitted('update:showDetail')![1]).toEqual([false])
    w.unmount()
  })

  it('MListDetail: alignment, no scrim, and two panes side by side as before', async () => {
    const w = listDetail({ showDetail: true, levitateAlign: 'bottom-end', levitateScrim: false, levitateWidth: '100%', levitateHeight: '50%' })
    await resize(700)
    await settle()
    const detail = paneOf(w, 'detail')
    expect(detail.className).toContain('mt-auto')
    expect(detail.className).toContain('ms-auto')
    expect(detail.style.height).toBe('50%')
    expect(w.find('.bg-scrim\\/32').exists()).toBe(false)
    // Without a scrim the list stays interactable
    expect(paneOf(w, 'list').hasAttribute('inert')).toBe(false)
    await resize(1000)
    await settle()
    expect(detail.style.width).toBe('')
    expect(detail.className).toContain('flex-1')
    expect(w.find('.detail').text()).toBe('false')
    w.unmount()
  })

  it('MListDetail: a levitated extra pane floats over the detail', async () => {
    const w = listDetail({ detailAdapt: 'hide', extraAdapt: 'levitate', showDetail: true, showExtra: true })
    await resize(700)
    await settle()
    // The detail is the pane under it, not interactable under the scrim
    expect(paneOf(w, 'detail').classList.contains('m3-ld-detail-hidden')).toBe(false)
    expect(paneOf(w, 'detail').hasAttribute('inert')).toBe(true)
    expect(paneOf(w, 'list').hasAttribute('inert')).toBe(true)
    expect(paneOf(w, 'ex').getAttribute('aria-label')).toBe('Tertiary pane')
    const extra = paneOf(w, 'ex')
    expect(extra.hasAttribute('inert')).toBe(false)
    expect(extra.style.width).toBe('360px')
    escape()
    expect(w.emitted('update:showExtra')![0]).toEqual([false])
    w.unmount()
  })

  const supporting = (props = {}) =>
    mount(MSupportingPane, {
      props: { singlePane: 'levitate', ...props },
      slots: {
        main: '<p class="main">main</p>',
        supporting: `<template #supporting="{ levitated }"><p class="sup">{{ levitated }}</p></template>`,
        extra: '<p class="ex">extra</p>',
      },
      attachTo: document.body,
    })

  it("MSupportingPane: singlePane='levitate' floats the supporting pane over the main one while open", async () => {
    const w = supporting()
    await resize(500)
    expect(w.find('.sup').exists()).toBe(false)
    await w.setProps({ open: true })
    await settle()
    expect(w.find('.sup').text()).toBe('true')
    const pane = paneOf(w, 'sup')
    expect(pane.style.width).toBe('360px')
    expect(Number(pane.style.zIndex)).toBeGreaterThan(200)
    // Pinned to the visible part of the column, which doesn't scroll under the scrim
    expect(pane.parentElement!.parentElement!.className).toContain('sticky')
    expect(w.classes()).toContain('overflow-hidden')
    expect(paneOf(w, 'main').classList.contains('hidden')).toBe(false)
    escape()
    expect(w.emitted('update:open')![0]).toEqual([false])
    // Two panes: beside the main one as before
    await resize(1000)
    await settle()
    expect(w.find('.sup').text()).toBe('false')
    w.unmount()
  })

  it('MSupportingPane: a levitated extra pane leaves the main pane in place', async () => {
    const w = supporting({ singlePane: 'below', extraAdapt: 'levitate', showExtra: true })
    await resize(500)
    await settle()
    expect(paneOf(w, 'main').classList.contains('hidden')).toBe(false)
    expect(paneOf(w, 'ex').style.width).toBe('360px')
    w.find('.bg-scrim\\/32').element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(w.emitted('update:showExtra')![0]).toEqual([false])
    w.unmount()
  })
})

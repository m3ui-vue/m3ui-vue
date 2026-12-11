import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MToolbar from '../components/MToolbar.vue'
import MFab from '../components/MFab.vue'
import MIconButton from '../components/MIconButton.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.restoreAllMocks()
})

// happy-dom has no layout: give the unclipped content natural widths
function sizes(w: VueWrapper, widths: Record<string, number>) {
  for (const [selector, width] of Object.entries(widths)) {
    const el = w.find(selector).element
    Object.defineProperty(el, 'offsetWidth', { configurable: true, get: () => width })
  }
}
const reduceMotion = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)
const button = (text: string) => () => h('button', text)

describe('MToolbar', () => {
  it('collapses a floating toolbar without a FAB to its center, closing #leading and #trailing', async () => {
    reduceMotion()
    wrapper = mount(MToolbar, {
      props: { variant: 'floating' },
      slots: { leading: button('back'), default: button('add'), trailing: button('more') },
    })
    const [lead, , trail] = wrapper.findAll('.overflow-hidden, [data-toolbar-center]').map((x) => x.element as HTMLElement)
    expect(wrapper.text()).toBe('backaddmore')
    expect(lead!.style.width).toBe('')
    await wrapper.setProps({ expanded: false })
    expect(lead!.style.width).toBe('0px')
    expect(trail!.style.width).toBe('0px')
    expect(lead!.hasAttribute('inert')).toBe(true)
    expect(trail!.hasAttribute('inert')).toBe(true)
    // The center stays reachable
    expect(wrapper.findAll('button').filter((b) => !b.element.closest('[inert]')).map((b) => b.text())).toEqual(['add'])
    await wrapper.setProps({ expanded: true })
    expect(lead!.style.width).toBe('')
    expect(lead!.hasAttribute('inert')).toBe(false)
  })

  it('collapses into its FAB, keeping its footprint, while the FAB grows from 56 to 80px', async () => {
    reduceMotion()
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', fabPosition: 'end' },
      slots: { default: button('add'), fab: () => h(MFab, { icon: 'edit', label: 'Edit' }) },
    })
    sizes(wrapper, { '.w-max': 200 })
    const fabBox = wrapper.find('.size-14 > .absolute').element as HTMLElement
    const body = wrapper.find('.rounded-full.overflow-x-auto').element as HTMLElement
    const region = body.parentElement!
    expect(fabBox.style.width).toBe('56px')
    await wrapper.setProps({ expanded: false })
    expect(body.style.width).toBe('0px')
    expect(region.style.width).toBe('200px')
    expect(fabBox.style.width).toBe('80px')
    expect(fabBox.style.height).toBe('80px')
    expect(body.hasAttribute('inert')).toBe(true)
    // The toolbar sizes the FAB, square even with a label (which names it), in the standard toolbar FAB's color
    const fab = wrapper.findComponent(MFab).find('button')
    expect(fab.classes()).toContain('w-full')
    expect(fab.attributes('aria-label')).toBe('Edit')
    expect(fab.text()).toBe('edit')
    expect(fab.classes()).toContain('bg-primary-container')
    await wrapper.setProps({ expanded: true })
    expect(body.style.width).toBe('')
    expect(region.style.width).toBe('')
    expect(fabBox.style.width).toBe('56px')
  })

  it('gives the FAB of a colored toolbar the vibrant FAB color', () => {
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', fabPosition: 'end', color: 'primary' },
      slots: { default: button('add'), fab: () => h(MFab, { icon: 'edit', label: 'Edit' }) },
    })
    expect(wrapper.findComponent(MFab).find('button').classes()).toContain('bg-tertiary-container')
  })

  it('springs closed and settles', async () => {
    wrapper = mount(MToolbar, {
      props: { variant: 'floating' },
      slots: { leading: button('back'), default: button('add') },
    })
    sizes(wrapper, { '.overflow-hidden > div': 96 })
    const lead = wrapper.find('.overflow-hidden').element as HTMLElement
    await wrapper.setProps({ expanded: false })
    await new Promise((r) => setTimeout(r, 120))
    const mid = parseFloat(lead.style.width)
    expect(mid).toBeGreaterThan(-1)
    expect(mid).toBeLessThan(96)
    await new Promise((r) => setTimeout(r, 900))
    expect(lead.style.width).toBe('0px')
  })

  it('starts collapsed when rendered with expanded false', () => {
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', expanded: false },
      slots: { leading: button('back'), default: button('add') },
    })
    expect((wrapper.find('.overflow-hidden').element as HTMLElement).style.width).toBe('0px')
  })

  it('collapses on scroll down and expands on scroll up, 40px each way, when asked', async () => {
    reduceMotion()
    const list = document.createElement('div')
    document.body.appendChild(list)
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', collapseOnScroll: list, 'onUpdate:expanded': (v: boolean) => wrapper!.setProps({ expanded: v }) },
      slots: { leading: button('back'), default: button('add') },
    })
    const scrollTo = async (top: number) => {
      list.scrollTop = top
      list.dispatchEvent(new Event('scroll'))
      await nextTick()
    }
    await scrollTo(30)
    expect(wrapper.props('expanded')).toBe(true)
    await scrollTo(50)
    expect(wrapper.props('expanded')).toBe(false)
    // Back up less than 40px: stays collapsed
    await scrollTo(20)
    expect(wrapper.props('expanded')).toBe(false)
    await scrollTo(5)
    expect(wrapper.props('expanded')).toBe(true)
    expect(wrapper.emitted('update:expanded')).toEqual([[false], [true]])
    list.remove()
  })

  it('does not collapse on scroll unless asked', async () => {
    wrapper = mount(MToolbar, { props: { variant: 'floating' }, slots: { leading: button('back'), default: button('add') } })
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 300 })
    window.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(wrapper.emitted('update:expanded')).toBeUndefined()
  })

  it('never collapses a docked toolbar', async () => {
    reduceMotion()
    wrapper = mount(MToolbar, {
      props: { variant: 'docked', expanded: false },
      slots: { leading: button('back'), default: button('add'), trailing: button('more') },
    })
    const lead = wrapper.find('.overflow-hidden').element as HTMLElement
    expect(lead.style.width).toBe('')
    expect(lead.hasAttribute('inert')).toBe(false)
  })

  it('renders the items directly in the body without #leading or #trailing, as before', () => {
    wrapper = mount(MToolbar, { slots: { default: () => [h('button', 'a'), h('button', 'b')] } })
    expect(wrapper.find('.h-16').element.children).toHaveLength(2)
  })

  // Compose's docked toolbar (FlexibleBottomAppBar, DockedToolbarTokens): no divider, 16dp sides, 64dp tall
  it('draws no divider on a docked toolbar unless asked', () => {
    wrapper = mount(MToolbar, { slots: { default: button('a') } })
    const body = wrapper.find('.h-16').element
    expect(body.className).not.toContain('border')
    expect(body.className).toContain('px-4')
    wrapper.unmount()
    wrapper = mount(MToolbar, { props: { divider: true }, slots: { default: button('a') } })
    expect(wrapper.find('.h-16').classes()).toEqual(expect.arrayContaining(['border-t', 'border-outline-variant']))
    wrapper.unmount()
    wrapper = mount(MToolbar, { props: { divider: true, orientation: 'vertical' }, slots: { default: button('a') } })
    expect(wrapper.find('.w-16').classes()).toEqual(expect.arrayContaining(['border-e', 'h-full']))
  })

  it('spaces items 32px apart, centered, with align fixed (FlexibleFixedHorizontalArrangement)', () => {
    wrapper = mount(MToolbar, { props: { align: 'fixed' }, slots: { default: button('a') } })
    const body = wrapper.find('.h-16')
    expect(body.classes()).toEqual(expect.arrayContaining(['gap-8', 'justify-center']))
    expect(body.classes()).not.toContain('gap-1')
  })

  it('pads a docked toolbar by the bottom and side safe areas with safeArea', () => {
    wrapper = mount(MToolbar, { props: { safeArea: true }, slots: { default: button('a') } })
    const body = wrapper.find('.w-full')
    expect(body.classes()).toEqual(expect.arrayContaining(['pb-(--m3-safe-bottom)', 'h-[calc(4rem+var(--m3-safe-bottom))]']))
    expect(body.classes()).not.toContain('px-4')
  })

  // FloatingToolbar.kt, HorizontalFloatingToolbarWithFabLayout: the toolbar Row has horizontalScroll and is measured
  // within the room left (VerticalFloatingToolbarWithFabLayout: verticalScroll)
  it('lets a toolbar with a FAB shrink to the room left and scroll', () => {
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', fabPosition: 'end' },
      slots: { default: button('add'), fab: () => h(MFab, { icon: 'edit', label: 'Edit' }) },
    })
    const body = wrapper.find('[inert], .rounded-full.h-16')
    expect(body.classes()).toEqual(expect.arrayContaining(['overflow-x-auto', 'max-w-full', 'scrollbar-none']))
    const region = body.element.parentElement!
    expect(region.className).toContain('min-w-0')
    expect(region.className).not.toContain('shrink-0')
    wrapper.unmount()
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', fabPosition: 'end', orientation: 'vertical' },
      slots: { default: button('add'), fab: () => h(MFab, { icon: 'edit', label: 'Edit' }) },
    })
    expect(wrapper.find('.rounded-full.w-16').classes()).toEqual(expect.arrayContaining(['overflow-y-auto', 'max-h-full']))
  })

  // The pill's shadowElevation is lerp(collapsed Level0, expanded Level1, expandedProgress)
  it('fades the elevation of a toolbar with a FAB as it collapses', async () => {
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', fabPosition: 'end' },
      slots: { default: button('add'), fab: () => h(MFab, { icon: 'edit', label: 'Edit' }) },
    })
    sizes(wrapper, { '.w-max': 200 })
    const shadow = wrapper.find('[data-toolbar-shadow]').element as HTMLElement
    expect(shadow.className).toContain('shadow-elevation-1')
    expect(wrapper.find('.rounded-full.overflow-x-auto').classes()).not.toContain('shadow-elevation-1')
    expect(shadow.style.opacity).toBe('')
    await wrapper.setProps({ expanded: false })
    await new Promise((r) => setTimeout(r, 80))
    const mid = Number(shadow.style.opacity)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(1)
    expect(parseFloat(shadow.style.width)).toBeCloseTo(200 * mid, 0)
    await new Promise((r) => setTimeout(r, 900))
    expect(shadow.style.opacity).toBe('0')
  })

  // minimumInteractiveBalancedPadding: a 52x40 wide icon button takes 52x48, 4px from the top but 0 from the side,
  // so the center gets 2 x 4px more width while no #leading / #trailing shows
  it('balances the padding around the center by the items\' minimum interactive offsets', async () => {
    reduceMotion()
    wrapper = mount(MToolbar, {
      props: { variant: 'floating' },
      slots: { default: () => h(MIconButton, { icon: 'add', label: 'Add', width: 'wide' }) },
      attachTo: document.body,
    })
    const body = wrapper.find('.min-h-16').element as HTMLElement
    const btn = wrapper.find('button').element as HTMLElement
    const pad = (side: 'Left' | 'Top') => parseFloat(getComputedStyle(body)[`padding${side}`]) || 8
    body.getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 64, width: 200, height: 64, x: 0, y: 0, toJSON() {} }) as DOMRect
    btn.getBoundingClientRect = () => ({ left: pad('Left'), top: pad('Top') + 4, right: pad('Left') + 52, bottom: pad('Top') + 44, width: 52, height: 40, x: 0, y: 0, toJSON() {} }) as DOMRect
    await wrapper.setProps({ align: 'center' })
    expect(body.style.padding).toBe('8px 12px')
    // With #leading showing there's none; collapsed to the center, the center gets it
    wrapper.unmount()
    wrapper = mount(MToolbar, {
      props: { variant: 'floating' },
      slots: { leading: button('back'), default: () => h(MIconButton, { icon: 'add', label: 'Add', width: 'wide' }) },
      attachTo: document.body,
    })
    const center = wrapper.find('[data-toolbar-center]').element as HTMLElement
    const b2 = center.querySelector('button')!
    center.getBoundingClientRect = () => ({ left: 0, top: 0, right: 52, bottom: 48, width: 52, height: 48, x: 0, y: 0, toJSON() {} }) as DOMRect
    b2.getBoundingClientRect = () => {
      const l = parseFloat(center.style.paddingLeft) || 0
      const t = parseFloat(center.style.paddingTop) || 0
      return { left: l, top: t + 4, right: l + 52, bottom: t + 44, width: 52, height: 40, x: 0, y: 0, toJSON() {} } as DOMRect
    }
    await wrapper.setProps({ align: 'center' })
    expect(center.style.padding).toBe('')
    await wrapper.setProps({ expanded: false })
    expect(center.style.padding).toBe('0px 4px')
  })

  // HorizontalFloatingToolbar: expanded = !forceCollapse && (touchExplorationServiceEnabled || expanded), with a
  // custom "Collapse" accessibility action setting forceCollapse. Ours: keyboard focus inside, and Escape
  it('shows expanded while keyboard focus is inside, without changing expanded, and Escape collapses it', async () => {
    reduceMotion()
    wrapper = mount(MToolbar, {
      props: { variant: 'floating', expanded: false },
      slots: { leading: button('back'), default: () => h('button', { class: 'c' }, 'add') },
      attachTo: document.body,
    })
    const lead = wrapper.find('.overflow-hidden').element as HTMLElement
    const c = wrapper.find('.c').element as HTMLElement
    expect(lead.hasAttribute('inert')).toBe(true)
    vi.spyOn(c, 'matches').mockImplementation((sel: string) => sel === ':focus-visible')
    c.focus()
    c.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await nextTick()
    expect(lead.style.width).toBe('')
    expect(lead.hasAttribute('inert')).toBe(false)
    expect(wrapper.emitted('update:expanded')).toBeUndefined()
    c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(lead.style.width).toBe('0px')
    expect(lead.hasAttribute('inert')).toBe(true)
    // Focus leaving drops both: back to what `expanded` says
    c.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    await wrapper.setProps({ expanded: true })
    expect(lead.style.width).toBe('')
  })

  it('lets the icon buttons inside take its content color', () => {
    wrapper = mount(MToolbar, { slots: { default: button('a') } })
    expect(wrapper.classes()).toContain('[--m3-content-color:currentColor]')
  })
})

describe('MToolbar keyboard', () => {
  it('is a toolbar whose arrows move between its controls (wrapping, Home/End), leaving a slider its own', async () => {
    const w = mount(MToolbar, {
      attachTo: document.body,
      slots: { default: '<button id="a">A</button><button id="b">B</button><div role="slider" tabindex="0" id="s"></div><button id="c">C</button>' },
    })
    expect(w.attributes('role')).toBe('toolbar')
    expect(w.attributes('aria-orientation')).toBe('horizontal')
    const el = (id: string) => document.getElementById(id) as HTMLElement
    el('a').focus()
    el('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(document.activeElement).toBe(el('b'))
    el('b').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(document.activeElement).toBe(el('c'))
    el('c').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(document.activeElement).toBe(el('a'))
    el('s').focus()
    el('s').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(document.activeElement).toBe(el('s'))
    w.unmount()
  })
})

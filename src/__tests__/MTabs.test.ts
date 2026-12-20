import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import MTabs from '../components/MTabs.vue'

const tabs = [
  { value: 'flights', label: 'Flights', icon: 'flight' },
  { value: 'hotels', label: 'Hotels', icon: 'hotel' },
]

// The tab's classes plus its content box's (where the icon/label direction lives)
const firstTab = (props: Record<string, unknown>, list: unknown[] = tabs) => {
  const b = mount(MTabs, { props: { modelValue: 'flights', tabs: list, ...props } }).find('button')
  return [...b.classes(), ...(b.find('[data-tab-content]').exists() ? b.find('[data-tab-content]').classes() : [])]
}

describe('MTabs', () => {
  it('stacks primary icons above the label in a 64px tab by default', () => {
    const c = firstTab({})
    expect(c).toContain('flex-col')
    expect(c).toContain('min-h-16')
  })

  it('puts the icon beside the label in a 48px tab with iconPosition="leading" (LeadingIconTab)', () => {
    const c = firstTab({ iconPosition: 'leading' })
    expect(c).toContain('flex-row')
    expect(c).toContain('min-h-12')
    expect(c).toContain('gap-2')
  })

  it('keeps secondary icons beside the label by default and stacks them with iconPosition="top"', () => {
    expect(firstTab({ variant: 'secondary' })).toContain('flex-row')
    const c = firstTab({ variant: 'secondary', iconPosition: 'top' })
    expect(c).toContain('flex-col')
    expect(c).toContain('min-h-16')
  })

  it('pads tabs by 16px (HorizontalTextPadding) and centers a text tab in 48px, lifting only icon+label tabs', () => {
    const text = firstTab({}, [{ value: 'flights', label: 'Flights' }])
    expect(text).toContain('px-4')
    expect(text).toContain('min-h-12')
    expect(text).not.toContain('pb-1.5')
    expect(firstTab({})).toContain('pb-1.5')
    expect(firstTab({ variant: 'secondary', iconPosition: 'top' })).toContain('pb-1.5')
  })

  describe('icon-only tabs (PrimaryIconTabs / SecondaryIconTabs)', () => {
    const icons = [
      { value: 'flights', icon: 'flight', ariaLabel: 'Flights' },
      { value: 'hotels', icon: 'hotel', ariaLabel: 'Hotels' },
    ]
    it('are 48px tabs named by ariaLabel, with no label text', () => {
      const w = mount(MTabs, { props: { modelValue: 'flights', tabs: icons } })
      const b = w.find('button')
      expect(b.classes()).toContain('min-h-12')
      expect(b.classes()).not.toContain('min-h-16')
      expect(b.attributes('aria-label')).toBe('Flights')
      expect(b.text()).toBe('flight') // only the icon's ligature
    })
    it('a labelled tab can still override its accessible name', () => {
      const w = mount(MTabs, { props: { modelValue: 'flights', tabs: [{ value: 'flights', label: 'Fl.', ariaLabel: 'Flights' }] } })
      expect(w.find('button').attributes('aria-label')).toBe('Flights')
    })
  })

  describe('badges', () => {
    it('puts a numeric badge on the label', () => {
      const w = mount(MTabs, { props: { modelValue: 'a', tabs: [{ value: 'a', label: 'Inbox', badge: 3 }, { value: 'b', label: 'Sent' }] } })
      const [first, second] = w.findAll('button')
      const badge = first!.findComponent({ name: 'MBadge' })
      expect(badge.exists()).toBe(true)
      expect(badge.text()).toContain('Inbox')
      expect(badge.text()).toContain('3')
      expect(second!.findComponent({ name: 'MBadge' }).exists()).toBe(false)
    })
    it('puts a dot badge on the icon of an icon-only tab', () => {
      const w = mount(MTabs, { props: { modelValue: 'a', tabs: [{ value: 'a', icon: 'mail', ariaLabel: 'Mail', badgeDot: true }] } })
      const badge = w.findComponent({ name: 'MBadge' })
      expect(badge.props('dot')).toBe(true)
      expect(badge.find('.material-symbols-outlined, i, span').exists()).toBe(true)
      expect(badge.text()).toContain('mail')
    })
  })

  describe('accessibility (WAI-ARIA tabs)', () => {
    const list = [
      { value: 'a', label: 'A', panelId: 'panel-a' },
      { value: 'b', label: 'B', disabled: true },
      { value: 'c', label: 'C', id: 'my-tab-c' },
      { value: 'd', label: 'D' },
    ]
    it('is a tablist of tabs with aria-selected, aria-controls, ids and a single tab stop', () => {
      const w = mount(MTabs, { props: { modelValue: 'c', tabs: list } })
      expect(w.find('[role="tablist"]').exists()).toBe(true)
      const bs = w.findAll('button')
      expect(bs.map((b) => b.attributes('role'))).toEqual(['tab', 'tab', 'tab', 'tab'])
      expect(bs.map((b) => b.attributes('aria-selected'))).toEqual(['false', 'false', 'true', 'false'])
      expect(bs[0]!.attributes('aria-controls')).toBe('panel-a')
      expect(bs[2]!.attributes('id')).toBe('my-tab-c')
      expect(bs[0]!.attributes('id')).toBeTruthy()
      expect(bs.map((b) => b.attributes('tabindex'))).toEqual(['-1', '-1', '0', '-1'])
    })
    it('moves focus with the arrow keys (wrapping, skipping disabled tabs), Home and End, without selecting', async () => {
      const w = mount(MTabs, { props: { modelValue: 'a', tabs: list }, attachTo: document.body })
      const bs = () => w.findAll('button')
      const key = async (k: string) => { await w.find('[role="tablist"]').trigger('keydown', { key: k }) }
      await key('ArrowRight')
      expect(document.activeElement).toBe(bs()[2]!.element) // B is disabled
      expect(bs()[2]!.attributes('tabindex')).toBe('0')
      await key('ArrowRight'); expect(document.activeElement).toBe(bs()[3]!.element)
      await key('ArrowRight'); expect(document.activeElement).toBe(bs()[0]!.element)
      await key('ArrowLeft'); expect(document.activeElement).toBe(bs()[3]!.element)
      await key('Home'); expect(document.activeElement).toBe(bs()[0]!.element)
      await key('End'); expect(document.activeElement).toBe(bs()[3]!.element)
      expect(w.emitted('update:modelValue')).toBeUndefined()
      w.unmount()
    })
    it('swaps the arrow keys right to left', async () => {
      const host = document.createElement('div')
      host.setAttribute('dir', 'rtl')
      document.body.appendChild(host)
      const w = mount(MTabs, { props: { modelValue: 'a', tabs: list }, attachTo: host })
      await w.find('[role="tablist"]').trigger('keydown', { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(w.findAll('button')[2]!.element)
      w.unmount(); host.remove()
    })
  })

  it('has a state layer and ripple in the selected color, and a focus ring', async () => {
    const w = mount(MTabs, { props: { modelValue: 'flights', tabs }, attachTo: document.body })
    const b = w.findAll('button')[1]!
    expect(b.classes()).toContain('before:bg-primary')
    expect(b.classes()).toContain('enabled:hover:before:opacity-[0.08]')
    expect(b.classes()).toContain('focus-visible:outline-secondary')
    b.element.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 5, clientY: 5, bubbles: true }))
    const ripple = b.element.querySelector('.m3-ripple') as HTMLElement
    expect(ripple).not.toBeNull()
    expect(ripple.style.background).toContain('--color-primary')
    w.unmount()
  })

  it('renders custom tab content through #tab', () => {
    const w = mount(MTabs, {
      props: { modelValue: 'hotels', tabs },
      slots: { tab: `<template #tab="{ tab, selected, index }"><b class="fancy">{{ index }}{{ tab.label }}{{ selected ? '*' : '' }}</b></template>` },
    })
    expect(w.findAll('.fancy').map((e) => e.text())).toEqual(['0Flights', '1Hotels*'])
  })

  it('drops the divider with divider=false', () => {
    expect(mount(MTabs, { props: { modelValue: 'flights', tabs } }).classes()).toContain('border-b')
    expect(mount(MTabs, { props: { modelValue: 'flights', tabs, divider: false } }).classes()).not.toContain('border-b')
  })

  it('pads a scrollable row by 52px at both ends (edgePadding) and keeps tabs at least 90px wide', () => {
    const w = mount(MTabs, { props: { modelValue: 'flights', tabs, scrollable: true } })
    const list = w.find('[role="tablist"]').element as HTMLElement
    expect(list.style.paddingInline).toBe('52px')
    expect((w.find('button').element as HTMLElement).style.minWidth).toBe('90px')
    const none = mount(MTabs, { props: { modelValue: 'flights', tabs, scrollable: true, edgePadding: 0 } })
    expect((none.find('[role="tablist"]').element as HTMLElement).style.paddingInline).toBe('')
  })

  // TabRow.kt: PrimaryScrollableTabRow/SecondaryScrollableTabRow(minTabWidth = ScrollableTabRowMinTabWidth)
  it('takes minTabWidth for a scrollable row\'s tabs, and leaves fixed rows alone', () => {
    const w = mount(MTabs, { props: { modelValue: 'flights', tabs, scrollable: true, minTabWidth: 120 } })
    expect((w.find('button').element as HTMLElement).style.minWidth).toBe('120px')
    const fixed = mount(MTabs, { props: { modelValue: 'flights', tabs, minTabWidth: 120 } })
    expect((fixed.find('button').element as HTMLElement).style.minWidth).toBe('')
  })

  describe('primary indicator: as wide as the tab content, centered (matchContentSize)', () => {
    const proto = HTMLElement.prototype
    const saved = ['offsetLeft', 'offsetWidth'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const)
    afterEach(() => {
      for (const [k, d] of saved) {
        if (d) Object.defineProperty(proto, k, d)
        else delete (proto as unknown as Record<string, unknown>)[k]
      }
    })
    function layout(content: number) {
      // Two fixed 200px tabs whose content is `content` px wide
      Object.defineProperty(proto, 'offsetLeft', {
        configurable: true,
        get(this: HTMLElement) { return this.tagName === 'BUTTON' ? [...this.parentElement!.children].indexOf(this) * 200 : 0 },
      })
      Object.defineProperty(proto, 'offsetWidth', {
        configurable: true,
        get(this: HTMLElement) { return this.tagName === 'BUTTON' ? 200 : this.hasAttribute('data-tab-content') ? content : 400 },
      })
    }
    const bar = (w: ReturnType<typeof mount>) => {
      const el = w.find('[role="tablist"] > div').element as HTMLElement
      return { left: parseFloat(el.style.left), width: parseFloat(el.style.width) }
    }
    it('matches the label width, centered in the tab', async () => {
      layout(60)
      const w = mount(MTabs, { props: { modelValue: 'hotels', tabs } })
      await flushPromises()
      expect(bar(w)).toEqual({ left: 270, width: 60 })
    })
    it('is at least 24px (an icon-only tab), and at most the tab minus its padding', async () => {
      layout(10)
      const w = mount(MTabs, { props: { modelValue: 'flights', tabs } })
      await flushPromises()
      expect(bar(w)).toEqual({ left: 88, width: 24 })
      layout(500)
      const w2 = mount(MTabs, { props: { modelValue: 'flights', tabs } })
      await flushPromises()
      expect(bar(w2)).toEqual({ left: 16, width: 168 })
    })
    it('secondary spans the whole tab', async () => {
      layout(60)
      const w = mount(MTabs, { props: { modelValue: 'hotels', tabs, variant: 'secondary' } })
      await flushPromises()
      expect(bar(w)).toEqual({ left: 200, width: 200 })
    })
  })

  it('emits the picked tab', async () => {
    const w = mount(MTabs, { props: { modelValue: 'flights', tabs } })
    await w.findAll('button')[1]!.trigger('click')
    expect(w.emitted('update:modelValue')).toEqual([['hotels']])
  })

  describe('scrollable: keeps the active tab in view (ScrollableTabRow)', () => {
    // A 390px row holding eight 120px tabs (960px of content): happy-dom has
    // no layout, so the geometry is mocked on the prototype.
    const many = Array.from({ length: 8 }, (_, i) => ({ value: i, label: `Tab ${i}` }))
    const proto = HTMLElement.prototype
    const saved = ['offsetLeft', 'offsetWidth', 'clientWidth', 'scrollWidth'].map(
      (k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const,
    )
    const isTab = (el: HTMLElement) => el.tagName === 'BUTTON'
    // Per-tab widths, editable mid-test to simulate a tab resizing after mount.
    let widths: number[] = []
    const tabIndex = (el: HTMLElement) => [...el.parentElement!.querySelectorAll(':scope > button')].indexOf(el)
    function mockLayout(w: number[] = Array(8).fill(120)) {
      widths = w
      Object.defineProperty(proto, 'offsetLeft', {
        configurable: true,
        get(this: HTMLElement) { return isTab(this) ? widths.slice(0, tabIndex(this)).reduce((a, b) => a + b, 0) : 0 },
      })
      Object.defineProperty(proto, 'offsetWidth', { configurable: true, get(this: HTMLElement) { return isTab(this) ? widths[tabIndex(this)]! : 390 } })
      Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return 390 } })
      Object.defineProperty(proto, 'scrollWidth', {
        configurable: true,
        get(this: HTMLElement) { return this.querySelector('button') ? Math.max(390, widths.reduce((a, b) => a + b, 0)) : 390 },
      })
    }
    function spyScroll() {
      const calls: ScrollToOptions[] = []
      vi.spyOn(proto, 'scrollTo').mockImplementation(function (this: HTMLElement, opts?: ScrollToOptions | number) {
        if (typeof opts === 'object') { calls.push(opts); this.scrollLeft = opts.left ?? 0 }
      } as typeof proto.scrollTo)
      return calls
    }
    function mockReducedMotion(reduce: boolean) {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
    }

    afterEach(() => {
      for (const [k, d] of saved) {
        if (d) Object.defineProperty(proto, k, d)
        else delete (proto as unknown as Record<string, unknown>)[k]
      }
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    })

    it('scrolls the row (not the page) to the active tab on mount, without animation', async () => {
      mockLayout(); mockReducedMotion(false)
      const calls = spyScroll()
      const intoView = vi.fn()
      vi.spyOn(proto, 'scrollIntoView').mockImplementation(intoView)
      mount(MTabs, { props: { modelValue: 4, tabs: many, scrollable: true } })
      await flushPromises()
      // tab 4 spans 480–600: centered → 540 - 195 = 345
      expect(calls).toEqual([{ left: 345, behavior: 'auto' }])
      expect(intoView).not.toHaveBeenCalled()
    })

    it('smooth-scrolls to the new tab when modelValue changes, clamped to the row ends', async () => {
      mockLayout(); mockReducedMotion(false)
      const calls = spyScroll()
      const w = mount(MTabs, { props: { modelValue: 0, tabs: many, scrollable: true } })
      await flushPromises()
      expect(calls).toEqual([]) // first tab already in view
      await w.setProps({ modelValue: 7 })
      await flushPromises()
      expect(calls).toEqual([{ left: 960 - 390, behavior: 'smooth' }])
      await w.setProps({ modelValue: 1 })
      await flushPromises()
      expect(calls[1]).toEqual({ left: 0, behavior: 'smooth' })
    })

    it('jumps instead of animating with prefers-reduced-motion', async () => {
      mockLayout(); mockReducedMotion(true)
      const calls = spyScroll()
      const w = mount(MTabs, { props: { modelValue: 0, tabs: many, scrollable: true } })
      await flushPromises()
      await w.setProps({ modelValue: 5 })
      await flushPromises()
      expect(calls).toEqual([{ left: 465, behavior: 'auto' }])
    })

    it('does not pull the row back when an unchanged tabs array is passed again', async () => {
      mockLayout(); mockReducedMotion(false)
      const calls = spyScroll()
      const w = mount(MTabs, { props: { modelValue: 4, tabs: many, scrollable: true } })
      await flushPromises()
      await w.setProps({ tabs: many.map((t) => ({ ...t })) })
      await flushPromises()
      expect(calls).toHaveLength(1)
    })

    it('keeps the smooth scroll when a new tabs array arrives with the new modelValue (inline :tabs)', async () => {
      // A parent with an inline `:tabs="[...]"` re-renders on the v-model update, so a fresh array arrives in the
      // same tick as the new value. Its watcher used to follow up with an instant scroll that cut the smooth one
      // short: the row jumped to its end while the indicator was still on the old tab (issue #4)
      mockLayout(); mockReducedMotion(false)
      // A real smooth scroll takes a while: scrollLeft hasn't moved yet when the next call comes
      const calls: ScrollToOptions[] = []
      vi.spyOn(proto, 'scrollTo').mockImplementation(function (this: HTMLElement, opts?: ScrollToOptions | number) {
        if (typeof opts !== 'object') return
        calls.push(opts)
        if (opts.behavior !== 'smooth') this.scrollLeft = opts.left ?? 0
      } as typeof proto.scrollTo)
      const w = mount(MTabs, { props: { modelValue: 7, tabs: many, scrollable: true } })
      await flushPromises()
      calls.length = 0
      await w.setProps({ modelValue: 0, tabs: many.map((t) => ({ ...t })) })
      await flushPromises()
      expect(calls).toEqual([{ left: 0, behavior: 'smooth' }])
    })

    it('starts the indicator spring with a 60Hz step even when the first rAF timestamp predates the click', async () => {
      // Chrome stamps a rAF callback with its frame's start, often before the click that requested it (up to
      // -15ms measured). The negative step used to leap the indicator ~16% of the way on its first frame (issue #4)
      mockLayout(); mockReducedMotion(false)
      const frames: FrameRequestCallback[] = []
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
      vi.stubGlobal('cancelAnimationFrame', () => {})
      const w = mount(MTabs, { props: { modelValue: 5, tabs: many, variant: 'secondary' } })
      await flushPromises()
      const before = frames.length
      await w.setProps({ modelValue: 0 })
      await flushPromises()
      expect(frames.length).toBe(before + 1)
      const t0 = performance.now()
      frames.at(-1)!(t0 - 15)
      await flushPromises()
      const left = parseFloat((w.find('.bg-primary.absolute').element as HTMLElement).style.left)
      // From 600px to 0 on DefaultSpatial (0.9 / 700), one 1/60s semi-implicit Euler step: 600 - 700·600/3600
      expect(left).toBeCloseTo(600 - (700 * 600) / 3600, 0)
    })

    it('never scrolls a fixed (non-scrollable) row', async () => {
      mockLayout(); mockReducedMotion(false)
      const calls = spyScroll()
      const w = mount(MTabs, { props: { modelValue: 4, tabs: many } })
      await flushPromises()
      await w.setProps({ modelValue: 7 })
      await flushPromises()
      expect(calls).toEqual([])
    })

    // A fake ResizeObserver the test can fire by hand (happy-dom's never reports).
    class FakeRO {
      static instances: FakeRO[] = []
      targets = new Set<Element>()
      disconnected = false
      constructor(public cb: ResizeObserverCallback) { FakeRO.instances.push(this) }
      observe(el: Element) { this.targets.add(el); this.fire([el]) }
      unobserve(el: Element) { this.targets.delete(el) }
      disconnect() { this.targets.clear(); this.disconnected = true }
      fire(els: Element[] = [...this.targets]) {
        const entries = els.map((target) => {
          const el = target as HTMLElement
          return { target, contentRect: { width: el.offsetWidth, height: 48 } } as unknown as ResizeObserverEntry
        })
        this.cb(entries, this as unknown as ResizeObserver)
      }
    }
    function stubRO() { FakeRO.instances = []; vi.stubGlobal('ResizeObserver', FakeRO) }
    const indicator = (w: ReturnType<typeof mount>) => {
      const el = w.find('button').element.parentElement!.querySelector(':scope > div') as HTMLElement
      return { left: parseFloat(el.style.left), width: parseFloat(el.style.width) }
    }
    // Icons drawn as their ligature names before the font loads: 300px tabs
    const wide = () => [300, 300, 300, 300]
    const iconTabs = Array.from({ length: 4 }, (_, i) => ({ value: i, label: `Tab ${i}`, icon: 'fact_check' }))

    it('moves the indicator and re-centers, without animation, when the tabs resize after mount', async () => {
      mockLayout(wide()); mockReducedMotion(false); stubRO()
      const calls = spyScroll()
      const w = mount(MTabs, { props: { modelValue: 3, tabs: iconTabs, scrollable: true } })
      await flushPromises()
      // tab 3 at 900–1200 (inset 16): indicator 916–1184; row scrolled to its end
      expect(indicator(w)).toEqual({ left: 916, width: 268 })
      expect(calls).toEqual([{ left: 1200 - 390, behavior: 'auto' }])

      widths = [108, 108, 108, 108] // the font loaded: tabs shrink
      FakeRO.instances[0]!.fire()
      await flushPromises()
      // tab 3 now at 324–432: indicator 340–416, row clamped to 432 - 390
      expect(indicator(w)).toEqual({ left: 340, width: 76 })
      expect(calls[1]).toEqual({ left: 42, behavior: 'auto' })
    })

    it('keeps the row where the user scrolled it by hand, but still moves the indicator', async () => {
      mockLayout(wide()); mockReducedMotion(false); stubRO()
      const calls = spyScroll()
      const w = mount(MTabs, { props: { modelValue: 3, tabs: iconTabs, scrollable: true } })
      await flushPromises()
      const row = w.find('button').element.parentElement!.parentElement!
      row.dispatchEvent(new Event('wheel'))
      widths = [108, 108, 108, 108]
      FakeRO.instances[0]!.fire()
      await flushPromises()
      expect(indicator(w)).toEqual({ left: 340, width: 76 })
      expect(calls).toHaveLength(1)
    })

    it('ignores the first report of a newly observed element (no snap of a running animation)', async () => {
      mockLayout(); mockReducedMotion(false); stubRO()
      const w = mount(MTabs, { props: { modelValue: 0, tabs: many, scrollable: true } })
      await flushPromises()
      const ro = FakeRO.instances[0]!
      widths = widths.map(() => 200)
      const report = (el: Element) => ro.cb([{ target: el, contentRect: { width: 200, height: 48 } } as unknown as ResizeObserverEntry], ro as unknown as ResizeObserver)
      report(document.createElement('button')) // first sight of an element
      await flushPromises()
      expect(indicator(w)).toEqual({ left: 16, width: 88 })
      report(w.find('button').element) // a known tab that changed size
      await flushPromises()
      expect(indicator(w)).toEqual({ left: 16, width: 168 })
    })

    it('re-measures once fonts are ready', async () => {
      mockLayout(wide()); mockReducedMotion(false)
      let resolveFonts!: () => void
      const ready = new Promise<void>((r) => { resolveFonts = r })
      Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } })
      try {
        const w = mount(MTabs, { props: { modelValue: 1, tabs: iconTabs, scrollable: true } })
        await flushPromises()
        expect(indicator(w)).toEqual({ left: 316, width: 268 })
        widths = [108, 108, 108, 108]
        resolveFonts()
        await flushPromises()
        expect(indicator(w)).toEqual({ left: 124, width: 76 })
      } finally {
        delete (document as unknown as Record<string, unknown>).fonts
      }
    })

    it('keeps the indicator inside a clipping box the width of the tabs, and disconnects on unmount', async () => {
      mockLayout(); mockReducedMotion(false); stubRO()
      const w = mount(MTabs, { props: { modelValue: 0, tabs: many, scrollable: true } })
      await flushPromises()
      const box = w.find('button').element.parentElement!
      expect(box.querySelector(':scope > div.absolute')).not.toBeNull()
      expect(box.classList).toContain('overflow-hidden')
      expect(box.classList).toContain('w-max')
      const ro = FakeRO.instances[0]!
      expect(ro.targets.size).toBe(17) // the row, 8 tabs and their 8 content boxes
      w.unmount()
      expect(ro.disconnected).toBe(true)
    })
  })
})

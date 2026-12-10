import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createSSRApp, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import MFab from '../components/MFab.vue'

const fab = (props: Record<string, unknown>) => mount(MFab, { props: { icon: 'edit', ...props } })

describe('MFab', () => {
  it('keeps the baseline extended FAB for the regular size', () => {
    const b = fab({ label: 'Compose' }).find('button')
    expect(b.classes()).toEqual(expect.arrayContaining(['h-14', 'min-w-20', 'ps-4', 'pe-5']))
    expect(b.find('span.whitespace-nowrap').classes()).toContain('text-label-large')
  })

  it.each([
    ['small', 'h-14', 'text-title-medium', 'ps-2'],
    ['medium', 'h-20', 'text-title-large', 'ps-3'],
    ['large', 'h-24', 'text-headline-small', 'ps-4'],
  ])('sizes the %s extended FAB from ExtendedFab tokens', (size, height, text, gap) => {
    const b = fab({ label: 'Compose', size }).find('button')
    expect(b.classes()).toContain(height)
    const label = b.find('span.whitespace-nowrap')
    expect(label.classes()).toContain(text)
    // The icon-to-label space (8/12/16px)
    expect(label.classes()).toContain(gap)
  })

  it('collapses to the icon with expanded false, keeping the label as its accessible name', async () => {
    const w = fab({ label: 'Compose', expanded: false })
    await nextTick()
    const b = w.find('button')
    expect(b.attributes('aria-label')).toBe('Compose')
    const label = b.find('span.whitespace-nowrap').element as HTMLElement
    expect(label.style.display).toBe('none')
    expect((b.element as HTMLElement).style.width).toBe('56px')
  })

  it.each([
    ['regular', '16px'],
    ['small', '16px'],
    ['medium', '26px'],
    // Compose's start padding (28) would leave the 36px icon 2px off center in the 96px square
    ['large', '30px'],
  ])('centers the icon of a collapsed %s extended FAB', async (size, lead) => {
    const w = fab({ label: 'Compose', size, expanded: false })
    await nextTick()
    const b = w.find('button').element as HTMLElement
    // An inline start padding only where the class's isn't the centered one
    expect(b.style.paddingInlineStart).toBe(size === 'large' ? lead : '')
  })

  it('renders collapsed on the server too, before any script runs', async () => {
    const large = await renderToString(createSSRApp({ render: () => h(MFab, { icon: 'edit', label: 'Compose', size: 'large', expanded: false }) }))
    expect(large).toMatch(/<button[^>]*style="width:96px;min-width:0;padding-inline-start:30px;"/)
    const html = await renderToString(createSSRApp({ render: () => h(MFab, { icon: 'edit', label: 'Compose', expanded: false }) }))
    expect(html).toMatch(/<button[^>]*style="width:56px;min-width:0;"/)
    expect(html).toMatch(/<span[^>]*style="display:none;opacity:0;"[^>]*>Compose<\/span>/)
  })

  it('hydrates collapsed without mismatches, and still expands', async () => {
    const container = document.createElement('div')
    // Hydration claims <body> as the teleport target, so leftovers of earlier tests can't be in it
    document.body.innerHTML = ''
    // Like a real SSR page: the teleported markup (the content panel's placeholders) ends up in <body>
    const ctx: { teleports?: Record<string, string> } = {}
    container.innerHTML = await renderToString(createSSRApp({ render: () => h(MFab, { icon: 'edit', label: 'Compose', expanded: false }) }), ctx)
    document.body.appendChild(container)
    const teleported = document.createElement('template')
    teleported.innerHTML = ctx.teleports?.body ?? ''
    const teleportedNodes = [...teleported.content.childNodes]
    document.body.append(...teleportedNodes)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const expanded = { value: false }
    const app = createSSRApp({ render: () => h(MFab, { icon: 'edit', label: 'Compose', expanded: expanded.value }) })
    const vm = app.mount(container)
    expect(warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('Hydration'))).toEqual([])
    warn.mockRestore()

    expanded.value = true
    vm.$forceUpdate()
    const label = container.querySelector('span.whitespace-nowrap') as HTMLElement
    await vi.waitFor(() => {
      expect(label.style.display).toBe('')
      expect(label.style.opacity).toBe('1')
      expect((container.querySelector('button') as HTMLElement).style.width).toBe('')
    })
    container.remove()
    for (const node of teleportedNodes) node.remove()
  })

  it.each([
    ['plain', {}],
    ['extended', { label: 'Compose' }],
  ])('gives the large %s FAB a 36px icon (FabLargeTokens/ExtendedFabLargeTokens.IconSize)', (_, extra) => {
    const icon = fab({ size: 'large', ...extra }).find('.material-symbols-outlined, [style*="font-size"]')
    expect((icon.element as HTMLElement).style.fontSize).toBe('36px')
  })

  describe('expand/collapse motion', () => {
    const FULL = 200
    // happy-dom has no layout: the button's natural (expanded) width is FULL
    const mountMeasured = (props: Record<string, unknown>) => {
      const w = fab({ label: 'Compose', ...props })
      Object.defineProperty(w.find('button').element, 'offsetWidth', { get: () => FULL })
      return w
    }
    const width = (w: ReturnType<typeof fab>) => parseFloat((w.find('button').element as HTMLElement).style.width || String(FULL))
    const opacity = (w: ReturnType<typeof fab>) => parseFloat((w.find('span.whitespace-nowrap').element as HTMLElement).style.opacity || '1')

    beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] }) })
    afterEach(() => {
      vi.useRealTimers()
      delete document.documentElement.dataset.m3MotionScheme
    })

    it('collapses the baseline (regular) FAB on DefaultSpatial, slower than the expressive sizes\' FastSpatial', async () => {
      const regular = mountMeasured({ size: 'regular' })
      const small = mountMeasured({ size: 'small' })
      await regular.setProps({ expanded: false })
      await small.setProps({ expanded: false })
      vi.advanceTimersByTime(48)
      // Both start at 200 and head for 56: DefaultSpatial (stiffness 700) has covered less of the way
      expect(width(regular)).toBeGreaterThan(width(small) + 10)
      vi.advanceTimersByTime(1000)
      expect(width(regular)).toBe(56)
      expect(width(small)).toBe(56)
    })

    it('fades the baseline label in on DefaultEffects, the expressive sizes\' on FastEffects', async () => {
      const regular = mountMeasured({ size: 'regular', expanded: false })
      const small = mountMeasured({ size: 'small', expanded: false })
      await regular.setProps({ expanded: true })
      await small.setProps({ expanded: true })
      vi.advanceTimersByTime(32)
      expect(opacity(small) - opacity(regular)).toBeGreaterThan(0.1)
      // The width grows on FastSpatial in both
      expect(Math.abs(width(regular) - width(small))).toBeLessThan(0.5)
    })

    it('lets an Expressive spring overshoot the full width, like Compose\'s unclamped lerp', async () => {
      document.documentElement.dataset.m3MotionScheme = 'expressive'
      const w = mountMeasured({ size: 'small', expanded: false })
      await w.setProps({ expanded: true })
      let max = 0
      for (let i = 0; i < 60; i++) {
        vi.advanceTimersByTime(16)
        max = Math.max(max, width(w))
      }
      // FastSpatial Expressive (damping 0.6) overshoots ~9%: past 200px on the way
      expect(max).toBeGreaterThan(FULL + 5)
      expect((w.find('button').element as HTMLElement).style.width).toBe('')
    })

    it('drops the server-rendered start padding once a collapsed large FAB has expanded', async () => {
      const w = mountMeasured({ size: 'large', expanded: false })
      const b = w.find('button').element as HTMLElement
      expect(b.style.paddingInlineStart).toBe('30px')
      await w.setProps({ expanded: true })
      vi.advanceTimersByTime(1000)
      expect(b.style.width).toBe('')
      expect(b.style.paddingInlineStart).toBe('')
      expect(b.style.paddingLeft).toBe('')
    })
  })

  it('has a lowered elevation variant (FloatingActionButtonDefaults.loweredElevation: 1, 2 on hover)', () => {
    const b = fab({ lowered: true }).find('button')
    expect(b.classes()).toEqual(expect.arrayContaining(['shadow-elevation-1', 'hover:shadow-elevation-2']))
    expect(b.classes()).not.toContain('shadow-elevation-3')
    expect(fab({}).find('button').classes()).toEqual(expect.arrayContaining(['shadow-elevation-3', 'hover:shadow-elevation-4']))
  })

  it('puts the icon after the label with iconPos trailing, mirroring the paddings and the gap', () => {
    const b = fab({ label: 'Compose', iconPos: 'trailing' }).find('button')
    expect(b.classes()).toEqual(expect.arrayContaining(['ps-5', 'pe-4', 'justify-end']))
    expect(b.find('span.whitespace-nowrap').classes()).toContain('pe-3')
    expect(b.find('span.inline-flex').classes()).toContain('order-1')
  })

  it('centers a collapsed trailing-icon FAB with the end padding', async () => {
    const w = fab({ label: 'Compose', size: 'large', iconPos: 'trailing', expanded: false })
    await nextTick()
    const b = w.find('button').element as HTMLElement
    expect(b.style.paddingInlineEnd).toBe('30px')
    expect(b.style.paddingInlineStart).toBe('')
  })

  describe('visible (animateFloatingActionButton)', () => {
    it('starts out of the layout when not visible', () => {
      const w = fab({ visible: false })
      expect(w.find('div').classes()).toContain('!hidden')
      expect(w.find('div').attributes('inert')).toBeDefined()
    })

    it('scales to 0.2 toward the alignment and fades, then leaves the layout; and comes back', async () => {
      const w = mount(MFab, { props: { icon: 'edit' }, attachTo: document.body })
      const b = w.find('button').element as HTMLElement
      await w.setProps({ visible: false })
      expect(b.style.transformOrigin).toBe('right bottom')
      const anims = b.getAnimations()
      expect(anims.length).toBe(2)
      const frames = anims.flatMap((a) => (a.effect as KeyframeEffect).getKeyframes())
      expect(frames.some((f) => f.transform === 'scale(0.2)')).toBe(true)
      expect(frames.some((f) => f.opacity === '0')).toBe(true)
      expect(w.find('div').classes()).not.toContain('!hidden')
      anims.forEach((a) => a.finish())
      await new Promise((r) => setTimeout(r))
      expect(w.find('div').classes()).toContain('!hidden')

      await w.setProps({ visible: true })
      expect(w.find('div').classes()).not.toContain('!hidden')
      expect(b.style.transform).toBe('')
      expect(b.style.opacity).toBe('')
      w.unmount()
    })

    it('scales toward the alignment it is given', async () => {
      const w = mount(MFab, { props: { icon: 'edit', visibleAlignment: 'top-start' }, attachTo: document.body })
      await w.setProps({ visible: false })
      expect((w.find('button').element as HTMLElement).style.transformOrigin).toBe('left top')
      w.unmount()
    })
  })

  describe('toggle FAB (ToggleFloatingActionButton)', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] }) })
    afterEach(() => { vi.useRealTimers() })

    it('morphs a large FAB into the 56dp primary circle with a 20dp close icon, in a box of its own size', async () => {
      const w = fab({ toggle: true, size: 'large', icon: 'add' })
      const b = w.find('button').element as HTMLElement
      const root = w.find('div').element as HTMLElement
      expect(root.style.height).toBe('96px')
      expect(root.style.width).toBe('96px')
      expect(w.find('button').attributes('aria-pressed')).toBe('false')
      await w.find('button').trigger('click')
      expect(w.emitted('update:checked')?.[0]).toEqual([true])
      // Halfway the icon has swapped
      let swapped = false
      for (let i = 0; i < 60; i++) {
        vi.advanceTimersByTime(16)
        await nextTick()
        if (!swapped && w.text().includes('close')) {
          swapped = true
          expect(parseFloat(b.style.height)).toBeLessThan(80)
        }
      }
      expect(swapped).toBe(true)
      expect(b.style.height).toBe('56px')
      expect(b.style.width).toBe('56px')
      expect(b.style.borderRadius).toBe('28px')
      expect(b.style.getPropertyValue('--m3-fab-container')).toBe('color-mix(in oklab, var(--color-primary-container), var(--color-primary) 100.00%)')
      expect(b.style.backgroundColor).toBe('var(--m3-fab-container)')
      expect(b.style.getPropertyValue('--m3-fab-content')).toContain('var(--color-on-primary) 100.00%')
      expect((w.find('span.inline-flex').element as HTMLElement).style.transform).toBe(`scale(${20 / 36})`)
      // The box keeps the FAB's place
      expect(root.style.height).toBe('96px')

      await w.setProps({ checked: false })
      vi.advanceTimersByTime(1000)
      await nextTick()
      expect(b.style.height).toBe('')
      expect(b.style.backgroundColor).toBe('')
      expect(w.text()).toContain('add')
    })
  })

  it('tells assistive tech whether its speed dial or panel is open', async () => {
    const w = fab({ items: [{ icon: 'mail' }] })
    expect(w.find('button').attributes('aria-expanded')).toBe('false')
    await w.find('button').trigger('click')
    expect(w.find('button').attributes('aria-expanded')).toBe('true')
    w.unmount()
  })
})

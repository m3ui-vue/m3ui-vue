import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { bandGradient, createScrollbar, type ScrollbarBand, type ScrollbarController, type ScrollbarOptions } from '../composables/_scrollbar'
import MScrollable from '../components/MScrollable.vue'

let bar: ScrollbarController | undefined
// happy-dom drops a gradient with functions inside (color-mix): keep what was written, the track's and then the
// thumb's on each measure. Browsers take it
let images: string[] = []
const trackImage = () => images.at(-2) ?? ''
const thumbImage = () => images.at(-1) ?? ''
beforeEach(() => {
  images = []
  const set = CSSStyleDeclaration.prototype.setProperty
  vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, name: string, value: string | null, priority?: string) {
    if (name === 'background-image') images.push(value ?? '')
    else set.call(this, name, value, priority)
  })
})
afterEach(() => {
  bar?.destroy()
  bar = undefined
  vi.restoreAllMocks()
  document.documentElement.removeAttribute('dir')
  document.documentElement.className = ''
  document.body.innerHTML = ''
})

const BANDS: ScrollbarBand[] = [
  { start: 0, end: 400, thumbColor: 'red', trackColor: 'pink' },
  { start: 400, end: 700, thumbColor: 'blue' },
]

/** 200px of viewport over 800 of content: thumb 49px, 147px of travel over 600 of scroll */
function setup(options: ScrollbarOptions = {}, axis: 'v' | 'h' = 'v') {
  const el = document.createElement('div')
  el.style.cssText = axis === 'v' ? 'overflow-y: auto' : 'overflow-x: auto'
  document.body.append(el)
  const [main, cross] = axis === 'v' ? ['Height', 'Width'] : ['Width', 'Height']
  for (const [k, value] of Object.entries({ [`client${main}`]: 200, [`client${cross}`]: 100, [`scroll${main}`]: 800, [`scroll${cross}`]: 100 })) {
    Object.defineProperty(el, k, { value, configurable: true, writable: true })
  }
  bar = createScrollbar(el, { fade: false, bands: BANDS, ...options })
  const track = el.querySelector('.m3-scrollable-track') as HTMLElement
  const thumb = el.querySelector('.m3-scrollable-thumb') as HTMLElement
  const rail = (el.querySelector('.m3-scrollable-rail') as HTMLElement | null) ?? track
  const scrollTo = (n: number) => {
    if (axis === 'v') el.scrollTop = n
    else el.scrollLeft = n
    el.dispatchEvent(new Event('scroll'))
  }
  return { el, track, thumb, rail, scrollTo }
}
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('bandGradient', () => {
  const g = (bands: ScrollbarBand[], dpr = 1) => bandGradient(bands, 'bottom', 'base', (b) => b.thumbColor, dpr)
  it('cuts hard at the bands, with the base color outside them', () => {
    expect(g([{ start: 400, end: 700, thumbColor: 'blue' }, { start: 100, end: 400, thumbColor: 'red' }]))
      .toBe('linear-gradient(to bottom, base 0px 100px, red 100px 400px, blue 400px 700px, base 700px 100%)')
  })
  it('ends a band exactly where the next one starts, snapped to device pixels', () => {
    expect(g([{ start: 0, end: 400.4, thumbColor: 'red' }, { start: 400.6, end: 700, thumbColor: 'blue' }]))
      .toBe('linear-gradient(to bottom, red 0px 401px, blue 401px 700px, base 700px 100%)')
    expect(g([{ start: 0, end: 100.3, thumbColor: 'red' }], 2)).toContain('red 0px 100.5px')
  })
  it('overlapping and empty bands never run backwards', () => {
    expect(g([{ start: 0, end: 300, thumbColor: 'red' }, { start: 200, end: 400, thumbColor: 'blue' }, { start: 50, end: 50, thumbColor: 'x' }]))
      .toBe('linear-gradient(to bottom, red 0px 300px, blue 300px 400px, base 400px 100%)')
  })
})

describe('scrollbar bands', () => {
  it.each(['indicator', 'interactive', 'expressive'] as const)('%s: thumb and track line up with the page', (mode) => {
    const { thumb, rail, scrollTo } = setup({ mode })
    expect(thumbImage()).toContain('0px 400px')
    expect(trackImage()).toContain('pink 0px 400px')
    scrollTo(300)
    // The track starts 2px into the view (mainAxisInset), the thumb 73.5px into the track
    expect(rail.style.backgroundPosition).toBe('0px -302px')
    expect(thumb.style.backgroundPosition).toBe('0px -375.5px')
  })

  it('horizontal, and mirrored in right to left', () => {
    const ltr = setup({}, 'h')
    expect(thumbImage()).toContain('to right')
    ltr.scrollTo(300)
    expect(ltr.thumb.style.backgroundPosition).toBe('left -375.5px top 0px')
    bar!.destroy()
    document.documentElement.setAttribute('dir', 'rtl')
    const rtl = setup({}, 'h')
    expect(thumbImage()).toContain('to left')
    rtl.scrollTo(-300)
    expect(rtl.thumb.style.backgroundPosition).toBe('right -375.5px top 0px')
  })

  it('measures on mount, on a content or theme change and on request, never while scrolling', async () => {
    const bands = vi.fn(() => BANDS)
    const { el, scrollTo } = setup({ bands })
    await tick()
    expect(bands).toHaveBeenCalledWith(el, 'vertical')
    let calls = bands.mock.calls.length
    for (let i = 0; i < 20; i++) scrollTo(i * 30)
    await tick()
    expect(bands).toHaveBeenCalledTimes(calls)
    el.append(document.createElement('p'))
    await tick()
    expect(bands.mock.calls.length).toBeGreaterThan(calls)
    calls = bands.mock.calls.length
    document.documentElement.classList.add('theme-switching')
    await tick()
    document.documentElement.classList.remove('theme-switching')
    await tick()
    expect(bands).toHaveBeenCalledTimes(calls + 2)
    bar!.measureBands()
    expect(bands).toHaveBeenCalledTimes(calls + 3)
    bar!.update({ bands })
    expect(bands).toHaveBeenCalledTimes(calls + 4)
    // And once more when an app's own color transitions are over
    await new Promise((r) => setTimeout(r, 400))
    expect(bands).toHaveBeenCalledTimes(calls + 5)
  })

  it('measures when an MScheme in the content gets its colors, but not on other styles there', async () => {
    const bands = vi.fn(() => BANDS)
    const { el } = setup({ bands })
    const scheme = document.createElement('div')
    scheme.className = 'm3-scheme'
    const other = document.createElement('div')
    el.append(scheme, other)
    await tick()
    const calls = bands.mock.calls.length
    other.style.transform = 'translateX(1px)'
    await tick()
    expect(bands).toHaveBeenCalledTimes(calls)
    scheme.style.setProperty('--color-primary', 'red')
    await tick()
    expect(bands).toHaveBeenCalledTimes(calls + 1)
  })

  it('a hover changes the opacity, not the gradient, and a redraw keeps it', () => {
    const { el, track, thumb } = setup({ mode: 'interactive' })
    track.getBoundingClientRect = () => ({ left: 90, right: 98, top: 2, bottom: 198, width: 8, height: 196, x: 90, y: 2, toJSON() {} }) as DOMRect
    const before = images.length
    el.dispatchEvent(new PointerEvent('pointermove', { clientX: 94, clientY: 20, pointerType: 'mouse', bubbles: true }))
    expect(thumb.style.getPropertyValue('--m3-thumb-alpha')).toBe('80%')
    expect(images).toHaveLength(before)
  })

  it('without bands nothing of it is there, also after taking them away', () => {
    const plain = setup({ bands: undefined, trackColor: 'green' })
    const style = [plain.thumb.getAttribute('style'), plain.rail.getAttribute('style')]
    expect(style.join()).not.toMatch(/gradient|background-size|thumb-base/)
    bar!.update({ fade: false, trackColor: 'green', bands: BANDS })
    expect(thumbImage()).toContain('gradient')
    bar!.update({ fade: false, trackColor: 'green' })
    expect(plain.thumb.getAttribute('style')).not.toMatch(/gradient|background-size|thumb-base/)
    expect(plain.rail.style.background).toContain('green')
  })

  it('MScrollable: scrollbarBands and measureBands()', async () => {
    const scrollbarBands = vi.fn(() => BANDS)
    const w = mount(MScrollable, { props: { scrollbar: 'expressive', scrollbarBands }, slots: { default: '<p>x</p>' }, attachTo: document.body })
    await nextTick()
    expect(thumbImage()).toContain('0px 400px')
    const calls = scrollbarBands.mock.calls.length
    ;(w.vm as unknown as { measureBands(): void }).measureBands()
    expect(scrollbarBands).toHaveBeenCalledTimes(calls + 1)
    w.unmount()
  })
})

describe('a container that gets narrower', () => {
  it("doesn't take the vertical track, still at its old place, for content to scroll to", async () => {
    const el = document.createElement('div')
    el.style.cssText = 'overflow-x: auto; overflow-y: auto'
    document.body.append(el)
    let width = 448
    const layer = () => el.querySelector<HTMLElement>('.m3-scrollable-layer')
    const trackEnd = () => {
      const t = el.querySelector<HTMLElement>('.m3-scrollable-track')!
      return parseFloat(t.style.transform.slice('translate('.length)) + parseFloat(t.style.width) + 2
    }
    const visible = () => !!layer() && layer()!.style.display !== 'none'
    Object.defineProperties(el, {
      clientWidth: { get: () => width },
      clientHeight: { value: 200 },
      scrollHeight: { value: 800 },
      scrollWidth: { get: () => Math.max(width, visible() ? trackEnd() || 0 : 0) },
    })
    bar = createScrollbar(el, { fade: false })
    const horizontal = el.querySelectorAll<HTMLElement>('.m3-scrollable-track')[1]!
    expect(horizontal.style.display).toBe('none')
    width = 400
    el.append(document.createElement('p')) // content change: a full redraw, like the one on resize
    await tick()
    expect(horizontal.style.display).toBe('none')
    expect(layer()!.style.width).toBe('0px')
  })
})

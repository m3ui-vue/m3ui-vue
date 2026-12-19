import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSimpleCarousel from '../components/MSimpleCarousel.vue'

const items = [
  { src: 'a.jpg', label: 'Alpha', supportingText: 'First' },
  { src: 'b.jpg', alt: 'Bravo photo' },
  { src: 'c.jpg' },
]

// Layout: a 400px track, items 352px wide (hero: 100% - 48px) laid out every 360px from 24px
let scrollTo: ReturnType<typeof vi.fn>
let scrollBy: ReturnType<typeof vi.fn>
let wrapper: VueWrapper | undefined
beforeEach(() => {
  scrollTo = vi.fn()
  scrollBy = vi.fn()
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo })
  Object.defineProperty(HTMLElement.prototype, 'scrollBy', { configurable: true, value: scrollBy })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1200)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(352)
  // On screen: the track at 0–400, items from 24px every 360px; right to left they run from the right end leftward
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const rect = (left: number, width: number) => ({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON() {} }) as DOMRect
    if (this.classList.contains('carousel-track')) return rect(0, 400)
    if (this.parentElement?.classList.contains('carousel-track')) {
      const i = [...this.parentElement.children].indexOf(this)
      return rect(document.documentElement.dir === 'rtl' ? 24 - i * 360 : 24 + i * 360, 352)
    }
    return rect(0, 0)
  })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.documentElement.removeAttribute('dir')
})

const mountIt = (props: Record<string, unknown> = {}) => {
  wrapper = mount(MSimpleCarousel, { props: { items, ...props }, attachTo: document.body })
  return wrapper
}
const root = () => wrapper!.find('[tabindex="0"]')
const dots = () => wrapper!.findAll('button').filter((b) => / of \d+$/.test(b.attributes('aria-label') ?? ''))

describe('MSimpleCarousel', () => {
  it('renders each image with its alt text and caption', () => {
    mountIt()
    const imgs = wrapper!.findAll('img')
    expect(imgs.map((i) => i.attributes('alt'))).toEqual(['Alpha', 'Bravo photo', ''])
    expect(wrapper!.text()).toContain('Alpha')
    expect(wrapper!.text()).toContain('First')
  })

  it('hero items are the track width minus the peek', () => {
    mountIt()
    const item = wrapper!.find('.carousel-track > div').element as HTMLElement
    expect(item.style.width).toBe('calc(100% - 48px)')
  })

  it('multi-browse items split the track by visibleItems, minus the gaps', () => {
    mountIt({ layout: 'multi-browse', visibleItems: 2, gap: 10 })
    const item = wrapper!.find('.carousel-track > div').element as HTMLElement
    expect(item.style.width).toBe('calc(50% - 5px)')
  })

  it('the next arrow centers the following item, and wraps from the last one', async () => {
    mountIt()
    await nextTick()
    await wrapper!.find('button[aria-label="Next"]').trigger('click')
    // Item 1 sits at 384; centered: 384 - (400 - 352) / 2 = 360
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 360, behavior: 'smooth' })
    await wrapper!.find('button[aria-label="Previous"]').trigger('click')
    // From item 0, previous wraps to the last item: 744 - 24
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 720, behavior: 'smooth' })
  })

  it('arrow keys move it, mirrored right to left', async () => {
    mountIt()
    await nextTick()
    await root().trigger('keydown', { key: 'ArrowRight' })
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 360, behavior: 'smooth' })

    document.documentElement.setAttribute('dir', 'rtl')
    scrollTo.mockClear()
    await root().trigger('keydown', { key: 'ArrowLeft' })
    // ArrowLeft means next right to left; scrollLeft runs negative from the right end, so the next item is the
    // first one's mirror (it used to be 360 - (1200 - 400): the last item, as "Next" did in Chrome)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo.mock.calls[0]![0].left).toBe(-360)
  })

  it('page-based layouts scroll a page at a time', async () => {
    mountIt({ layout: 'multi-browse' })
    await nextTick()
    await wrapper!.find('button[aria-label="Next"]').trigger('click')
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 400, behavior: 'smooth' })
    await wrapper!.find('button[aria-label="Previous"]').trigger('click')
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -400, behavior: 'smooth' })
  })

  it('shows one dot per item, the active one marked current; a dot jumps to its item', async () => {
    mountIt()
    await nextTick()
    expect(dots().map((d) => d.attributes('aria-label'))).toEqual(['1 of 3', '2 of 3', '3 of 3'])
    expect(dots()[0]!.attributes('aria-current')).toBe('true')
    expect(dots()[1]!.attributes('aria-current')).toBeUndefined()
    await dots()[2]!.trigger('click')
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 720, behavior: 'smooth' })
  })

  it('emits change with the item closest to the center after a scroll', async () => {
    vi.useFakeTimers()
    // Items 352 wide: item i's rect starts at 24 + i*360 - scrolled
    let scrolled = 0
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('carousel-track')) return { left: 0, right: 400, width: 400, top: 0, bottom: 320, height: 320 } as DOMRect
      const i = [...(this.parentElement?.children ?? [])].indexOf(this as HTMLElement)
      const left = 24 + i * 360 - scrolled
      return { left, right: left + 352, width: 352, top: 0, bottom: 320, height: 320 } as DOMRect
    })
    mountIt()
    await nextTick()
    scrolled = 360
    await wrapper!.find('.carousel-track').trigger('scroll')
    vi.advanceTimersByTime(20)
    await nextTick()
    expect(wrapper!.emitted('change')).toEqual([[1]])
    expect(dots()[1]!.attributes('aria-current')).toBe('true')
  })

  it('autoplay advances on the interval and pauses while hovered', async () => {
    vi.useFakeTimers()
    mountIt({ autoplay: true, interval: 1000 })
    await nextTick()
    vi.advanceTimersByTime(1000)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    await root().trigger('mouseenter')
    vi.advanceTimersByTime(3000)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    await root().trigger('mouseleave')
    vi.advanceTimersByTime(1000)
    expect(scrollTo).toHaveBeenCalledTimes(2)
  })

  it('a single item gets no arrows and no dots', () => {
    mountIt({ items: [items[0]] })
    expect(wrapper!.find('button[aria-label="Next"]').exists()).toBe(false)
    expect(dots()).toHaveLength(0)
  })

  it('showArrows and showIndicators turn the controls off', () => {
    mountIt({ showArrows: false, showIndicators: false })
    expect(wrapper!.findAll('button')).toHaveLength(0)
  })

  it('exposes focus() for the keyboard', () => {
    mountIt()
    ;(wrapper!.vm as unknown as { focus: () => void }).focus()
    expect(document.activeElement).toBe(root().element)
  })

  it('jumps instead of gliding with reduced motion', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    try {
      mountIt()
      await nextTick()
      await wrapper!.find('button[aria-label="Next"]').trigger('click')
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 360, behavior: 'auto' })
    } finally {
      delete document.documentElement.dataset.m3Motion
    }
  })
})

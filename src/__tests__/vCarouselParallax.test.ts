import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, withDirectives } from 'vue'
import { vCarouselParallax, calculateMaskRect, calculateTranslation } from '../directives/vCarouselParallax'

// Values worked out by hand from CarouselParallaxScrollEffect.kt
describe('carouselParallaxScrollEffect math', () => {
  const viewport = { width: 400, height: 200 }

  it('leaves a fully visible item alone', () => {
    const item = { width: 200, height: 200 }
    expect(calculateMaskRect({ x: 100, y: 0 }, item, viewport, false)).toEqual({ left: 0, top: 0, right: 200, bottom: 200 })
    expect(calculateTranslation({ x: 100, y: 0 }, item, viewport, false)).toEqual({ x: 0, y: 0 })
  })

  it('clips the start and slides a square item past the start edge (intensity 1/3)', () => {
    // progress = 100 / 200 = 0.5; inset = 200 * 2/3 * 0.5; translation = 200 * 1/3 * 0.5
    const item = { width: 200, height: 200 }
    const mask = calculateMaskRect({ x: -100, y: 0 }, item, viewport, false)
    expect(mask.left).toBeCloseTo(200 / 3)
    expect(mask.right).toBe(200)
    expect(calculateTranslation({ x: -100, y: 0 }, item, viewport, false).x).toBeCloseTo(100 / 3)
  })

  it('clips the end past the end edge, mirrored in RTL', () => {
    // 16:9 item (intensity 1/2), half out past the end: progress -0.5
    const item = { width: 320, height: 180 }
    const offset = { x: 400 - 320 + 160, y: 0 }
    const ltr = calculateMaskRect(offset, item, viewport, false)
    expect(ltr.left).toBe(0)
    expect(ltr.right).toBeCloseTo(320 - 80)
    expect(calculateTranslation(offset, item, viewport, false).x).toBeCloseTo(-80)
    const rtl = calculateMaskRect(offset, item, viewport, true)
    expect(rtl.left).toBeCloseTo(80)
    expect(calculateTranslation(offset, item, viewport, true).x).toBeCloseTo(80)
  })

  it('uses intensity 1/4 for tall items', () => {
    const item = { width: 100, height: 200 }
    // fully past the start: progress 1
    expect(calculateTranslation({ x: -100, y: 0 }, item, viewport, false).x).toBeCloseTo(25)
    expect(calculateMaskRect({ x: -100, y: 0 }, item, viewport, false).left).toBeCloseTo(75)
  })

  it('does nothing for an unspecified offset or an empty viewport', () => {
    const item = { width: 100, height: 100 }
    expect(calculateTranslation(null, item, viewport, false)).toEqual({ x: 0, y: 0 })
    expect(calculateMaskRect({ x: -50, y: 0 }, item, { width: 0, height: 0 }, false)).toEqual({ left: 0, top: 0, right: 100, bottom: 100 })
  })
})

describe('v-carousel-parallax', () => {
  afterEach(() => { document.body.innerHTML = '' })

  function setup(value: unknown) {
    const Comp = defineComponent({
      setup: () => () =>
        h('div', { class: 'row', style: 'overflow-x: auto' }, [withDirectives(h('div', { class: 'item' }), [[vCarouselParallax, value]])]),
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    // Layout before the directive mounts: happy-dom has none
    const proto = HTMLElement.prototype
    const rect = vi.spyOn(proto, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('row')) return { left: 0, top: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0 } as DOMRect
      if (this.classList.contains('item')) return { left: -100, top: 0, right: 100, bottom: 200, width: 200, height: 200, x: -100, y: 0 } as DOMRect
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 } as DOMRect
    })
    const dims = (name: string, fn: (el: HTMLElement) => number) => vi.spyOn(proto, name as 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return fn(this) })
    dims('offsetWidth', (el) => (el.classList.contains('item') ? 200 : 0))
    dims('offsetHeight', (el) => (el.classList.contains('item') ? 200 : 0))
    dims('clientWidth', (el) => (el.classList.contains('row') ? 400 : 0))
    dims('clientHeight', (el) => (el.classList.contains('row') ? 200 : 0))
    dims('scrollWidth', (el) => (el.classList.contains('row') ? 1000 : 0))
    dims('scrollHeight', (el) => (el.classList.contains('row') ? 200 : 0))
    const w = mount(Comp, { attachTo: host })
    return { w, item: w.find('.item').element as HTMLElement, restore: () => vi.restoreAllMocks() }
  }

  it('clips and translates an item half out of the scroller', () => {
    const { item, w, restore } = setup(16)
    // translation 100/3; mask left 200/3 → inset left = 200/3 - 100/3, right = 0 + 100/3
    expect(item.style.translate).toMatch(/^33\.33\d*px 0px$/)
    expect(item.style.clipPath).toMatch(/^inset\(0px 33\.33\d*px 0px 33\.33\d*px round 16px\)$/)
    w.unmount()
    expect(item.style.clipPath).toBe('')
    restore()
  })

  it('draws the item whole when disabled', () => {
    const { item, restore } = setup(false)
    expect(item.style.translate).toBe('')
    expect(item.style.clipPath).toBe('')
    restore()
  })
})

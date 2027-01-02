import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'
import MScrollable from '../components/MScrollable.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})


describe('MScrollable indicator', () => {
  it('hides the native scrollbar and sizes the thumb to the visible fraction', async () => {
    wrapper = mount(MScrollable, {
      props: { scrollbar: 'indicator', scrollbarFade: false },
      slots: { default: () => h('div', 'Long content') },
      attachTo: document.body,
    })
    const el = wrapper.element as HTMLElement
    expect(el.className).toContain('m3-scrollable-hidden')
    Object.defineProperty(el, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(el, 'clientWidth', { value: 100, configurable: true })
    Object.defineProperty(el, 'scrollHeight', { value: 800, configurable: true })
    el.scrollTop = 300
    el.dispatchEvent(new Event('scroll'))
    const track = wrapper.find('.m3-scrollable-track').element as HTMLElement
    const thumb = wrapper.find('.m3-scrollable-thumb').element as HTMLElement
    // Track 196px (2px inset at each end) 4px wide at the end edge, thumb 196 × 200/800 = 49px at 300/600 × (196 − 49)
    expect(track.style.height).toBe('196px')
    expect(track.style.width).toBe('4px')
    // Held on the visible area by a sticky anchor with the whole scroll range to travel, not moved by the offset:
    // that lands a frame after the browser's own scroll, and the scrollbar shook (issue #6)
    expect(track.style.transform).toBe('translate(96px, 2px)')
    expect(track.parentElement!.className).toBe('m3-scrollable-anchor')
    expect(track.parentElement!.parentElement!.style.height).toBe('600px')
    el.scrollTop = 500
    el.dispatchEvent(new Event('scroll'))
    expect(track.style.transform).toBe('translate(96px, 2px)')
    el.scrollTop = 300
    el.dispatchEvent(new Event('scroll'))
    expect(track.style.opacity).toBe('1')
    expect(thumb.style.height).toBe('49px')
    expect(thumb.style.transform).toBe('translateY(73.5px)')
  })

  it('clamps the offset at once when the content shrinks under it, instead of creeping back 2px per draw', () => {
    // A browser model: the track sits in the scrolled content, so its extent counts toward scrollHeight while
    // shown, and a read of scrollTop clamps it to what's scrollable (issue #3: collapsing a panel at the bottom
    // scrolled back up 2px a frame, the track holding the old extent)
    wrapper = mount(MScrollable, {
      props: { scrollbar: 'indicator', scrollbarFade: false },
      slots: { default: () => h('div', 'Long content') },
      attachTo: document.body,
    })
    const el = wrapper.element as HTMLElement
    const track = () => wrapper!.find('.m3-scrollable-track').element as HTMLElement
    let content = 800
    let top = 0
    const trackBottom = () => {
      const t = track()
      const layer = t.parentElement!.parentElement!
      if (layer.style.display === 'none' || t.style.display === 'none' || !t.style.transform) return 0
      // The sticky anchor follows the offset as far as its layer goes
      return Math.min(top, parseFloat(layer.style.height)) + parseFloat(t.style.transform.split(',')[1]!) + parseFloat(t.style.height)
    }
    const scrollHeight = () => Math.max(content, trackBottom())
    Object.defineProperty(el, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(el, 'clientWidth', { value: 100, configurable: true })
    Object.defineProperty(el, 'scrollHeight', { get: scrollHeight, configurable: true })
    Object.defineProperty(el, 'scrollTop', {
      get: () => (top = Math.min(top, Math.max(0, scrollHeight() - 200))),
      set: (v: number) => { top = v },
      configurable: true,
    })
    el.scrollTop = 600
    el.dispatchEvent(new Event('scroll'))
    expect(el.scrollTop).toBe(600)
    content = 400 // the panel at the bottom collapses
    el.dispatchEvent(new Event('scroll'))
    expect(el.scrollTop).toBe(200)
    expect(track().style.display).toBe('')
    expect(track().style.transform).toBe('translate(96px, 2px)')
    expect(track().parentElement!.parentElement!.style.height).toBe('200px')
  })

  it('draws nothing when the content fits', async () => {
    wrapper = mount(MScrollable, { props: { scrollbar: 'indicator' }, slots: { default: () => h('div', 'Short') } })
    const el = wrapper.element as HTMLElement
    Object.defineProperty(el, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(el, 'scrollHeight', { value: 200, configurable: true })
    el.dispatchEvent(new Event('scroll'))
    expect((wrapper.find('.m3-scrollable-track').element as HTMLElement).style.display).toBe('none')
  })
})

describe('MScrollable interactive scrollbar', () => {
  function setup() {
    wrapper = mount(MScrollable, {
      props: { scrollbar: 'interactive', scrollbarFade: false },
      slots: { default: () => h('div', 'Long content') },
      attachTo: document.body,
    })
    const el = wrapper.element as HTMLElement
    Object.defineProperty(el, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(el, 'clientWidth', { value: 100, configurable: true })
    Object.defineProperty(el, 'scrollHeight', { value: 800, configurable: true })
    el.dispatchEvent(new Event('scroll'))
    const track = wrapper.find('.m3-scrollable-track').element as HTMLElement
    // The track: 196px tall, starting 2px down the viewport
    track.getBoundingClientRect = () => ({ top: 2, left: 90, right: 98, bottom: 198, width: 8, height: 196, x: 90, y: 2, toJSON() {} }) as DOMRect
    const thumb = wrapper.find('.m3-scrollable-thumb').element as HTMLElement
    const at = (type: string, y: number) => track.dispatchEvent(new PointerEvent(type, { clientY: y, clientX: 94, button: 0, pointerId: 1, bubbles: true }))
    return { el, track, thumb, at }
  }

  it('is 8px thick, 2px from the edge, and takes the pointer', () => {
    const { track } = setup()
    expect(track.style.width).toBe('8px')
    expect(track.style.transform).toBe('translate(90px, 2px)')
    expect(track.className).toContain('m3-scrollable-track-interactive')
  })

  it('dragging the thumb scrolls the content by the same fraction', async () => {
    const { el, thumb, at } = setup()
    // Thumb 49px at the top: grab it 10px in, move 73.5px down = half of the 147px it can travel
    at('pointerdown', 12)
    await wrapper!.vm.$nextTick()
    expect(thumb.style.getPropertyValue('--m3-thumb-alpha')).toBe('95%')
    at('pointermove', 85.5)
    expect(el.scrollTop).toBe(300)
    at('pointerup', 85.5)
    await wrapper!.vm.$nextTick()
    expect(thumb.style.getPropertyValue('--m3-thumb-alpha')).toBe('70%')
  })

  it('pressing the track jumps so the thumb centers on the press, then drags from there', () => {
    const { el, at } = setup()
    // Press 150px down the track: thumb start 150 − 24.5 = 125.5 of 147
    at('pointerdown', 152)
    expect(el.scrollTop).toBeCloseTo((125.5 / 147) * 600)
    el.dispatchEvent(new Event('scroll'))
    at('pointermove', 2 + 147 + 24.5 + 30)
    expect(el.scrollTop).toBe(600)
  })
})

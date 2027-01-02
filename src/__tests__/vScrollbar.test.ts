import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, ref, withDirectives, nextTick } from 'vue'
import { vScrollbar, type ScrollbarValue } from '../directives/vScrollbar'
import MScrollable from '../components/MScrollable.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function size(el: HTMLElement, m: { ch?: number; cw?: number; sh?: number; sw?: number }) {
  if (m.ch != null) Object.defineProperty(el, 'clientHeight', { value: m.ch, configurable: true })
  if (m.cw != null) Object.defineProperty(el, 'clientWidth', { value: m.cw, configurable: true })
  if (m.sh != null) Object.defineProperty(el, 'scrollHeight', { value: m.sh, configurable: true })
  if (m.sw != null) Object.defineProperty(el, 'scrollWidth', { value: m.sw, configurable: true })
}

function setup(value: ScrollbarValue, style = 'overflow-y: auto', attrs: Record<string, string> = {}) {
  const v = ref<ScrollbarValue>(value)
  wrapper = mount(defineComponent({
    setup: () => () => h('div', attrs, [withDirectives(h('div', { class: 'list', style }, [h('p', 'Long content')]), [[vScrollbar, v.value]])]),
  }), { attachTo: document.body })
  const el = wrapper.find('.list').element as HTMLElement
  return { el, v }
}

const tracks = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>('.m3-scrollable-track'))

describe('vScrollbar', () => {
  it('hides the native scrollbar and draws the M3 indicator on the element', () => {
    const { el } = setup({ fade: false })
    expect(el.classList.contains('m3-scrollable-hidden')).toBe(true)
    // A static element becomes the track's containing block
    expect(el.style.position).toBe('relative')
    size(el, { ch: 200, cw: 100, sh: 800 })
    el.scrollTop = 300
    el.dispatchEvent(new Event('scroll'))
    const [track] = tracks(el)
    expect(tracks(el)).toHaveLength(1)
    expect(track.dataset.m3Scrollbar).toBe('vertical')
    expect(track.getAttribute('aria-hidden')).toBe('true')
    // NonInteractiveScrollbarDefaults: 4px thick, 2px main-axis inset, 24px min thumb
    expect(track.style.width).toBe('4px')
    expect(track.style.height).toBe('196px')
    expect(track.style.transform).toBe('translate(96px, 2px)')
    const thumb = track.firstElementChild as HTMLElement
    expect(thumb.style.height).toBe('49px')
    expect(thumb.style.transform).toBe('translateY(73.5px)')
    // Visual only: never takes the pointer
    expect(track.style.pointerEvents).toBe('none')
  })

  it('sticks to the real edges of a padded container (sticky counts from inside the padding)', () => {
    const { el } = setup({ fade: false }, 'overflow-y: auto; padding: 10px 6px')
    const anchor = el.querySelector('.m3-scrollable-anchor') as HTMLElement
    expect(anchor.style.top).toBe('-10px')
    expect(anchor.style.left).toBe('-6px')
  })

  it('changes sides when the page direction flips live, both ways', async () => {
    const { el } = setup({ fade: false })
    size(el, { ch: 200, cw: 100, sh: 800 })
    el.dispatchEvent(new Event('scroll'))
    const [track] = tracks(el)
    expect(track.style.transform).toBe('translate(96px, 2px)')
    document.documentElement.setAttribute('dir', 'rtl')
    await new Promise((r) => setTimeout(r, 0))
    expect(track.style.transform).toBe('translate(0px, 2px)')
    document.documentElement.removeAttribute('dir')
    await new Promise((r) => setTimeout(r, 0))
    expect(track.style.transform).toBe('translate(96px, 2px)')
  })

  it('follows the axes the element scrolls on', () => {
    const { el } = setup(true, 'overflow-x: auto; overflow-y: hidden')
    expect(tracks(el).map((t) => t.dataset.m3Scrollbar)).toEqual(['horizontal'])
    size(el, { ch: 100, cw: 200, sw: 400 })
    el.scrollLeft = 200
    el.dispatchEvent(new Event('scroll'))
    const [track] = tracks(el)
    expect(track.style.width).toBe('196px')
    expect(track.style.height).toBe('4px')
    expect(track.style.transform).toBe('translate(2px, 96px)')
    const thumb = track.firstElementChild as HTMLElement
    // Thumb 98px, all the way to the end: 196 − 98
    expect(thumb.style.width).toBe('98px')
    expect(thumb.style.transform).toBe('translateX(98px)')
  })

  it('mirrors in right to left: vertical track at the left, horizontal thumb from the right', () => {
    const { el } = setup({ direction: 'both', fade: false }, 'overflow: auto', { dir: 'rtl' })
    size(el, { ch: 100, cw: 200, sh: 400, sw: 400 })
    el.dispatchEvent(new Event('scroll'))
    const [v, hz] = tracks(el)
    expect(v.style.transform).toBe('translate(0px, 2px)')
    // At the start (scrollLeft 0) the thumb sits at the right end of the track
    expect((hz.firstElementChild as HTMLElement).style.transform).toBe('translateX(98px)')
  })

  it('shows on scroll and fades out 400ms after the last one', () => {
    vi.useFakeTimers()
    const { el } = setup(true)
    size(el, { ch: 200, cw: 100, sh: 800 })
    el.dispatchEvent(new Event('scroll'))
    const [track] = tracks(el)
    expect(track.style.opacity).toBe('1')
    vi.advanceTimersByTime(300)
    el.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(300)
    // The second scroll restarted the wait
    expect(track.style.opacity).toBe('1')
    vi.advanceTimersByTime(100 + 300)
    expect(track.style.opacity).toBe('0')
  })

  it('takes options: thickness, insets, colors', () => {
    const { el } = setup({ fade: false, thickness: 6, crossAxisInset: 3, mainAxisInset: 4, thumbColor: 'red', trackColor: 'blue' })
    size(el, { ch: 200, cw: 100, sh: 800 })
    el.dispatchEvent(new Event('scroll'))
    const [track] = tracks(el)
    expect(track.style.width).toBe('6px')
    expect(track.style.height).toBe('192px')
    expect(track.style.transform).toBe('translate(91px, 4px)')
    expect(track.style.getPropertyValue('--m3-scrollbar-thumb')).toBe('red')
    expect(track.style.background).toContain('blue')
  })

  it('puts the track back when the content is replaced', async () => {
    const { el } = setup({ fade: false })
    size(el, { ch: 200, cw: 100, sh: 800 })
    el.textContent = 'replaced'
    await new Promise((r) => setTimeout(r))
    expect(tracks(el)).toHaveLength(1)
  })

  it('switches mode, and false gives the native scrollbar back', async () => {
    const { el, v } = setup({ fade: false })
    size(el, { ch: 200, cw: 100, sh: 800 })
    v.value = { mode: 'interactive', fade: false }
    await nextTick()
    const [track] = tracks(el)
    expect(track.style.width).toBe('8px')
    expect(track.className).toContain('m3-scrollable-track-interactive')
    v.value = false
    await nextTick()
    expect(tracks(el)).toHaveLength(0)
    expect(el.classList.contains('m3-scrollable-hidden')).toBe(false)
    expect(el.style.position).toBe('')
  })
})

describe('interactive scrollbar while faded out (MScrollable and v-scrollbar share it)', () => {
  function mountFaded() {
    wrapper = mount(MScrollable, {
      props: { scrollbar: 'interactive' },
      slots: { default: () => h('div', 'Long content') },
      attachTo: document.body,
    })
    const el = wrapper.element as HTMLElement
    size(el, { ch: 200, cw: 100, sh: 800 })
    // A draw without a scroll: still faded out
    window.dispatchEvent(new Event('resize'))
    const track = el.querySelector('.m3-scrollable-track') as HTMLElement
    track.getBoundingClientRect = () => ({ top: 2, left: 90, right: 98, bottom: 198, width: 8, height: 196, x: 90, y: 2, toJSON() {} }) as DOMRect
    return { el, track }
  }

  it('lets touches through to the content (Compose ignores touches on a hidden scrollbar)', async () => {
    const { el, track } = mountFaded()
    el.dispatchEvent(new Event('scroll'))
    // Scrolling shows it: now it takes the pointer
    expect(track.style.pointerEvents).toBe('auto')
    expect(track.style.touchAction).toBe('none')
    vi.useFakeTimers()
    el.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(1000)
    expect(track.style.opacity).toBe('0')
    // Faded out: the content under the strip gets taps and touch scrolls
    expect(track.style.pointerEvents).toBe('none')
    expect(track.style.touchAction).toBe('auto')
  })

  it('wakes up when a mouse moves over where the track is, and fades again when it leaves', async () => {
    vi.useFakeTimers()
    const { el, track } = mountFaded()
    el.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(1000)
    expect(track.style.opacity).toBe('0')
    el.dispatchEvent(new PointerEvent('pointermove', { clientX: 94, clientY: 20, pointerType: 'mouse', bubbles: true }))
    expect(track.style.opacity).toBe('1')
    expect(track.style.pointerEvents).toBe('auto')
    // Over the thumb (it's at the top): hovered opacity
    expect((track.firstElementChild as HTMLElement).style.getPropertyValue('--m3-thumb-alpha')).toBe('80%')
    el.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    vi.advanceTimersByTime(1000)
    expect(track.style.opacity).toBe('0')
  })
})

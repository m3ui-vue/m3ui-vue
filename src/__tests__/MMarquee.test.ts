import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MMarquee from '../components/MMarquee.vue'

function size(el: HTMLElement, w: number, h = 40) {
  Object.defineProperty(el, 'offsetWidth', { configurable: true, value: w })
  Object.defineProperty(el, 'offsetHeight', { configurable: true, value: h })
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: w })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: h })
}

// happy-dom has no layout: give the box and the first copy sizes before mounting finishes measuring
function mountSized(props: Record<string, unknown> = {}, box = 500, copy = 200) {
  const proto = HTMLElement.prototype
  const orig = Object.getOwnPropertyDescriptor(proto, 'offsetWidth')
  Object.defineProperty(proto, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('m3-marquee') ? box : copy },
  })
  Object.defineProperty(proto, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('m3-marquee') ? box : copy },
  })
  const w = mount(MMarquee, { props, slots: { default: '<span class="item">A</span><a href="#" class="item">B</a>' }, attachTo: document.body })
  return { w, restore: () => { if (orig) Object.defineProperty(proto, 'offsetWidth', orig) } }
}

afterEach(() => {
  document.body.innerHTML = ''
  delete (HTMLElement.prototype as any).offsetWidth
  delete (HTMLElement.prototype as any).clientWidth
})

describe('MMarquee', () => {
  it('repeats the content to fill the box plus one copy, hiding the copies from assistive tech', async () => {
    const { w } = mountSized()
    await nextTick()
    const copies = w.findAll('[class*="shrink-0"] > div')
    // 500 / 200 → 3, plus one sliding in
    expect(w.findAll('.item').length).toBe(4 * 2)
    expect(copies.length).toBeGreaterThan(0)
    const hidden = w.findAll('[aria-hidden="true"]')
    expect(hidden.length).toBe(3)
    expect(hidden[0]!.attributes('inert')).toBeDefined()
  })

  it('plays one copy per loop as a Web Animation, at the given speed', async () => {
    const { w } = mountSized({ speed: 100 })
    await nextTick()
    const track = w.find('.will-change-transform').element as HTMLElement
    const anims = track.getAnimations()
    expect(anims.length).toBe(1)
    expect(anims[0]!.effect!.getTiming().duration).toBe(2000)
    const frames = (anims[0]!.effect as KeyframeEffect).getKeyframes()
    expect(frames[0]!.transform).toBe('translateX(0px)')
    expect(frames[1]!.transform).toBe('translateX(-200px)')
  })

  it('runs the other way for direction end, and on the Y axis when vertical', async () => {
    const { w } = mountSized({ direction: 'end' })
    await nextTick()
    let frames = ((w.find('.will-change-transform').element as HTMLElement).getAnimations()[0]!.effect as KeyframeEffect).getKeyframes()
    expect(frames[0]!.transform).toBe('translateX(-200px)')
    expect(frames[1]!.transform).toBe('translateX(0px)')
    w.unmount()

    const v = mount(MMarquee, { props: { direction: 'up' }, slots: { default: '<span>A</span>' }, attachTo: document.body })
    const copy = v.find('.will-change-transform > div').element as HTMLElement
    size(copy, 100, 80)
    size(v.element as HTMLElement, 100, 300)
    window.dispatchEvent(new Event('resize'))
    await v.setProps({ speed: 41 })
    await nextTick()
    await nextTick()
    frames = ((v.find('.will-change-transform').element as HTMLElement).getAnimations()[0]!.effect as KeyframeEffect).getKeyframes()
    expect(frames[1]!.transform).toBe('translateY(-80px)')
  })

  it('pauses while hovered by a mouse and while focused inside', async () => {
    const { w } = mountSized()
    await nextTick()
    const anim = (w.find('.will-change-transform').element as HTMLElement).getAnimations()[0]!
    expect(anim.playState).toBe('running')
    await w.trigger('pointerenter', { pointerType: 'mouse' })
    expect(anim.playState).toBe('paused')
    await w.trigger('pointerleave')
    expect(anim.playState).toBe('running')
    await w.trigger('focusin')
    expect(anim.playState).toBe('paused')
    await w.trigger('focusout', { relatedTarget: null })
    expect(anim.playState).toBe('running')
  })

  it('pause button toggles and emits update:paused', async () => {
    const { w } = mountSized({ pauseButton: true, pauseOnHover: false })
    await nextTick()
    const anim = (w.find('.will-change-transform').element as HTMLElement).getAnimations()[0]!
    await w.find('button').trigger('click')
    expect(w.emitted('update:paused')![0]).toEqual([true])
    expect(anim.playState).toBe('paused')
    expect(w.find('button').attributes('aria-label')).toBe('Play')
  })

  it('stops and becomes a scrollable strip with reduced motion', async () => {
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({
      matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {},
    }) as any)
    const { w } = mountSized()
    await nextTick()
    expect((w.find('.will-change-transform').element as HTMLElement).getAnimations().length).toBe(0)
    expect(w.classes()).toContain('overflow-x-auto')
    expect(w.findAll('.item').length).toBe(2)
    mm.mockRestore()
  })
})

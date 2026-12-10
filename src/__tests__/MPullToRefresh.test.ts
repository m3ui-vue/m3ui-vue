import { describe, it, expect, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MPullToRefresh from '../components/MPullToRefresh.vue'

function touch(el: Element, type: string, y: number) {
  const t = { identifier: 1, clientY: y, clientX: 0, target: el }
  const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & Record<string, unknown>
  Object.assign(ev, {
    touches: type === 'touchend' ? [] : [t],
    changedTouches: [t],
  })
  el.dispatchEvent(ev)
  return ev
}

function mountPtr() {
  const wrapper = mount(MPullToRefresh, { slots: { default: '<div>list</div>' }, attachTo: document.body })
  const scrollEl = wrapper.find('.overflow-y-auto').element
  return { wrapper, scrollEl }
}

describe('MPullToRefresh (touch)', () => {
  it('blocks native scroll and emits refresh on a downward pull past threshold', () => {
    const { wrapper, scrollEl } = mountPtr()
    touch(scrollEl, 'touchstart', 100)
    const move1 = touch(scrollEl, 'touchmove', 120)
    const move2 = touch(scrollEl, 'touchmove', 300)
    touch(scrollEl, 'touchend', 300)
    expect(move1.defaultPrevented).toBe(true)
    expect(move2.defaultPrevented).toBe(true)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    wrapper.unmount()
  })

  it('does not refresh on a short pull', () => {
    const { wrapper, scrollEl } = mountPtr()
    touch(scrollEl, 'touchstart', 100)
    touch(scrollEl, 'touchmove', 130)
    touch(scrollEl, 'touchend', 130)
    expect(wrapper.emitted('refresh')).toBeUndefined()
    wrapper.unmount()
  })

  it('leaves an upward swipe to native scrolling', () => {
    const { wrapper, scrollEl } = mountPtr()
    touch(scrollEl, 'touchstart', 200)
    const up = touch(scrollEl, 'touchmove', 150)
    const down = touch(scrollEl, 'touchmove', 300)
    touch(scrollEl, 'touchend', 300)
    expect(up.defaultPrevented).toBe(false)
    expect(down.defaultPrevented).toBe(false)
    expect(wrapper.emitted('refresh')).toBeUndefined()
    wrapper.unmount()
  })

  it('ignores touches when the list is scrolled down', () => {
    const { wrapper, scrollEl } = mountPtr()
    ;(scrollEl as HTMLElement).scrollTop = 50
    Object.defineProperty(scrollEl, 'scrollTop', { value: 50, configurable: true })
    touch(scrollEl, 'touchstart', 100)
    const move = touch(scrollEl, 'touchmove', 250)
    touch(scrollEl, 'touchend', 250)
    expect(move.defaultPrevented).toBe(false)
    expect(wrapper.emitted('refresh')).toBeUndefined()
    wrapper.unmount()
  })
})

function pointer(el: Element | Window, type: string, y: number) {
  const ev = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, clientY: y })
  el.dispatchEvent(ev)
  return ev
}

describe('MPullToRefresh (mouse)', () => {
  function mountWithRow() {
    const wrapper = mount(MPullToRefresh, { slots: { default: '<button class="row">row</button>' }, attachTo: document.body })
    const scrollEl = wrapper.find('.overflow-y-auto').element as HTMLElement
    const captured: number[] = []
    scrollEl.setPointerCapture = (id: number) => void captured.push(id)
    scrollEl.hasPointerCapture = (id: number) => captured.includes(id)
    scrollEl.releasePointerCapture = () => {}
    return { wrapper, scrollEl, row: wrapper.find('.row').element, captured }
  }

  it('does not capture the pointer on a plain click at the top, so the item still gets it', () => {
    const { wrapper, row, captured } = mountWithRow()
    pointer(row, 'pointerdown', 100)
    pointer(row, 'pointerup', 100)
    expect(captured).toHaveLength(0)
    expect(wrapper.emitted('refresh')).toBeUndefined()
    wrapper.unmount()
  })

  it('captures once the mouse drags down, and refreshes past the threshold', () => {
    const { wrapper, scrollEl, row, captured } = mountWithRow()
    pointer(row, 'pointerdown', 100)
    pointer(scrollEl, 'pointermove', 102)
    expect(captured).toHaveLength(0)
    pointer(scrollEl, 'pointermove', 300)
    expect(captured).toHaveLength(1)
    pointer(scrollEl, 'pointerup', 300)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    wrapper.unmount()
  })

  it('lets the browser pan only upward while a pull can start, both ways once scrolled or refreshing', async () => {
    vi.stubGlobal('CSS', { supports: (p: string, v: string) => p === 'touch-action' && v === 'pan-down' })
    const { wrapper, scrollEl } = mountPtr()
    const el = scrollEl as HTMLElement
    expect(el.style.touchAction).toBe('pan-down')
    el.scrollTop = 120
    el.dispatchEvent(new Event('scroll'))
    expect(el.style.touchAction).toBe('pan-y')
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll'))
    expect(el.style.touchAction).toBe('pan-down')
    await wrapper.setProps({ refreshing: true })
    expect(el.style.touchAction).toBe('pan-y')
    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})

describe('MPullToRefresh (scroll)', () => {
  it('exposes its scrolling element and scrollTo', () => {
    const { wrapper, scrollEl } = mountPtr()
    const vm = wrapper.vm as unknown as { scrollEl: HTMLElement; scrollTo: (o: ScrollToOptions) => void }
    expect(vm.scrollEl).toBe(scrollEl)
    const spy = vi.fn()
    ;(scrollEl as HTMLElement).scrollTo = spy
    vm.scrollTo({ top: 0, behavior: 'smooth' })
    expect(spy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    wrapper.unmount()
  })

  it('restores its scroll position when a <KeepAlive> brings it back', async () => {
    const { defineComponent, h, KeepAlive, ref, nextTick } = await import('vue')
    const show = ref(true)
    const Other = defineComponent({ render: () => h('p', 'other') })
    const Host = defineComponent({
      setup: () => () => h(KeepAlive, null, [show.value ? h(MPullToRefresh, null, () => h('div', 'list')) : h(Other)]),
    })
    const wrapper = mount(Host, { attachTo: document.body })
    const el = wrapper.find('.overflow-y-auto').element as HTMLElement
    el.scrollTop = 300
    el.dispatchEvent(new Event('scroll'))
    show.value = false
    await nextTick()
    el.scrollTop = 0 // what a detached element reports
    show.value = true
    await nextTick()
    expect(el.scrollTop).toBe(300)
    wrapper.unmount()
  })
})

describe('MPullToRefresh (Compose port)', () => {
  function mountWith(props: Record<string, unknown> = {}, slots: Record<string, string> = {}) {
    const wrapper = mount(MPullToRefresh, {
      props,
      slots: { default: '<div>list</div>', ...slots },
      attachTo: document.body,
    })
    const scrollEl = wrapper.find('.overflow-y-auto').element
    const box = () => wrapper.find('[data-ptr-indicator]').element as HTMLElement
    return { wrapper, scrollEl, box }
  }
  function pull(el: Element, to: number) {
    touch(el, 'touchstart', 100)
    touch(el, 'touchmove', 101)
    touch(el, 'touchmove', to)
  }

  it('halves the finger travel against an 80px threshold, like PositionalThreshold and DragMultiplier', () => {
    const { wrapper, scrollEl, box } = mountWith()
    pull(scrollEl, 260) // 160px of finger = exactly the threshold, not past it
    // IndicatorBox: translationY = distanceFraction × IndicatorMaxDistance − height
    expect(box().style.transform).toBe('translateY(calc(80.00px - 100%))')
    touch(scrollEl, 'touchend', 260)
    expect(wrapper.emitted('refresh')).toBeUndefined()
    pull(scrollEl, 262)
    touch(scrollEl, 'touchend', 262)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    wrapper.unmount()
  })

  it('follows with tension past the threshold, at most twice IndicatorMaxDistance', () => {
    const { wrapper, scrollEl, box } = mountWith()
    pull(scrollEl, 100 + 240) // adjusted 120 = 150%: 1 + 0.5 − 0.25/4 = 1.4375
    expect(box().style.transform).toBe('translateY(calc(115.00px - 100%))')
    pull(scrollEl, 100 + 2000)
    expect(box().style.transform).toBe('translateY(calc(160.00px - 100%))')
    wrapper.unmount()
  })

  it('goes back up when the handler does not start a refresh, so the next pull works', async () => {
    const { wrapper, scrollEl } = mountWith()
    pull(scrollEl, 300)
    touch(scrollEl, 'touchend', 300)
    await nextTick()
    pull(scrollEl, 300)
    touch(scrollEl, 'touchend', 300)
    expect(wrapper.emitted('refresh')).toHaveLength(2)
    wrapper.unmount()
  })

  it('loading (default): a 48px contained indicator whose shape follows the pull without lag', async () => {
    const { wrapper, scrollEl } = mountWith()
    pull(scrollEl, 140)
    await nextTick()
    touch(scrollEl, 'touchmove', 180) // fraction 0.5
    await nextTick()
    const bar = wrapper.find('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('50')
    expect((bar.element as HTMLElement).style.width).toBe('48px')
    // Drawn right away (animateProgress off): -progress × 180°
    expect((bar.find('svg').element as SVGElement).style.transform).toBe('rotate(-90.00deg)')
    wrapper.unmount()
  })

  it('arrow: a raised surface-container-high circle with the arc and arrow, then a spinner', async () => {
    const { wrapper, scrollEl, box } = mountWith({ variant: 'arrow' })
    expect(box().classList.contains('bg-surface-container-high')).toBe(true)
    expect(box().style.width).toBe('40px')
    expect(box().style.boxShadow).toBe('none')
    pull(scrollEl, 260)
    await nextTick()
    expect(box().style.boxShadow).toBe('var(--shadow-elevation-2)')
    const arrow = wrapper.find('[data-ptr-arrow]')
    expect(arrow.exists()).toBe(true)
    const [arc, head] = arrow.findAll('path')
    expect(arc!.attributes('d')).toMatch(/^M .* A 6.75 6.75 0 1 1 /) // 288° of arc at the threshold
    expect(head!.attributes('d')).toMatch(/^M /)
    touch(scrollEl, 'touchend', 262)
    await wrapper.setProps({ refreshing: true })
    expect(wrapper.findComponent({ name: 'MCircleProgressBar' }).exists()).toBe(true)
    wrapper.unmount()
  })

  it('scale: grows with the pull through LinearOutSlowInEasing, full size while refreshing', async () => {
    const { wrapper, scrollEl, box } = mountWith({ variant: 'scale' })
    expect(box().style.transform).toMatch(/^scale\(0\.0000\) /)
    pull(scrollEl, 180) // fraction 0.5
    const s = Number(box().style.transform.match(/^scale\(([\d.]+)\)/)![1])
    expect(s).toBeGreaterThan(0.7) // LinearOutSlowIn(0.5) ≈ 0.78
    expect(s).toBeLessThan(0.85)
    touch(scrollEl, 'touchend', 180)
    await wrapper.setProps({ refreshing: true })
    expect(box().style.transform).toMatch(/^scale\(1\.0000\) /)
    wrapper.unmount()
  })

  it('linear: a bar across the top that fills with the pull, indeterminate while refreshing', async () => {
    const { wrapper, scrollEl } = mountWith({ variant: 'linear' })
    expect(wrapper.find('[data-ptr-linear]').exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'MProgressBar' }).exists()).toBe(false)
    pull(scrollEl, 180)
    await nextTick()
    expect(wrapper.findComponent({ name: 'MProgressBar' }).props('value')).toBe(50)
    touch(scrollEl, 'touchend', 180)
    await wrapper.setProps({ refreshing: true })
    expect(wrapper.findComponent({ name: 'MProgressBar' }).props('indeterminate')).toBe(true)
    wrapper.unmount()
  })

  it('#indicator slot gets the pull fraction and the refreshing state, inside the sliding box', async () => {
    const { wrapper, scrollEl, box } = mountWith({}, {
      indicator: '<template #indicator="{ progress, refreshing }"><i class="mine">{{ progress }}|{{ refreshing }}</i></template>',
    })
    pull(scrollEl, 180)
    await nextTick()
    expect(wrapper.find('.mine').text()).toBe('0.5|false')
    expect(box().style.transform).toBe('translateY(calc(40.00px - 100%))')
    expect(wrapper.findComponent({ name: 'MLoadingIndicator' }).exists()).toBe(false)
    wrapper.unmount()
  })
})

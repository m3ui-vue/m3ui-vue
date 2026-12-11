import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MTopAppBar from '../components/MTopAppBar.vue'
import MBottomAppBar from '../components/MBottomAppBar.vue'
import { splineDistance, splineFling } from '../composables/_useAppBarDrag'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function scroller() {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return el
}

function topBar(props: Record<string, unknown>) {
  wrapper = mount(MTopAppBar, {
    props: { title: 'Inbox', variant: 'medium', navigationIcon: 'menu', ...props },
    attachTo: document.body,
  })
  return {
    header: wrapper.find('header').element as HTMLElement,
    bottomRow: () => wrapper!.find('.items-end').element as HTMLElement,
  }
}

const pe = (type: string, y: number, pointerType = 'touch') =>
  new PointerEvent(type, { clientY: y, clientX: 10, pointerId: 1, pointerType, bubbles: true, cancelable: true })

// A finger pressing on `el` at `from`, moving through `ys` 16ms apart
function press(el: HTMLElement, from: number, pointerType = 'touch') {
  el.dispatchEvent(pe('pointerdown', from, pointerType))
  return {
    move(...ys: number[]) {
      for (const y of ys) {
        vi.advanceTimersByTime(16)
        window.dispatchEvent(pe('pointermove', y, pointerType))
      }
    },
    up(y: number) {
      window.dispatchEvent(pe('pointerup', y, pointerType))
    },
  }
}

describe('app bar drag (appBarDragModifier)', () => {
  it('collapses a medium enter-always bar under the finger and snaps it back open when let go near the top', () => {
    vi.useFakeTimers()
    const { header, bottomRow } = topBar({ scrollBehavior: 'enter-always', scrollTarget: scroller() })
    expect(header.classList).toContain('touch-none')
    const f = press(header, 100)
    // 8px of touch slop, then 2 + 20px up
    f.move(90, 70)
    expect(bottomRow().style.height).toBe('26px')
    // Held still, then lifted: no fling, the snap opens it (22 of 48px collapsed)
    vi.advanceTimersByTime(100)
    f.up(70)
    vi.advanceTimersByTime(1000)
    expect(bottomRow().style.height).toBe('48px')
  })

  it('flings it the rest of the way on a quick release', () => {
    vi.useFakeTimers()
    const { header, bottomRow } = topBar({ scrollBehavior: 'enter-always', scrollTarget: scroller() })
    const f = press(header, 100)
    f.move(90, 80)
    f.up(80)
    // 10px in 16ms (625px/s) flings well past the 36px left
    vi.advanceTimersByTime(1500)
    expect(bottomRow().style.height).toBe('0px')
    expect(header.style.height).toBe('64px')
  })

  it('drags a collapsed bar back open', () => {
    vi.useFakeTimers()
    const s = scroller()
    const { header, bottomRow } = topBar({ scrollBehavior: 'enter-always', scrollTarget: s })
    s.scrollTop = 300
    s.dispatchEvent(new Event('scroll'))
    expect(bottomRow().style.height).toBe('0px')
    const f = press(header, 30)
    f.move(40, 70)
    expect(bottomRow().style.height).toBe('32px')
    vi.advanceTimersByTime(100)
    f.up(70)
    vi.advanceTimersByTime(1000)
    expect(bottomRow().style.height).toBe('48px')
  })

  it('exit-until-collapsed: scrolls the content with the bar at the top, so the two stay together', () => {
    vi.useFakeTimers()
    const s = scroller()
    const { header } = topBar({ scrollBehavior: 'exit-until-collapsed', scrollTarget: s })
    const f = press(header, 100)
    f.move(90, 80)
    expect(s.scrollTop).toBe(12)
    expect(header.style.height).toBe('100px')
    vi.advanceTimersByTime(100)
    f.up(80)
    vi.advanceTimersByTime(1000)
    expect(s.scrollTop).toBe(0)
    expect(header.style.height).toBe('')
  })

  it('exit-until-collapsed: a bar dragged open further down covers the content, which stays put', () => {
    vi.useFakeTimers()
    const s = scroller()
    const { header, bottomRow } = topBar({ scrollBehavior: 'exit-until-collapsed', scrollTarget: s })
    s.scrollTop = 500
    s.dispatchEvent(new Event('scroll'))
    expect(bottomRow().style.height).toBe('0px')
    const f = press(header, 30)
    f.move(40, 70)
    vi.advanceTimersByTime(100)
    f.up(70)
    vi.advanceTimersByTime(1000)
    expect(bottomRow().style.height).toBe('48px')
    expect(s.scrollTop).toBe(500)
    // Scrolling on collapses it again (the pre-scroll), as in Compose
    s.scrollTop = 520
    s.dispatchEvent(new Event('scroll'))
    expect(bottomRow().style.height).toBe('28px')
  })

  it('swallows the click a drag ends with, not a plain tap', () => {
    vi.useFakeTimers()
    const { header } = topBar({ scrollBehavior: 'enter-always', scrollTarget: scroller() })
    const button = header.querySelector('button')!
    press(button, 100).up(100)
    button.click()
    expect(wrapper!.emitted('navigation')).toHaveLength(1)
    const f = press(button, 100, 'mouse')
    f.move(80)
    f.up(80)
    button.click()
    expect(wrapper!.emitted('navigation')).toHaveLength(1)
  })

  it('claims the touch: touchmove on the bar is prevented', () => {
    const { header } = topBar({ scrollBehavior: 'enter-always', scrollTarget: scroller() })
    const ev = new Event('touchmove', { cancelable: true, bubbles: true })
    header.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
  })

  it.each([
    [{ scrollBehavior: 'pinned' }],
    [{ scrollBehavior: 'enter-always', dragResize: false }],
  ])('does nothing with %o', (props) => {
    vi.useFakeTimers()
    const { header, bottomRow } = topBar({ ...props, scrollTarget: scroller() })
    expect(header.classList).not.toContain('touch-none')
    const f = press(header, 100)
    f.move(90, 70)
    expect(bottomRow().style.height).toBe('48px')
    const ev = new Event('touchmove', { cancelable: true, bubbles: true })
    header.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('bottom app bar: dragging it down collapses it, and a quick release flings it shut', () => {
    vi.useFakeTimers()
    wrapper = mount(MBottomAppBar, {
      props: { scrollBehavior: 'exit-always', scrollTarget: scroller() },
      slots: { default: 'A' },
      attachTo: document.body,
    })
    const outer = wrapper.element as HTMLElement
    Object.defineProperty(outer.firstElementChild!, 'offsetHeight', { value: 80 })
    expect(outer.classList).toContain('touch-none')
    const f = press(outer, 500)
    f.move(510, 530)
    expect(outer.style.height).toBe('58px')
    f.up(530)
    vi.advanceTimersByTime(1500)
    expect(outer.style.height).toBe('0px')
  })
})

describe('Android fling spline (rememberSplineBasedDecay)', () => {
  it('covers the whole distance by the end of the fling, monotonically', () => {
    expect(splineDistance(0)).toBeCloseTo(0, 4)
    expect(splineDistance(1)).toBe(1)
    let prev = 0
    for (let t = 0.05; t <= 1; t += 0.05) {
      const d = splineDistance(t)
      expect(d).toBeGreaterThanOrEqual(prev)
      prev = d
    }
  })

  it("goes FlingCalculator's distance in its duration, in the velocity's direction", () => {
    const { distance, duration } = splineFling(2000)
    // A CSS px for a dp (density 1): ~647px in ~0.925s for 2000px/s
    expect(distance).toBeCloseTo(647, -1)
    expect(duration).toBeCloseTo(0.925, 2)
    expect(splineFling(-2000).distance).toBeCloseTo(-distance)
  })
})

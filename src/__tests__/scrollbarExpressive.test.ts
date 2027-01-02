import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createScrollbar, type ScrollbarController, type ScrollbarOptions } from '../composables/_scrollbar'

let bar: ScrollbarController | undefined
beforeEach(() => {
  vi.useFakeTimers()
  // Thickness jumps to its target
  document.documentElement.dataset.m3Motion = 'reduce'
})
afterEach(() => {
  bar?.destroy()
  bar = undefined
  vi.useRealTimers()
  delete document.documentElement.dataset.m3Motion
  document.documentElement.removeAttribute('dir')
  document.body.innerHTML = ''
})

const rect = (left: number, top: number, width: number, height: number) =>
  () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect

/** A 100×200 container over 800px of content; the vertical track takes its last 12px (10 wide + 2 of inset) */
function setup(options: ScrollbarOptions = {}, left = 88) {
  const el = document.createElement('div')
  el.style.overflowY = 'auto'
  document.body.append(el)
  for (const [k, value] of Object.entries({ clientHeight: 200, clientWidth: 100, scrollHeight: 800, scrollWidth: 100 })) {
    Object.defineProperty(el, k, { value, configurable: true })
  }
  bar = createScrollbar(el, { mode: 'expressive', ...options })
  const track = el.querySelector('.m3-scrollable-track') as HTMLElement
  track.getBoundingClientRect = rect(left, 2, 12, 196)
  const thumb = el.querySelector('.m3-scrollable-thumb') as HTMLElement
  const rail = el.querySelector('.m3-scrollable-rail') as HTMLElement
  const fire = (target: HTMLElement, type: string, x: number, y: number, pointerType = 'mouse', buttons = 0) => {
    const e = new PointerEvent(type, { clientX: x, clientY: y, pointerType, buttons, button: 0, pointerId: 1, bubbles: true, cancelable: true })
    target.dispatchEvent(e)
    return e
  }
  const scroll = () => el.dispatchEvent(new Event('scroll'))
  return { el, track, thumb, rail, fire, scroll }
}

describe('expressive scrollbar', () => {
  it('is hidden at rest, and thin while scrolling, letting the pointer through', () => {
    const { track, thumb, rail, scroll } = setup()
    expect(track.style.opacity).toBe('0')
    scroll()
    expect(track.style.opacity).toBe('1')
    expect(thumb.style.width).toBe('4px')
    expect(rail.style.opacity).toBe('0')
    expect(track.style.pointerEvents).toBe('none')
  })

  it('widens inward with the mouse inside hoverArea, and shows its track', () => {
    const { el, track, thumb, rail, fire } = setup()
    fire(el, 'pointermove', 80, 100) // 20px from the edge
    expect(thumb.style.width).toBe('4px')
    expect(parseFloat(thumb.style.left) + 4).toBe(10)
    fire(el, 'pointermove', 85, 100) // 15px: past the track's 12, inside hoverArea's 16
    expect(track.style.opacity).toBe('1')
    expect(thumb.style.width).toBe('10px')
    expect(parseFloat(thumb.style.left) + 10).toBe(10)
    expect(rail.style.opacity).toBe('1')
    expect(track.style.pointerEvents).toBe('auto')
  })

  it('leaving waits collapseDelay, gets thin, then fades; coming back cancels it', () => {
    const { el, track, thumb, fire } = setup()
    fire(el, 'pointermove', 95, 100)
    fire(el, 'pointermove', 40, 100)
    vi.advanceTimersByTime(300)
    fire(el, 'pointermove', 95, 100)
    vi.advanceTimersByTime(2000)
    expect(thumb.style.width).toBe('10px')
    fire(el, 'pointerleave', 140, 100)
    vi.advanceTimersByTime(390)
    expect(thumb.style.width).toBe('10px')
    vi.advanceTimersByTime(20)
    expect(thumb.style.width).toBe('4px')
    expect(track.style.opacity).toBe('1')
    vi.advanceTimersByTime(1000)
    expect(track.style.opacity).toBe('0')
  })

  it('scrolling after the mouse left doesn\'t fade it before it gets thin', () => {
    const { el, thumb, fire, scroll } = setup({ collapseDelay: 1500 })
    fire(el, 'pointermove', 95, 100)
    fire(el, 'pointermove', 40, 100)
    scroll()
    vi.advanceTimersByTime(1400)
    expect(thumb.style.width).toBe('10px')
    expect((thumb.parentElement as HTMLElement).style.opacity).toBe('1')
  })

  it('stays wide while dragging away from it, and gets thin after the release', () => {
    const { el, track, thumb, fire } = setup()
    fire(el, 'pointermove', 95, 10)
    fire(track, 'pointerdown', 95, 12, 'mouse', 1)
    fire(track, 'pointermove', 20, 85.5, 'mouse', 1)
    fire(el, 'pointerleave', 300, 85.5, 'mouse', 1)
    vi.advanceTimersByTime(3000)
    expect(el.scrollTop).toBe(300)
    expect(thumb.style.width).toBe('10px')
    fire(track, 'pointerup', 20, 85.5)
    vi.advanceTimersByTime(410)
    expect(thumb.style.width).toBe('4px')
  })

  it('a touch never widens it nor is taken from the content', () => {
    const { el, track, thumb, fire, scroll } = setup()
    scroll()
    fire(el, 'pointermove', 95, 100, 'touch')
    expect(thumb.style.width).toBe('4px')
    expect(track.style.pointerEvents).toBe('none')
    // Nor on a device with both, while the mouse has it wide
    fire(el, 'pointermove', 95, 100)
    expect(track.style.touchAction).toBe('auto')
    expect(fire(track, 'pointerdown', 95, 150, 'touch', 1).defaultPrevented).toBe(false)
    expect(el.scrollTop).toBe(0)
  })

  it('RTL: on the left, growing to the right', () => {
    document.documentElement.setAttribute('dir', 'rtl')
    const { el, track, thumb, fire } = setup({}, 0)
    expect(track.style.transform).toBe('translate(0px, 2px)')
    expect(thumb.style.left).toBe('2px')
    fire(el, 'pointermove', 20, 100)
    expect(thumb.style.width).toBe('4px')
    fire(el, 'pointermove', 15, 100)
    expect(thumb.style.width).toBe('10px')
    expect(thumb.style.left).toBe('2px')
  })

  it('takes its own sizes and track color, and switching modes rebuilds it', () => {
    const { el, fire, rail } = setup({ thickness: 6, expandedThickness: 14, trackColor: 'red', fade: false })
    expect((el.querySelector('.m3-scrollable-thumb') as HTMLElement).style.width).toBe('6px')
    fire(el, 'pointermove', 95, 100)
    expect((el.querySelector('.m3-scrollable-thumb') as HTMLElement).style.width).toBe('14px')
    expect(rail.style.background).toContain('red')
    bar!.update({ mode: 'interactive', fade: false })
    expect(el.querySelector('.m3-scrollable-rail')).toBeNull()
    expect(el.querySelectorAll('.m3-scrollable-track')).toHaveLength(1)
    expect((el.querySelector('.m3-scrollable-track') as HTMLElement).style.width).toBe('8px')
    expect((el.querySelector('.m3-scrollable-thumb') as HTMLElement).style.width).toBe('')
  })
})

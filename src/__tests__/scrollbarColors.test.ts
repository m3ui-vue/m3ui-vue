import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, withDirectives } from 'vue'
import MScrollable from '../components/MScrollable.vue'
import { vScrollbar } from '../directives/vScrollbar'
import type { ScrollbarThumbInteraction } from '../composables/_scrollbar'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

function size(el: HTMLElement) {
  Object.defineProperty(el, 'clientHeight', { value: 200, configurable: true })
  Object.defineProperty(el, 'clientWidth', { value: 100, configurable: true })
  Object.defineProperty(el, 'scrollHeight', { value: 800, configurable: true })
}

// A 196px track 2px down the viewport, its 49px thumb at the top
function rig(el: HTMLElement) {
  size(el)
  el.dispatchEvent(new Event('scroll'))
  const track = el.querySelector('.m3-scrollable-track') as HTMLElement
  track.getBoundingClientRect = () => ({ top: 2, left: 90, right: 98, bottom: 198, width: 8, height: 196, x: 90, y: 2, toJSON() {} }) as DOMRect
  const thumb = track.firstElementChild as HTMLElement
  const at = (type: string, y: number) =>
    track.dispatchEvent(new PointerEvent(type, { clientY: y, clientX: 94, button: 0, pointerId: 1, pointerType: 'mouse', bubbles: true }))
  const hover = (y: number) =>
    el.dispatchEvent(new PointerEvent('pointermove', { clientX: 94, clientY: y, pointerType: 'mouse', bubbles: true }))
  return { track, thumb, at, hover }
}

function scrollable(props: Record<string, unknown>) {
  wrapper = mount(MScrollable, {
    props: { scrollbar: 'interactive', scrollbarFade: false, ...props },
    slots: { default: () => h('div', 'Long content') },
    attachTo: document.body,
  })
  return { el: wrapper.element as HTMLElement }
}

const COLORS = {
  thumbColor: 'rgb(1, 1, 1)',
  hoveredThumbColor: 'rgb(2, 2, 2)',
  pressedThumbColor: 'rgb(3, 3, 3)',
  draggedThumbColor: 'rgb(4, 4, 4)',
  trackColor: 'rgb(5, 5, 5)',
}

describe('scrollbar colors (InteractiveScrollbarColors)', () => {
  it('paints the thumb in each state with its own color, and the track', () => {
    const { el } = scrollable({ scrollbarColors: COLORS })
    const { track, thumb, at, hover } = rig(el)
    expect(thumb.style.background).toContain('rgb(1, 1, 1)')
    expect(track.style.background).toContain('rgb(5, 5, 5)')
    hover(20)
    expect(thumb.style.background).toContain('rgb(2, 2, 2)')
    at('pointerdown', 12)
    expect(thumb.style.background).toContain('rgb(3, 3, 3)')
    at('pointermove', 40)
    expect(thumb.style.background).toContain('rgb(4, 4, 4)')
    at('pointerup', 40)
    expect(thumb.style.background).not.toContain('rgb(4, 4, 4)')
  })

  it('keeps the default for a state left out', () => {
    const { el } = scrollable({ scrollbarColors: { draggedThumbColor: 'red' } })
    const { thumb, at } = rig(el)
    expect(thumb.style.background).toBe('')
    expect(thumb.style.getPropertyValue('--m3-thumb-alpha')).toBe('70%')
    at('pointerdown', 12)
    at('pointermove', 40)
    expect(thumb.style.background).toContain('red')
  })

  it('takes one color as the shorthand, with M3 opacities on top', () => {
    const { el } = scrollable({ scrollbarColors: 'var(--color-primary)' })
    const { track, thumb } = rig(el)
    expect(track.style.getPropertyValue('--m3-scrollbar-thumb')).toBe('var(--color-primary)')
    expect(thumb.style.background).toBe('')
  })

  it("a press on the track isn't a thumb press: idle until it drags the thumb", () => {
    const { el } = scrollable({})
    const { thumb, at } = rig(el)
    // Jumps the thumb under the press: Compose draws it idle (no PressInteraction for the track)
    at('pointerdown', 152)
    expect(thumb.style.getPropertyValue('--m3-thumb-alpha')).toBe('70%')
    el.dispatchEvent(new Event('scroll'))
    at('pointermove', 160)
    expect(thumb.style.getPropertyValue('--m3-thumb-alpha')).toBe('95%')
  })
})

describe('scrollbar thumb interactions (thumbInteractionSource)', () => {
  it('emits hover, press and drag interactions and the thumb state', () => {
    const { el } = scrollable({})
    const { at, hover } = rig(el)
    hover(20)
    at('pointerdown', 12)
    at('pointermove', 40)
    at('pointerup', 40)
    const events = wrapper!.emitted('thumbInteraction')!.map(([e]) => (e as ScrollbarThumbInteraction).type)
    expect(events).toEqual(['hover-enter', 'press', 'drag-start', 'drag-stop', 'release'])
    const states = wrapper!.emitted('update:thumbState')!
    expect(states[2]![0]).toEqual({ vertical: { hovered: true, pressed: true, dragged: true } })
    expect(states[4]![0]).toEqual({ vertical: { hovered: true, pressed: false, dragged: false } })
  })

  it('a cancelled drag emits cancels', () => {
    const { el } = scrollable({})
    const { at } = rig(el)
    at('pointerdown', 12)
    at('pointermove', 40)
    at('pointercancel', 40)
    const events = wrapper!.emitted('thumbInteraction')!.map(([e]) => (e as ScrollbarThumbInteraction).type)
    expect(events).toEqual(['press', 'drag-start', 'drag-cancel', 'press-cancel'])
  })

  it('draws the state it is given (a hoisted source previewing a state)', async () => {
    const { el } = scrollable({ scrollbarColors: COLORS, thumbState: { vertical: { hovered: true } } })
    const { thumb } = rig(el)
    expect(thumb.style.background).toContain('rgb(2, 2, 2)')
    await wrapper!.setProps({ thumbState: { vertical: { dragged: true } } })
    expect(thumb.style.background).toContain('rgb(4, 4, 4)')
    await wrapper!.setProps({ thumbState: undefined })
    expect(thumb.style.background).toContain('rgb(1, 1, 1)')
  })

  it('v-scrollbar: colors and onThumbInteraction', () => {
    const seen: string[] = []
    wrapper = mount(defineComponent({
      setup: () => () => withDirectives(h('div', { class: 'list', style: 'overflow-y: auto' }, [h('p', 'x')]), [[vScrollbar, {
        mode: 'interactive',
        fade: false,
        colors: { pressedThumbColor: 'rgb(9, 9, 9)' },
        onThumbInteraction: (i: ScrollbarThumbInteraction) => seen.push(`${i.axis}:${i.type}`),
      }]]),
    }), { attachTo: document.body })
    const { thumb, at } = rig(wrapper.find('.list').element as HTMLElement)
    at('pointerdown', 12)
    expect(thumb.style.background).toContain('rgb(9, 9, 9)')
    at('pointerup', 12)
    expect(seen).toEqual(['vertical:press', 'vertical:release'])
  })
})

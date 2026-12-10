import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTooltip from '../components/MTooltip.vue'
import { caretStyle, placeTooltip } from '../composables/_tooltipTrigger'

// Compose's tooltip placement (TooltipPositionProviderImpl: flips when its side has no room) and caret
// (layoutCaret + TooltipCaretShape: 16×8dp, under the anchor's middle, clear of the rounded corners)
const rect = (r: { left: number; top: number; width: number; height: number }) =>
  ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect
function els(trigger: Parameters<typeof rect>[0], tip = { left: 0, top: 0, width: 80, height: 32 }) {
  const t = document.createElement('button')
  const p = document.createElement('div')
  t.getBoundingClientRect = () => rect(trigger)
  p.getBoundingClientRect = () => rect(tip)
  return [t, p] as const
}

afterEach(() => {
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('dir')
  vi.useRealTimers()
})

describe('tooltip placement', () => {
  it('goes below when there is no room above', () => {
    const [t, p] = els({ left: 300, top: 10, width: 40, height: 40 })
    const pos = placeTooltip(t, p, 'top')
    expect(pos.side).toBe('bottom')
    expect(pos.top).toBe(54)
  })
  it('stays above when it fits', () => {
    const [t, p] = els({ left: 300, top: 300, width: 40, height: 40 })
    expect(placeTooltip(t, p, 'top')).toMatchObject({ side: 'top', top: 300 - 32 - 4 })
  })
  it('start is the left side, the right one right to left', () => {
    const [t, p] = els({ left: 300, top: 300, width: 40, height: 40 })
    expect(placeTooltip(t, p, 'start').side).toBe('left')
    document.documentElement.setAttribute('dir', 'rtl')
    document.body.appendChild(t)
    expect(placeTooltip(t, p, 'start').side).toBe('right')
  })
})

describe('tooltip caret', () => {
  it('points at the trigger middle from the bottom edge of a tooltip above it', () => {
    const [t] = els({ left: 100, top: 300, width: 40, height: 40 })
    const s = caretStyle(t, { top: 260, left: 80, side: 'top' }, { width: 80, height: 32, radius: 4 })
    // trigger middle 120 → 40px into the tooltip, caret 16 wide
    expect(s).toMatchObject({ left: '32px', top: '100%', width: '16px', height: '8px' })
  })
  it('keeps clear of the rounded corners', () => {
    const [t] = els({ left: 0, top: 300, width: 10, height: 40 })
    const s = caretStyle(t, { top: 260, left: 6, side: 'top' }, { width: 80, height: 32, radius: 4 })
    // the trigger middle (5) is left of the tooltip: the caret stops at the 4px corner
    expect(s.left).toBe('4px')
  })
  it('sits halfway down a tooltip beside the trigger, pointing at it', () => {
    const [t] = els({ left: 300, top: 300, width: 40, height: 40 })
    const s = caretStyle(t, { top: 304, left: 216, side: 'left' }, { width: 80, height: 32, radius: 4 })
    expect(s).toMatchObject({ left: '100%', top: '8px', width: '8px', height: '16px' })
  })
  it('MTooltip draws it only with caret', async () => {
    vi.useFakeTimers()
    for (const caret of [false, true]) {
      const w = mount(MTooltip, { props: { text: 'Hi', caret, delay: 0 }, slots: { default: '<button>B</button>' }, attachTo: document.body })
      w.find('span').element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
      vi.advanceTimersByTime(10)
      await nextTick(); await nextTick()
      const tip = document.body.querySelector('[role="tooltip"]')!
      expect(!!tip.querySelector('span[aria-hidden="true"]')).toBe(caret)
      w.unmount()
    }
  })
})

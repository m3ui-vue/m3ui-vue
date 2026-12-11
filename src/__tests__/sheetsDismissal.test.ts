import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MBottomSheet from '../components/MBottomSheet.vue'
import MSideSheet from '../components/MSideSheet.vue'
import MBottomSheetScaffold from '../components/MBottomSheetScaffold.vue'

// happy-dom has no layout: the panel is 400px tall / 320px wide, on a 600px tall screen. Fake timers drive rAF and
// performance.now(), which the release velocity is measured with.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'Date'] })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(320)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const panel = () => document.querySelector<HTMLElement>('[data-sheet-panel]')
const scrim = () => document.querySelector<HTMLElement>('[data-sheet-scrim]')
const handle = () => document.querySelector<HTMLElement>('[data-sheet-handle]')
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')

function open(Comp: any, props: Record<string, unknown> = {}) {
  return mount(Comp, {
    props: { modelValue: true, ...props },
    slots: { default: '<div class="body">content</div>' },
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
}
async function settle() {
  await nextTick()
  panel()!.getAnimations().forEach((a) => a.finish())
  scrim()?.getAnimations().forEach((a) => a.finish())
}
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

// A drag of `distance` px whose last move goes `lastStep` px in 16ms (so the release velocity is lastStep / 0.016 s)
function drag(el: HTMLElement, axis: 'x' | 'y', distance: number, lastStep: number) {
  el.setPointerCapture = () => {}
  const at = (v: number) => (axis === 'y' ? { clientY: 300 + v, clientX: 0 } : { clientX: 300 + v, clientY: 0 })
  el.dispatchEvent(new PointerEvent('pointerdown', { ...at(0), pointerId: 1 }))
  vi.advanceTimersByTime(300)
  el.dispatchEvent(new PointerEvent('pointermove', { ...at(distance - lastStep), pointerId: 1 }))
  vi.advanceTimersByTime(16)
  el.dispatchEvent(new PointerEvent('pointermove', { ...at(distance), pointerId: 1 }))
  el.dispatchEvent(new PointerEvent('pointerup', { ...at(distance), pointerId: 1 }))
}

describe('MBottomSheet release thresholds (BottomSheetDefaults: 56dp positional, 125dp/s velocity)', () => {
  it('a slow drag 60px down dismisses: past the 56px positional threshold', async () => {
    const w = open(MBottomSheet, { partial: false })
    await settle()
    drag(handle()!, 'y', 60, 1) // 62.5 px/s, under the velocity threshold
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('a slow drag 40px down springs back', async () => {
    const w = open(MBottomSheet, { partial: false })
    await settle()
    drag(handle()!, 'y', 40, 1)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(panel()!.style.transform).toBe('translateY(0%)')
    w.unmount()
  })

  it('a flick over 125px/s dismisses even when short', async () => {
    const w = open(MBottomSheet, { partial: false })
    await settle()
    drag(handle()!, 'y', 20, 4) // 250 px/s
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })
})

describe('MBottomSheet dismissal controls', () => {
  it('dismissOnScrim false: the scrim tap does nothing', async () => {
    const w = open(MBottomSheet, { partial: false, dismissOnScrim: false })
    await settle()
    scrim()!.click()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await w.setProps({ dismissOnScrim: true })
    scrim()!.click()
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('dismissOnEscape false: Escape is taken but the sheet stays', async () => {
    const w = open(MBottomSheet, { partial: false, dismissOnEscape: false })
    await settle()
    escape()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    w.unmount()
  })

  it('Escape on an expanded sheet with a partial state collapses it first (settleToDismiss), then closes', async () => {
    const w = open(MBottomSheet, { partial: true, partialAnchor: 'screen', expanded: true })
    await settle()
    escape()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(panel()!.style.transform).toBe('translateY(25%)')
    expect(w.emitted('update:expanded')?.at(-1)).toEqual([false])
    escape()
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('confirmValueChange vetoes a close: drag, scrim, Escape and close button all keep it open', async () => {
    const asked: string[] = []
    const w = open(MBottomSheet, { partial: false, title: 'T', confirmValueChange: (v: string) => { asked.push(v); return v !== 'hidden' } })
    await settle()
    drag(handle()!, 'y', 200, 20)
    expect(panel()!.style.transform).toBe('translateY(0%)')
    scrim()!.click()
    escape()
    document.querySelector<HTMLElement>('[data-sheet-close]')!.click()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(asked).toEqual(['hidden', 'hidden', 'hidden', 'hidden'])
    w.unmount()
  })

  it('swipeEnabled false: the handle no longer drags', async () => {
    const w = open(MBottomSheet, { partial: false, swipeEnabled: false })
    await settle()
    drag(handle()!, 'y', 200, 20)
    expect(panel()!.style.transform).toBe('translateY(0%)')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    w.unmount()
  })

  it('handle false hides the drag handle', async () => {
    const w = open(MBottomSheet, { partial: false, handle: false })
    await settle()
    expect(handle()).toBeNull()
    expect(panel()).not.toBeNull()
    w.unmount()
  })

  it('the handle is always a button: without a partial state its tap dismisses', async () => {
    const w = open(MBottomSheet, { partial: false })
    await settle()
    expect(handle()!.getAttribute('role')).toBe('button')
    expect(handle()!.getAttribute('tabindex')).toBe('0')
    handle()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('without a title the dialog is still named', async () => {
    const w = open(MBottomSheet, { partial: false })
    await settle()
    expect(dialog()!.getAttribute('aria-label')).toBe('Bottom sheet')
    w.unmount()
  })

  it('modal false: no scrim, no aria-modal, the page stays reachable', async () => {
    const w = open(MBottomSheet, { partial: false, modal: false })
    await nextTick()
    panel()!.getAnimations().forEach((a) => a.finish())
    expect(scrim()).toBeNull()
    expect(dialog()!.hasAttribute('aria-modal')).toBe(false)
    expect(panel()!.parentElement!.classList.contains('pointer-events-none')).toBe(true)
    expect(panel()!.classList.contains('pointer-events-auto')).toBe(true)
    expect(document.documentElement.style.overflow).not.toBe('hidden')
    escape()
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })
})

describe('MSideSheet (MDC-Android SideSheetBehavior / Widget.Material3.SideSheet.Modal)', () => {
  const edge = () => panel()!.querySelector<HTMLElement>('.cursor-ew-resize')!

  it('a slow drag short of half the width springs back; past half it dismisses', async () => {
    const w = open(MSideSheet)
    await settle()
    drag(edge(), 'x', 120, 4) // 250 px/s, under 500
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(panel()!.style.transform).toBe('translateX(0%)')
    drag(edge(), 'x', 170, 4)
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('a flick over 500px/s dismisses', async () => {
    const w = open(MSideSheet)
    await settle()
    drag(edge(), 'x', 40, 10) // 625 px/s
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('modal tokens: elevation level 1, 16dp corners on the inner edge; detached rounds all four with margins', async () => {
    let w = open(MSideSheet)
    await settle()
    expect(dialog()!.classList.contains('shadow-elevation-1')).toBe(true)
    expect(dialog()!.classList.contains('rounded-s-[16px]')).toBe(true)
    expect(dialog()!.getAttribute('aria-label')).toBe('Side sheet')
    w.unmount()
    w = open(MSideSheet, { detached: true, safeArea: false })
    await settle()
    expect(dialog()!.classList.contains('rounded-[16px]')).toBe(true)
    expect(panel()!.style.paddingTop).toBe('16px')
    w.unmount()
  })

  it('dismissOnScrim / dismissOnEscape / swipeEnabled false keep it open', async () => {
    const w = open(MSideSheet, { dismissOnScrim: false, dismissOnEscape: false, swipeEnabled: false })
    await settle()
    scrim()!.click()
    escape()
    expect(panel()!.querySelector('.cursor-ew-resize')).toBeNull()
    expect(w.emitted('update:modelValue')).toBeUndefined()
    w.unmount()
  })

  it('confirmValueChange vetoes a drag dismissal', async () => {
    const w = open(MSideSheet, { confirmValueChange: () => false })
    await settle()
    drag(edge(), 'x', 200, 20)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(panel()!.style.transform).toBe('translateX(0%)')
    w.unmount()
  })
})

describe('MSideSheet drags from anywhere on it by touch (SideSheetBehavior: ViewDragHelper captures the whole sheet)', () => {
  // A drag by `pointerType` from `el` (bubbling up to the sheet): dx/dy in px, over a few 16ms moves
  function swipe(el: Element, pointerType: string, dx: number, dy = 0) {
    const ev = (type: string, x: number, y: number) =>
      el.dispatchEvent(new PointerEvent(type, { clientX: 100 + x, clientY: 300 + y, pointerId: 7, pointerType, isPrimary: true, bubbles: true }))
    ev('pointerdown', 0, 0)
    for (let i = 1; i <= 4; i++) {
      vi.advanceTimersByTime(16)
      ev('pointermove', (dx * i) / 4, (dy * i) / 4)
    }
    ev('pointerup', dx, dy)
  }
  const body = () => document.querySelector<HTMLElement>('.body')!

  it('a horizontal touch drag on the content dismisses the sheet', async () => {
    const w = open(MSideSheet)
    await settle()
    swipe(body(), 'touch', 200)
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('follows the finger once past the touch slop, and a pen drags it too', async () => {
    const w = open(MSideSheet)
    await settle()
    const el = body()
    const ev = (type: string, x: number, y = 0) =>
      el.dispatchEvent(new PointerEvent(type, { clientX: 100 + x, clientY: 300 + y, pointerId: 3, pointerType: 'pen', isPrimary: true, bubbles: true }))
    ev('pointerdown', 0)
    vi.advanceTimersByTime(16)
    ev('pointermove', 10) // past the 8px slop: captured here, no jump
    vi.advanceTimersByTime(16)
    ev('pointermove', 74) // 64px on: 64 / 320 = 20%
    expect(panel()!.style.transform).toBe('translateX(20%)')
    w.unmount()
  })

  it('a mostly vertical touch move is the content\'s scroll, not a drag', async () => {
    const w = open(MSideSheet)
    await settle()
    swipe(body(), 'touch', 120, 200)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(panel()!.style.transform).toBe('translateX(0%)')
    w.unmount()
  })

  it('a mouse drag on the content selects text instead (the mouse drags from the inner edge)', async () => {
    const w = open(MSideSheet)
    await settle()
    swipe(body(), 'mouse', 200)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    w.unmount()
  })

  it('fields and data-sheet-no-drag keep their own gestures; swipeEnabled false turns it off', async () => {
    let w = mount(MSideSheet, {
      props: { modelValue: true },
      slots: { default: '<input class="field" /><div data-sheet-no-drag><span class="own">x</span></div>' },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    await settle()
    swipe(document.querySelector('.field')!, 'touch', 200)
    swipe(document.querySelector('.own')!, 'touch', 200)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    w.unmount()
    w = open(MSideSheet, { swipeEnabled: false })
    await settle()
    swipe(body(), 'touch', 200)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    w.unmount()
  })

  it('the sheet and its scroll container let the browser scroll vertically only (touch-action: pan-y)', async () => {
    const w = open(MSideSheet)
    await settle()
    expect(dialog()!.classList.contains('touch-pan-y')).toBe(true)
    expect(body().parentElement!.classList.contains('touch-pan-y')).toBe(true)
    w.unmount()
  })
})

describe('MBottomSheetScaffold handle', () => {
  it('handle false hides the drag handle', () => {
    const w = mount(MBottomSheetScaffold, { props: { handle: false }, slots: { sheet: 'S' }, attachTo: document.body })
    expect(document.querySelector('[role="region"] button')).toBeNull()
    w.unmount()
  })
})

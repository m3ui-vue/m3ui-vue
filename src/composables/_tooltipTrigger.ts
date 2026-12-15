/*
 * Internal (not exported from index.ts): what opens and closes a tooltip, shared by MTooltip and v-tooltip.
 *
 * Input as Compose's BasicTooltip: a mouse shows it on hover after `delay`; touch and pen on a long press, which
 * also swallows the click it would end in (a long-pressed button doesn't fire) and hides it TOUCH_DURATION after
 * the finger lifts (BasicTooltipDefaults.TooltipDuration); focus only from keyboard navigation (Tab, arrows: not a script focusing it, as a dialog does on open). Escape hides it (and
 * stops there, so a dialog around it stays open), and so does any scroll. A rich tooltip closes a moment after
 * the pointer leaves (so it can move onto the tooltip), and after a long press stays until a touch outside it.
 *
 * `persistent` is Compose's TooltipState.isPersistent: the pointer leaving doesn't hide it, nor the time after a long
 * press; a touch or click outside it (`opened()` arms that, for any way it opened) or Escape does. `userInput: false`
 * is BasicTooltipBox's enableUserInput = false: hover, long press and focus don't open it, only code does.
 */

import { safeBounds } from './_popupPosition'
import { isRtl } from './_rtl'

/*
 * Whether focus is moving by keyboard navigation (Tab, arrows…). :focus-visible alone isn't enough: browsers also match
 * it when a script focuses something after a key (a dialog opened with Enter focusing its first button) or with no
 * interaction yet, and a tooltip popping up there, unasked, reads as a glitch. Tracked once for the whole page.
 */
const NAV_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'F6'])
let navigating = false
let tracking = false
function trackNavigation() {
  if (tracking || typeof window === 'undefined') return
  tracking = true
  window.addEventListener('keydown', (e) => { navigating = NAV_KEYS.has(e.key) }, true)
  window.addEventListener('pointerdown', () => { navigating = false }, true)
}
/** @internal tests */
export function _resetTooltipNavigation(v = false) { navigating = v }

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right' | 'start' | 'end'
/** The side of the trigger a tooltip ended up on, after `start`/`end` and a flip */
export type TooltipSide = 'top' | 'bottom' | 'left' | 'right'

const LONG_PRESS = 500
const TOUCH_DURATION = 1500
const RICH_HIDE_DELAY = 120
const GAP = 4
const MARGIN = 6

const OPPOSITE: Record<TooltipSide, TooltipSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

/**
 * Where `tip` goes next to `trigger`, kept 6px inside the window. Like Compose's TooltipPositionProviderImpl it
 * moves to the opposite side when its own has no room (above → below, left → right, and back); `start`/`end` are
 * left/right by the trigger's direction. `side` is where it ended up, for the caret
 */
export function placeTooltip(trigger: HTMLElement, tip: HTMLElement, placement: TooltipPlacement) {
  const tr = trigger.getBoundingClientRect()
  const tt = tip.getBoundingClientRect()
  const b = safeBounds()
  const rtl = isRtl(trigger)
  let side: TooltipSide =
    placement === 'start' ? (rtl ? 'right' : 'left') : placement === 'end' ? (rtl ? 'left' : 'right') : placement
  const fits = (s: TooltipSide) =>
    s === 'top' ? tr.top - tt.height - GAP >= b.top + MARGIN
      : s === 'bottom' ? tr.bottom + GAP + tt.height <= b.bottom - MARGIN
        : s === 'left' ? tr.left - tt.width - GAP >= b.left + MARGIN
          : tr.right + GAP + tt.width <= b.right - MARGIN
  if (!fits(side) && fits(OPPOSITE[side])) side = OPPOSITE[side]
  let top = 0
  let left = 0
  switch (side) {
    case 'top': top = tr.top - tt.height - GAP; left = tr.left + (tr.width - tt.width) / 2; break
    case 'bottom': top = tr.bottom + GAP; left = tr.left + (tr.width - tt.width) / 2; break
    case 'left': top = tr.top + (tr.height - tt.height) / 2; left = tr.left - tt.width - GAP; break
    case 'right': top = tr.top + (tr.height - tt.height) / 2; left = tr.right + GAP; break
  }
  // Inside the part of the window clear of the system bars (safe areas)
  top = Math.max(b.top + MARGIN, Math.min(top, b.bottom - tt.height - MARGIN))
  left = Math.max(b.left + MARGIN, Math.min(left, b.right - tt.width - MARGIN))
  return { top, left, side }
}

/** TooltipDefaults.caretSize: 16dp wide at the tooltip's edge, 8dp out of it */
export const CARET_SIZE = { width: 16, height: 8 }

/**
 * The caret's box and clip on the tooltip's edge facing the trigger (Compose's layoutCaret + TooltipCaretShape):
 * above or below, under the trigger's middle; beside it, halfway down the tooltip. Kept clear of the tooltip's
 * rounded corners when there's room for it. Its tip reaches 8dp out, over the 4dp gap, as in Compose
 */
export function caretStyle(
  trigger: HTMLElement,
  pos: { top: number; left: number; side: TooltipSide },
  tip: { width: number; height: number; radius: number },
  size: { width: number; height: number } = CARET_SIZE,
): Record<string, string> {
  const { width: w, height: h } = size
  const keep = (at: number, extent: number) => {
    const lo = tip.radius + w / 2
    const hi = extent - tip.radius - w / 2
    return hi >= lo ? Math.min(hi, Math.max(lo, at)) : at
  }
  if (pos.side === 'top' || pos.side === 'bottom') {
    const tr = trigger.getBoundingClientRect()
    const x = keep(Math.min(tip.width, Math.max(0, tr.left + tr.width / 2 - pos.left)), tip.width)
    return {
      left: `${x - w / 2}px`, width: `${w}px`, height: `${h}px`,
      ...(pos.side === 'top'
        ? { top: '100%', clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }
        : { bottom: '100%', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }),
    }
  }
  const y = keep(tip.height / 2, tip.height)
  return {
    top: `${y - w / 2}px`, width: `${h}px`, height: `${w}px`,
    ...(pos.side === 'left'
      ? { left: '100%', clipPath: 'polygon(0 0, 100% 50%, 0 100%)' }
      : { right: '100%', clipPath: 'polygon(100% 0, 100% 100%, 0 50%)' }),
  }
}

export interface TooltipTriggerOptions {
  delay: () => number
  rich?: () => boolean
  visible: () => boolean
  open: () => void
  close: () => void
  /** The tooltip's element while shown: a touch on it doesn't close a rich tooltip */
  tip: () => HTMLElement | null | undefined
  /** Compose's isPersistent: stays until a touch outside, Escape or code hides it */
  persistent?: () => boolean
  /** Compose's enableUserInput: `false` leaves opening it to code */
  userInput?: () => boolean
  /** A persistent tooltip follows its trigger on scroll instead of closing */
  reposition?: () => void
}

export function createTooltipTrigger(el: HTMLElement, o: TooltipTriggerOptions) {
  let showTimer: ReturnType<typeof setTimeout> | undefined
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let press: { id: number, x: number, y: number, timer: ReturnType<typeof setTimeout> } | null = null
  let longPressed = false
  const rich = () => o.rich?.() ?? false
  const persistent = () => o.persistent?.() ?? false
  const input = () => o.userInput?.() ?? true
  // Shown by keyboard focus: losing it hides even a persistent one (Compose's keyboardBehavior)
  let focusShown = false

  function cancel() {
    clearTimeout(showTimer)
    clearTimeout(hideTimer)
  }
  function show() {
    cancel()
    showTimer = setTimeout(o.open, o.delay())
  }
  function hide() {
    cancel()
    if (persistent() && o.visible()) return
    if (rich()) hideTimer = setTimeout(o.close, RICH_HIDE_DELAY)
    else o.close()
  }
  function closeNow() {
    cancel()
    o.close()
  }
  // Any way it opened (hover, focus, long press, code), a touch or click outside it hides it, as Compose's Popup
  // onDismissRequest. Armed once it's open, so the press that opened it doesn't count
  function opened() {
    document.removeEventListener('pointerdown', onOutsideTouch, true)
    document.addEventListener('pointerdown', onOutsideTouch, true)
  }
  function closed() {
    focusShown = false
    document.removeEventListener('pointerdown', onOutsideTouch, true)
  }

  function onPointerEnter(e: PointerEvent) {
    if (e.pointerType === 'mouse' && input()) show()
  }
  function onPointerLeave(e: PointerEvent) {
    if (e.pointerType === 'mouse' && input()) hide()
  }

  function endPress() {
    if (press) clearTimeout(press.timer)
    press = null
    window.removeEventListener('pointermove', onPressMove)
    window.removeEventListener('pointerup', onPressUp)
    window.removeEventListener('pointercancel', onPressCancel)
  }
  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' || !input()) return
    endPress()
    longPressed = false
    press = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        longPressed = true
        cancel()
        o.open()
      }, LONG_PRESS),
    }
    window.addEventListener('pointermove', onPressMove)
    window.addEventListener('pointerup', onPressUp)
    window.addEventListener('pointercancel', onPressCancel)
  }
  function onPressMove(e: PointerEvent) {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) endPress()
  }
  function onPressUp(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return
    endPress()
    if (!longPressed) return
    cancel()
    // A rich tooltip may hold actions to tap: it stays until a touch outside it (Compose's persistent tooltips)
    if (rich() || persistent()) opened()
    else hideTimer = setTimeout(o.close, TOUCH_DURATION)
  }
  function onOutsideTouch(e: PointerEvent) {
    const t = e.target as Node
    if (o.tip()?.contains(t) || el.contains(t)) return
    document.removeEventListener('pointerdown', onOutsideTouch, true)
    if (o.visible()) closeNow()
  }
  // The browser took the touch (a scroll)
  function onPressCancel(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return
    endPress()
    if (longPressed) hide()
  }
  // The click a long press ends in, and the context menu it may open, belong to the tooltip
  function onClickCapture(e: MouseEvent) {
    if (!longPressed) return
    longPressed = false
    e.preventDefault()
    e.stopPropagation()
  }
  function onContextMenu(e: Event) {
    if (press || longPressed) e.preventDefault()
  }

  function onFocusIn(e: FocusEvent) {
    if (!input()) return
    let keyboard = true
    try { keyboard = (e.target as Element).matches(':focus-visible') } catch { /* no :focus-visible: show */ }
    if (keyboard && navigating) {
      focusShown = true
      show()
    }
  }
  function onFocusOut() {
    if (focusShown && persistent()) {
      focusShown = false
      closeNow()
    } else hide()
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && o.visible()) {
      // Hiding the tooltip uses the key: a dialog around it stays open
      e.stopPropagation()
      closeNow()
    }
  }
  function onScroll() {
    if (!o.visible()) return
    if (persistent() && o.reposition) o.reposition()
    else closeNow()
  }

  el.addEventListener('pointerenter', onPointerEnter)
  el.addEventListener('pointerleave', onPointerLeave)
  el.addEventListener('pointerdown', onPointerDown)
  el.addEventListener('click', onClickCapture, true)
  el.addEventListener('contextmenu', onContextMenu)
  trackNavigation()
  el.addEventListener('focusin', onFocusIn)
  el.addEventListener('focusout', onFocusOut)
  el.addEventListener('keydown', onKeyDown)
  window.addEventListener('scroll', onScroll, true)

  return {
    /** Keeps it open (the pointer moved onto a rich tooltip) */
    cancel,
    /** Closes it at once */
    closeNow,
    /** It's open (by any means): a touch outside will hide it */
    opened,
    /** It closed (by any means) */
    closed,
    destroy() {
      cancel()
      endPress()
      document.removeEventListener('pointerdown', onOutsideTouch, true)
      el.removeEventListener('pointerenter', onPointerEnter)
      el.removeEventListener('pointerleave', onPointerLeave)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('click', onClickCapture, true)
      el.removeEventListener('contextmenu', onContextMenu)
      el.removeEventListener('focusin', onFocusIn)
      el.removeEventListener('focusout', onFocusOut)
      el.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
    },
  }
}

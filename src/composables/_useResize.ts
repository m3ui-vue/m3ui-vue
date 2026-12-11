import { getCurrentInstance, onBeforeUnmount, readonly, ref, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import { isRtl } from './_rtl'

/**
 * Resizing a box by handles on its edges and corners (internal). The math is pure (`resizeRect`, `keyboardResize`)
 * so it can be tested without mounting; `useResize()` adds the gesture: pointer capture, Shift for the aspect lock,
 * Escape to cancel, the body cursor while dragging, and arrow keys on a focused handle. It doesn't write any style:
 * the caller gets the new rect in `onResize` and draws it however it lays the box out (MResizable from its refs,
 * a window from its geometry, a grid by cells).
 *
 * Handles are logical: `start`/`end` are the inline edges, so in a right-to-left box `end` is the left edge. The rect
 * is physical (`x`/`y` are the left/top), and a handle on the left or top moves them: dragging `top` up grows the box
 * upward, its bottom edge staying put.
 */

/** An edge or corner a box can be resized from */
export type ResizeHandle =
  | 'top' | 'bottom' | 'start' | 'end'
  | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'

/** All eight, edges first */
export const RESIZE_HANDLES: readonly ResizeHandle[] = [
  'top', 'bottom', 'start', 'end', 'top-start', 'top-end', 'bottom-start', 'bottom-end',
]

/** A box: `x`/`y` its left/top (physical, in whatever space the caller uses), `width`/`height` its size */
export interface ResizeRect {
  x: number
  y: number
  width: number
  height: number
}

/** Limits a resize keeps to */
export interface ResizeConstraints {
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  /** Width / height to keep; off without one */
  aspectRatio?: number | null
  /** Sizes snap to multiples of this (px); off with 0 or none */
  step?: number
}

/** Which physical sides a handle moves */
export interface HandleSides {
  left: boolean
  right: boolean
  top: boolean
  bottom: boolean
}

export function handleSides(handle: ResizeHandle, rtl = false): HandleSides {
  const start = handle === 'start' || handle.endsWith('-start')
  const end = handle === 'end' || handle.endsWith('-end')
  return {
    left: rtl ? end : start,
    right: rtl ? start : end,
    top: handle.startsWith('top'),
    bottom: handle.startsWith('bottom'),
  }
}

/** Whether a handle is a corner (resizes both ways) */
export const isCorner = (handle: ResizeHandle) => handle.includes('-')

/**
 * The orientation of an edge handle as a WAI-ARIA separator: the line it draws, so `start`/`end` (dragged
 * sideways) are `vertical` and `top`/`bottom` are `horizontal`. Corners have none.
 */
export function handleOrientation(handle: ResizeHandle): 'vertical' | 'horizontal' | null {
  if (isCorner(handle)) return null
  return handle === 'start' || handle === 'end' ? 'vertical' : 'horizontal'
}

/** The CSS cursor for a handle: `ew-resize`, `ns-resize`, or the diagonal of its physical corner */
export function resizeCursor(handle: ResizeHandle, rtl = false): string {
  const s = handleSides(handle, rtl)
  const sideways = s.left || s.right
  const upDown = s.top || s.bottom
  if (sideways && upDown) return (s.top && s.left) || (s.bottom && s.right) ? 'nwse-resize' : 'nesw-resize'
  return sideways ? 'ew-resize' : 'ns-resize'
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * The box after dragging `handle` by `dx`, `dy` (px, physical: right and down are positive) from `start`. Sizes snap
 * to `step`, then keep within the limits; with an aspect ratio the axis that changed most (proportionally) leads and
 * the other follows, both kept within their limits. A handle on the left or top moves `x`/`y` so the opposite edge
 * stays put. An edge handle with a ratio grows the other axis down (`start`/`end`) or toward the end (`top`/`bottom`).
 */
export function resizeRect(
  start: ResizeRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  constraints: ResizeConstraints = {},
  rtl = false,
): ResizeRect {
  const s = handleSides(handle, rtl)
  const sideways = s.left || s.right
  const upDown = s.top || s.bottom
  const minW = Math.max(0, constraints.minWidth ?? 0)
  const maxW = Math.max(minW, constraints.maxWidth ?? Infinity)
  const minH = Math.max(0, constraints.minHeight ?? 0)
  const maxH = Math.max(minH, constraints.maxHeight ?? Infinity)
  const step = constraints.step && constraints.step > 0 ? constraints.step : 0
  const snap = (v: number) => (step ? Math.round(v / step) * step : v)
  const ratio = constraints.aspectRatio && constraints.aspectRatio > 0 && Number.isFinite(constraints.aspectRatio)
    ? constraints.aspectRatio
    : 0

  let w = start.width + (s.right ? dx : s.left ? -dx : 0)
  let h = start.height + (s.bottom ? dy : s.top ? -dy : 0)

  if (ratio) {
    const byWidth = sideways && upDown
      ? Math.abs(w - start.width) / Math.max(1, start.width) >= Math.abs(h - start.height) / Math.max(1, start.height)
      : sideways
    // The widths that keep both sides within their limits
    const lo = Math.max(minW, minH * ratio)
    const hi = Math.max(lo, Math.min(maxW, maxH * ratio))
    w = clamp(byWidth ? snap(w) : snap(h) * ratio, lo, hi)
    h = w / ratio
  } else {
    if (sideways) w = clamp(snap(w), minW, maxW)
    if (upDown) h = clamp(snap(h), minH, maxH)
  }

  // The edge that doesn't move: the opposite of the dragged one. An edge handle with a ratio also changes the other
  // axis, which grows down, or toward the end (to the left in a right-to-left box)
  const anchorRight = s.left || (ratio > 0 && !sideways && rtl)
  return {
    x: anchorRight ? start.x + start.width - w : start.x,
    y: s.top ? start.y + start.height - h : start.y,
    width: w,
    height: h,
  }
}

/** How far an arrow key resizes */
export interface KeyboardResizeOptions {
  /** Pixels per arrow press */
  step: number
  /** Pixels per Shift + arrow press */
  largeStep: number
  rtl?: boolean
}

/**
 * The box after a key on a focused handle, or `null` when the key does nothing there. Arrows move the handle's edge
 * the way they point (physical: ArrowRight moves the `end` edge right in a left-to-right box, which grows it, and the
 * same edge right in a right-to-left one, where it's on the left, which shrinks it), like the window splitter pattern;
 * an edge handle takes only the arrows along its axis. Home and End resize to the minimum and maximum (End only when
 * there is a maximum).
 */
export function keyboardResize(
  start: ResizeRect,
  handle: ResizeHandle,
  e: Pick<KeyboardEvent, 'key' | 'shiftKey'>,
  constraints: ResizeConstraints,
  options: KeyboardResizeOptions,
): ResizeRect | null {
  const rtl = options.rtl ?? false
  const s = handleSides(handle, rtl)
  const sideways = s.left || s.right
  const upDown = s.top || s.bottom
  const amount = e.shiftKey ? options.largeStep : options.step
  let dx = 0
  let dy = 0
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (!sideways) return null
    dx = e.key === 'ArrowRight' ? amount : -amount
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    if (!upDown) return null
    dy = e.key === 'ArrowDown' ? amount : -amount
  } else if (e.key === 'Home' || e.key === 'End') {
    const toMax = e.key === 'End'
    const targetW = toMax ? constraints.maxWidth : (constraints.minWidth ?? 0)
    const targetH = toMax ? constraints.maxHeight : (constraints.minHeight ?? 0)
    const growW = sideways && targetW != null && Number.isFinite(targetW) ? targetW - start.width : 0
    const growH = upDown && targetH != null && Number.isFinite(targetH) ? targetH - start.height : 0
    if (!growW && !growH) return null
    dx = s.left ? -growW : growW
    dy = s.top ? -growH : growH
    // Home and End go to the limit itself, not to the step nearest it
    return resizeRect(start, handle, dx, dy, { ...constraints, step: 0 }, rtl)
  } else {
    return null
  }
  return resizeRect(start, handle, dx, dy, constraints, rtl)
}

const sameRect = (a: ResizeRect, b: ResizeRect) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/** What `useResize` resolves its constraints from: `aspectRatio: true` keeps the box's ratio when a resize starts */
export interface UseResizeConstraints extends Omit<ResizeConstraints, 'aspectRatio'> {
  aspectRatio?: number | boolean | null
}

export interface UseResizeOptions {
  /** The box being resized: its direction (`dir`) decides which side `start` and `end` are on */
  target: MaybeRefOrGetter<HTMLElement | null | undefined>
  /**
   * `start` is always the left edge and `end` the right one, whatever the direction: for boxes that stay physical
   * in a right-to-left page (a desktop window, a dashboard grid)
   */
  physical?: boolean
  /** The box's geometry when a resize starts */
  rect: () => ResizeRect
  constraints?: MaybeRefOrGetter<UseResizeConstraints>
  disabled?: MaybeRefOrGetter<boolean | undefined>
  /** Pixels per arrow press; defaults to `step`, or 10 */
  keyStep?: MaybeRefOrGetter<number | undefined>
  /** Pixels per Shift + arrow press; defaults to five arrow presses */
  keyStepLarge?: MaybeRefOrGetter<number | undefined>
  onStart?: (rect: ResizeRect, handle: ResizeHandle, source: 'pointer' | 'keyboard') => void
  /** Every new rect, while dragging (once per change) and per key press */
  onResize: (rect: ResizeRect, handle: ResizeHandle, source: 'pointer' | 'keyboard') => void
  /** The gesture ended; `cancelled` (Escape or pointercancel) after the start rect was put back through `onResize` */
  onEnd?: (rect: ResizeRect, handle: ResizeHandle, cancelled: boolean, source: 'pointer' | 'keyboard') => void
}

/**
 * The resize gesture for a set of handles. Bind `onPointerDown(e, handle)` and `onKeydown(e, handle)` on each handle
 * element (give it `touch-action: none` so a finger resizes instead of scrolling). While dragging, Shift locks the
 * aspect ratio the box had when the drag started (or keeps the given one), and Escape puts the box back.
 */
export function useResize(options: UseResizeOptions) {
  const resizing = ref<ResizeHandle | null>(null)

  let handle: ResizeHandle = 'end'
  let startRect: ResizeRect = { x: 0, y: 0, width: 0, height: 0 }
  let last: ResizeRect = startRect
  let originX = 0
  let originY = 0
  let dx = 0
  let dy = 0
  let shift = false
  let rtl = false
  let pointerId = -1
  let captured: Element | null = null
  let bodyCursor = ''
  let bodySelect = ''

  const constraintsAt = (rect: ResizeRect, shiftHeld: boolean): ResizeConstraints => {
    const c = toValue(options.constraints) ?? {}
    const own = rect.height > 0 ? rect.width / rect.height : null
    const ratio = typeof c.aspectRatio === 'number' && c.aspectRatio > 0
      ? c.aspectRatio
      : c.aspectRatio === true || shiftHeld ? own : null
    return { ...c, aspectRatio: ratio }
  }

  function apply() {
    const next = resizeRect(startRect, handle, dx, dy, constraintsAt(startRect, shift), rtl)
    if (sameRect(next, last)) return
    last = next
    options.onResize(next, handle, 'pointer')
  }

  function onPointerDown(e: PointerEvent, h: ResizeHandle) {
    if (toValue(options.disabled) || resizing.value || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.preventDefault()
    e.stopPropagation()
    handle = h
    rtl = !options.physical && isRtl(toValue(options.target) ?? null)
    startRect = options.rect()
    last = startRect
    originX = e.clientX
    originY = e.clientY
    dx = 0
    dy = 0
    shift = e.shiftKey
    pointerId = e.pointerId
    captured = e.currentTarget as Element | null
    try {
      captured?.setPointerCapture?.(pointerId)
    } catch {
      captured = null
    }
    resizing.value = h
    // The cursor stays the handle's while the pointer runs ahead of it, and nothing gets selected
    bodyCursor = document.body.style.cursor
    bodySelect = document.body.style.userSelect
    document.body.style.cursor = resizeCursor(h, rtl)
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    options.onStart?.(startRect, h, 'pointer')
  }

  function onPointerMove(e: PointerEvent) {
    if (!resizing.value || e.pointerId !== pointerId) return
    dx = e.clientX - originX
    dy = e.clientY - originY
    shift = e.shiftKey
    apply()
  }

  function onKey(e: KeyboardEvent) {
    if (!resizing.value) return
    if (e.key === 'Escape' && e.type === 'keydown') {
      e.preventDefault()
      e.stopPropagation()
      cancel()
      return
    }
    if (e.key === 'Shift' && shift !== e.shiftKey) {
      shift = e.shiftKey
      apply()
    }
  }

  function onPointerUp(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    finish(false)
  }
  function onPointerCancel(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    cancel()
  }

  /** Ends a drag in progress, putting the box back where it started */
  function cancel() {
    if (!resizing.value) return
    if (!sameRect(last, startRect)) {
      last = startRect
      options.onResize(startRect, handle, 'pointer')
    }
    finish(true)
  }

  function finish(cancelled: boolean) {
    if (!resizing.value) return
    const h = handle
    cleanup()
    options.onEnd?.(last, h, cancelled, 'pointer')
  }

  function cleanup() {
    resizing.value = null
    try {
      if (captured?.hasPointerCapture?.(pointerId)) captured.releasePointerCapture(pointerId)
    } catch { /* already released */ }
    captured = null
    pointerId = -1
    document.body.style.cursor = bodyCursor
    document.body.style.userSelect = bodySelect
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('keyup', onKey, true)
  }

  function onKeydown(e: KeyboardEvent, h: ResizeHandle) {
    if (toValue(options.disabled) || resizing.value) return
    const start = options.rect()
    const c = constraintsAt(start, false)
    const step = toValue(options.keyStep) ?? (c.step && c.step > 0 ? c.step : 10)
    const largeStep = toValue(options.keyStepLarge) ?? step * 5
    const next = keyboardResize(start, h, e, c, { step, largeStep, rtl: !options.physical && isRtl(toValue(options.target) ?? null) })
    if (!next) return
    e.preventDefault()
    if (sameRect(next, start)) return
    options.onStart?.(start, h, 'keyboard')
    options.onResize(next, h, 'keyboard')
    options.onEnd?.(next, h, false, 'keyboard')
  }

  if (getCurrentInstance()) onBeforeUnmount(() => { if (resizing.value) cleanup() })

  return {
    /** The handle being dragged, or `null` */
    resizing: readonly(resizing) as Readonly<Ref<ResizeHandle | null>>,
    onPointerDown,
    onKeydown,
    cancel,
  }
}

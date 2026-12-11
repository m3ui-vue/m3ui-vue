import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/*
 * Internal (not exported from index.ts): the "press → activate" half of the library's drag-and-drop pattern (see
 * CLAUDE.md), shared by MDragDropList, MKanban, MDashboardGrid and MInventoryGrid. What happens once the drag is
 * active (springs, FLIP, hit-testing) stays in each component.
 *
 * - `start(e, data)` on pointerdown records the press and listens on `window` for move/up/cancel.
 * - A mouse or pen activates after 4px of movement, so a plain click stays a click. A finger activates on a 350ms
 *   long press, and moving more than 8px first gives the gesture back to the page as a scroll (`instant` skips the
 *   long press, for a `touch-action: none` handle; `now` activates on the spot, for a resize corner).
 * - While a drag is active the page doesn't scroll under the finger (a non-passive `touchmove` on `root`: touch-action
 *   can't change mid-gesture), no text gets selected, and a long press doesn't open the context menu.
 */

export interface DragPress<T> {
  data: T
  pointerId: number
  pointerType: string
  startX: number
  startY: number
  /** The pointer's last position */
  x: number
  y: number
  active: boolean
}

export interface DragPressHandlers<T> {
  /** The press became a drag. Return false to abort it (the press ends, nothing else is called) */
  activate: (press: DragPress<T>) => boolean | void
  /** The pointer moved during an active drag (also right after a move activates it) */
  move: (press: DragPress<T>, e: PointerEvent) => void
  /** An active drag ended: `commit` is true on pointerup, false on pointercancel or `cancel()` */
  end: (press: DragPress<T>, commit: boolean) => void
  /** A press ended before it became a drag (a click, a scroll, an abort) */
  release?: (press: DragPress<T>) => void
}

export const LONG_PRESS_MS = 350

export function useDragPress<T>(root: Ref<HTMLElement | null | undefined>, handlers: DragPressHandlers<T>) {
  let press: DragPress<T> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let prevUserSelect = ''

  function start(e: PointerEvent, data: T, opts: { instant?: boolean; now?: boolean } = {}) {
    if (press) return
    press = {
      data, pointerId: e.pointerId, pointerType: e.pointerType,
      startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, active: false,
    }
    if (e.pointerType === 'touch' && !opts.instant && !opts.now) timer = setTimeout(activate, LONG_PRESS_MS)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    if (opts.now) activate()
  }

  function activate() {
    if (!press || press.active) return
    clearTimeout(timer)
    timer = undefined
    press.active = true
    if (handlers.activate(press) === false) {
      press.active = false
      return release()
    }
    prevUserSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'
    window.getSelection?.()?.removeAllRanges()
  }

  function onMove(e: PointerEvent) {
    if (!press || e.pointerId !== press.pointerId) return
    press.x = e.clientX
    press.y = e.clientY
    if (!press.active) {
      const dist = Math.hypot(e.clientX - press.startX, e.clientY - press.startY)
      if (timer !== undefined) {
        // Moved before the long press fired: it's a scroll, not a drag
        if (dist > 8) release()
        return
      }
      if (dist < 4) return
      activate()
      if (!press?.active) return
    }
    handlers.move(press, e)
  }

  function finish(commit: boolean) {
    const p = press
    if (!p) return
    if (!p.active) return release()
    press = null
    removeListeners()
    document.body.style.userSelect = prevUserSelect
    handlers.end(p, commit)
  }

  function release() {
    const p = press
    clearTimeout(timer)
    timer = undefined
    press = null
    removeListeners()
    if (p) handlers.release?.(p)
  }

  const onUp = (e: PointerEvent) => { if (press && e.pointerId === press.pointerId) finish(true) }
  const onCancel = (e: PointerEvent) => { if (press && e.pointerId === press.pointerId) finish(false) }

  function removeListeners() {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
  }

  const onTouchMove = (e: TouchEvent) => { if (press?.active && e.cancelable) e.preventDefault() }
  // Long-pressing on touch would otherwise open the browser's context menu
  const onContextMenu = (e: Event) => { if (press) e.preventDefault() }

  let el: HTMLElement | null | undefined
  onMounted(() => {
    el = root.value
    el?.addEventListener('touchmove', onTouchMove, { passive: false })
    el?.addEventListener('contextmenu', onContextMenu)
  })
  onBeforeUnmount(() => {
    el?.removeEventListener('touchmove', onTouchMove)
    el?.removeEventListener('contextmenu', onContextMenu)
    clearTimeout(timer)
    if (press?.active) document.body.style.userSelect = prevUserSelect
    press = null
    removeListeners()
  })

  return {
    start,
    /** The press in progress (pending or active), if any */
    current: () => press,
    /** True while a press has become a drag */
    isActive: () => !!press?.active,
    /** Ends the press: an active drag gets `end(press, false)` */
    cancel: () => finish(false),
  }
}

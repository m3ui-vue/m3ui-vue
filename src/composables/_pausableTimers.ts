/*
 * Internal (not exported from index.ts): auto-dismiss timers, keyed by id, that can all be paused and resumed.
 *
 * Shared by useToast() and useNotification(). Their hosts pause them while the pointer is over the stack or focus
 * is in it, so nothing closes while someone is reading it or reaching for its action: the web's stand-in for
 * Android's accessibility-adjusted timeout (SnackbarHost: AccessibilityManager.calculateRecommendedTimeoutMillis),
 * which a page can't read, and what WCAG 2.2.1 (Timing Adjustable) asks of a time limit.
 */
import { watch, type Ref } from 'vue'

interface Entry {
  cb: () => void
  remaining: number
  startedAt: number
  handle: ReturnType<typeof setTimeout> | undefined
}

export function createPausableTimers() {
  const entries = new Map<number, Entry>()
  let paused = false

  function clear(id: number) {
    const e = entries.get(id)
    if (!e) return
    clearTimeout(e.handle)
    entries.delete(id)
  }

  function arm(id: number, e: Entry) {
    e.startedAt = Date.now()
    e.handle = setTimeout(() => { entries.delete(id); e.cb() }, e.remaining)
  }

  /** (Re)starts the timer of `id`: `cb` runs after `ms`, not counting the time spent paused */
  function set(id: number, ms: number, cb: () => void) {
    clear(id)
    const e: Entry = { cb, remaining: ms, startedAt: 0, handle: undefined }
    entries.set(id, e)
    if (!paused) arm(id, e)
  }

  function pause() {
    if (paused) return
    paused = true
    const now = Date.now()
    for (const e of entries.values()) {
      clearTimeout(e.handle)
      e.handle = undefined
      e.remaining = Math.max(0, e.remaining - (now - e.startedAt))
    }
  }

  function resume() {
    if (!paused) return
    paused = false
    for (const [id, e] of entries) arm(id, e)
  }

  return { set, clear, pause, resume }
}

/**
 * Event handlers for a host element: `pause()` while the pointer is over it or focus is inside, `resume()` once
 * neither is. `count()` is how many items it shows: when one is removed under the pointer or with focus (its close
 * button pressed) the browser may never send the matching leave/focusout, so the hold is rechecked then.
 */
export function usePauseOnHover(
  el: Ref<HTMLElement | null>,
  count: () => number,
  pause: () => void,
  resume: () => void,
) {
  let hovered = false
  let focused = false
  const sync = () => (hovered || focused ? pause() : resume())

  watch(count, (n) => {
    if (!hovered && !focused) return
    if (n === 0) hovered = false
    if (focused && !el.value?.contains(document.activeElement)) focused = false
    sync()
  }, { flush: 'post' })

  return {
    enter: () => { hovered = true; sync() },
    leave: () => { hovered = false; sync() },
    focusIn: () => { focused = true; sync() },
    focusOut: (e: FocusEvent) => {
      if (el.value && e.relatedTarget instanceof Node && el.value.contains(e.relatedTarget)) return
      focused = false
      sync()
    },
  }
}

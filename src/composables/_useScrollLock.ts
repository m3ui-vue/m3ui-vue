import { getCurrentInstance, onBeforeUnmount, watch, type WatchSource } from 'vue'

/*
 * Internal (not exported from index.ts): locks the page's scroll (body overflow hidden) while a modal surface is
 * open, shared by every component that does it. Counted, so overlays stacked on each other (a select's modal or a
 * date picker inside an MDialog) release it only when the last one closes: each component used to write
 * `overflow = ''` on its own, so closing the inner one let the page under the outer one scroll again. Each
 * instance also releases what it holds when it unmounts (a dialog removed while open left the page locked for good)
 * and nothing when it holds nothing (a select unmounting inside an open dialog used to unlock it).
 */

let count = 0
let previous = ''

function lock() {
  if (count++ === 0) {
    previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
}

function unlock() {
  if (count > 0 && --count === 0) document.body.style.overflow = previous
}

/**
 * Locks the page's scroll while `active` is true (from the start too: a dialog mounted open locks it), and releases
 * it when it turns false or the component unmounts. Without `active`, drive it with the returned `set`.
 */
export function useScrollLock(active?: WatchSource<boolean>) {
  let held = false
  function set(on: boolean) {
    if (typeof document === 'undefined' || on === held) return
    held = on
    if (on) lock()
    else unlock()
  }
  if (active) watch(active, (on) => set(!!on), { immediate: true })
  if (getCurrentInstance()) onBeforeUnmount(() => set(false))
  return { set }
}

/**
 * A `wheel` handler for a modal surface's root (non-passive: `@wheel="containWheel"`): the body lock above only
 * covers a page that scrolls on <body>, and an app that scrolls inside its own container (a `<main
 * class="overflow-y-auto">`) still moved under a sheet. Lets the wheel through only where it scrolls something
 * inside the surface; anywhere else (the scrim, a header, a list already at its end) it's dropped.
 */
export function containWheel(e: WheelEvent) {
  const root = e.currentTarget as HTMLElement
  const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY)
  const delta = horizontal ? e.deltaX : e.deltaY
  let el = e.target as HTMLElement | null
  while (el && el !== root) {
    const style = getComputedStyle(el)
    const overflow = horizontal ? style.overflowX : style.overflowY
    const size = horizontal ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight
    if (/(auto|scroll)/.test(overflow) && size > 0) {
      // scrollLeft is negative in a right-to-left scroller: compare its magnitude
      const pos = Math.abs(horizontal ? el.scrollLeft : el.scrollTop)
      const forward = horizontal && getComputedStyle(el).direction === 'rtl' ? delta < 0 : delta > 0
      if ((forward && pos < size - 1) || (!forward && pos > 0)) return
    }
    el = el.parentElement
  }
  e.preventDefault()
}

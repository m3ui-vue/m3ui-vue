import { logicalKey } from './_rtl'

/*
 * Internal (not exported from index.ts): the arrow keys of a `role="toolbar"` (WAI-ARIA APG toolbar): the
 * inline-end arrow moves to the next control, the inline-start one to the previous (both wrapping), Home/End to
 * the first/last. Up/Down do the same in a vertical toolbar. Controls inside an `inert` part (an MAppBarRow item
 * that went into the overflow menu, a collapsed MToolbar side) are skipped, and a text field keeps its own keys.
 */

const CONTROLS = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** The controls of a toolbar the arrows move between, in order */
export function toolbarControls(root: HTMLElement | null | undefined): HTMLElement[] {
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>(CONTROLS)).filter(
    (el) => !el.closest('[inert], [aria-hidden="true"]') && el.getAttribute('aria-disabled') !== 'true',
  )
}

const typing = (el: Element | null) => !!el?.closest('input, textarea, select, [contenteditable=""], [contenteditable=true]')

/** Handles a keydown inside `root`; true when it used the key (and moved focus) */
export function onToolbarKey(e: KeyboardEvent, root: HTMLElement | null | undefined, vertical = false): boolean {
  if (!root || e.altKey || e.ctrlKey || e.metaKey) return false
  const items = toolbarControls(root)
  if (!items.length) return false
  const active = document.activeElement as HTMLElement | null
  if (typing(active)) return false
  const idx = active ? items.findIndex((el) => el === active || el.contains(active)) : -1
  const key = logicalKey(e, root)
  const next = vertical ? 'ArrowDown' : 'ArrowRight'
  const prev = vertical ? 'ArrowUp' : 'ArrowLeft'
  let to: HTMLElement | undefined
  if (key === next) to = items[(idx + 1) % items.length]
  else if (key === prev) to = items[idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length]
  else if (key === 'Home') to = items[0]
  else if (key === 'End') to = items[items.length - 1]
  if (!to) return false
  e.preventDefault()
  to.focus()
  return true
}

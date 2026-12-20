/*
 * Messages for screen readers, through two live regions the whole app shares (one polite, one assertive).
 *
 * Why shared and created ahead: a screen reader reads changes to a live region that was already in the page; a region
 * that arrives together with its text is often skipped. Why the regions move: while a dialog with aria-modal is open,
 * VoiceOver ignores everything outside it, live regions included, so they go into the topmost one for as long as it's
 * there (and back to <body> after).
 */

export type AnnouncePoliteness = 'polite' | 'assertive'

export interface AnnounceOptions {
  /** `polite` (default) waits for the screen reader to finish; `assertive` interrupts it, for errors and lost connections */
  politeness?: AnnouncePoliteness
  /** Empty the region after this many ms, so the message isn't found again when reading the page */
  clearAfter?: number
}

/** Messages sent closer together than this: only the last one is read (a slider being dragged, a counter ticking) */
const SETTLE_MS = 100
// A no-break space appended or dropped, so the same message twice is still a change
const NBSP = '\u00a0'

const regions: Partial<Record<AnnouncePoliteness, HTMLElement>> = {}
const pending: Partial<Record<AnnouncePoliteness, { message: string; clearAfter?: number }>> = {}
const timers: Partial<Record<AnnouncePoliteness, ReturnType<typeof setTimeout>>> = {}
const clearTimers: Partial<Record<AnnouncePoliteness, ReturnType<typeof setTimeout>>> = {}

/** A modal surface kept in the page while closed (v-show) is no place to be heard */
const shown = (el: HTMLElement) =>
  !el.closest('[inert], [aria-hidden="true"]') && (typeof el.checkVisibility !== 'function' || el.checkVisibility())

/** The newest open modal surface: they're teleported to <body> in opening order, so the last shown one in the page */
function topModal(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>('[aria-modal="true"]')
  for (let i = all.length - 1; i >= 0; i--) if (shown(all[i]!)) return all[i]!
  return null
}

/** The region for `politeness`, created the first time and moved to where it will be heard */
function region(politeness: AnnouncePoliteness): HTMLElement {
  let el = regions[politeness]
  if (!el) {
    el = document.createElement('div')
    el.setAttribute('aria-live', politeness)
    el.setAttribute('aria-atomic', 'true')
    el.setAttribute('role', politeness === 'assertive' ? 'alert' : 'status')
    el.dataset.m3Announcer = politeness
    // Visually hidden, still read
    el.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0'
    regions[politeness] = el
  }
  const host = topModal() ?? document.body
  if (el.parentElement !== host) host.appendChild(el)
  return el
}

function flush(politeness: AnnouncePoliteness) {
  const next = pending[politeness]
  delete pending[politeness]
  // The settle timer can outlive the page (a test environment torn down before it fires)
  if (!next || typeof document === 'undefined') return
  const el = region(politeness)
  el.textContent = el.textContent === next.message ? next.message + NBSP : next.message
  clearTimeout(clearTimers[politeness])
  if (next.clearAfter != null) clearTimers[politeness] = setTimeout(() => { el.textContent = '' }, next.clearAfter)
}

/** Has screen readers read `message`. Safe to call anywhere: outside components, and on the server (it does nothing) */
export function announce(message: string, options: AnnounceOptions = {}): void {
  if (typeof document === 'undefined' || !message) return
  const politeness = options.politeness ?? 'polite'
  // In place now, so the region is already there (and inside the dialog) when the text changes
  region(politeness)
  pending[politeness] = { message, clearAfter: options.clearAfter }
  clearTimeout(timers[politeness])
  timers[politeness] = setTimeout(() => flush(politeness), SETTLE_MS)
}

/** `announce`, for a component's setup */
export function useAnnounce(): { announce: typeof announce } {
  return { announce }
}

/** @internal Tests: drop the regions and anything pending */
export function __resetAnnouncer() {
  for (const p of ['polite', 'assertive'] as const) {
    clearTimeout(timers[p])
    clearTimeout(clearTimers[p])
    regions[p]?.remove()
    delete regions[p]
    delete pending[p]
  }
}

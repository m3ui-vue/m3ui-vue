/*
 * Internal (not exported from index.ts): keeps a popup on screen along one axis, after Compose's
 * DropdownMenuPositionProvider (material3/internal/MenuPosition.kt). The candidates are tried in order and the
 * first that fits inside the window, MARGIN in from its edges (MenuHorizontalMargin), wins; when none does, a
 * popup wider than the window minus the margins is centered, anything else is clamped inside them.
 *
 * Measure the popup with nothing constraining its width (no `right`, no narrow `left`) before calling this:
 * a fixed element anchored on its right shrinks to the space on its left, which is the very overflow to avoid.
 */

/** Compose's MenuHorizontalMargin (8dp). */
export const POPUP_MARGIN = 8

/** A window axis: its length (from 0), or a `[start, end]` span (`safeX()` / `safeY()`) */
export type PopupRange = number | readonly [number, number]
const span = (r: PopupRange): readonly [number, number] => (typeof r === 'number' ? [0, r] : r)

/** The first candidate start position that keeps `size` inside `viewport`, else centered or clamped. */
export function fitPopup(candidates: number[], size: number, viewport: PopupRange, margin = POPUP_MARGIN): number {
  const [start, end] = span(viewport)
  const lo = start + margin
  const hi = end - margin
  for (const x of candidates) {
    if (x >= lo && x + size <= hi) return x
  }
  if (size >= hi - lo) return (lo + hi - size) / 2
  const last = candidates[candidates.length - 1] ?? lo
  return Math.min(hi - size, Math.max(lo, last))
}

/**
 * The window's part clear of the system bars and display cutouts: the `--m3-safe-*` insets (all 0 on a plain page,
 * so the whole window). Compose's popups keep to the same area (the window's visible display frame); edge to edge in
 * a native shell, a popup clamped to the window would slide under the status or navigation bar. Measured by a probe,
 * since a custom property holding env() reads back unresolved in some engines
 */
export function safeBounds(): { top: number; right: number; bottom: number; left: number } {
  const w = window.innerWidth
  const h = window.innerHeight
  if (typeof document === 'undefined' || !document.body) return { top: 0, right: w, bottom: h, left: 0 }
  // The insets change with the window (rotation, the keyboard, a bar shown or hidden), which fires resize: until
  // then the last measure holds, so a popup that follows its anchor every frame doesn't probe every frame
  if (cached && cached.w === w && cached.h === h) return cached.box
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;width:0;height:0;' +
    'padding:var(--m3-safe-top,0px) var(--m3-safe-right,0px) var(--m3-safe-bottom,0px) var(--m3-safe-left,0px)'
  document.body.appendChild(probe)
  const cs = getComputedStyle(probe)
  const px = (v: string) => parseFloat(v) || 0
  const box = { top: px(cs.paddingTop), right: w - px(cs.paddingRight), bottom: h - px(cs.paddingBottom), left: px(cs.paddingLeft) }
  probe.remove()
  cached = { w, h, box }
  if (!listening) {
    listening = true
    window.addEventListener('resize', () => (cached = null), { passive: true })
  }
  return box
}

let cached: { w: number; h: number; box: { top: number; right: number; bottom: number; left: number } } | null = null
let listening = false

/** The horizontal span `fitPopup`/`dropdownX` should keep a popup in */
export function safeX(): readonly [number, number] {
  const b = safeBounds()
  return [b.left, b.right]
}

/** The widest a popup can be: the safe width less the margins (a CSS length) */
export function popupMaxWidth(margin = POPUP_MARGIN): string {
  const [left, right] = safeX()
  return `${right - left - 2 * margin}px`
}

/** The vertical span `fitPopup` should keep a popup in */
export function safeY(): readonly [number, number] {
  const b = safeBounds()
  return [b.top, b.bottom]
}

/**
 * A dropdown's left edge: aligned with the anchor's start or end edge (`align` picks which is tried first), else
 * against the window edge on the anchor's side (MenuAnchorPosition.Below's xCandidates). Right to left (`rtl`),
 * the start edge is the anchor's right one, as in Compose.
 */
export function dropdownX(
  anchor: { left: number; right: number },
  width: number,
  viewport: PopupRange,
  align: 'start' | 'end',
  margin = POPUP_MARGIN,
  rtl = false,
): number {
  const [lo, hi] = span(viewport)
  const start = rtl ? anchor.right - width : anchor.left
  const end = rtl ? anchor.left : anchor.right - width
  const windowSide = (anchor.left + anchor.right) / 2 < (lo + hi) / 2 ? lo + margin : hi - margin - width
  return fitPopup(align === 'start' ? [start, end, windowSide] : [end, start, windowSide], width, viewport, margin)
}

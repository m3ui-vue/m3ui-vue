/*
 * Internal (not exported from index.ts): the geometry of MTour, as pure functions: the hole in the scrim, where the
 * card goes, and whether a target has to be scrolled to.
 */

export interface Box { left: number; top: number; width: number; height: number }
export interface Bounds { left: number; top: number; right: number; bottom: number }
export type TourSide = 'top' | 'bottom' | 'left' | 'right'

const GAP = 12
const EDGE = 8

/** A rounded rectangle as SVG path data, its radius capped to a pill */
export function roundedRect({ left: x, top: y, width: w, height: h }: Box, radius: number): string {
  if (w <= 0 || h <= 0) return ''
  const r = Math.max(0, Math.min(radius, w / 2, h / 2))
  const a = `a${r} ${r} 0 0 1`
  return `M${x + r} ${y}h${w - 2 * r}${a} ${r} ${r}v${h - 2 * r}${a} ${-r} ${r}h${-(w - 2 * r)}${a} ${-r} ${-r}v${-(h - 2 * r)}${a} ${r} ${-r}z`
}

/** The scrim's clip-path: everything but the holes. What's clipped away isn't hit, so clicks reach the target */
export function scrimClip(holes: { box: Box; radius: number }[], width: number, height: number): string {
  if (!holes.length) return 'none'
  return `path(evenodd, "M0 0h${width}v${height}h${-width}z${holes.map((h) => roundedRect(h.box, h.radius)).join('')}")`
}

/** The side of the target the card goes to: the preferred one, its opposite, any with room, else the roomiest */
export function pickSide(target: Box, card: { width: number; height: number }, b: Bounds, preferred: TourSide): TourSide {
  const room: Record<TourSide, number> = {
    top: target.top - b.top - card.height,
    bottom: b.bottom - target.top - target.height - card.height,
    left: target.left - b.left - card.width,
    right: b.right - target.left - target.width - card.width,
  }
  const opposite: Record<TourSide, TourSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
  const order: TourSide[] = [preferred, opposite[preferred], 'bottom', 'top', 'right', 'left']
  return order.find((s) => room[s] >= GAP + EDGE) ?? order.reduce((best, s) => (room[s] > room[best] ? s : best))
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)))

/** The card beside `target` on `side`, kept inside the bounds, and the arrow's place along the card's edge */
export function placeBeside(target: Box, card: { width: number; height: number }, b: Bounds, side: TourSide) {
  const cx = target.left + target.width / 2
  const cy = target.top + target.height / 2
  let x = cx - card.width / 2
  let y = cy - card.height / 2
  if (side === 'bottom') y = target.top + target.height + GAP
  else if (side === 'top') y = target.top - card.height - GAP
  else if (side === 'right') x = target.left + target.width + GAP
  else x = target.left - card.width - GAP
  const px = clamp(x, b.left + EDGE, b.right - card.width - EDGE)
  const py = clamp(y, b.top + EDGE, b.bottom - card.height - EDGE)
  const vertical = side === 'top' || side === 'bottom'
  const arrow = vertical ? clamp(cx - px, 20, card.width - 20) : clamp(cy - py, 20, card.height - 20)
  // Pushed over the target (no side has room): an arrow would point at nothing
  const over = vertical ? py !== y : px !== x
  return { x: px, y: py, arrow: over ? null : arrow }
}

/** Without a target: on its side of the window, or in the middle */
export function placeAlone(card: { width: number; height: number }, b: Bounds, side?: TourSide) {
  const edge = EDGE * 2
  return {
    x: side === 'left' ? b.left + edge : side === 'right' ? b.right - card.width - edge : (b.left + b.right - card.width) / 2,
    y: side === 'top' ? b.top + edge : side === 'bottom' ? b.bottom - card.height - edge : (b.top + b.bottom - card.height) / 2,
  }
}

/** On a phone: across the bottom, or across the top when that covers less of the target */
export function placeDocked(card: { width: number; height: number }, b: Bounds, target: Box | null) {
  const x = (b.left + b.right - card.width) / 2
  const top = b.top + EDGE
  const bottom = b.bottom - card.height - EDGE
  if (!target) return { x, y: bottom }
  const covers = (y: number) => Math.max(0, Math.min(y + card.height, target.top + target.height) - Math.max(y, target.top))
  return { x, y: covers(bottom) > covers(top) ? top : bottom }
}

/** Whether the element is (nearly) all in view: inside the window and every scroll container around it */
export function inView(el: Element, b: Bounds): boolean {
  const r = el.getBoundingClientRect()
  let { left, top, right, bottom } = b
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p)
    if (!/auto|scroll|hidden|clip/.test(`${cs.overflowX} ${cs.overflowY}`)) continue
    const c = p.getBoundingClientRect()
    left = Math.max(left, c.left)
    top = Math.max(top, c.top)
    right = Math.min(right, c.right)
    bottom = Math.min(bottom, c.bottom)
  }
  // Bigger than what shows it: enough that its start is there
  const fitsX = r.width > right - left ? r.left < right && r.right > left : r.left >= left - 1 && r.right <= right + 1
  const fitsY = r.height > bottom - top ? r.top >= top - 1 && r.top < bottom - 40 : r.top >= top - 1 && r.bottom <= bottom + 1
  return fitsX && fitsY
}

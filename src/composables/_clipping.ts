/*
 * Internal (not exported from index.ts): what the scroll containers (and anything else with overflow) around an
 * element leave to be seen of it. Finding them reads computed styles all the way up, so `clippersOf` keeps the list;
 * `visibleBounds` only reads their rects and can run on every frame.
 */

export interface Bounds { left: number; top: number; right: number; bottom: number }
/** An ancestor that clips, and on which axes (`overflow: clip` can be on one alone) */
export interface Clipper { el: Element; x: boolean; y: boolean }

const CLIPS = /auto|scroll|hidden|clip/
const PAINT = /paint|strict|content/

/** The parent as laid out: through slots and out of shadow roots */
function parentOf(el: Element): Element | null {
  if (el.assignedSlot) return el.assignedSlot
  if (el.parentElement) return el.parentElement
  const root = el.parentNode
  return root && 'host' in root ? (root as ShadowRoot).host : null
}
const matches = (el: Element, selector: string) => {
  // An engine without the pseudo-class throws
  try { return el.matches(selector) } catch { return false }
}
/** A modal <dialog>, an open popover or the fullscreen element: nothing outside clips it */
const inTopLayer = (el: Element) => [':modal', ':popover-open', ':fullscreen'].some((s) => matches(el, s))

const set = (v: string | undefined) => !!v && v !== 'none'
/** Whether `position: fixed` content is placed by this element instead of the window */
const holdsFixed = (cs: CSSStyleDeclaration) =>
  set(cs.transform) || set(cs.translate) || set(cs.rotate) || set(cs.scale) || set(cs.perspective) || set(cs.filter) ||
  set(cs.backdropFilter) || /transform|translate|rotate|scale|perspective|filter/.test(cs.willChange || '') ||
  /layout|paint|strict|content/.test(cs.contain || '')

function findClippers(el: Element): Clipper[] {
  const found: Clipper[] = []
  if (inTopLayer(el)) return found
  let position = getComputedStyle(el).position
  for (let p = parentOf(el); p && p !== document.body && p !== document.documentElement; p = parentOf(p)) {
    const cs = getComputedStyle(p)
    // No box of its own, or one that overflow and transforms don't apply to
    const boxless = cs.display === 'contents' || (p instanceof SVGElement && !!p.ownerSVGElement)
    if (!boxless) {
      // Only the chain of containing blocks clips: a fixed or absolute element escapes the ones in between
      const inline = cs.display === 'inline' && !(p instanceof SVGElement)
      const holds = !inline && holdsFixed(cs)
      const contains = position === 'fixed' ? holds : position === 'absolute' ? holds || (!!cs.position && cs.position !== 'static') : true
      if (contains) {
        const paint = PAINT.test(cs.contain || '')
        const x = !inline && (paint || CLIPS.test(cs.overflowX))
        const y = !inline && (paint || CLIPS.test(cs.overflowY))
        if (x || y) found.push({ el: p, x, y })
        position = cs.position
      }
    }
    if (inTopLayer(p)) break
  }
  return found
}

const STALE_MS = 500
const cache = new WeakMap<Element, { parent: Element | null; at: number; list: Clipper[] }>()

/**
 * The ancestors that clip `el`, innermost first. Kept until it changes parents, and looked up again twice a second for
 * what changes further up (a class that adds overflow, a transform that ends)
 */
export function clippersOf(el: Element): Clipper[] {
  const parent = parentOf(el)
  const now = performance.now()
  const known = cache.get(el)
  if (known && known.parent === parent && now - known.at < STALE_MS) return known.list
  const list = findClippers(el)
  cache.set(el, { parent, at: now, list })
  return list
}

/** Inside the borders and scrollbars, as drawn (scaled by a transform, if there's one) */
function paddingBox(el: Element): Bounds {
  const r = el.getBoundingClientRect()
  const { offsetWidth, offsetHeight } = el as HTMLElement
  const sx = offsetWidth ? r.width / offsetWidth : 1
  const sy = offsetHeight ? r.height / offsetHeight : 1
  const left = r.left + el.clientLeft * sx
  const top = r.top + el.clientTop * sy
  return { left, top, right: left + el.clientWidth * sx, bottom: top + el.clientHeight * sy }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))

/** `box` cut to `to`. Fully outside, what's left is flat: a line (or a point) on the edge it went out through */
export function clipBounds(box: Bounds, to: Bounds): Bounds {
  return {
    left: clamp(box.left, to.left, to.right),
    top: clamp(box.top, to.top, to.bottom),
    right: clamp(box.right, to.left, to.right),
    bottom: clamp(box.bottom, to.top, to.bottom),
  }
}

/** The part of `bounds` where `el` can be seen; flat, on the edge, when a container is itself scrolled out of another */
export function visibleBounds(el: Element, bounds: Bounds): Bounds {
  let seen: Bounds | null = null
  for (const c of clippersOf(el)) {
    const box = paddingBox(c.el)
    if (!c.x) { box.left = -Infinity; box.right = Infinity }
    if (!c.y) { box.top = -Infinity; box.bottom = Infinity }
    seen = seen ? clipBounds(seen, box) : box
  }
  return seen ? clipBounds(seen, bounds) : { ...bounds }
}

/** The most of `el`'s height that can show at once, wherever everything is scrolled to now */
export function visibleHeight(el: Element, bounds: Bounds): number {
  return clippersOf(el).reduce((h, c) => {
    if (!c.y) return h
    const box = paddingBox(c.el)
    return Math.min(h, box.bottom - box.top)
  }, bounds.bottom - bounds.top)
}

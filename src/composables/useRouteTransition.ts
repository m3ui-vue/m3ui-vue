// Page transitions for MRouteTransition: a registry of presets (M3's own and some showier ones), the shared choice
// of preset an app can switch at runtime, and the navigation's direction read from vue-router's history.
//
// A preset plays Web Animations on the two views (both share one grid cell while they animate), so the compositor
// runs them while the new page mounts. It gets where the navigation started (the last press, for the presets that
// grow from it), the direction, and the container's size.
import { computed, ref, shallowReactive, type ComputedRef, type Ref } from 'vue'
import { cubicBezier, motionEasings, shouldReduceMotion } from './motion'
import { playSamples, sampleSpring } from './_springAnimation'

export type PageTransitionDirection = 'forward' | 'back'

export interface PageTransitionContext {
  /** `back` when the navigation went back in history: presets play in reverse */
  direction: PageTransitionDirection
  /** Where the navigation started (the last press), in the container's coordinates; null from the keyboard */
  origin: { x: number; y: number } | null
  /** The box of the pressed link or button, in the container's coordinates */
  originRect: { x: number; y: number; width: number; height: number } | null
  /** The container's size */
  width: number
  height: number
  container: HTMLElement
  /** A right-to-left page: horizontal presets mirror */
  rtl: boolean
}

type Played = Animation | null | undefined | void | (Animation | null | undefined)[]

export interface PageTransitionPreset {
  /** Animates the view coming in. Return the animations it started: the transition ends when they do */
  enter?: (el: HTMLElement, ctx: PageTransitionContext) => Played
  /** Animates the view going away (removed once its animations end) */
  leave?: (el: HTMLElement, ctx: PageTransitionContext) => Played
  /** Which view is drawn on top (default `enter`) */
  top?: 'enter' | 'leave' | ((ctx: PageTransitionContext) => 'enter' | 'leave')
  /** A CSS perspective for the container while it plays, in px (3D presets) */
  perspective?: number
}

const bezier = (e: readonly [number, number, number, number]) => `cubic-bezier(${e.join(', ')})`
const EMPHASIZED = bezier(motionEasings.emphasized)
const DECELERATE = bezier(motionEasings.emphasizedDecelerate)
const ACCELERATE = bezier(motionEasings.emphasizedAccelerate)
const decelerate = cubicBezier(...motionEasings.emphasizedDecelerate)
// For shapes that grow over the page: spread out, so the shape reads before it covers everything
const emphasized = cubicBezier(...motionEasings.emphasized)

const play = (el: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Animation | null => {
  if (typeof (el as HTMLElement).animate !== 'function') return null
  const anim = (el as HTMLElement).animate(keyframes, { fill: 'both', ...options })
  anim.finished.catch(() => {})
  return anim
}
const back = (ctx: PageTransitionContext) => ctx.direction === 'back'
/** +1 toward the end side of the page (right in left-to-right) */
const side = (ctx: PageTransitionContext) => (ctx.rtl ? -1 : 1)
const fadeOut = (el: Element, duration = 150, delay = 0) => play(el, [{ opacity: 1 }, { opacity: 0 }], { duration, delay, easing: 'linear' })
const fadeIn = (el: Element, duration = 250, delay = 0) => play(el, [{ opacity: 0 }, { opacity: 1 }], { duration, delay, easing: 'linear' })
/** The view left underneath dims a little, as a page does under a sheet */
const dim = (el: Element, duration: number, to = 0.55, reverse = false) =>
  play(el, reverse ? [{ filter: `brightness(${to})` }, { filter: 'brightness(1)' }] : [{ filter: 'brightness(1)' }, { filter: `brightness(${to})` }], { duration, easing: EMPHASIZED })

/** The press point, or the middle of the container */
const center = (ctx: PageTransitionContext) => ctx.origin ?? { x: ctx.width / 2, y: ctx.height / 2 }
/** From a point to the farthest corner: a circle this big covers the container */
const reach = (ctx: PageTransitionContext, p: { x: number; y: number }) =>
  Math.hypot(Math.max(p.x, ctx.width - p.x), Math.max(p.y, ctx.height - p.y))

/** `frames` keyframes of a value going 0 → 1 along the emphasized-decelerate curve, for animations sampled by hand */
function sampled(frames: number, keyframe: (t: number) => Keyframe, curve = decelerate): Keyframe[] {
  return Array.from({ length: frames + 1 }, (_, i) => keyframe(curve(i / frames)))
}

/** An M3 expressive flower (scalloped circle) as a polygon of a fixed point count, so frames interpolate */
function flower(cx: number, cy: number, radius: number, turn: number, petals = 8, depth = 0.1, points = 96) {
  const pts: string[] = []
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2
    const r = radius * (1 + depth * Math.cos(petals * a))
    pts.push(`${(cx + r * Math.cos(a + turn)).toFixed(1)}px ${(cy + r * Math.sin(a + turn)).toFixed(1)}px`)
  }
  return `polygon(${pts.join(', ')})`
}

/** Vertical strips, each `open` (0–1) of its width wide, as one polygon joined along the bottom edge */
function strips(ctx: PageTransitionContext, open: (i: number) => number, count: number, fromEnd: boolean) {
  const w = ctx.width / count
  const h = ctx.height
  const pts: string[] = []
  for (let i = 0; i < count; i++) {
    const width = w * Math.min(1, Math.max(0, open(i)))
    const x = fromEnd ? (i + 1) * w - width : i * w
    pts.push(`${x.toFixed(1)}px ${h}px`, `${x.toFixed(1)}px 0px`, `${(x + width).toFixed(1)}px 0px`, `${(x + width).toFixed(1)}px ${h}px`)
  }
  return `polygon(${pts.join(', ')})`
}

/** Where `el` and everything scrollable in it are scrolled to: [index among `el` and its descendants, top, left] */
export function scrollState(el: Element): [number, number, number][] {
  const out: [number, number, number][] = []
  ;[el, ...el.querySelectorAll('*')].forEach((n, i) => {
    if (n.scrollTop || n.scrollLeft) out.push([i, n.scrollTop, n.scrollLeft])
  })
  return out
}
/** Scrolls `el` and its descendants back to a `scrollState()` (of the same view, or of the element it was copied from) */
export function applyScroll(el: Element, state: [number, number, number][]) {
  if (!state.length) return
  const all = [el, ...el.querySelectorAll('*')]
  for (const [i, top, left] of state) {
    const n = all[i]
    if (n) { n.scrollTop = top; n.scrollLeft = left }
  }
}

/** Two copies of `el` split down the middle, laid over it, for the doors */
function halves(el: HTMLElement, ctx: PageTransitionContext): [HTMLElement, HTMLElement] {
  const state = scrollState(el)
  const make = (left: boolean) => {
    const copy = el.cloneNode(true) as HTMLElement
    copy.setAttribute('aria-hidden', 'true')
    copy.inert = true
    copy.removeAttribute('id')
    copy.style.clipPath = left ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)'
    copy.style.transformOrigin = left ? '0 50%' : '100% 50%'
    copy.style.zIndex = '2'
    copy.style.pointerEvents = 'none'
    copy.style.backfaceVisibility = 'hidden'
    copy.style.visibility = ''
    el.after(copy)
    // A copy starts scrolled to the top: show it where the page was
    applyScroll(copy, state)
    return copy
  }
  void ctx
  return [make(true), make(false)]
}
/** Once every piece has finished: takes them all away and shows `el` again in the same frame (taking each away as it
 *  finished let the view underneath show through the gaps) */
function together(anims: (Animation | null)[], parts: Element[], el: HTMLElement) {
  const end = () => {
    for (const p of parts) p.remove()
    el.style.visibility = ''
  }
  const live = anims.filter((a): a is Animation => !!a)
  if (!live.length) { end(); return }
  Promise.all(live.map((a) => a.finished)).then(end, end)
}
const removeWhenDone = (anim: Animation | null, el: Element) => {
  if (!anim) { el.remove(); return }
  anim.finished.then(() => el.remove(), () => el.remove())
}

/** A layer laid over the views for the length of a transition (a color wipe) */
function layer(ctx: PageTransitionContext, background: string, z = 3): HTMLElement {
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  Object.assign(el.style, { background, zIndex: String(z), pointerEvents: 'none', minHeight: '100%' })
  ctx.container.append(el)
  return el
}

/** Copies of `el`, each clipped to one cell of a `cols` × `rows` grid, laid over it (shatter, fold) */
function tiles(el: HTMLElement, cols: number, rows: number) {
  const state = scrollState(el)
  const out: { tile: HTMLElement; col: number; row: number }[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const tile = el.cloneNode(true) as HTMLElement
      tile.setAttribute('aria-hidden', 'true')
      tile.inert = true
      tile.removeAttribute('id')
      const top = (row / rows) * 100
      const left = (col / cols) * 100
      tile.style.clipPath = `inset(${top}% ${100 - left - 100 / cols}% ${100 - top - 100 / rows}% ${left}%)`
      tile.style.transformOrigin = `${left + 50 / cols}% ${top + 50 / rows}%`
      tile.style.zIndex = '2'
      tile.style.pointerEvents = 'none'
      tile.style.visibility = ''
      el.after(tile)
      applyScroll(tile, state)
      out.push({ tile, col, row })
    }
  }
  return out
}

/** A closed shape around (cx, cy) as a polygon of a fixed point count, its radius a function of the angle */
function radial(cx: number, cy: number, radius: (a: number) => number, turn: number, points = 96) {
  const pts: string[] = []
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2
    const r = radius(a)
    pts.push(`${(cx + r * Math.cos(a + turn)).toFixed(1)}px ${(cy + r * Math.sin(a + turn)).toFixed(1)}px`)
  }
  return `polygon(${pts.join(', ')})`
}
/** M3 expressive shapes as radius functions (1 = the shape's own size) */
const cookie = (lobes: number, depth: number) => (a: number) => 1 + depth * Math.cos(lobes * a)
const square = (a: number) => 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)))

function burst(el: HTMLElement, ctx: PageTransitionContext, assemble: boolean): Animation[] {
  const cols = 4
  const rows = 4
  const o = center(ctx)
  const far = Math.hypot(ctx.width, ctx.height)
  // Copied first: the copies would take the hidden style with them
  const parts = tiles(el, cols, rows)
  el.style.visibility = 'hidden'
  const out: Animation[] = []
  for (const { tile, col, row } of parts) {
    const cx = ((col + 0.5) / cols) * ctx.width
    const cy = ((row + 0.5) / rows) * ctx.height
    const dx = cx - o.x
    const dy = cy - o.y
    const dist = Math.hypot(dx, dy) || 1
    const push = 160 + 140 * ((col * 7 + row * 3) % 5) / 4
    const spin = (((col * 5 + row * 11) % 7) - 3) * 9
    const moved = { transform: `translate(${(dx / dist) * push}px, ${(dy / dist) * push}px) rotate(${spin}deg) rotateX(${spin * 1.5}deg) scale(0.7)`, opacity: 0 }
    const still = { transform: 'none', opacity: 1 }
    const delay = (dist / far) * 220
    const a = play(tile, assemble ? [moved, still] : [still, moved], {
      duration: 650,
      delay: assemble ? 220 - delay : delay,
      easing: assemble ? DECELERATE : ACCELERATE,
    })
    if (a) out.push(a)
  }
  together(out, parts.map((p) => p.tile), el)
  return out
}

function slats(el: HTMLElement, ctx: PageTransitionContext, unfold: boolean): Animation[] {
  const rows = 6
  const parts = tiles(el, 1, rows)
  el.style.visibility = 'hidden'
  const out: Animation[] = []
  for (const { tile, row } of parts) {
    // A perspective of each slat's own (its transform-origin is its middle), not the container's: seen from one point
    // for the whole page, the slats above and below it never turned edge-on and stayed visible, tilted, until removed
    const turned = { transform: `perspective(700px) rotateX(${row % 2 ? -90 : 90}deg)`, filter: 'brightness(0.4)', opacity: 0 }
    const edge = { transform: `perspective(700px) rotateX(${row % 2 ? -72 : 72}deg)`, filter: 'brightness(0.5)', opacity: 1, offset: unfold ? 0.15 : 0.85 }
    const flat = { transform: 'perspective(700px) rotateX(0deg)', filter: 'brightness(1)', opacity: 1 }
    const order = unfold ? rows - 1 - row : row
    const a = play(tile, unfold ? [turned, edge, flat] : [flat, edge, turned], { duration: 450, delay: order * 55, easing: unfold ? DECELERATE : ACCELERATE })
    if (a) out.push(a)
  }
  together(out, parts.map((p) => p.tile), el)
  void ctx
  return out
}

/** A wobbling blob: a circle with ripples that fade out as `t` reaches 1 */
function blob(p: { x: number; y: number }, size: number, t: number) {
  const wobble = 0.16 * (1 - t)
  return radial(p.x, p.y, (a) => size * (1 + wobble * (Math.sin(3 * a + t * 9) * 0.6 + Math.sin(5 * a - t * 7) * 0.4)), t * 0.8)
}

/** The morph at `t`: a 4-lobed cookie grows into an 8-petal flower, then into a square bigger than the page */
function morphAt(ctx: PageTransitionContext, t: number) {
  const p = center(ctx)
  const cover = reach(ctx, p)
  const a = cookie(4, 0.14)
  const b = cookie(8, 0.09)
  const shape = t < 0.5
    ? (x: number) => a(x) + (b(x) - a(x)) * (t / 0.5)
    : (x: number) => b(x) + (square(x) - b(x)) * ((t - 0.5) / 0.5)
  const size = t < 0.5 ? cover * 0.55 * (t / 0.5) : cover * (0.55 + 0.6 * ((t - 0.5) / 0.5))
  return radial(p.x, p.y, (x) => size * shape(x), t * Math.PI * 0.9)
}

// Expressive springs, with a visible bounce
const BOUNCY = { dampingRatio: 0.62, stiffness: 320 }
const SWINGY = { dampingRatio: 0.45, stiffness: 260 }

const builtIn: Record<string, PageTransitionPreset> = {
  none: {},

  fade: {
    enter: (el) => fadeIn(el, 250, 60),
    leave: (el) => fadeOut(el, 150),
  },

  // M3 fade through: unrelated destinations (navigation bar tabs)
  'fade-through': {
    enter: (el) => [
      fadeIn(el, 210, 90),
      play(el, [{ transform: 'scale(0.92)' }, { transform: 'scale(1)' }], { duration: 300, delay: 90, easing: DECELERATE }),
    ],
    leave: (el) => fadeOut(el, 90),
  },

  // M3 shared axis: a forward/back relationship along x, y or z
  'shared-axis-x': {
    enter: (el, ctx) => [
      play(el, [{ transform: `translateX(${(back(ctx) ? -30 : 30) * side(ctx)}px)` }, { transform: 'none' }], { duration: 300, easing: EMPHASIZED }),
      fadeIn(el, 210, 90),
    ],
    leave: (el, ctx) => [
      play(el, [{ transform: 'none' }, { transform: `translateX(${(back(ctx) ? 30 : -30) * side(ctx)}px)` }], { duration: 300, easing: EMPHASIZED }),
      fadeOut(el, 90),
    ],
  },
  'shared-axis-y': {
    enter: (el, ctx) => [
      play(el, [{ transform: `translateY(${back(ctx) ? -30 : 30}px)` }, { transform: 'none' }], { duration: 300, easing: EMPHASIZED }),
      fadeIn(el, 210, 90),
    ],
    leave: (el, ctx) => [
      play(el, [{ transform: 'none' }, { transform: `translateY(${back(ctx) ? 30 : -30}px)` }], { duration: 300, easing: EMPHASIZED }),
      fadeOut(el, 90),
    ],
  },
  'shared-axis-z': {
    enter: (el, ctx) => [
      play(el, [{ transform: `scale(${back(ctx) ? 1.1 : 0.8})` }, { transform: 'none' }], { duration: 300, easing: EMPHASIZED }),
      fadeIn(el, 210, 90),
    ],
    leave: (el, ctx) => [
      play(el, [{ transform: 'none' }, { transform: `scale(${back(ctx) ? 0.8 : 1.1})` }], { duration: 300, easing: EMPHASIZED }),
      fadeOut(el, 90),
    ],
  },

  // M3 container transform: the new page grows out of the card or button that was pressed
  'container-transform': {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => {
      if (back(ctx)) return [play(el, [{ transform: 'scale(0.96)' }, { transform: 'none' }], { duration: 450, easing: EMPHASIZED }), fadeIn(el, 250, 100)]
      const r = ctx.originRect ?? { x: ctx.width * 0.3, y: ctx.height * 0.3, width: ctx.width * 0.4, height: ctx.height * 0.4 }
      const from = `inset(${r.y}px ${ctx.width - r.x - r.width}px ${ctx.height - r.y - r.height}px ${r.x}px round 16px)`
      return [
        play(el, [{ clipPath: from }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 500, easing: EMPHASIZED }),
        fadeIn(el, 200, 60),
      ]
    },
    leave: (el, ctx) => {
      if (!back(ctx)) return [dim(el, 500, 0.7), fadeOut(el, 250, 250)]
      const r = ctx.originRect && ctx.originRect.width > 48
        ? ctx.originRect
        : { x: ctx.width * 0.25, y: ctx.height * 0.25, width: ctx.width * 0.5, height: ctx.height * 0.3 }
      const to = `inset(${r.y}px ${ctx.width - r.x - r.width}px ${ctx.height - r.y - r.height}px ${r.x}px round 16px)`
      return [
        play(el, [{ clipPath: 'inset(0px 0px 0px 0px round 0px)' }, { clipPath: to }], { duration: 450, easing: EMPHASIZED }),
        fadeOut(el, 150, 300),
      ]
    },
  },

  // A circle of ink from the press point
  ink: {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => {
      if (back(ctx)) return dim(el, 550, 0.6, true)
      const p = center(ctx)
      return play(el, [{ clipPath: `circle(0px at ${p.x}px ${p.y}px)` }, { clipPath: `circle(${reach(ctx, p)}px at ${p.x}px ${p.y}px)` }], { duration: 600, easing: DECELERATE })
    },
    leave: (el, ctx) => {
      if (!back(ctx)) return play(el, [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(0.96)', filter: 'brightness(0.6)' }], { duration: 600, easing: EMPHASIZED })
      const p = center(ctx)
      return play(el, [{ clipPath: `circle(${reach(ctx, p)}px at ${p.x}px ${p.y}px)` }, { clipPath: `circle(0px at ${p.x}px ${p.y}px)` }], { duration: 500, easing: ACCELERATE })
    },
  },

  // An expressive flower that turns as it blooms from the press point
  bloom: {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => {
      if (back(ctx)) return [dim(el, 700, 0.55, true), play(el, [{ transform: 'scale(1.06)' }, { transform: 'none' }], { duration: 700, easing: EMPHASIZED })]
      const p = center(ctx)
      const size = reach(ctx, p) / 0.88
      return play(el, sampled(24, (t) => ({ clipPath: flower(p.x, p.y, size * t, t * Math.PI * 0.75) }), emphasized), { duration: 850, easing: 'linear' })
    },
    leave: (el, ctx) => {
      if (!back(ctx)) return [dim(el, 800, 0.5), play(el, [{ transform: 'none' }, { transform: 'scale(1.06)' }], { duration: 800, easing: EMPHASIZED })]
      const p = center(ctx)
      const size = reach(ctx, p) / 0.88
      return play(el, sampled(24, (t) => ({ clipPath: flower(p.x, p.y, size * (1 - t), (1 - t) * Math.PI * 0.75) })), { duration: 650, easing: 'linear' })
    },
  },

  // The new page slides over the old one, which recedes and dims (back: it slides away again)
  stack: {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => back(ctx)
      ? play(el, [{ transform: `translateX(${-25 * side(ctx)}%)`, filter: 'brightness(0.6)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: 500, easing: EMPHASIZED })
      : play(el, [{ transform: `translateX(${100 * side(ctx)}%)`, boxShadow: '0 0 0 rgb(0 0 0 / 0)' }, { transform: 'none', boxShadow: '0 0 48px rgb(0 0 0 / 0.3)' }], { duration: 500, easing: EMPHASIZED }),
    leave: (el, ctx) => back(ctx)
      ? play(el, [{ transform: 'none', boxShadow: '0 0 48px rgb(0 0 0 / 0.3)' }, { transform: `translateX(${100 * side(ctx)}%)`, boxShadow: '0 0 0 rgb(0 0 0 / 0)' }], { duration: 450, easing: EMPHASIZED })
      : play(el, [{ transform: 'none', filter: 'brightness(1)' }, { transform: `translateX(${-25 * side(ctx)}%)`, filter: 'brightness(0.6)' }], { duration: 500, easing: EMPHASIZED }),
  },

  // The pages are two faces of a turning cube
  cube: {
    perspective: 1800,
    enter: (el, ctx) => {
      const s = (back(ctx) ? -1 : 1) * side(ctx)
      el.style.transformOrigin = s > 0 ? '0% 50%' : '100% 50%'
      return play(el, [
        { transform: `translateX(${100 * s}%) rotateY(${90 * s}deg)`, filter: 'brightness(0.5)' },
        { transform: 'none', filter: 'brightness(1)' },
      ], { duration: 750, easing: EMPHASIZED })
    },
    leave: (el, ctx) => {
      const s = (back(ctx) ? -1 : 1) * side(ctx)
      el.style.transformOrigin = s > 0 ? '100% 50%' : '0% 50%'
      return play(el, [
        { transform: 'none', filter: 'brightness(1)' },
        { transform: `translateX(${-100 * s}%) rotateY(${-90 * s}deg)`, filter: 'brightness(0.5)' },
      ], { duration: 750, easing: EMPHASIZED })
    },
  },

  // The old page opens down the middle like a pair of doors (back: the doors close on the new one)
  doors: {
    perspective: 2000,
    top: (ctx) => (back(ctx) ? 'enter' : 'leave'),
    enter: (el, ctx) => {
      if (!back(ctx)) return play(el, [{ transform: 'scale(0.92)', filter: 'brightness(0.5)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: 800, easing: EMPHASIZED })
      const [l, r] = halves(el, ctx)
      el.style.visibility = 'hidden'
      const a = play(l, [{ transform: 'rotateY(105deg)' }, { transform: 'none' }], { duration: 750, easing: EMPHASIZED })
      const b = play(r, [{ transform: 'rotateY(-105deg)' }, { transform: 'none' }], { duration: 750, easing: EMPHASIZED })
      together([a, b], [l, r], el)
      return [a, b]
    },
    leave: (el, ctx) => {
      if (back(ctx)) return play(el, [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(0.92)', filter: 'brightness(0.5)' }], { duration: 750, easing: EMPHASIZED })
      const [l, r] = halves(el, ctx)
      el.style.visibility = 'hidden'
      const a = play(l, [{ transform: 'none' }, { transform: 'rotateY(105deg)' }], { duration: 800, easing: EMPHASIZED })
      const b = play(r, [{ transform: 'none' }, { transform: 'rotateY(-105deg)' }], { duration: 800, easing: EMPHASIZED })
      together([a, b], [l, r], el)
      return [a, b]
    },
  },

  // The old page turns over like a book's (back: the page turns back onto the new one)
  'page-turn': {
    perspective: 2400,
    top: (ctx) => (back(ctx) ? 'enter' : 'leave'),
    enter: (el, ctx) => {
      if (!back(ctx)) return dim(el, 800, 0.6, true)
      el.style.transformOrigin = ctx.rtl ? '100% 50%' : '0% 50%'
      return play(el, [
        { transform: `rotateY(${-110 * side(ctx)}deg)`, filter: 'brightness(0.6)', boxShadow: '0 0 0 rgb(0 0 0 / 0)' },
        { transform: `rotateY(${-40 * side(ctx)}deg)`, filter: 'brightness(0.85)', boxShadow: '24px 0 48px rgb(0 0 0 / 0.3)', offset: 0.5 },
        { transform: 'none', filter: 'brightness(1)', boxShadow: '0 0 0 rgb(0 0 0 / 0)' },
      ], { duration: 800, easing: EMPHASIZED })
    },
    leave: (el, ctx) => {
      if (back(ctx)) return dim(el, 800, 0.6)
      el.style.transformOrigin = ctx.rtl ? '100% 50%' : '0% 50%'
      return play(el, [
        { transform: 'none', filter: 'brightness(1)', boxShadow: '0 0 0 rgb(0 0 0 / 0)' },
        { transform: `rotateY(${-40 * side(ctx)}deg)`, filter: 'brightness(0.85)', boxShadow: '24px 0 48px rgb(0 0 0 / 0.3)', offset: 0.5 },
        { transform: `rotateY(${-110 * side(ctx)}deg)`, filter: 'brightness(0.6)', boxShadow: '0 0 0 rgb(0 0 0 / 0)' },
      ], { duration: 800, easing: EMPHASIZED })
    },
  },

  // The old page rushes past while the new one opens through a portal in the middle
  portal: {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => {
      if (back(ctx)) {
        return play(el, [{ transform: 'scale(1.4)', filter: 'blur(8px)', opacity: 0 }, { transform: 'none', filter: 'blur(0px)', opacity: 1 }], { duration: 650, easing: EMPHASIZED })
      }
      const p = { x: ctx.width / 2, y: ctx.height / 2 }
      return play(el, [
        { clipPath: `circle(0px at ${p.x}px ${p.y}px)`, transform: 'scale(0.6)' },
        { clipPath: `circle(${reach(ctx, p)}px at ${p.x}px ${p.y}px)`, transform: 'none' },
      ], { duration: 750, easing: EMPHASIZED })
    },
    leave: (el, ctx) => {
      if (!back(ctx)) {
        return play(el, [{ transform: 'none', filter: 'blur(0px)', opacity: 1 }, { transform: 'scale(1.4)', filter: 'blur(8px)', opacity: 0 }], { duration: 650, easing: ACCELERATE })
      }
      const p = { x: ctx.width / 2, y: ctx.height / 2 }
      return play(el, [
        { clipPath: `circle(${reach(ctx, p)}px at ${p.x}px ${p.y}px)`, transform: 'none' },
        { clipPath: `circle(0px at ${p.x}px ${p.y}px)`, transform: 'scale(0.6)' },
      ], { duration: 650, easing: EMPHASIZED })
    },
  },

  // Blinds open one after another across the page
  blinds: {
    top: 'enter',
    enter: (el, ctx) => {
      const count = 10
      const fromEnd = back(ctx) !== ctx.rtl
      const order = (i: number) => (fromEnd ? count - 1 - i : i)
      const stagger = 0.5 / count
      return play(el, Array.from({ length: 31 }, (_, k) => {
        const t = k / 30
        return { clipPath: strips(ctx, (i) => decelerate(Math.min(1, Math.max(0, (t - order(i) * stagger) / (1 - 0.5)))), count, fromEnd) }
      }), { duration: 800, easing: 'linear' })
    },
    leave: (el) => dim(el, 800, 0.5),
  },

  // An expressive spring: the new page slides in, overshoots a little and settles
  spring: {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => back(ctx)
      ? playSamples(el, sampleSpring(-30 * side(ctx), 0, 0, BOUNCY, 0.05), (v) => ({ transform: `translateX(${v}%)`, filter: `brightness(${1 - Math.abs(v) / 75})` }))
      : playSamples(el, sampleSpring(100 * side(ctx), 0, 0, BOUNCY, 0.05), (v) => ({ transform: `translateX(${v}%)` })),
    leave: (el, ctx) => back(ctx)
      ? play(el, [{ transform: 'none' }, { transform: `translateX(${100 * side(ctx)}%)` }], { duration: 400, easing: ACCELERATE })
      : playSamples(el, sampleSpring(0, -30 * side(ctx), 0, { dampingRatio: 1, stiffness: 320 }, 0.05), (v) => ({ transform: `translateX(${v}%)`, filter: `brightness(${1 - Math.abs(v) / 75})` })),
  },

  // The page is a card that flips over to show the new one on its back
  flip: {
    perspective: 2200,
    enter: (el, ctx) => {
      el.style.backfaceVisibility = 'hidden'
      const s = back(ctx) ? -1 : 1
      return play(el, [
        { transform: `rotateY(${-180 * s}deg) scale(1)` },
        { transform: `rotateY(${-90 * s}deg) scale(0.8)` },
        { transform: 'rotateY(0deg) scale(1)' },
      ], { duration: 800, easing: EMPHASIZED })
    },
    leave: (el, ctx) => {
      el.style.backfaceVisibility = 'hidden'
      const s = back(ctx) ? -1 : 1
      return play(el, [
        { transform: 'rotateY(0deg) scale(1)' },
        { transform: `rotateY(${90 * s}deg) scale(0.8)` },
        { transform: `rotateY(${180 * s}deg) scale(1)` },
      ], { duration: 800, easing: EMPHASIZED })
    },
  },

  // The new page swings down from a hinge at the top, like a sign, and bounces to rest
  swing: {
    perspective: 1600,
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => {
      if (back(ctx)) return play(el, [{ transform: 'scale(0.94)', filter: 'brightness(0.55)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: 600, easing: EMPHASIZED })
      el.style.transformOrigin = '50% 0%'
      return playSamples(el, sampleSpring(-100, 0, 0, SWINGY, 0.2), (v) => ({ transform: `rotateX(${v}deg)` }))
    },
    leave: (el, ctx) => {
      if (!back(ctx)) return play(el, [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(0.94)', filter: 'brightness(0.55)' }], { duration: 900, easing: EMPHASIZED })
      el.style.transformOrigin = '50% 0%'
      return play(el, [{ transform: 'rotateX(0deg)', opacity: 1 }, { transform: 'rotateX(-95deg)', opacity: 0.4 }], { duration: 450, easing: ACCELERATE })
    },
  },

  // The old page breaks into tiles that fly out from where you pressed (back: they fly in and assemble)
  shatter: {
    perspective: 1400,
    top: (ctx) => (back(ctx) ? 'enter' : 'leave'),
    enter: (el, ctx) => back(ctx) ? burst(el, ctx, true) : play(el, [{ transform: 'scale(0.94)', filter: 'brightness(0.6)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: 750, easing: EMPHASIZED }),
    leave: (el, ctx) => back(ctx) ? play(el, [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(0.94)', filter: 'brightness(0.6)' }], { duration: 750, easing: EMPHASIZED }) : burst(el, ctx, false),
  },

  // The old page folds away in horizontal slats that turn over one after another
  fold: {
    top: (ctx) => (back(ctx) ? 'enter' : 'leave'),
    enter: (el, ctx) => back(ctx) ? slats(el, ctx, true) : dim(el, 700, 0.5, true),
    leave: (el, ctx) => back(ctx) ? dim(el, 700, 0.5) : slats(el, ctx, false),
  },

  // Two color layers sweep across (tertiary, then primary) and lift off the new page
  curtain: {
    top: 'enter',
    enter: (el, ctx) => {
      const down = !back(ctx)
      const hidden = down ? 'inset(0% 0% 100% 0%)' : 'inset(100% 0% 0% 0%)'
      const gone = down ? 'inset(100% 0% 0% 0%)' : 'inset(0% 0% 100% 0%)'
      const sweep = (z: number, color: string, delay: number) => {
        const l = layer(ctx, color, z)
        const a = play(l, [
          { clipPath: hidden, easing: EMPHASIZED },
          { clipPath: 'inset(0% 0% 0% 0%)', offset: 0.45, easing: 'linear' },
          { clipPath: 'inset(0% 0% 0% 0%)', offset: 0.55, easing: EMPHASIZED },
          { clipPath: gone },
        ], { duration: 1000, delay })
        removeWhenDone(a, l)
        return a
      }
      return [
        sweep(3, 'var(--color-tertiary-container, #ffd8e4)', 0),
        sweep(4, 'var(--color-primary, #6750a4)', 90),
        play(el, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], { duration: 1090, easing: 'linear' }),
      ]
    },
    leave: (el) => play(el, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], { duration: 1090, easing: 'linear' }),
  },

  // A diagonal cut sweeps across with a band of the primary color on its edge
  slash: {
    top: 'enter',
    enter: (el, ctx) => {
      const fromEnd = back(ctx) === ctx.rtl
      const d = ctx.height * 0.35
      const band = 28
      // x of the cut's top edge as it travels; the bottom edge sits `d` further out
      const edge = (t: number) => fromEnd ? ctx.width + band - t * (ctx.width + d + band * 2) : -d - band + t * (ctx.width + d + band * 2)
      const cut = (x: number, extra = 0) => fromEnd
        ? `polygon(${x - extra}px 0px, ${ctx.width + 2}px 0px, ${ctx.width + 2}px ${ctx.height}px, ${x + d - extra}px ${ctx.height}px)`
        : `polygon(-2px 0px, ${x + d + extra}px 0px, ${x + extra}px ${ctx.height}px, -2px ${ctx.height}px)`
      const accent = layer(ctx, 'var(--color-primary, #6750a4)', 3)
      const a = play(accent, sampled(30, (t) => ({ clipPath: cut(edge(t), band) })), { duration: 700, easing: 'linear' })
      removeWhenDone(a, accent)
      el.style.zIndex = '4'
      return [a, play(el, sampled(30, (t) => ({ clipPath: cut(edge(t) + (fromEnd ? band : -band)) })), { duration: 700, easing: 'linear' })]
    },
    leave: (el) => dim(el, 700, 0.6),
  },

  // A wobbling blob of liquid spreads from where you pressed and settles into the page
  liquid: {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => {
      if (back(ctx)) return dim(el, 700, 0.55, true)
      const p = center(ctx)
      const size = reach(ctx, p) * 1.25
      return play(el, sampled(30, (t) => ({ clipPath: blob(p, size * t, t) }), emphasized), { duration: 950, easing: 'linear' })
    },
    leave: (el, ctx) => {
      if (!back(ctx)) return dim(el, 900, 0.55)
      const p = center(ctx)
      const size = reach(ctx, p) * 1.25
      return play(el, sampled(30, (t) => ({ clipPath: blob(p, size * (1 - t), 1 - t) })), { duration: 700, easing: 'linear' })
    },
  },

  // M3 expressive shapes morph into each other as they grow: a cookie, a flower, then the whole page
  morph: {
    top: (ctx) => (back(ctx) ? 'leave' : 'enter'),
    enter: (el, ctx) => {
      if (back(ctx)) return dim(el, 800, 0.55, true)
      return play(el, sampled(32, (t) => ({ clipPath: morphAt(ctx, t) }), emphasized), { duration: 1050, easing: 'linear' })
    },
    leave: (el, ctx) => {
      if (!back(ctx)) return dim(el, 1000, 0.55)
      return play(el, sampled(32, (t) => ({ clipPath: morphAt(ctx, 1 - t) })), { duration: 750, easing: 'linear' })
    },
  },
}

const registry = shallowReactive<Record<string, PageTransitionPreset>>({ ...builtIn })

/** The built-in presets' names */
export const builtInTransitionPresets = Object.keys(builtIn)

/** Adds a preset (or replaces one) under `name`, for MRouteTransition's `preset` and a route's `meta.transition` */
export function defineTransitionPreset(name: string, preset: PageTransitionPreset): void {
  registry[name] = preset
}

/** Internal: the preset to play (reduced motion: a short fade) */
export function resolveTransitionPreset(name: string): PageTransitionPreset {
  if (shouldReduceMotion()) return name === 'none' ? builtIn.none! : builtIn.fade!
  return registry[name] ?? builtIn.fade!
}

const preset = ref('shared-axis-x')
const direction = ref<PageTransitionDirection>('forward')
/** A route's `meta.transition`, for the next transition only */
let routeOverride: string | null = null

/** Internal: the preset for the transition starting now, consuming a route's override */
export function takeTransitionPreset(fallback?: string): string {
  const name = routeOverride ?? fallback ?? preset.value
  routeOverride = null
  return name
}

/** Internal: where and what was last pressed, to grow a transition out of it */
export const lastPress: { x: number; y: number; rect: DOMRect | null; at: number; keyboard: boolean } = { x: 0, y: 0, rect: null, at: 0, keyboard: false }
let pressListening = false
export function listenForPresses() {
  if (pressListening || typeof document === 'undefined') return
  pressListening = true
  const target = (el: EventTarget | null) =>
    (el as Element | null)?.closest?.('[data-m3-transition-origin], a, button, [role="button"], [role="link"], [role="tab"]') ?? null
  document.addEventListener('pointerdown', (e) => {
    const t = target(e.target)
    Object.assign(lastPress, { x: e.clientX, y: e.clientY, rect: t?.getBoundingClientRect() ?? null, at: Date.now(), keyboard: false })
  }, true)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const t = target(e.target)
    if (!t) return
    const rect = t.getBoundingClientRect()
    Object.assign(lastPress, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, rect, at: Date.now(), keyboard: true })
  }, true)
}

interface RouterLike {
  beforeEach(guard: (to: { meta: Record<string | number | symbol, unknown> }, from: { meta: Record<string | number | symbol, unknown> }) => unknown): unknown
  afterEach(guard: () => unknown): unknown
}
const tracked = new WeakSet<object>()
const historyPosition = () => {
  const p = (typeof window !== 'undefined' ? window.history.state : null)?.position
  return typeof p === 'number' ? p : null
}

/**
 * The page transition shared by every `MRouteTransition`: `preset` (switch it at runtime, e.g. from a settings
 * screen), the last navigation's `direction`, and the names of the registered `presets`. Pass the app's vue-router
 * once and it tells forward from back by the history position, and honors a route's `meta.transition` (entering
 * that route; going back from it plays the same preset in reverse).
 *
 * ```ts
 * const { preset } = useRouteTransition(router)
 * preset.value = 'cube'
 * ```
 */
export function useRouteTransition(router?: RouterLike): {
  preset: Ref<string>
  direction: Ref<PageTransitionDirection>
  presets: ComputedRef<string[]>
} {
  if (router && !tracked.has(router)) {
    tracked.add(router)
    let last = historyPosition()
    router.beforeEach((to, from) => {
      const now = historyPosition()
      direction.value = now !== null && last !== null && now < last ? 'back' : 'forward'
      const meta = direction.value === 'back' ? from.meta : to.meta
      routeOverride = typeof meta.transition === 'string' ? meta.transition : null
    })
    router.afterEach(() => { last = historyPosition() })
  }
  return { preset, direction, presets: computed(() => Object.keys(registry)) }
}

/** Internal: back to the defaults (tests) */
export function __resetRouteTransition() {
  preset.value = 'shared-axis-x'
  direction.value = 'forward'
  routeOverride = null
  for (const k of Object.keys(registry)) if (!(k in builtIn)) delete registry[k]
}

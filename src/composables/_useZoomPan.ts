/**
 * Internal (not exported from index.ts): zoom and pan of a view onto some content, the primitive under `MZoomable`.
 * MFlow, MFloorPlan, MDrawCanvas and MLightbox use its pure helpers (zoomAround, clampViewport, fitViewport) inside
 * their own gesture machines. MPdfViewer (a native scroll container with unscaled gaps between pages) and
 * MFunctionPlot (x / y ranges in math units, each axis on its own) don't fit the model and keep their own math.
 *
 * The model is the one MFlow and MDrawCanvas already use: a viewport `{ x, y, zoom }`, where a content point `p`
 * shows at `p * zoom + (x, y)` px from the view's top-left corner (CSS: `translate(x, y) scale(zoom)` with
 * `transform-origin: 0 0`). Everything in "view px" below is relative to that corner.
 *
 * Input:
 * - Ctrl/⌘ + wheel zooms at the cursor (a trackpad pinch arrives as one in Chrome, Edge and Firefox; Safari's
 *   `gesture*` events are handled too). A plain wheel pans, zooms, or is left to the page (`wheel`); when panning
 *   can't move any further (bounds), the wheel goes to the page.
 * - A drag pans: mouse and pen with a configurable button and modifier (4px slop, so a click stays a click, and the
 *   click that ends a drag is swallowed), one finger on touch (8px slop). Two fingers pinch around their midpoint
 *   and pan with it; lifting one of them goes on panning with the other.
 * - Optional fling after a pan, on Android's fling spline (`splineFling`, ported in `_useAppBarDrag.ts`).
 * - Keyboard on the view: + / = and - / _ zoom at the center, 0 goes home, arrows pan (Shift: further).
 * - Double click / double tap zooms in at the point (×2), and at the maximum goes home.
 *
 * Programmatic changes (`zoomTo`, `fit`, `panTo`, keys, buttons, double tap) animate on the app's DefaultSpatial
 * spring, sampled up front with `sampleSpring` and read back per frame. The spring drives a progress 0 → 1 along the
 * similarity between the two viewports (zoom interpolated in log space around the transform's fixed point), so a
 * zoom at an anchor keeps that anchor still the whole way, not only at the ends. Retargeting mid-flight carries
 * the speed over when the new target goes the same way.
 *
 * State lives in plain numbers; the DOM write (`content.style.transform`) and `onChange` happen once per frame in
 * one rAF flush, never through a reactive `:style` binding. Touch: the view needs `touch-action: none` (MZoomable's
 * class has it), and a non-passive `touchmove` cancels the page's pan while any finger is down, since Chrome ignores
 * `touch-action` on SVG shapes inside the content.
 */
import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { sampleAt, sampleSpring, SAMPLE_MS } from './_springAnimation'
import { DEFAULT_SPATIAL } from './_useSpring'
import { splineDistance, splineFling } from './_useAppBarDrag'
import { shouldReduceMotion, type SpringSpec } from './motion'

export interface ZoomPanViewport {
  /** Where content x = 0 shows, in px from the view's left edge */
  x: number
  /** Where content y = 0 shows, in px from the view's top edge */
  y: number
  /** Scale: 1 shows the content at its own size */
  zoom: number
}
export interface ZoomPanRect { x: number; y: number; width: number; height: number }
export interface ZoomPanSize { width: number; height: number }
export interface ZoomPanPoint { x: number; y: number }
/** `none`: pan anywhere. `contain`: no empty space while the content is bigger than the view, centered while it's smaller. `visible`: at least `boundsMargin` px of it stays on screen. */
export type ZoomPanBounds = 'none' | 'contain' | 'visible'
/** What a plain wheel (no Ctrl/⌘) does: pan the view, zoom it, or scroll the page */
export type ZoomPanWheel = 'pan' | 'zoom' | 'page'
/** The mouse button that pans (pen counts as `left`; touch always pans with one finger) */
export type ZoomPanButton = 'left' | 'middle' | 'right' | 'none'
/** A key that must be held for that button to pan */
export type ZoomPanModifier = 'none' | 'space' | 'shift' | 'alt' | 'ctrl'
/** What changed the viewport last */
export type ZoomPanSource = 'init' | 'wheel' | 'pointer' | 'pinch' | 'keyboard' | 'program' | 'fling' | 'resize'

export interface ZoomPanAnimateOptions {
  /** Spring to the new viewport (default true; always false under reduced motion) */
  animate?: boolean
  /** What to report the change as (default 'program') */
  source?: ZoomPanSource
}
export interface ZoomPanFitOptions extends ZoomPanAnimateOptions {
  /** The content area to fit, in content units (default: the whole content) */
  rect?: ZoomPanRect
  /** Space kept around it, in view px */
  padding?: number
  /** Cap on the fitted zoom (default `maxZoom`), e.g. 1 so small content isn't blown up */
  maxZoom?: number
}

// ── Math (pure) ─────────────────────────────────────────────────────────────────────────────────────────────

export const clampZoom = (z: number, min: number, max: number) => Math.min(max, Math.max(min, z))

/** `vp` zoomed to `zoom`, keeping the content point under view point (`px`, `py`) where it is */
export function zoomAround(vp: ZoomPanViewport, zoom: number, px: number, py: number): ZoomPanViewport {
  const k = zoom / vp.zoom
  return { x: px - (px - vp.x) * k, y: py - (py - vp.y) * k, zoom }
}

function clampAxis(t: number, z: number, start: number, size: number, view: number, bounds: ZoomPanBounds, margin: number) {
  const s = size * z
  if (bounds === 'contain') {
    if (s <= view) return (view - s) / 2 - start * z
    // + 0: no -0 when the content starts at 0
    return Math.min(-start * z, Math.max(view - (start + size) * z, t)) + 0
  }
  const m = Math.min(margin, s, view)
  return Math.min(view - m - start * z, Math.max(m - (start + size) * z, t)) + 0
}

/** `vp` with its pan moved (zoom untouched) so the content honors `bounds` in a view of `view` size */
export function clampViewport(
  vp: ZoomPanViewport,
  view: ZoomPanSize,
  content: ZoomPanRect | null,
  bounds: ZoomPanBounds,
  margin = 48,
): ZoomPanViewport {
  if (bounds === 'none' || !content || !view.width || !view.height || !content.width || !content.height) return vp
  return {
    x: clampAxis(vp.x, vp.zoom, content.x, content.width, view.width, bounds, margin),
    y: clampAxis(vp.y, vp.zoom, content.y, content.height, view.height, bounds, margin),
    zoom: vp.zoom,
  }
}

/** The viewport showing `rect` (content units) whole and centered in `view`, `padding` px around it */
export function fitViewport(view: ZoomPanSize, rect: ZoomPanRect, padding: number, min: number, max: number): ZoomPanViewport {
  const w = Math.max(1, view.width - 2 * padding)
  const h = Math.max(1, view.height - 2 * padding)
  const zoom = clampZoom(Math.min(w / Math.max(1e-9, rect.width), h / Math.max(1e-9, rect.height)), min, max)
  return { x: view.width / 2 - (rect.x + rect.width / 2) * zoom, y: view.height / 2 - (rect.y + rect.height / 2) * zoom, zoom }
}

/**
 * The viewport `p` (0–1, may overshoot) of the way from `a` to `b`, as a similarity: zoom in log space around the
 * point both viewports agree on, so a zoom at an anchor keeps the anchor still throughout. Plain pans are linear.
 */
export function interpolateViewport(a: ZoomPanViewport, b: ZoomPanViewport, p: number): ZoomPanViewport {
  const k = b.zoom / a.zoom
  if (Math.abs(k - 1) < 1e-9) return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, zoom: a.zoom }
  const zoom = a.zoom * k ** p
  const fx = (b.x - k * a.x) / (1 - k)
  const fy = (b.y - k * a.y) / (1 - k)
  const r = zoom / a.zoom
  return { x: fx - (fx - a.x) * r, y: fy - (fy - a.y) * r, zoom }
}

// A zoom doubling weighs as much as this many px of pan when comparing viewports
const LOG_ZOOM_PX = 400
function delta(a: ZoomPanViewport, b: ZoomPanViewport) {
  return [b.x - a.x, b.y - a.y, Math.log(b.zoom / a.zoom) * LOG_ZOOM_PX] as const
}
const norm = (d: readonly number[]) => Math.hypot(d[0]!, d[1]!, d[2]!)

const same = (a: ZoomPanViewport, b: ZoomPanViewport) =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.zoom - b.zoom) < 1e-6

// ── The composable ──────────────────────────────────────────────────────────────────────────────────────────

export interface ZoomPanOptions {
  /** The view: listeners go on it, its client size is the view size */
  el: Ref<HTMLElement | null | undefined>
  /** The transformed element: gets `transform` once per frame (omit and draw it yourself in `apply`) */
  content?: Ref<HTMLElement | null | undefined>
  minZoom?: () => number
  maxZoom?: () => number
  wheel?: () => ZoomPanWheel
  panButton?: () => ZoomPanButton
  panModifier?: () => ZoomPanModifier
  bounds?: () => ZoomPanBounds
  boundsMargin?: () => number
  /** The content's extent in content units (default, or when it returns undefined: `content`'s layout size at 0, 0) */
  contentRect?: () => ZoomPanRect | null | undefined
  enabled?: () => boolean
  inertia?: () => boolean
  keyboard?: () => boolean
  doubleTap?: () => boolean
  /** Factor of zoomIn/zoomOut and the +/- keys */
  step?: () => number
  /** Where reset() goes: a viewport, or 'fit' (fit the content; refit when sizes change until the view is moved) */
  home?: () => ZoomPanViewport | 'fit'
  fitPadding?: () => number
  /** The starting viewport (default: home) */
  initial?: () => ZoomPanViewport | undefined
  spring?: () => SpringSpec
  /**
   * Whether a mouse / pen press pans, instead of `panButton` + `panModifier` (MInfiniteCanvas: the middle button, or
   * the left one with Space held). `spaceHeld`: Space is down. Setting it also keeps Space from scrolling the page.
   */
  panPointer?: (e: PointerEvent, spaceHeld: boolean) => boolean
  /** Space went down (true) or up (false) anywhere: a grab cursor while it's held */
  onSpaceHeld?: (held: boolean) => void
  /** Veto a pointer pan/pinch from starting (MFlow-like: only on empty canvas) */
  canStart?: (e: PointerEvent) => boolean
  /** Called with each frame's viewport, after the transform is written (redraw a canvas, emit) */
  onChange?: (vp: ZoomPanViewport, source: ZoomPanSource) => void
  /** A drag or pinch started (true) or ended (false): a grabbing cursor, pausing hover effects */
  onPanning?: (panning: boolean) => void
}

const IGNORE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-zoom-pan-ignore]'
const MOUSE_SLOP = 4
const TOUCH_SLOP = 8
const VELOCITY_WINDOW = 100
const STOPPED_MS = 40
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_PX = 24
const KEY_PAN = 48
const BUTTONS: Record<number, ZoomPanButton> = { 0: 'left', 1: 'middle', 2: 'right' }

export function useZoomPan(o: ZoomPanOptions) {
  const minZoom = () => o.minZoom?.() ?? 0.1
  const maxZoom = () => o.maxZoom?.() ?? 8
  const enabled = () => o.enabled?.() ?? true
  const bounds = () => o.bounds?.() ?? 'none'
  const step = () => o.step?.() ?? 1.5

  let vp: ZoomPanViewport = { x: 0, y: 0, zoom: 1 }
  /** True until anything but a home fit moves the view: a 'fit' home refits on resize meanwhile */
  let pristine = true
  let dirty = false
  let lastSource: ZoomPanSource = 'init'
  let raf = 0

  // ── Geometry ──
  function viewSize(): ZoomPanSize {
    const el = o.el.value
    return { width: el?.clientWidth ?? 0, height: el?.clientHeight ?? 0 }
  }
  function contentRect(): ZoomPanRect | null {
    const r = o.contentRect?.()
    if (r !== undefined) return r
    const c = o.content?.value
    return c ? { x: 0, y: 0, width: c.offsetWidth, height: c.offsetHeight } : null
  }
  const clamp = (v: ZoomPanViewport) => clampViewport(v, viewSize(), contentRect(), bounds(), o.boundsMargin?.() ?? 48)
  /** A client point in view px */
  function toView(clientX: number, clientY: number): ZoomPanPoint {
    const r = o.el.value?.getBoundingClientRect()
    return { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) }
  }
  /** A client point in content units */
  function toContent(clientX: number, clientY: number): ZoomPanPoint {
    const p = toView(clientX, clientY)
    return { x: (p.x - vp.x) / vp.zoom, y: (p.y - vp.y) / vp.zoom }
  }
  const center = (): ZoomPanPoint => { const s = viewSize(); return { x: s.width / 2, y: s.height / 2 } }

  // ── Writing: once per frame ──
  function write() {
    const c = o.content?.value
    if (c) c.style.transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`
    o.onChange?.({ ...vp }, lastSource)
  }
  function commit(next: ZoomPanViewport, source: ZoomPanSource) {
    lastSource = source
    if (next.x === vp.x && next.y === vp.y && next.zoom === vp.zoom) return
    vp = next
    dirty = true
    schedule()
  }
  function schedule() {
    if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(frame)
  }

  // ── Programmatic animation: one spring on the progress along the similarity ──
  let anim: { from: ZoomPanViewport; to: ZoomPanViewport; samples: number[]; t0: number; source: ZoomPanSource } | null = null
  const animTime = (now: number) => (anim ? now - anim.t0 : 0)
  /** Where the view is headed: the running animation's target, else where it is */
  const target = () => anim?.to ?? vp

  function setViewport(next: ZoomPanViewport, opts: ZoomPanAnimateOptions & { home?: boolean } = {}) {
    const source = opts.source ?? 'program'
    pristine = !!opts.home || (source === 'resize' && pristine)
    const to = clamp({ ...next, zoom: clampZoom(next.zoom, minZoom(), maxZoom()) })
    stopFling()
    if (opts.animate === false || shouldReduceMotion() || typeof requestAnimationFrame === 'undefined' || !o.el.value) {
      anim = null
      commit(to, source)
      return
    }
    const from = { ...vp }
    let v0 = 0
    if (anim) {
      // Carry the speed over when the new target lies the same way
      const t = animTime(performance.now())
      const pv = ((sampleAt(anim.samples, t + SAMPLE_MS) - sampleAt(anim.samples, t)) * 1000) / SAMPLE_MS
      const dOld = delta(anim.from, anim.to)
      const dNew = delta(from, to)
      const lenNew = norm(dNew)
      const dot = dOld[0] * dNew[0] + dOld[1] * dNew[1] + dOld[2] * dNew[2]
      if (lenNew > 1e-6 && dot > 0) v0 = Math.min(30, (pv * norm(dOld)) / lenNew)
    }
    if (norm(delta(from, to)) < 0.01) {
      anim = null
      commit(to, source)
      return
    }
    anim = { from, to, samples: sampleSpring(0, 1, v0, o.spring?.() ?? DEFAULT_SPATIAL, 0.0005), t0: performance.now(), source }
    lastSource = source
    schedule()
  }

  // ── Fling ──
  let fling: { t0: number; from: ZoomPanViewport; dx: number; dy: number; duration: number; stopX: boolean; stopY: boolean } | null = null
  function stopFling() { fling = null }
  function startFling(vx: number, vy: number) {
    const speed = Math.hypot(vx, vy)
    if (speed < 50 || shouldReduceMotion()) return
    const { distance, duration } = splineFling(speed)
    if (duration <= 0) return
    fling = { t0: performance.now(), from: { ...vp }, dx: (vx / speed) * distance, dy: (vy / speed) * distance, duration, stopX: false, stopY: false }
    schedule()
  }

  function frame(now: number) {
    raf = 0
    if (anim) {
      const t = animTime(now)
      const a = anim
      const done = t >= (a.samples.length - 1) * SAMPLE_MS
      const next = done ? a.to : interpolateViewport(a.from, a.to, sampleAt(a.samples, t))
      if (done) anim = null
      // The ends honor the bounds; between them, keep content from leaving a gap (contain) on the way
      commit(bounds() === 'contain' ? clamp(next) : next, a.source)
    } else if (fling) {
      const f = fling
      const t = (now - f.t0) / 1000 / f.duration
      const d = splineDistance(t)
      const want = { x: f.stopX ? vp.x : f.from.x + f.dx * d, y: f.stopY ? vp.y : f.from.y + f.dy * d, zoom: vp.zoom }
      const got = clamp(want)
      if (Math.abs(got.x - want.x) > 0.01) f.stopX = true
      if (Math.abs(got.y - want.y) > 0.01) f.stopY = true
      if (t >= 1 || (f.stopX && f.stopY)) fling = null
      commit(got, 'fling')
    }
    if (dirty) {
      dirty = false
      write()
    }
    if (anim || fling) schedule()
  }

  // ── Public moves ──
  function zoomTo(zoom: number, anchor?: ZoomPanPoint, opts: ZoomPanAnimateOptions = {}) {
    const a = anchor ?? center()
    const base = target()
    setViewport(zoomAround(base, clampZoom(zoom, minZoom(), maxZoom()), a.x, a.y), opts)
  }
  const zoomBy = (factor: number, anchor?: ZoomPanPoint, opts?: ZoomPanAnimateOptions) => zoomTo(target().zoom * factor, anchor, opts)
  const zoomIn = (opts?: ZoomPanAnimateOptions) => zoomBy(step(), undefined, opts)
  const zoomOut = (opts?: ZoomPanAnimateOptions) => zoomBy(1 / step(), undefined, opts)
  /** Centers the view on a content point, optionally at a zoom */
  function panTo(point: ZoomPanPoint, opts: ZoomPanAnimateOptions & { zoom?: number } = {}) {
    const z = clampZoom(opts.zoom ?? target().zoom, minZoom(), maxZoom())
    const c = center()
    setViewport({ x: c.x - point.x * z, y: c.y - point.y * z, zoom: z }, opts)
  }
  /** Moves the content by view px */
  function panBy(dx: number, dy: number, opts: ZoomPanAnimateOptions = {}) {
    const b = target()
    setViewport({ x: b.x + dx, y: b.y + dy, zoom: b.zoom }, opts)
  }
  function fitTarget(opts: ZoomPanFitOptions = {}): ZoomPanViewport | null {
    const rect = opts.rect ?? contentRect()
    const view = viewSize()
    if (!rect || !rect.width || !rect.height || !view.width || !view.height) return null
    return fitViewport(view, rect, opts.padding ?? o.fitPadding?.() ?? 0, minZoom(), Math.min(maxZoom(), opts.maxZoom ?? Infinity))
  }
  function fit(opts: ZoomPanFitOptions = {}) {
    const t = fitTarget(opts)
    if (t) setViewport(t, opts)
  }
  function homeViewport(): ZoomPanViewport | null {
    const h = o.home?.() ?? { x: 0, y: 0, zoom: 1 }
    return h === 'fit' ? fitTarget() : h
  }
  function reset(opts: ZoomPanAnimateOptions = {}) {
    const h = homeViewport()
    if (!h) return
    setViewport(h, { ...opts, home: true })
  }
  /**
   * Lets go of a press that hasn't started panning yet (another gesture claimed it, e.g. a long-press marquee).
   * A pan or pinch already under way is left alone.
   */
  function releasePointer() {
    if (mode !== 'pending') return
    pointers.clear()
    removeWindowListeners()
    mode = 'idle'
    lastTap = { t: 0, x: 0, y: 0 }
  }

  /**
   * Takes in a finger `canStart` had refused, so the next one makes a pinch with it: a drawing stroke, or a dragged
   * shape, that turns out to be the first finger of two
   */
  function adoptTouch(p: { pointerId: number; clientX: number; clientY: number }) {
    if (!enabled() || pointers.size) return
    stop()
    pointers.set(p.pointerId, { x: p.clientX, y: p.clientY, type: 'touch' })
    rebasePan(p.pointerId)
    mode = 'pending'
    addWindowListeners()
  }

  /** Stops any animation or fling where it is */
  function stop() {
    anim = null
    fling = null
  }

  // ── Pointers ──
  const pointers = new Map<number, { x: number; y: number; type: string }>()
  let mode: 'idle' | 'pending' | 'pan' | 'pinch' = 'idle'
  let down = { x: 0, y: 0, vx: 0, vy: 0, type: 'mouse', id: -1 }
  let pinch = { d0: 1, z0: 1, ax: 0, ay: 0 }
  let samples: { t: number; x: number; y: number }[] = []
  let spaceHeld = false
  let lastTap = { t: 0, x: 0, y: 0 }
  let savedUserSelect = ''
  let selectSaved = false
  let panning = false

  function setPanning(p: boolean) {
    if (panning === p) return
    panning = p
    if (p) {
      savedUserSelect = document.body.style.userSelect
      selectSaved = true
      document.body.style.userSelect = 'none'
    } else if (selectSaved) {
      document.body.style.userSelect = savedUserSelect
      selectSaved = false
    }
    o.onPanning?.(p)
  }

  function modifierHeld(e: PointerEvent) {
    switch (o.panModifier?.() ?? 'none') {
      case 'space': return spaceHeld
      case 'shift': return e.shiftKey
      case 'alt': return e.altKey
      case 'ctrl': return e.ctrlKey || e.metaKey
      default: return true
    }
  }

  function addWindowListeners() {
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }
  function removeWindowListeners() {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
  }

  function startPinch() {
    const [a, b] = [...pointers.values()]
    const mid = toView((a!.x + b!.x) / 2, (a!.y + b!.y) / 2)
    pinch = { d0: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, z0: vp.zoom, ax: (mid.x - vp.x) / vp.zoom, ay: (mid.y - vp.y) / vp.zoom }
    mode = 'pinch'
    pristine = false
    setPanning(true)
  }
  function rebasePan(id: number) {
    const p = pointers.get(id)!
    down = { x: p.x, y: p.y, vx: vp.x, vy: vp.y, type: p.type, id }
    samples = [{ t: performance.now(), x: p.x, y: p.y }]
  }

  function onPointerDown(e: PointerEvent) {
    if (!enabled()) return
    const t = e.target as Element | null
    if (t?.closest?.(IGNORE)) return
    if (o.canStart && !o.canStart(e)) return
    if (e.pointerType === 'touch') {
      if (pointers.size >= 2 || [...pointers.values()].some((p) => p.type !== 'touch')) return
      stop()
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: 'touch' })
      if (pointers.size === 1) {
        down = { x: e.clientX, y: e.clientY, vx: vp.x, vy: vp.y, type: 'touch', id: e.pointerId }
        samples = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }]
        mode = 'pending'
        addWindowListeners()
      } else startPinch()
      return
    }
    if (pointers.size) return
    const button = e.pointerType === 'pen' ? 'left' : BUTTONS[e.button]
    if (o.panPointer ? !o.panPointer(e, spaceHeld) : !button || button !== (o.panButton?.() ?? 'left') || !modifierHeld(e)) return
    // The middle button would start the browser's autoscroll
    if (button === 'middle') e.preventDefault()
    stop()
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType })
    down = { x: e.clientX, y: e.clientY, vx: vp.x, vy: vp.y, type: e.pointerType, id: e.pointerId }
    samples = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }]
    mode = 'pending'
    addWindowListeners()
  }

  function onPointerMove(e: PointerEvent) {
    const p = pointers.get(e.pointerId)
    if (!p) return
    p.x = e.clientX
    p.y = e.clientY
    if (mode === 'pinch') {
      if (pointers.size < 2) return
      const [a, b] = [...pointers.values()]
      const mid = toView((a!.x + b!.x) / 2, (a!.y + b!.y) / 2)
      const z = clampZoom(pinch.z0 * (Math.hypot(a!.x - b!.x, a!.y - b!.y) / pinch.d0), minZoom(), maxZoom())
      // The content point first under the fingers' midpoint stays under it
      commit(clamp({ x: mid.x - pinch.ax * z, y: mid.y - pinch.ay * z, zoom: z }), 'pinch')
      return
    }
    if (e.pointerId !== down.id) return
    if (mode === 'pending') {
      const slop = down.type === 'touch' ? TOUCH_SLOP : MOUSE_SLOP
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < slop) return
      mode = 'pan'
      pristine = false
      setPanning(true)
    }
    if (mode !== 'pan') return
    samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY })
    if (samples.length > 20) samples.shift()
    commit(clamp({ x: down.vx + e.clientX - down.x, y: down.vy + e.clientY - down.y, zoom: vp.zoom }), 'pointer')
  }

  function velocity(now: number) {
    const recent = samples.filter((s) => now - s.t <= VELOCITY_WINDOW)
    if (recent.length < 2) return { x: 0, y: 0 }
    const last = recent[recent.length - 1]!
    if (now - last.t > STOPPED_MS) return { x: 0, y: 0 }
    const first = recent[0]!
    const dt = last.t - first.t
    return dt > 0 ? { x: ((last.x - first.x) / dt) * 1000, y: ((last.y - first.y) / dt) * 1000 } : { x: 0, y: 0 }
  }

  function onPointerUp(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    if (mode === 'pinch') {
      if (pointers.size === 1) {
        // The finger left keeps panning from where it is
        const [id] = [...pointers.keys()]
        rebasePan(id!)
        mode = 'pan'
      }
      if (pointers.size) return
    }
    if (pointers.size) return
    removeWindowListeners()
    const was = mode
    mode = 'idle'
    setPanning(false)
    if (was === 'pan') {
      if (down.type !== 'touch') swallowClick()
      if ((o.inertia?.() ?? true) && e.type === 'pointerup') {
        const v = velocity(e.timeStamp)
        startFling(v.x, v.y)
      }
    } else if (was === 'pending' && down.type === 'touch' && e.type === 'pointerup') {
      // A tap: two in a row zoom in
      const now = e.timeStamp
      if (now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < DOUBLE_TAP_PX) {
        lastTap = { t: 0, x: 0, y: 0 }
        doubleTapAt(e.clientX, e.clientY)
      } else lastTap = { t: now, x: e.clientX, y: e.clientY }
    }
  }

  // A mouse drag that ends over something clickable mustn't click it (or open the context menu, for right-button pans)
  function swallowClick() {
    const swallow = (ev: Event) => { ev.stopPropagation(); ev.preventDefault() }
    window.addEventListener('click', swallow, { capture: true, once: true })
    window.addEventListener('contextmenu', swallow, { capture: true, once: true })
    setTimeout(() => {
      window.removeEventListener('click', swallow, { capture: true })
      window.removeEventListener('contextmenu', swallow, { capture: true })
    }, 0)
  }

  function doubleTapAt(clientX: number, clientY: number) {
    if (!enabled() || !(o.doubleTap?.() ?? true)) return
    const z = target().zoom
    if (z >= maxZoom() - 1e-6) return reset({ source: 'pointer' })
    zoomTo(z * 2, toView(clientX, clientY), { source: 'pointer' })
  }
  function onDblClick(e: MouseEvent) {
    if ((e.target as Element | null)?.closest?.(IGNORE)) return
    doubleTapAt(e.clientX, e.clientY)
  }

  // ── Wheel ──
  function onWheel(e: WheelEvent) {
    if (!enabled()) return
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewSize().height || 800 : 1
    const wheel = o.wheel?.() ?? 'pan'
    if (e.ctrlKey || e.metaKey || wheel === 'zoom') {
      e.preventDefault()
      stop()
      pristine = false
      // A trackpad pinch sends many small deltas; a mouse notch one big one, capped so it's a ~1.35× step
      const d = Math.max(-30, Math.min(30, e.deltaY * unit))
      const p = toView(e.clientX, e.clientY)
      commit(clamp(zoomAround(vp, clampZoom(vp.zoom * Math.exp(-d * 0.01), minZoom(), maxZoom()), p.x, p.y)), 'wheel')
      return
    }
    if (wheel !== 'pan') return
    const horizontal = e.shiftKey && !e.deltaX
    const dx = (horizontal ? e.deltaY : e.deltaX) * unit
    const dy = (horizontal ? 0 : e.deltaY) * unit
    const next = clamp({ x: vp.x - dx, y: vp.y - dy, zoom: vp.zoom })
    // Nothing left to pan that way (bounds): the page scrolls instead
    if (same(next, vp)) return
    e.preventDefault()
    stop()
    pristine = false
    commit(next, 'wheel')
  }

  // Safari sends a trackpad pinch as gesture events, not ctrl+wheel (and a touch pinch too, which pointers handle)
  let gesture: { z0: number; p: ZoomPanPoint } | null = null
  type GestureEvt = Event & { scale: number; clientX: number; clientY: number }
  function onGestureStart(e: Event) {
    if (!enabled() || pointers.size) return
    e.preventDefault()
    const g = e as GestureEvt
    stop()
    pristine = false
    gesture = { z0: vp.zoom, p: toView(g.clientX, g.clientY) }
  }
  function onGestureChange(e: Event) {
    if (!gesture) return
    e.preventDefault()
    const z = clampZoom(gesture.z0 * (e as GestureEvt).scale, minZoom(), maxZoom())
    commit(clamp(zoomAround(vp, z, gesture.p.x, gesture.p.y)), 'pinch')
  }
  function onGestureEnd(e: Event) {
    if (!gesture) return
    e.preventDefault()
    gesture = null
  }

  // ── Keyboard ──
  function onKeyDown(e: KeyboardEvent) {
    if (!enabled() || !(o.keyboard?.() ?? true) || e.ctrlKey || e.metaKey || e.altKey) return
    if ((e.target as Element | null)?.closest?.(IGNORE)) return
    // Space held to pan (panModifier 'space') mustn't scroll the page or press a focused button
    if (e.key === ' ' && (o.panModifier?.() === 'space' || o.panPointer) && e.target === o.el.value) {
      e.preventDefault()
      return
    }
    const k = KEY_PAN * (e.shiftKey ? 4 : 1)
    const opts = { source: 'keyboard' as const }
    const actions: Record<string, () => void> = {
      '+': () => zoomIn(opts), '=': () => zoomIn(opts),
      '-': () => zoomOut(opts), _: () => zoomOut(opts),
      '0': () => reset(opts),
      // Physical directions, as maps: the view moves that way
      ArrowLeft: () => panBy(k, 0, opts), ArrowRight: () => panBy(-k, 0, opts),
      ArrowUp: () => panBy(0, k, opts), ArrowDown: () => panBy(0, -k, opts),
    }
    const fn = actions[e.key]
    if (!fn) return
    e.preventDefault()
    fn()
  }
  function setSpace(held: boolean) {
    if (held === spaceHeld) return
    spaceHeld = held
    o.onSpaceHeld?.(held)
  }
  function onWindowKey(e: KeyboardEvent) {
    // Not while typing: a space in a text field isn't a pan
    if ((e.key === ' ' || e.code === 'Space') && !(e.type === 'keydown' && (e.target as Element | null)?.closest?.(IGNORE))) setSpace(e.type === 'keydown')
  }
  const onBlur = () => setSpace(false)

  // Fingers down: the page doesn't pan (touch-action doesn't reach SVG shapes in Chrome)
  function onTouchMove(e: TouchEvent) {
    if (pointers.size && e.cancelable) e.preventDefault()
  }
  // Images and links in the content would start the browser's own drag
  const onDragStart = (e: DragEvent) => { if (enabled()) e.preventDefault() }

  // ── Sizes ──
  let ro: ResizeObserver | null = null
  function onResize() {
    const home = o.home?.()
    if (pristine && home === 'fit') {
      const t = fitTarget()
      if (t) {
        anim = null
        commit(t, 'resize')
        return
      }
    }
    if (!pointers.size) commit(clamp(vp), 'resize')
  }

  let bound: HTMLElement | null = null
  onMounted(() => {
    const el = o.el.value
    if (!el) return
    bound = el
    const init = o.initial?.() ?? homeViewport()
    vp = init ? clamp({ ...init, zoom: clampZoom(init.zoom, minZoom(), maxZoom()) }) : vp
    lastSource = 'init'
    write()
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('keydown', onKeyDown)
    el.addEventListener('dblclick', onDblClick)
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('dragstart', onDragStart)
    el.addEventListener('gesturestart', onGestureStart)
    el.addEventListener('gesturechange', onGestureChange)
    el.addEventListener('gestureend', onGestureEnd)
    window.addEventListener('keydown', onWindowKey)
    window.addEventListener('keyup', onWindowKey)
    window.addEventListener('blur', onBlur)
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize)
      ro.observe(el)
      if (o.content?.value) ro.observe(o.content.value)
    }
  })
  onBeforeUnmount(() => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    stop()
    removeWindowListeners()
    setPanning(false)
    ro?.disconnect()
    const el = bound
    if (el) {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('keydown', onKeyDown)
      el.removeEventListener('dblclick', onDblClick)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('dragstart', onDragStart)
      el.removeEventListener('gesturestart', onGestureStart)
      el.removeEventListener('gesturechange', onGestureChange)
      el.removeEventListener('gestureend', onGestureEnd)
    }
    window.removeEventListener('keydown', onWindowKey)
    window.removeEventListener('keyup', onWindowKey)
    window.removeEventListener('blur', onBlur)
  })

  return {
    /** The viewport now (mid-animation: where it is) */
    get viewport(): ZoomPanViewport { return { ...vp } },
    /** Where the view is headed (the running animation's target, else the viewport) */
    get target(): ZoomPanViewport { return { ...target() } },
    /** A drag or pinch is moving the view */
    get panning() { return panning },
    /** Space is held down (outside text fields) */
    get spaceHeld() { return spaceHeld },
    releasePointer,
    adoptTouch,
    setViewport,
    zoomTo,
    zoomBy,
    zoomIn,
    zoomOut,
    panTo,
    panBy,
    fit,
    reset,
    stop,
    toView,
    toContent,
    viewSize,
    /** Re-applies bounds and, while untouched with a 'fit' home, refits (after the content or limits change) */
    refresh: onResize,
  }
}

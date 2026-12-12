/**
 * Internal (not exported): the view of a math plane in plot units, shared by MFunctionPlot, MVectorField,
 * MComplexPlane and MGeometryBoard. Not `_useZoomPan` on purpose: x and y are ranges in math units (y up), each axis
 * can have its own scale (`equalAxes` off), and a window asked for is fitted to the box's shape.
 *
 * Gives the size (ResizeObserver), the view, its mapper, and the moves: pan, zoom at a point, animated zoom / reset
 * (fastOutSlowIn over 300ms, spans interpolated geometrically), Ctrl + wheel (or any wheel), the keys (arrows pan,
 * + / − zoom, 0 / Home reset) and a one-finger pan / two-finger pinch over a map of pointers the component keeps.
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Ref } from 'vue'
import { mapper, type PlotView } from './_plotSampling'
import { fastOutSlowIn } from './_useSpring'
import { shouldReduceMotion } from './motion'

export interface PlotViewOptions {
  root: Ref<HTMLElement | null>
  /** The bound window (v-model:viewport) */
  viewport: () => PlotView | undefined
  /** The start / reset window when `viewport` isn't bound */
  defaultViewport: () => PlotView | undefined
  equalAxes: () => boolean
  interactive: () => boolean
  wheel: () => 'zoom' | 'ctrl'
  /** Every change of the window (emit update:viewport) */
  onViewport: (v: PlotView) => void
  /** The window with no `defaultViewport` (default x −10..10) */
  fallback?: () => PlotView
}

export interface PlotPt { x: number; y: number }

export function usePlotView(o: PlotViewOptions) {
  const W = ref(0)
  const H = ref(0)

  // x −10..10; with equal axes y gets whatever height the box gives it (an empty range is never the short one)
  const defaultView = (): PlotView =>
    o.fallback?.() ?? (o.equalAxes() ? { xMin: -10, xMax: 10, yMin: 0, yMax: 0 } : { xMin: -10, xMax: 10, yMin: -10, yMax: 10 })
  const home = () => o.viewport() ?? o.defaultViewport() ?? defaultView()

  /**
   * With equal axes, one range grows to the plot's aspect around its center. `contain` (a window asked for: the
   * start, reset, v-model) keeps all of it in sight, growing whichever range is short; otherwise (a resize) x stays
   */
  function fit(v: PlotView, contain = true): PlotView {
    if (!o.equalAxes() || !W.value || !H.value) return { ...v }
    const xs = v.xMax - v.xMin, ys = v.yMax - v.yMin
    const aspect = H.value / W.value
    if (contain && ys > xs * aspect) {
      const xSpan = ys / aspect
      const xc = (v.xMin + v.xMax) / 2
      return { xMin: xc - xSpan / 2, xMax: xc + xSpan / 2, yMin: v.yMin, yMax: v.yMax }
    }
    const ySpan = xs * aspect
    const yc = (v.yMin + v.yMax) / 2
    return { xMin: v.xMin, xMax: v.xMax, yMin: yc - ySpan / 2, yMax: yc + ySpan / 2 }
  }

  const view = shallowRef<PlotView>({ ...home() })
  const same = (a: PlotView, b: PlotView) => {
    const tol = (a.xMax - a.xMin) * 1e-9
    return Math.abs(a.xMin - b.xMin) < tol && Math.abs(a.xMax - b.xMax) < tol && Math.abs(a.yMin - b.yMin) < tol && Math.abs(a.yMax - b.yMax) < tol
  }

  function setView(v: PlotView, notify = true) {
    if (!(v.xMax > v.xMin) || !(v.yMax > v.yMin)) return
    view.value = v
    if (notify) o.onViewport({ ...v })
  }

  watch(o.viewport, (v) => {
    if (!v || same(v, view.value)) return
    const next = fit(v)
    stopAnim()
    setView(next, !same(next, v))
  }, { deep: true })

  // ─── Size ───
  let ro: ResizeObserver | null = null
  onMounted(() => {
    const el = o.root.value!
    const measure = () => {
      const first = !W.value
      W.value = el.clientWidth
      H.value = el.clientHeight
      const next = fit(first ? home() : view.value, first)
      // The fitted window goes out once, so a bound v-model:viewport holds what's on screen
      const bound = o.viewport()
      if (!same(next, view.value) || (first && (!bound || !same(next, bound)))) setView(next)
    }
    measure()
    ro = new ResizeObserver(measure)
    ro.observe(el)
    el.addEventListener('wheel', onWheel, { passive: false })
  })
  onBeforeUnmount(() => {
    ro?.disconnect()
    o.root.value?.removeEventListener('wheel', onWheel)
    stopAnim()
  })

  const m = computed(() => mapper(view.value, W.value || 1, H.value || 1))
  const unitsPerPx = computed(() => (view.value.xMax - view.value.xMin) / (W.value || 1))

  /** A point in px from the box's corner, in plot units */
  function toPlot(px: number, py: number): PlotPt {
    const v = view.value
    return { x: v.xMin + (px / (W.value || 1)) * (v.xMax - v.xMin), y: v.yMax - (py / (H.value || 1)) * (v.yMax - v.yMin) }
  }

  /** A pointer event in px from the box's corner */
  function local(e: { clientX: number; clientY: number }): PlotPt {
    const r = o.root.value!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // ─── View changes: pan, zoom, animation ───
  let anim = 0
  function stopAnim() {
    if (anim) cancelAnimationFrame(anim)
    anim = 0
  }

  function animateTo(target: PlotView) {
    stopAnim()
    if (shouldReduceMotion()) return setView(target)
    const from = { ...view.value }
    const start = performance.now()
    const dur = 300
    // Spans interpolate geometrically, so a zoom feels even at every step
    const fs = from.xMax - from.xMin, ts = target.xMax - target.xMin
    const fcx = (from.xMin + from.xMax) / 2, fcy = (from.yMin + from.yMax) / 2
    const tcx = (target.xMin + target.xMax) / 2, tcy = (target.yMin + target.yMax) / 2
    const fr = (from.yMax - from.yMin) / fs, tr = (target.yMax - target.yMin) / ts
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / dur)
      const e = fastOutSlowIn(p)
      const span = fs * (ts / fs) ** e
      const cx = fcx + (tcx - fcx) * e, cy = fcy + (tcy - fcy) * e
      const ratio = fr + (tr - fr) * e
      setView({ xMin: cx - span / 2, xMax: cx + span / 2, yMin: cy - (span * ratio) / 2, yMax: cy + (span * ratio) / 2 })
      anim = p < 1 ? requestAnimationFrame(step) : 0
    }
    anim = requestAnimationFrame(step)
  }

  /** Zooms by `factor` (>1 zooms in) around a screen point */
  function zoomAt(factor: number, px = W.value / 2, py = H.value / 2, animate = false) {
    const v = view.value
    const x = v.xMin + (px / W.value) * (v.xMax - v.xMin)
    const y = v.yMax - (py / H.value) * (v.yMax - v.yMin)
    const span = v.xMax - v.xMin
    if ((factor > 1 && span < 1e-9) || (factor < 1 && span > 1e9)) return
    const next = {
      xMin: x - (x - v.xMin) / factor, xMax: x + (v.xMax - x) / factor,
      yMin: y - (y - v.yMin) / factor, yMax: y + (v.yMax - y) / factor,
    }
    if (animate) animateTo(next)
    else setView(next)
  }

  function panBy(dxPx: number, dyPx: number) {
    const v = view.value
    const kx = (v.xMax - v.xMin) / W.value, ky = (v.yMax - v.yMin) / H.value
    setView({ xMin: v.xMin - dxPx * kx, xMax: v.xMax - dxPx * kx, yMin: v.yMin + dyPx * ky, yMax: v.yMax + dyPx * ky })
  }

  function reset() {
    animateTo(fit(o.defaultViewport() ?? defaultView()))
  }

  function onWheel(e: WheelEvent) {
    if (!o.interactive()) return
    if (o.wheel() === 'ctrl' && !e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    stopAnim()
    const r = o.root.value!.getBoundingClientRect()
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
    zoomAt(Math.exp(-delta * 0.002), e.clientX - r.left, e.clientY - r.top)
  }

  /** The view keys; true when the key was one of them */
  function handleKey(e: KeyboardEvent): boolean {
    if (!o.interactive()) return false
    const step = 40
    const map: Record<string, () => void> = {
      ArrowLeft: () => panBy(step, 0), ArrowRight: () => panBy(-step, 0),
      ArrowUp: () => panBy(0, step), ArrowDown: () => panBy(0, -step),
      '+': () => zoomAt(1.5, undefined, undefined, true), '=': () => zoomAt(1.5, undefined, undefined, true),
      '-': () => zoomAt(1 / 1.5, undefined, undefined, true), _: () => zoomAt(1 / 1.5, undefined, undefined, true),
      '0': reset, Home: reset,
    }
    const fn = map[e.key]
    if (!fn) return false
    e.preventDefault()
    stopAnim()
    fn()
    return true
  }

  /**
   * The pointers down on the plane, in px. `panPinch` moves the view for a move of one of them: a pan with one, a
   * pinch around the midpoint (and a pan with it) with two. The caller records `p` in `pointers` afterwards.
   */
  const pointers = new Map<number, PlotPt>()
  function panPinch(id: number, p: PlotPt) {
    const prev = pointers.get(id)
    if (!prev) return
    if (pointers.size === 1) {
      panBy(p.x - prev.x, p.y - prev.y)
    } else if (pointers.size === 2) {
      const [aId, bId] = [...pointers.keys()]
      const other = pointers.get(aId === id ? bId! : aId!)!
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y)
      const d1 = Math.hypot(p.x - other.x, p.y - other.y)
      const mid0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 }
      const mid1 = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }
      panBy(mid1.x - mid0.x, mid1.y - mid0.y)
      if (d0 > 0) zoomAt(d1 / d0, mid1.x, mid1.y)
    }
  }

  return { W, H, view, m, unitsPerPx, fit, setView, stopAnim, animateTo, zoomAt, panBy, reset, handleKey, toPlot, local, pointers, panPinch }
}

/** An M3 color role name (`primary`, `tertiary`…) as its CSS variable; anything else is a CSS color already */
const ROLES = new Set(['primary', 'secondary', 'tertiary', 'error', 'success', 'info', 'warning', 'on-surface', 'on-surface-variant', 'outline', 'inverse-primary'])
export const PLOT_CYCLE = ['primary', 'tertiary', 'secondary', 'error']
export function plotColor(c: string | undefined, i: number): string {
  const name = c ?? PLOT_CYCLE[i % PLOT_CYCLE.length]!
  return ROLES.has(name) ? `var(--color-${name})` : name
}

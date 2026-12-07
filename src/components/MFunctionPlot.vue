<script lang="ts">
import type { PlotView } from '../composables/_plotSampling'

/** The visible window of the plane, in plot units */
export type PlotViewport = PlotView

type Expr = string | ((v: number) => number)

/**
 * A curve: `fn` for y = f(x), `x` + `y` for a parametric curve of t, or `r` for a polar curve of θ (`theta`, `θ` or
 * `t`). Strings are parsed with `parseMath` (`2x^2 - sin(x)`), functions are called as they are.
 */
export interface PlotFunction {
  /** y = f(x) */
  fn?: Expr
  /** Parametric: x(t) (with `y`) */
  x?: Expr
  /** Parametric: y(t) (with `x`) */
  y?: Expr
  /** Polar: r(θ) */
  r?: Expr
  /** Where it's drawn: the x interval of `fn`; t (default 0..2π) or θ (default 0..2π) for the others */
  range?: [number, number]
  /** An M3 color role (`primary`, `tertiary`, `secondary`, `error`…) or any CSS color; by default the next of primary, tertiary, secondary, error */
  color?: string
  /** Stroke width in px (default 2.5) */
  width?: number
  dashed?: boolean
  /** Name in the legend and the trace label */
  label?: string
  /** Shades the area between the curve and the x axis over [a, b] (`fn` curves only); the legend shows its integral */
  area?: [number, number]
  /** Draws the tangent line at this x (`fn` curves only) */
  tangentAt?: number
  /** Values for the expression's other names (`a`, `k`), e.g. tied to sliders */
  scope?: Record<string, number>
  hidden?: boolean
}

/** A marked point, optionally draggable (v-model:points) */
export interface PlotPoint {
  x: number
  y: number
  label?: string
  /** An M3 color role or a CSS color */
  color?: string
  /** Lets people drag it; `'x'` or `'y'` drags it along that axis only */
  draggable?: boolean | 'x' | 'y'
}
</script>

<script setup lang="ts">
/**
 * A function plotter: curves y = f(x), parametric and polar, typed as expressions (`x^2 - 2`, `sin(3t)`) or given
 * as functions, on a grid you pan with a drag (one finger on a phone), zoom with two fingers, Ctrl + wheel and the
 * buttons, and move with the arrow keys (+ / − zoom, 0 resets). Hovering (or tapping) a curve traces it with its
 * coordinates; `keyPoints` marks roots, extremes and intersections. Curves can shade an area (with its integral),
 * draw a tangent, and take parameters for sliders; points can be dragged. Axes are kept equal (a circle stays
 * round) unless `equalAxes` is off.
 *
 * Plain SVG, no dependencies: from the `/math` entry point. Not an M3 spec component.
 *
 * @slot legend Replaces the legend: `{ items: { label, color, integral }[] }` (e.g. typeset with MMath)
 * @slot trace Replaces the trace label: `{ x, y, label, color }`
 * @slot default Drawn over the plot (your own controls); the plot's gestures leave it alone
 * @event update:viewport The visible window, after any pan or zoom (v-model:viewport)
 * @event update:points The points, while one is dragged (v-model:points)
 */
import { computed, onBeforeUnmount, onMounted, ref, watch, shallowRef } from 'vue'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { compileMath, findRoots, integrate, numericDerivative } from '../composables/mathExpr'
import {
  mapper, sampleCartesian, sampleParametric, runsToPath, niceStep, piStep, ticks, formatTick, formatCoord, type Runs,
} from '../composables/_plotSampling'
import { fastOutSlowIn } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<{
    /** The curves */
    functions?: PlotFunction[]
    /** Marked points (v-model:points when some are draggable) */
    points?: PlotPoint[]
    /** The visible window (v-model:viewport); with `equalAxes` its y range is fitted to the plot's shape */
    viewport?: PlotViewport
    /** Where the view starts and what the reset button returns to, when `viewport` isn't bound. Default x −10..10 */
    defaultViewport?: PlotViewport
    /** One unit is as long on both axes (a circle stays round) */
    equalAxes?: boolean
    /** The grid lines (with a lighter minor grid) */
    grid?: boolean
    /** The x and y axes with their numbers */
    axes?: boolean
    /** Number the x axis in multiples of π */
    piTicks?: boolean
    xLabel?: string
    yLabel?: string
    /** Pan, zoom and keys; off for a fixed figure */
    interactive?: boolean
    /** What the mouse wheel does: zoom, or only zoom with Ctrl (default, so the page still scrolls) */
    wheel?: 'zoom' | 'ctrl'
    /** Tracing a curve under the pointer (or a tap) with its coordinates */
    trace?: boolean
    /** Marks roots, extremes, y intercepts and intersections of `fn` curves */
    keyPoints?: boolean
    /** The zoom and reset buttons */
    controls?: boolean
    /** The legend, when any curve has a label */
    legend?: boolean
    /** Rounds dragged points to multiples of this */
    pointSnap?: number
    /** Accessible description of the figure */
    ariaLabel?: string
  }>(),
  {
    functions: () => [],
    points: () => [],
    equalAxes: true,
    grid: true,
    axes: true,
    interactive: true,
    wheel: 'ctrl',
    trace: true,
    controls: true,
    legend: true,
  },
)

const emit = defineEmits<{
  'update:viewport': [PlotViewport]
  'update:points': [PlotPoint[]]
}>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)
const W = ref(0)
const H = ref(0)

// x −10..10; with equal axes y gets whatever height the box gives it (an empty range is never the short one)
const defaultView = (): PlotViewport => (props.equalAxes ? { xMin: -10, xMax: 10, yMin: 0, yMax: 0 } : { xMin: -10, xMax: 10, yMin: -10, yMax: 10 })
const home = () => props.viewport ?? props.defaultViewport ?? defaultView()

/**
 * With equal axes, one range grows to the plot's aspect around its center. `contain` (a window asked for: the
 * start, reset, v-model) keeps all of it in sight, growing whichever range is short; otherwise (a resize) x stays
 */
function fit(v: PlotViewport, contain = true): PlotViewport {
  if (!props.equalAxes || !W.value || !H.value) return { ...v }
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

const view = shallowRef<PlotViewport>({ ...home() })
const same = (a: PlotViewport, b: PlotViewport) => {
  const tol = (a.xMax - a.xMin) * 1e-9
  return Math.abs(a.xMin - b.xMin) < tol && Math.abs(a.xMax - b.xMax) < tol && Math.abs(a.yMin - b.yMin) < tol && Math.abs(a.yMax - b.yMax) < tol
}

function setView(v: PlotViewport, notify = true) {
  if (!(v.xMax > v.xMin) || !(v.yMax > v.yMin)) return
  view.value = v
  if (notify) emit('update:viewport', { ...v })
}

watch(() => props.viewport, (v) => {
  if (!v || same(v, view.value)) return
  const next = fit(v)
  stopAnim()
  setView(next, !same(next, v))
}, { deep: true })

// ─── Size ───────────────────────────────────────────────────────────────────────────────────────────────────
let ro: ResizeObserver | null = null
onMounted(() => {
  const el = root.value!
  const measure = () => {
    const first = !W.value
    W.value = el.clientWidth
    H.value = el.clientHeight
    const next = fit(first ? home() : view.value, first)
    // The fitted window goes out once, so a bound v-model:viewport holds what's on screen
    if (!same(next, view.value) || (first && (!props.viewport || !same(next, props.viewport)))) setView(next)
  }
  measure()
  ro = new ResizeObserver(measure)
  ro.observe(el)
  el.addEventListener('wheel', onWheel, { passive: false })
})
onBeforeUnmount(() => {
  ro?.disconnect()
  root.value?.removeEventListener('wheel', onWheel)
  stopAnim()
})

const m = computed(() => mapper(view.value, W.value || 1, H.value || 1))
const unitsPerPx = computed(() => (view.value.xMax - view.value.xMin) / (W.value || 1))

// ─── Colors ─────────────────────────────────────────────────────────────────────────────────────────────────
const CYCLE = ['primary', 'tertiary', 'secondary', 'error']
const ROLES = new Set(['primary', 'secondary', 'tertiary', 'error', 'success', 'info', 'warning', 'on-surface', 'on-surface-variant', 'outline', 'inverse-primary'])
const colorOf = (c: string | undefined, i: number) => {
  const name = c ?? CYCLE[i % CYCLE.length]!
  return ROLES.has(name) ? `var(--color-${name})` : name
}

// ─── Curves ─────────────────────────────────────────────────────────────────────────────────────────────────
type Fn1 = (v: number) => number

function toFn(e: Expr | undefined, params: string[], scope: Record<string, number> = {}): Fn1 | null {
  if (e == null) return null
  if (typeof e === 'function') return e
  const names = Object.keys(scope)
  const values = names.map((n) => scope[n]!)
  const c = compileMath(e, [...params, ...names])
  const pad = params.length
  if (pad === 1 && !names.length) return (v) => c(v)
  return (v) => c(...Array(pad).fill(v), ...values)
}

interface Curve {
  index: number
  def: PlotFunction
  kind: 'fn' | 'param' | 'polar'
  f?: Fn1
  fx?: Fn1
  fy?: Fn1
  color: string
  error?: string
}

const curves = computed<Curve[]>(() =>
  props.functions.map((def, index): Curve => {
    const color = colorOf(def.color, index)
    try {
      if (def.r != null) {
        const r = toFn(def.r, ['theta', 'θ', 't'], def.scope)!
        return { index, def, kind: 'polar', fx: (t) => r(t) * Math.cos(t), fy: (t) => r(t) * Math.sin(t), color }
      }
      if (def.x != null && def.y != null) {
        return { index, def, kind: 'param', fx: toFn(def.x, ['t'], def.scope)!, fy: toFn(def.y, ['t'], def.scope)!, color }
      }
      return { index, def, kind: 'fn', f: toFn(def.fn ?? 'NaN', ['x'], def.scope) ?? (() => NaN), color }
    } catch (e) {
      return { index, def, kind: 'fn', color, error: (e as Error).message }
    }
  }),
)

const visible = computed(() => curves.value.filter((c) => !c.def.hidden && !c.error))

const sampled = computed(() =>
  visible.value.map((c) => {
    let runs: Runs
    if (c.kind === 'fn') runs = sampleCartesian(c.f!, view.value, m.value, c.def.range)
    else runs = sampleParametric(c.fx!, c.fy!, c.def.range ?? [0, 2 * Math.PI], m.value, view.value)
    return { curve: c, runs, d: runsToPath(runs) }
  }),
)

const areas = computed(() =>
  visible.value.filter((c) => c.kind === 'fn' && c.def.area).map((c) => {
    const [a, b] = c.def.area!
    const lo = Math.max(Math.min(a, b), view.value.xMin), hi = Math.min(Math.max(a, b), view.value.xMax)
    let d = ''
    if (hi > lo) {
      const runs = sampleCartesian(c.f!, view.value, m.value, [lo, hi])
      const y0 = m.value.sy(0)
      for (const run of runs) {
        d += `M${run[0]![0].toFixed(1)},${y0.toFixed(1)}`
        for (const [x, y] of run) d += `L${x.toFixed(1)},${y.toFixed(1)}`
        d += `L${run[run.length - 1]![0].toFixed(1)},${y0.toFixed(1)}Z`
      }
    }
    return { curve: c, d, integral: integrate(c.f!, a, b) }
  }),
)

const tangents = computed(() =>
  visible.value.filter((c) => c.kind === 'fn' && c.def.tangentAt != null).map((c) => {
    const x0 = c.def.tangentAt!
    const y0 = c.f!(x0)
    const k = numericDerivative(c.f!, x0)
    const { xMin, xMax } = view.value
    const ok = Number.isFinite(y0) && Number.isFinite(k)
    return {
      curve: c, ok, x0, y0, k,
      x1: m.value.sx(xMin), y1: m.value.sy(y0 + k * (xMin - x0)),
      x2: m.value.sx(xMax), y2: m.value.sy(y0 + k * (xMax - x0)),
      px: m.value.sx(x0), py: m.value.sy(y0),
    }
  }).filter((t) => t.ok),
)

// ─── Key points ─────────────────────────────────────────────────────────────────────────────────────────────
interface KeyPoint { x: number; y: number; curve: number; kind: 'root' | 'extreme' | 'intercept' | 'intersection' }

const keyPointList = computed<KeyPoint[]>(() => {
  if (!props.keyPoints) return []
  const { xMin, xMax, yMin, yMax } = view.value
  const out: KeyPoint[] = []
  const inView = (x: number, y: number) => x >= xMin && x <= xMax && y >= yMin && y <= yMax
  const fns = visible.value.filter((c) => c.kind === 'fn')
  for (const c of fns) {
    const lo = Math.max(xMin, c.def.range?.[0] ?? -Infinity), hi = Math.min(xMax, c.def.range?.[1] ?? Infinity)
    if (!(hi > lo)) continue
    for (const x of findRoots(c.f!, lo, hi, 300)) out.push({ x, y: 0, curve: c.index, kind: 'root' })
    for (const x of findRoots((v) => numericDerivative(c.f!, v), lo, hi, 300)) {
      const y = c.f!(x)
      if (Number.isFinite(y) && inView(x, y)) out.push({ x, y, curve: c.index, kind: 'extreme' })
    }
    const y0 = c.f!(0)
    if (lo <= 0 && hi >= 0 && Number.isFinite(y0) && inView(0, y0)) out.push({ x: 0, y: y0, curve: c.index, kind: 'intercept' })
  }
  for (let i = 0; i < fns.length; i++) {
    for (let j = i + 1; j < fns.length; j++) {
      const f = fns[i]!.f!, g = fns[j]!.f!
      for (const x of findRoots((v) => f(v) - g(v), xMin, xMax, 300)) {
        const y = f(x)
        if (inView(x, y)) out.push({ x, y, curve: fns[i]!.index, kind: 'intersection' })
      }
    }
  }
  // One mark per spot (a root at the origin is also the y intercept)
  const seen: KeyPoint[] = []
  const tol = unitsPerPx.value * 3
  for (const p of out) if (!seen.some((q) => Math.abs(q.x - p.x) < tol && Math.abs(q.y - p.y) < tol)) seen.push(p)
  return seen
})

// ─── Grid and axes ──────────────────────────────────────────────────────────────────────────────────────────
const gridData = computed(() => {
  const v = view.value
  const xStep = props.piTicks ? piStep(v.xMax - v.xMin, W.value / 90) : niceStep(v.xMax - v.xMin, W.value / 90)
  const yStep = niceStep(v.yMax - v.yMin, H.value / 64)
  const minorOf = (step: number) => {
    const lead = Math.round(step / 10 ** Math.floor(Math.log10(step)))
    return step / (props.piTicks && step === xStep ? 2 : lead === 2 ? 4 : 5)
  }
  return {
    xStep, yStep,
    xMajor: ticks(v.xMin, v.xMax, xStep),
    yMajor: ticks(v.yMin, v.yMax, yStep),
    xMinor: ticks(v.xMin, v.xMax, minorOf(xStep)),
    yMinor: ticks(v.yMin, v.yMax, minorOf(yStep)),
  }
})

// Axis lines where they cross the view; numbers stick to the nearest edge when the axis is off screen
const axisY = computed(() => Math.max(0, Math.min(H.value, m.value.sy(0))))
const axisX = computed(() => Math.max(0, Math.min(W.value, m.value.sx(0))))
const xLabelY = computed(() => Math.min(H.value - 6, axisY.value + 16))
const yLabelX = computed(() => (axisX.value < 36 ? axisX.value + 6 : axisX.value - 6))
const yLabelAnchor = computed(() => (axisX.value < 36 ? 'start' : 'end'))

// ─── View changes: pan, zoom, animation ─────────────────────────────────────────────────────────────────────
let anim = 0
function stopAnim() {
  if (anim) cancelAnimationFrame(anim)
  anim = 0
}

function animateTo(target: PlotViewport) {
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
  animateTo(fit(props.defaultViewport ?? defaultView()))
}

function onWheel(e: WheelEvent) {
  if (!props.interactive) return
  if (props.wheel === 'ctrl' && !e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  stopAnim()
  const r = root.value!.getBoundingClientRect()
  const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
  zoomAt(Math.exp(-delta * 0.002), e.clientX - r.left, e.clientY - r.top)
}

function onKey(e: KeyboardEvent) {
  if (!props.interactive) return
  const step = 40
  const map: Record<string, () => void> = {
    ArrowLeft: () => panBy(step, 0), ArrowRight: () => panBy(-step, 0),
    ArrowUp: () => panBy(0, step), ArrowDown: () => panBy(0, -step),
    '+': () => zoomAt(1.5, undefined, undefined, true), '=': () => zoomAt(1.5, undefined, undefined, true),
    '-': () => zoomAt(1 / 1.5, undefined, undefined, true), _: () => zoomAt(1 / 1.5, undefined, undefined, true),
    '0': reset, Home: reset,
  }
  const fn = map[e.key]
  if (fn) { e.preventDefault(); stopAnim(); fn() }
}

// ─── Trace ──────────────────────────────────────────────────────────────────────────────────────────────────
interface TraceState { index: number; x: number; y: number; sx: number; sy: number; color: string; label?: string; key?: KeyPoint['kind'] }
const traceAt = ref<TraceState | null>(null)
const tracePinned = ref(false)

function findTrace(px: number, py: number, radius: number): TraceState | null {
  let best: TraceState | null = null
  let bestD = radius
  const v = view.value
  // Key points win when close
  for (const k of keyPointList.value) {
    const sx = m.value.sx(k.x), sy = m.value.sy(k.y)
    const d = Math.hypot(sx - px, sy - py)
    if (d < Math.min(radius, 14) && d < bestD) {
      const c = curves.value[k.curve]!
      bestD = d
      best = { index: k.curve, x: k.x, y: k.y, sx, sy, color: c.color, label: c.def.label, key: k.kind }
    }
  }
  if (best) return best
  for (const s of sampled.value) {
    const c = s.curve
    if (c.kind === 'fn') {
      const x = v.xMin + (px / W.value) * (v.xMax - v.xMin)
      const y = c.f!(x)
      if (!Number.isFinite(y)) continue
      const [lo, hi] = c.def.range ?? [-Infinity, Infinity]
      if (x < lo || x > hi) continue
      const sy = m.value.sy(y)
      const d = Math.abs(sy - py)
      if (d < bestD) { bestD = d; best = { index: c.index, x, y, sx: px, sy, color: c.color, label: c.def.label } }
    } else {
      for (const run of s.runs) for (const [sx, sy] of run) {
        const d = Math.hypot(sx - px, sy - py)
        if (d < bestD) {
          bestD = d
          best = { index: c.index, x: v.xMin + sx * unitsPerPx.value, y: v.yMax - (sy / H.value) * (v.yMax - v.yMin), sx, sy, color: c.color, label: c.def.label }
        }
      }
    }
  }
  return best
}

// ─── Pointer gestures ───────────────────────────────────────────────────────────────────────────────────────
const pointers = new Map<number, { x: number; y: number }>()
let moved = false
let downAt = { x: 0, y: 0 }
let dragPoint = -1
const panning = ref(false)

function local(e: PointerEvent) {
  const r = root.value!.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function isControl(e: Event) {
  return !!(e.target as Element | null)?.closest?.('[data-plot-control]')
}

function onPointerDown(e: PointerEvent) {
  if (isControl(e) || (e.pointerType === 'mouse' && e.button !== 0)) return
  const p = local(e)
  const target = (e.target as Element).closest?.('[data-plot-point]')
  dragPoint = target && props.interactive ? Number(target.getAttribute('data-plot-point')) : -1
  pointers.set(e.pointerId, p)
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  if (pointers.size === 1) { moved = false; downAt = p }
  stopAnim()
}

function onPointerMove(e: PointerEvent) {
  const p = local(e)
  if (!pointers.has(e.pointerId)) {
    // Hover (mouse, pen) traces
    if (props.trace && e.pointerType !== 'touch' && !tracePinned.value) traceAt.value = findTrace(p.x, p.y, 40)
    return
  }
  const prev = pointers.get(e.pointerId)!
  if (!moved && Math.hypot(p.x - downAt.x, p.y - downAt.y) < 4) return
  moved = true
  if (dragPoint >= 0) {
    pointers.set(e.pointerId, p)
    movePoint(dragPoint, p)
    return
  }
  if (!props.interactive) return
  panning.value = true
  if (pointers.size === 1) {
    panBy(p.x - prev.x, p.y - prev.y)
  } else if (pointers.size === 2) {
    const [aId, bId] = [...pointers.keys()]
    const other = pointers.get(aId === e.pointerId ? bId! : aId!)!
    const d0 = Math.hypot(prev.x - other.x, prev.y - other.y)
    const d1 = Math.hypot(p.x - other.x, p.y - other.y)
    const mid0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 }
    const mid1 = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }
    panBy(mid1.x - mid0.x, mid1.y - mid0.y)
    if (d0 > 0) zoomAt(d1 / d0, mid1.x, mid1.y)
  }
  pointers.set(e.pointerId, p)
  if (!tracePinned.value) traceAt.value = null
}

function onPointerUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)
  if (pointers.size === 0) {
    panning.value = false
    if (!moved && dragPoint < 0 && props.trace) {
      // A tap (or click) pins the trace on the curve under it, or lets it go
      const p = local(e)
      const t = findTrace(p.x, p.y, e.pointerType === 'touch' ? 48 : 40)
      traceAt.value = t
      tracePinned.value = !!t && e.pointerType === 'touch'
    }
    dragPoint = -1
  }
}

function onPointerLeave() {
  if (!tracePinned.value && !pointers.size) traceAt.value = null
}

function movePoint(i: number, p: { x: number; y: number }) {
  const pt = props.points[i]
  if (!pt) return
  const v = view.value
  let x = v.xMin + p.x * unitsPerPx.value
  let y = v.yMax - (p.y / H.value) * (v.yMax - v.yMin)
  if (props.pointSnap) { x = Math.round(x / props.pointSnap) * props.pointSnap; y = Math.round(y / props.pointSnap) * props.pointSnap }
  if (pt.draggable === 'x') y = pt.y
  if (pt.draggable === 'y') x = pt.x
  const next = props.points.slice()
  next[i] = { ...pt, x, y }
  emit('update:points', next)
}

// Keep a pinned trace on its curve as the view moves
watch(view, () => {
  const t = traceAt.value
  if (!t) return
  traceAt.value = { ...t, sx: m.value.sx(t.x), sy: m.value.sy(t.y) }
})

const legendItems = computed(() =>
  curves.value.filter((c) => c.def.label && !c.def.hidden).map((c) => ({
    label: c.def.label!,
    color: c.color,
    integral: areas.value.find((a) => a.curve.index === c.index)?.integral,
  })),
)

const fmt = (v: number) => formatCoord(v, unitsPerPx.value)

const describe = computed(() => props.ariaLabel ?? (props.functions.map((f) => f.label ?? (typeof f.fn === 'string' ? `y = ${f.fn}` : '')).filter(Boolean).join(', ') || locale.plotLabel))

defineExpose({
  /** Zooms in (factor > 1) or out around the center, animated */
  zoom: (factor: number) => zoomAt(factor, undefined, undefined, true),
  /** Back to the default view, animated */
  reset,
  /** Moves the view to show this window, animated */
  showViewport: (v: PlotViewport) => animateTo(fit(v)),
})
</script>

<template>
  <div
    ref="root"
    class="m3-function-plot"
    :class="[interactive ? (panning ? 'cursor-grabbing' : 'cursor-crosshair') : '']"
    :style="{ touchAction: interactive ? 'none' : 'pan-x pan-y' }"
    :tabindex="interactive ? 0 : undefined"
    role="group"
    :aria-label="describe"
    :aria-roledescription="locale.plotLabel"
    @keydown="onKey"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="onPointerLeave"
  >
    <svg v-if="W && H" class="absolute inset-0 block select-none" :width="W" :height="H" :viewBox="`0 0 ${W} ${H}`" aria-hidden="true">
      <g v-if="grid">
        <line v-for="x in gridData.xMinor" :key="'xm' + x" :x1="m.sx(x)" :x2="m.sx(x)" y1="0" :y2="H" class="m3-plot-minor" />
        <line v-for="y in gridData.yMinor" :key="'ym' + y" :y1="m.sy(y)" :y2="m.sy(y)" x1="0" :x2="W" class="m3-plot-minor" />
        <line v-for="x in gridData.xMajor" :key="'xM' + x" :x1="m.sx(x)" :x2="m.sx(x)" y1="0" :y2="H" class="m3-plot-major" />
        <line v-for="y in gridData.yMajor" :key="'yM' + y" :y1="m.sy(y)" :y2="m.sy(y)" x1="0" :x2="W" class="m3-plot-major" />
      </g>

      <path v-for="a in areas" :key="'a' + a.curve.index" :d="a.d" :fill="a.curve.color" fill-opacity="0.16" stroke="none" />

      <g v-if="axes">
        <line v-if="m.sy(0) >= 0 && m.sy(0) <= H" x1="0" :x2="W" :y1="m.sy(0)" :y2="m.sy(0)" class="m3-plot-axis" />
        <line v-if="m.sx(0) >= 0 && m.sx(0) <= W" :x1="m.sx(0)" :x2="m.sx(0)" y1="0" :y2="H" class="m3-plot-axis" />
        <g class="m3-plot-ticks">
          <text v-for="x in gridData.xMajor.filter((v) => Math.abs(v) > gridData.xStep / 2 && m.sx(v) > 14 && m.sx(v) < W - 14)" :key="'tx' + x" :x="m.sx(x)" :y="xLabelY" text-anchor="middle">
            {{ formatTick(x, gridData.xStep, piTicks) }}
          </text>
          <text
            v-for="y in gridData.yMajor.filter((v) => Math.abs(v) > gridData.yStep / 2 && m.sy(v) > 10 && m.sy(v) < H - 6)"
            :key="'ty' + y"
            :x="yLabelX"
            :y="m.sy(y) + 4"
            :text-anchor="yLabelAnchor"
          >
            {{ formatTick(y, gridData.yStep) }}
          </text>
          <text v-if="m.sx(0) > 0 && m.sx(0) < W && m.sy(0) > 0 && m.sy(0) < H" :x="m.sx(0) - 6" :y="m.sy(0) + 16" text-anchor="end">0</text>
        </g>
        <text v-if="xLabel" :x="W - 8" :y="Math.max(16, axisY - 8)" text-anchor="end" class="m3-plot-axis-label">{{ xLabel }}</text>
        <text v-if="yLabel" :x="Math.min(W - 8, axisX + 8)" y="16" class="m3-plot-axis-label">{{ yLabel }}</text>
      </g>

      <g v-for="t in tangents" :key="'t' + t.curve.index">
        <line :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" :stroke="t.curve.color" stroke-width="1.5" stroke-dasharray="6 4" stroke-opacity="0.8" />
      </g>

      <path
        v-for="s in sampled"
        :key="'c' + s.curve.index"
        :d="s.d"
        fill="none"
        :stroke="s.curve.color"
        :stroke-width="s.curve.def.width ?? 2.5"
        :stroke-dasharray="s.curve.def.dashed ? '8 6' : undefined"
        stroke-linecap="round"
        stroke-linejoin="round"
      />

      <circle v-for="t in tangents" :key="'tp' + t.curve.index" :cx="t.px" :cy="t.py" r="4" :fill="t.curve.color" />

      <circle
        v-for="(k, i) in keyPointList"
        :key="'k' + i"
        :cx="m.sx(k.x)"
        :cy="m.sy(k.y)"
        r="4"
        class="m3-plot-keypoint"
      />

      <g v-for="(p, i) in points" :key="'p' + i">
        <circle
          :cx="m.sx(p.x)"
          :cy="m.sy(p.y)"
          :r="p.draggable && interactive ? 8 : 5"
          :fill="colorOf(p.color, 0)"
          :fill-opacity="p.draggable && interactive ? 0.3 : 1"
        />
        <circle :cx="m.sx(p.x)" :cy="m.sy(p.y)" r="5" :fill="colorOf(p.color, 0)" />
        <!-- A larger invisible hit target for dragging with a finger -->
        <circle
          v-if="p.draggable && interactive"
          :cx="m.sx(p.x)"
          :cy="m.sy(p.y)"
          r="22"
          fill="transparent"
          :data-plot-point="i"
          class="cursor-grab"
        />
        <text v-if="p.label" :x="m.sx(p.x) + 10" :y="m.sy(p.y) - 10" class="m3-plot-point-label">{{ p.label }}</text>
      </g>

      <g v-if="traceAt">
        <circle :cx="traceAt.sx" :cy="traceAt.sy" r="9" :fill="traceAt.color" fill-opacity="0.2" />
        <circle :cx="traceAt.sx" :cy="traceAt.sy" r="5" :fill="traceAt.color" class="m3-plot-trace-dot" />
      </g>
    </svg>

    <div
      v-if="traceAt"
      class="pointer-events-none absolute z-[1] -translate-x-1/2"
      :style="{ left: `${Math.min(Math.max(traceAt.sx, 70), W - 70)}px`, top: `${traceAt.sy > 56 ? traceAt.sy - 44 : traceAt.sy + 16}px` }"
    >
      <slot name="trace" :x="traceAt.x" :y="traceAt.y" :label="traceAt.label" :color="traceAt.color">
        <div class="whitespace-nowrap rounded-sm bg-inverse-surface px-2 py-1 font-mono text-body-small text-inverse-on-surface shadow-elevation-2">
          ({{ fmt(traceAt.x) }}, {{ fmt(traceAt.y) }})
        </div>
      </slot>
    </div>

    <div v-if="legend && legendItems.length" class="absolute start-2 top-2 z-[1] max-w-[calc(100%-1rem)]" data-plot-control>
      <slot name="legend" :items="legendItems">
        <ul class="flex flex-col gap-1 rounded-md bg-surface-container/90 px-3 py-2 text-body-small text-on-surface backdrop-blur-sm">
          <li v-for="item in legendItems" :key="item.label" class="flex items-center gap-2">
            <span class="h-0.5 w-4 shrink-0 rounded-full" :style="{ background: item.color, height: '3px' }" />
            <span class="truncate">{{ item.label }}</span>
            <span v-if="item.integral != null" class="ms-1 font-mono text-on-surface-variant">∫ = {{ formatCoord(item.integral, 0.0001) }}</span>
          </li>
        </ul>
      </slot>
    </div>

    <div v-if="controls && interactive" class="absolute bottom-2 end-2 z-[1] flex flex-col gap-1" data-plot-control>
      <MIconButton icon="add" variant="tonal" size="sm" :aria-label="locale.plotZoomIn" @click="zoomAt(1.5, undefined, undefined, true)" />
      <MIconButton icon="remove" variant="tonal" size="sm" :aria-label="locale.plotZoomOut" @click="zoomAt(1 / 1.5, undefined, undefined, true)" />
      <MIconButton icon="home" variant="tonal" size="sm" :aria-label="locale.plotReset" @click="reset" />
    </div>

    <div class="contents" data-plot-control>
      <slot />
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-function-plot {
    position: relative;
    height: 320px;
    overflow: hidden;
    border-radius: var(--radius-lg, 16px);
    background-color: var(--color-surface-container-lowest);
    outline: 1px solid var(--color-outline-variant);
    outline-offset: -1px;
  }
  .m3-function-plot:focus-visible {
    outline: 2px solid var(--color-secondary);
    outline-offset: 2px;
  }
}
.m3-plot-minor {
  stroke: var(--color-outline-variant);
  stroke-opacity: 0.45;
  stroke-width: 1;
}
.m3-plot-major {
  stroke: var(--color-outline-variant);
  stroke-width: 1;
}
.m3-plot-axis {
  stroke: var(--color-on-surface-variant);
  stroke-width: 1.5;
}
.m3-plot-ticks text,
.m3-plot-axis-label,
.m3-plot-point-label {
  fill: var(--color-on-surface-variant);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  paint-order: stroke;
  stroke: var(--color-surface-container-lowest);
  stroke-width: 3px;
  stroke-linejoin: round;
}
.m3-plot-axis-label,
.m3-plot-point-label {
  fill: var(--color-on-surface);
  font-size: 12px;
  font-weight: 500;
}
.m3-plot-keypoint {
  fill: var(--color-surface-container-lowest);
  stroke: var(--color-on-surface-variant);
  stroke-width: 2;
}
.m3-plot-trace-dot {
  stroke: var(--color-surface-container-lowest);
  stroke-width: 2;
}
</style>

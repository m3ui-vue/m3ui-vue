<script lang="ts">
/** A complex number on the plane */
export interface ComplexPoint {
  re: number
  im: number
  /** Its name (`z`, `w`); operations can refer to it by this */
  label?: string
  /** An M3 color role or a CSS color; by default the next of primary, tertiary, secondary, error */
  color?: string
  /** Lets people drag it (v-model:points) and move it with the arrow keys once focused */
  draggable?: boolean
  /** Draws it as an arrow from the origin (default true) */
  vector?: boolean
}

/**
 * An operation drawn with its construction: `add` (the parallelogram), `sub` (b to a, head to tail), `mul` / `div`
 * (the angles adding up / subtracting at the origin), `conj` (the mirror across the real axis). Operands are point
 * indexes or labels
 */
export interface ComplexOperation {
  op: 'add' | 'sub' | 'mul' | 'div' | 'conj'
  a: number | string
  b?: number | string
  label?: string
  color?: string
}
</script>

<script setup lang="ts">
/**
 * The complex plane: numbers as points or vectors from the origin, draggable (or moved with the arrow keys), with
 * sums, differences, products, quotients and conjugates drawn with their construction, live while you drag. A
 * `domainColoring` expression f(z) paints the plane by its value (hue = argument, lightness = modulus). The plane
 * pans, zooms and takes keys like MFunctionPlot; hovering shows z (and f(z)).
 *
 * SVG plus a canvas for the domain coloring, no dependencies: from the `/math` entry point. Not an M3 spec component.
 *
 * @slot trace Replaces the label under the pointer: `{ z: [re, im], w: [re, im] | null }`
 * @slot default Drawn over the plane (your own controls); the plane's gestures leave it alone
 * @event update:points The points, while one is dragged or moved with the keys (v-model:points)
 * @event update:viewport The visible window, after any pan or zoom (v-model:viewport)
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MPlotGrid from './_MPlotGrid.vue'
import MPlotControls from './_MPlotControls.vue'
import { useLocale } from '../composables/useLocale'
import type { PlotView } from '../composables/_plotSampling'
import { usePlotView, plotColor } from '../composables/_usePlotView'
import { fitCanvas } from '../composables/_canvasColors'
import {
  cAdd, cSub, cMul, cDiv, cConj, cArg, compileComplex, domainColor, formatComplex, type Complex,
} from '../composables/_complex'

const props = withDefaults(
  defineProps<{
    /** The numbers (v-model:points when some are draggable) */
    points?: ComplexPoint[]
    /** Results to draw, with their construction */
    operations?: ComplexOperation[]
    /** Paints the plane by w = f(z): an expression in z (`(z^2 - 1)/(z^2 + 1)`, `exp(z)`) or a function */
    domainColoring?: string | ((z: Complex) => Complex)
    /** Values for the expression's other names (real) */
    scope?: Record<string, number>
    /** How numbers are written: a + bi, or modulus∠argument */
    format?: 'cartesian' | 'polar'
    /** The unit circle */
    unitCircle?: boolean
    /** The visible window (v-model:viewport) */
    viewport?: PlotView
    /** Where the view starts and what the reset button returns to, when `viewport` isn't bound. Default re −4..4 */
    defaultViewport?: PlotView
    grid?: boolean
    axes?: boolean
    /** Axis names (default Re, Im) */
    xLabel?: string
    yLabel?: string
    /** Pan, zoom and keys; off for a fixed figure */
    interactive?: boolean
    /** What the mouse wheel does: zoom, or only zoom with Ctrl (default, so the page still scrolls) */
    wheel?: 'zoom' | 'ctrl'
    controls?: boolean
    /** Rounds dragged points to multiples of this (also the arrow keys' step, default 0.1) */
    snap?: number
    /** z (and f(z)) under the pointer */
    trace?: boolean
    /** Accessible description of the figure */
    ariaLabel?: string
  }>(),
  {
    points: () => [],
    operations: () => [],
    format: 'cartesian',
    unitCircle: true,
    grid: true,
    axes: true,
    xLabel: 'Re',
    yLabel: 'Im',
    interactive: true,
    wheel: 'ctrl',
    controls: true,
    trace: true,
  },
)

const emit = defineEmits<{
  'update:points': [ComplexPoint[]]
  'update:viewport': [PlotView]
}>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

const { W, H, view, m, unitsPerPx, fit, stopAnim, animateTo, zoomAt, reset, handleKey, toPlot, local, pointers, panPinch } = usePlotView({
  root,
  viewport: () => props.viewport,
  defaultViewport: () => props.defaultViewport,
  equalAxes: () => true,
  interactive: () => props.interactive,
  wheel: () => props.wheel,
  onViewport: (v) => emit('update:viewport', v),
  fallback: () => ({ xMin: -4, xMax: 4, yMin: 0, yMax: 0 }),
})

const yFormat = (s: string) => (s === '1' ? 'i' : s === '−1' ? '−i' : `${s}i`)
const fmt = (z: Complex) => formatComplex(z, props.format, Math.max(1, Math.min(4, -Math.floor(Math.log10(unitsPerPx.value * 2)))))

// ─── Numbers and operations ───
const pts = computed(() => props.points.map((p, i) => ({ ...p, i, z: [p.re, p.im] as Complex, color: plotColor(p.color, i) })))

function operand(ref: number | string | undefined): Complex | null {
  if (ref == null) return null
  const p = typeof ref === 'number' ? props.points[ref] : props.points.find((q) => q.label === ref)
  return p ? [p.re, p.im] : null
}

const results = computed(() => props.operations.map((o, k) => {
  const a = operand(o.a), b = operand(o.b)
  const color = plotColor(o.color ?? 'on-surface', k)
  if (!a || (o.op !== 'conj' && !b)) return null
  const z = o.op === 'add' ? cAdd(a, b!) : o.op === 'sub' ? cSub(a, b!) : o.op === 'mul' ? cMul(a, b!) : o.op === 'div' ? cDiv(a, b!) : cConj(a)
  return { k, op: o.op, a, b, z, color, label: o.label }
})
  .filter((r): r is NonNullable<typeof r> => !!r && Number.isFinite(r.z[0]) && Number.isFinite(r.z[1])))

function arrowD(from: Complex, to: Complex): string {
  const x0 = m.value.sx(from[0]), y0 = m.value.sy(from[1]), x1 = m.value.sx(to[0]), y1 = m.value.sy(to[1])
  const len = Math.hypot(x1 - x0, y1 - y0)
  if (len < 1) return ''
  const ang = Math.atan2(y1 - y0, x1 - x0)
  const head = Math.min(10, len * 0.4)
  // Stop the shaft at the head's base so the stroke doesn't poke through
  const bx = x1 - head * 0.8 * Math.cos(ang), by = y1 - head * 0.8 * Math.sin(ang)
  return `M${x0.toFixed(1)},${y0.toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}`
}
function headD(from: Complex, to: Complex): string {
  const x0 = m.value.sx(from[0]), y0 = m.value.sy(from[1]), x1 = m.value.sx(to[0]), y1 = m.value.sy(to[1])
  const len = Math.hypot(x1 - x0, y1 - y0)
  if (len < 1) return ''
  const ang = Math.atan2(y1 - y0, x1 - x0)
  const head = Math.min(10, len * 0.4)
  return `M${x1.toFixed(1)},${y1.toFixed(1)}L${(x1 - head * Math.cos(ang - 0.42)).toFixed(1)},${(y1 - head * Math.sin(ang - 0.42)).toFixed(1)}L${(x1 - head * Math.cos(ang + 0.42)).toFixed(1)},${(y1 - head * Math.sin(ang + 0.42)).toFixed(1)}Z`
}
const lineD = (a: Complex, b: Complex) => `M${m.value.sx(a[0]).toFixed(1)},${m.value.sy(a[1]).toFixed(1)}L${m.value.sx(b[0]).toFixed(1)},${m.value.sy(b[1]).toFixed(1)}`

/** An arc at the origin from angle a0 to a1 (radians, counterclockwise in the plane), radius px */
function arcD(a0: number, a1: number, r: number): string {
  const ox = m.value.sx(0), oy = m.value.sy(0)
  const p = (a: number) => `${(ox + r * Math.cos(a)).toFixed(1)},${(oy - r * Math.sin(a)).toFixed(1)}`
  const sweep = a1 - a0
  if (Math.abs(sweep) < 1e-3) return ''
  return `M${p(a0)}A${r},${r} 0 ${Math.abs(sweep) > Math.PI ? 1 : 0} ${sweep > 0 ? 0 : 1} ${p(a1)}`
}

const constructions = computed(() => results.value.map((r) => {
  const dashed: string[] = []
  const arcs: Array<{ d: string; color: string }> = []
  if (r.op === 'add') { dashed.push(lineD(r.a, r.z), lineD(r.b!, r.z)) }
  if (r.op === 'sub') { dashed.push(lineD(r.b!, r.a), lineD(r.z, r.a)) }
  if (r.op === 'conj') { dashed.push(lineD(r.a, r.z)) }
  if (r.op === 'mul' || r.op === 'div') {
    const aa = cArg(r.a), ab = cArg(r.b!)
    const colorOf = (z: Complex) => pts.value.find((p) => p.z[0] === z[0] && p.z[1] === z[1])?.color ?? r.color
    arcs.push({ d: arcD(0, aa, 26), color: colorOf(r.a) })
    if (r.op === 'mul') arcs.push({ d: arcD(aa, aa + ab, 36), color: colorOf(r.b!) })
    else arcs.push({ d: arcD(aa, aa - ab, 36), color: colorOf(r.b!) })
  }
  return { ...r, dashed: dashed.join(''), arcs }
}))

// ─── Domain coloring ───
const domainError = ref('')
const domainFn = computed<((z: Complex) => Complex) | null>(() => {
  domainError.value = ''
  const d = props.domainColoring
  if (!d) return null
  if (typeof d === 'function') return d
  try { return compileComplex(d, props.scope ?? {}) } catch (e) { domainError.value = (e as Error).message; return null }
})

let frame = 0
function requestPaint() {
  if (frame || typeof requestAnimationFrame === 'undefined') return
  frame = requestAnimationFrame(() => { frame = 0; paint() })
}
function paint() {
  const f = domainFn.value
  const ctx = fitCanvas(canvas.value, W.value, H.value)
  if (!ctx) return
  ctx.clearRect(0, 0, W.value, H.value)
  if (!f) return
  // One sample per 2×2 px, scaled up smoothly
  const step = 2
  const cw = Math.ceil(W.value / step), ch = Math.ceil(H.value / step)
  const img = ctx.createImageData(cw, ch)
  const v = view.value
  for (let j = 0; j < ch; j++) {
    const im = v.yMax - ((j + 0.5) * step / H.value) * (v.yMax - v.yMin)
    for (let i = 0; i < cw; i++) {
      const re = v.xMin + ((i + 0.5) * step / W.value) * (v.xMax - v.xMin)
      let w: Complex
      try { w = f([re, im]) } catch { w = [NaN, NaN] }
      const [r, g, b] = domainColor(w)
      const k = (j * cw + i) * 4
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255
    }
  }
  if (typeof document === 'undefined') return
  const off = document.createElement('canvas')
  off.width = cw; off.height = ch
  const octx = off.getContext('2d')
  if (!octx) return
  octx.putImageData(img, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(off, 0, 0, W.value, H.value)
}
watch([domainFn, view, W, H], requestPaint)
onMounted(requestPaint)
onBeforeUnmount(() => { if (frame) cancelAnimationFrame(frame) })

// ─── Input ───
interface TraceState { z: Complex; w: Complex | null; sx: number; sy: number }
const traceAt = ref<TraceState | null>(null)
let moved = false
let downAt = { x: 0, y: 0 }
let dragPoint = -1
const panning = ref(false)

function findTrace(sx: number, sy: number): TraceState {
  const { x, y } = toPlot(sx, sy)
  const z: Complex = [x, y]
  let w: Complex | null = null
  if (domainFn.value) { try { w = domainFn.value(z) } catch { w = [NaN, NaN] } }
  return { z, w, sx, sy }
}

function movePoint(i: number, x: number, y: number) {
  const p = props.points[i]
  if (!p) return
  if (props.snap) { x = Math.round(x / props.snap) * props.snap; y = Math.round(y / props.snap) * props.snap }
  const next = props.points.slice()
  next[i] = { ...p, re: x, im: y }
  emit('update:points', next)
}

function onPointerDown(e: PointerEvent) {
  if ((e.target as Element | null)?.closest?.('[data-plot-control]') || (e.pointerType === 'mouse' && e.button !== 0)) return
  const p = local(e)
  const target = (e.target as Element).closest?.('[data-complex-point]')
  dragPoint = target && props.interactive ? Number(target.getAttribute('data-complex-point')) : -1
  pointers.set(e.pointerId, p)
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  if (pointers.size === 1) { moved = false; downAt = p }
  stopAnim()
}

function onPointerMove(e: PointerEvent) {
  const p = local(e)
  if (!pointers.has(e.pointerId)) {
    if (props.trace && e.pointerType !== 'touch') traceAt.value = findTrace(p.x, p.y)
    return
  }
  if (!moved && Math.hypot(p.x - downAt.x, p.y - downAt.y) < 4) return
  moved = true
  if (dragPoint >= 0) {
    pointers.set(e.pointerId, p)
    const q = toPlot(p.x, p.y)
    movePoint(dragPoint, q.x, q.y)
    if (props.trace) traceAt.value = null
    return
  }
  if (!props.interactive) return
  panning.value = true
  panPinch(e.pointerId, p)
  pointers.set(e.pointerId, p)
  traceAt.value = null
}

function onPointerUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)
  if (!pointers.size) {
    panning.value = false
    if (!moved && dragPoint < 0 && props.trace) { const p = local(e); traceAt.value = findTrace(p.x, p.y) }
    dragPoint = -1
  }
}

/** Arrow keys on a focused point move it (Shift: ten times as far) */
function onPointKey(e: KeyboardEvent, i: number) {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
  if (!d) return
  e.preventDefault()
  e.stopPropagation()
  const p = props.points[i]!
  const step = (props.snap || 0.1) * (e.shiftKey ? 10 : 1)
  movePoint(i, p.re + d[0]! * step, p.im + d[1]! * step)
}

const describe = computed(() => props.ariaLabel ?? (pts.value.map((p) => `${p.label ? `${p.label} = ` : ''}${formatComplex(p.z, props.format)}`).join(', ') || locale.complexPlaneLabel))

defineExpose({
  zoom: (factor: number) => zoomAt(factor, undefined, undefined, true),
  reset,
  showViewport: (v: PlotView) => animateTo(fit(v)),
})
</script>

<template>
  <div
    ref="root"
    class="m3-complex-plane m3-plot-surface"
    :class="[interactive ? (panning ? 'cursor-grabbing' : 'cursor-crosshair') : '']"
    :style="{ touchAction: interactive ? 'none' : 'pan-x pan-y' }"
    :tabindex="interactive ? 0 : undefined"
    role="group"
    :aria-label="describe"
    :aria-roledescription="locale.complexPlaneLabel"
    @keydown="handleKey"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="traceAt = pointers.size ? traceAt : null"
  >
    <canvas v-show="domainFn" ref="canvas" class="pointer-events-none absolute inset-0 block size-full" aria-hidden="true" />

    <svg v-if="W && H" class="absolute inset-0 block select-none" :class="{ 'm3-complex-over-domain': domainFn }" :width="W" :height="H" :viewBox="`0 0 ${W} ${H}`">
      <MPlotGrid :view="view" :m="m" :W="W" :H="H" :grid="grid" :axes="axes" :x-label="xLabel" :y-label="yLabel" :y-format="yFormat" />

      <circle v-if="unitCircle" :cx="m.sx(0)" :cy="m.sy(0)" :r="Math.abs(m.sx(1) - m.sx(0))" fill="none" class="m3-complex-unit" />

      <g v-for="c in constructions" :key="'c' + c.k">
        <path v-if="c.dashed" :d="c.dashed" fill="none" :stroke="c.color" stroke-width="1.5" stroke-dasharray="5 4" stroke-opacity="0.75" />
        <path v-for="(a, j) in c.arcs" :key="j" :d="a.d" fill="none" :stroke="a.color" stroke-width="2" stroke-linecap="round" />
        <path :d="arrowD([0, 0], c.z)" fill="none" :stroke="c.color" stroke-width="2.5" stroke-linecap="round" />
        <path :d="headD([0, 0], c.z)" :fill="c.color" />
        <circle :cx="m.sx(c.z[0])" :cy="m.sy(c.z[1])" r="4" :fill="c.color" />
        <text :x="m.sx(c.z[0]) + 10" :y="m.sy(c.z[1]) - 10" class="m3-plot-point-label">{{ c.label ? `${c.label} = ` : '' }}{{ fmt(c.z) }}</text>
      </g>

      <g v-for="p in pts" :key="'p' + p.i">
        <template v-if="p.vector !== false">
          <path :d="arrowD([0, 0], p.z)" fill="none" :stroke="p.color" stroke-width="2.5" stroke-linecap="round" />
          <path :d="headD([0, 0], p.z)" :fill="p.color" />
        </template>
        <circle v-if="p.draggable && interactive" :cx="m.sx(p.re)" :cy="m.sy(p.im)" r="9" :fill="p.color" fill-opacity="0.25" />
        <circle :cx="m.sx(p.re)" :cy="m.sy(p.im)" r="5" :fill="p.color" class="m3-complex-dot" />
        <circle
          v-if="p.draggable && interactive"
          :cx="m.sx(p.re)"
          :cy="m.sy(p.im)"
          r="22"
          fill="transparent"
          :data-complex-point="p.i"
          class="m3-complex-hit cursor-grab"
          tabindex="0"
          role="button"
          :aria-label="`${p.label ?? ''} ${formatComplex(p.z, format)}`.trim()"
          @keydown="onPointKey($event, p.i)"
        />
        <text :x="m.sx(p.re) + 10" :y="m.sy(p.im) - 10" class="m3-plot-point-label" aria-hidden="true">{{ p.label ? `${p.label} = ` : '' }}{{ fmt(p.z) }}</text>
      </g>
    </svg>

    <div v-if="domainError" class="absolute inset-x-0 top-2 z-[1] mx-auto w-fit rounded-sm bg-error-container px-2 py-1 text-body-small text-on-error-container">{{ domainError }}</div>

    <div
      v-if="traceAt"
      class="pointer-events-none absolute z-[1] -translate-x-1/2"
      :style="{ left: `${Math.min(Math.max(traceAt.sx, 100), W - 100)}px`, top: `${traceAt.sy > 56 ? traceAt.sy - 44 : traceAt.sy + 16}px` }"
    >
      <slot name="trace" :z="traceAt.z" :w="traceAt.w">
        <div class="whitespace-nowrap rounded-sm bg-inverse-surface px-2 py-1 font-mono text-body-small text-inverse-on-surface shadow-elevation-2">
          z = {{ fmt(traceAt.z) }}<template v-if="traceAt.w">, f(z) = {{ formatComplex(traceAt.w, format, 3) }}</template>
        </div>
      </slot>
    </div>

    <MPlotControls v-if="controls && interactive" @zoom="(f) => zoomAt(f, undefined, undefined, true)" @reset="reset" />

    <div class="contents" data-plot-control>
      <slot />
    </div>
  </div>
</template>

<style>
.m3-complex-unit {
  stroke: var(--color-outline);
  stroke-width: 1.25;
  stroke-dasharray: 4 4;
}
.m3-complex-dot {
  stroke: var(--color-surface-container-lowest);
  stroke-width: 2;
}
.m3-complex-hit:focus-visible {
  outline: none;
  stroke: var(--color-secondary);
  stroke-width: 2;
}
/* Over the domain coloring the grid lines and numbers stay legible */
.m3-complex-over-domain .m3-plot-minor {
  stroke-opacity: 0;
}
.m3-complex-over-domain .m3-plot-major {
  stroke: rgb(255 255 255 / 0.28);
}
.m3-complex-over-domain .m3-plot-axis {
  stroke: rgb(255 255 255 / 0.7);
}
</style>

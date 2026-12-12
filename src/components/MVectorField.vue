<script lang="ts">
/** A streamline's seed: the curve through it follows the field both ways */
export interface VectorFieldSeed {
  x: number
  y: number
  /** An M3 color role or a CSS color (default on-surface) */
  color?: string
  /** Lets people drag the seed, and the streamline with it (v-model:streamlines) */
  draggable?: boolean
}
</script>

<script setup lang="ts">
/**
 * A vector field F(x, y) = (u, v): arrows on a grid colored by strength (an M3 ramp), optional streamlines through
 * seeds people can drag, and optional particles flowing along the field. The plane pans, zooms and takes keys like
 * MFunctionPlot (same grid, axes and buttons); hovering (or tapping) shows the vector at that point.
 *
 * SVG plus a canvas for the particles, no dependencies: from the `/math` entry point. Not an M3 spec component.
 *
 * @slot trace Replaces the vector label: `{ x, y, u, v }`
 * @slot default Drawn over the plot (your own controls); the plot's gestures leave it alone
 * @event update:viewport The visible window, after any pan or zoom (v-model:viewport)
 * @event update:streamlines The seeds, while one is dragged (v-model:streamlines)
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MPlotGrid from './_MPlotGrid.vue'
import MPlotControls from './_MPlotControls.vue'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { compileMath } from '../composables/mathExpr'
import { formatCoord, type PlotView } from '../composables/_plotSampling'
import { usePlotView, plotColor } from '../composables/_usePlotView'
import { arrowGrid, streamline, type Field } from '../composables/_vectorField'
import { resolveRgb, fitCanvas } from '../composables/_canvasColors'
import { rampColor, rgbString } from '../composables/_plot3d'
import { shouldReduceMotion } from '../composables/motion'

type Expr2 = string | ((x: number, y: number) => number)

const props = withDefaults(
  defineProps<{
    /** The field's x component u(x, y): an expression or a function */
    fx?: Expr2
    /** The field's y component v(x, y) */
    fy?: Expr2
    /** Values for the expressions' other names (`a`, `k`) */
    scope?: Record<string, number>
    /** The visible window (v-model:viewport) */
    viewport?: PlotView
    /** Where the view starts and what the reset button returns to, when `viewport` isn't bound. Default x −5..5 */
    defaultViewport?: PlotView
    /** One unit is as long on both axes */
    equalAxes?: boolean
    grid?: boolean
    axes?: boolean
    xLabel?: string
    yLabel?: string
    /** Pan, zoom and keys; off for a fixed figure */
    interactive?: boolean
    /** What the mouse wheel does: zoom, or only zoom with Ctrl (default, so the page still scrolls) */
    wheel?: 'zoom' | 'ctrl'
    /** The zoom and reset buttons (and play / pause with particles) */
    controls?: boolean
    /** About how far apart the arrows are, px */
    spacing?: number
    /** All arrows the same length, strength shown by color only; off, length follows strength too */
    normalize?: boolean
    /** Arrows at all (off to show only streamlines or particles) */
    arrows?: boolean
    /** The color ramp from weak to strong: M3 roles or CSS colors */
    colors?: string[]
    /** Seeds of streamlines (v-model:streamlines when some are draggable) */
    streamlines?: VectorFieldSeed[]
    /** Particles flowing along the field: true, or how many (default 400). Paused with reduced motion */
    particles?: boolean | number
    /** Particle speed factor */
    speed?: number
    /** The vector under the pointer (or a tap) */
    trace?: boolean
    /** Accessible description of the figure */
    ariaLabel?: string
  }>(),
  {
    equalAxes: true,
    grid: true,
    axes: true,
    interactive: true,
    wheel: 'ctrl',
    controls: true,
    spacing: 32,
    normalize: true,
    arrows: true,
    colors: () => ['secondary', 'primary', 'tertiary'],
    streamlines: () => [],
    particles: false,
    speed: 1,
    trace: true,
  },
)

const emit = defineEmits<{
  'update:viewport': [PlotView]
  'update:streamlines': [VectorFieldSeed[]]
}>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

const { W, H, view, m, unitsPerPx, fit, stopAnim, animateTo, zoomAt, reset, handleKey, toPlot, local, pointers, panPinch } = usePlotView({
  root,
  viewport: () => props.viewport,
  defaultViewport: () => props.defaultViewport,
  equalAxes: () => props.equalAxes,
  interactive: () => props.interactive,
  wheel: () => props.wheel,
  onViewport: (v) => emit('update:viewport', v),
  fallback: () => (props.equalAxes ? { xMin: -5, xMax: 5, yMin: 0, yMax: 0 } : { xMin: -5, xMax: 5, yMin: -5, yMax: 5 }),
})

// ─── The field ───
const error = ref('')
function compile2(e: Expr2): (x: number, y: number) => number {
  if (typeof e === 'function') return e
  const extra = Object.keys(props.scope ?? {})
  const values = extra.map((k) => props.scope![k]!)
  const c = compileMath(e, ['x', 'y', ...extra])
  return (x, y) => c(x, y, ...values)
}
const field = computed<Field | null>(() => {
  error.value = ''
  if (props.fx == null || props.fy == null) return null
  try {
    const u = compile2(props.fx), v = compile2(props.fy)
    return (x, y) => [u(x, y), v(x, y)]
  } catch (e) {
    error.value = (e as Error).message
    return null
  }
})

// ─── Arrows ───
const arrowData = computed(() => (field.value && props.arrows && W.value ? arrowGrid(field.value, view.value, W.value, props.spacing) : null))

/** A ramp color as CSS, so arrows follow theme changes by themselves (color-mix between the two nearest stops) */
function rampCss(t: number): string {
  const stops = props.colors.map((c, i) => plotColor(c, i))
  if (stops.length < 2) return stops[0] ?? 'var(--color-primary)'
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = Math.round((x - i) * 100)
  return f === 0 ? stops[i]! : f === 100 ? stops[i + 1]! : `color-mix(in oklab, ${stops[i + 1]} ${f}%, ${stops[i]})`
}

/** Arrows grouped by color bucket: one path per bucket */
const arrowPaths = computed(() => {
  const g = arrowData.value
  if (!g || !g.arrows.length) return []
  const stepPx = g.step / unitsPerPx.value
  const BUCKETS = 10
  const paths: string[] = Array(BUCKETS).fill('')
  for (const a of g.arrows) {
    const t = g.maxMag > 0 ? a.mag / g.maxMag : 0
    if (a.mag === 0) continue
    const len = (props.normalize ? 0.72 : 0.9 * Math.max(0.08, t)) * stepPx
    const dx = (a.u / a.mag) * len, dy = -(a.v / a.mag) * len
    const cx = m.value.sx(a.x), cy = m.value.sy(a.y)
    const x0 = cx - dx / 2, y0 = cy - dy / 2, x1 = cx + dx / 2, y1 = cy + dy / 2
    const head = Math.min(7, len * 0.4)
    const ang = Math.atan2(dy, dx)
    const hx1 = x1 - head * Math.cos(ang - 0.45), hy1 = y1 - head * Math.sin(ang - 0.45)
    const hx2 = x1 - head * Math.cos(ang + 0.45), hy2 = y1 - head * Math.sin(ang + 0.45)
    const b = Math.min(BUCKETS - 1, Math.floor(t * BUCKETS))
    paths[b] += `M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}M${hx1.toFixed(1)},${hy1.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}L${hx2.toFixed(1)},${hy2.toFixed(1)}`
  }
  return paths.map((d, b) => ({ d, color: rampCss((b + 0.5) / BUCKETS) })).filter((p) => p.d)
})

// ─── Streamlines ───
const lines = computed(() => {
  const f = field.value
  if (!f || !W.value) return []
  const h = unitsPerPx.value * 3
  return props.streamlines.map((s, i) => {
    const pts = streamline(f, s, view.value, h)
    let d = ''
    pts.forEach(([x, y], k) => { d += `${k ? 'L' : 'M'}${m.value.sx(x).toFixed(1)},${m.value.sy(y).toFixed(1)}` })
    // A head every ~120px, pointing downstream
    const heads: string[] = []
    let acc = 0
    for (let k = 1; k < pts.length; k++) {
      const ax = m.value.sx(pts[k - 1]![0]), ay = m.value.sy(pts[k - 1]![1])
      const bx = m.value.sx(pts[k]![0]), by = m.value.sy(pts[k]![1])
      acc += Math.hypot(bx - ax, by - ay)
      if (acc > 120) {
        acc = 0
        const ang = Math.atan2(by - ay, bx - ax)
        heads.push(`M${(bx - 7 * Math.cos(ang - 0.5)).toFixed(1)},${(by - 7 * Math.sin(ang - 0.5)).toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}L${(bx - 7 * Math.cos(ang + 0.5)).toFixed(1)},${(by - 7 * Math.sin(ang + 0.5)).toFixed(1)}`)
      }
    }
    return { i, seed: s, d, heads: heads.join(''), color: plotColor(s.color ?? 'on-surface', i) }
  })
})

// ─── Particles ───
const particleCount = computed(() => (props.particles === true ? 400 : typeof props.particles === 'number' ? Math.max(0, Math.min(5000, props.particles)) : 0))
const running = ref(false)
let raf = 0
let last = 0
let px = new Float64Array(0), py = new Float64Array(0), age = new Float64Array(0), life = new Float64Array(0)

function spawn(i: number) {
  const v = view.value
  px[i] = v.xMin + Math.random() * (v.xMax - v.xMin)
  py[i] = v.yMin + Math.random() * (v.yMax - v.yMin)
  age[i] = 0
  life[i] = 1.5 + Math.random() * 2.5
}
function seedParticles() {
  const n = particleCount.value
  px = new Float64Array(n); py = new Float64Array(n); age = new Float64Array(n); life = new Float64Array(n)
  for (let i = 0; i < n; i++) { spawn(i); age[i] = Math.random() * life[i]! }
}
function clearCanvas() {
  const ctx = fitCanvas(canvas.value, W.value, H.value)
  ctx?.clearRect(0, 0, W.value, H.value)
}

function tick(now: number) {
  raf = 0
  if (!running.value) return
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
  last = now
  const ctx = fitCanvas(canvas.value, W.value, H.value)
  const f = field.value
  if (ctx && f) {
    const el = root.value
    const stops = props.colors.map((c) => resolveRgb(el, c))
    // Fade the trails
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)'
    ctx.fillRect(0, 0, W.value, H.value)
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineWidth = 1.6
    ctx.lineCap = 'round'
    const maxMag = arrowData.value?.maxMag || 1
    const v = view.value
    const upp = unitsPerPx.value
    for (let i = 0; i < px.length; i++) {
      age[i]! += dt
      let u = NaN, w = NaN
      try { [u, w] = f(px[i]!, py[i]!) } catch { /* respawn */ }
      const mag = Math.hypot(u, w)
      if (!Number.isFinite(mag) || mag < 1e-12 || age[i]! > life[i]!) { spawn(i); continue }
      const t = Math.min(1, mag / maxMag)
      const pxPerSec = 70 * props.speed * (0.3 + 0.7 * t)
      const step = pxPerSec * dt * upp
      const x0 = px[i]!, y0 = py[i]!
      px[i] = x0 + (u / mag) * step
      py[i] = y0 + (w / mag) * step
      if (px[i]! < v.xMin || px[i]! > v.xMax || py[i]! < v.yMin || py[i]! > v.yMax) { spawn(i); continue }
      ctx.strokeStyle = rgbString(rampColor(stops, t), Math.min(1, age[i]! * 3, (life[i]! - age[i]!) * 3))
      ctx.beginPath()
      ctx.moveTo(m.value.sx(x0), m.value.sy(y0))
      ctx.lineTo(m.value.sx(px[i]!), m.value.sy(py[i]!))
      ctx.stroke()
    }
  }
  raf = requestAnimationFrame(tick)
}
function play() {
  if (!particleCount.value || typeof requestAnimationFrame === 'undefined') return
  running.value = true
  last = performance.now()
  if (!raf) raf = requestAnimationFrame(tick)
}
function pause() {
  running.value = false
  if (raf) cancelAnimationFrame(raf)
  raf = 0
}
watch(particleCount, (n) => {
  seedParticles()
  if (!n) { pause(); clearCanvas() } else if (!running.value && !shouldReduceMotion()) play()
})
// A moved view smears the trails: start them over
watch(view, () => { if (particleCount.value) clearCanvas() })
watch(field, () => { if (particleCount.value) { clearCanvas(); seedParticles() } })

onMounted(() => {
  seedParticles()
  if (particleCount.value && !shouldReduceMotion()) play()
})
onBeforeUnmount(pause)

// ─── Input ───
interface TraceState { x: number; y: number; u: number; v: number; sx: number; sy: number }
const traceAt = ref<TraceState | null>(null)
let moved = false
let downAt = { x: 0, y: 0 }
let dragSeed = -1
const panning = ref(false)

function findTrace(sx: number, sy: number): TraceState | null {
  const f = field.value
  if (!f) return null
  const { x, y } = toPlot(sx, sy)
  let u = NaN, v = NaN
  try { [u, v] = f(x, y) } catch { /* undefined */ }
  return { x, y, u, v, sx, sy }
}

function onPointerDown(e: PointerEvent) {
  if ((e.target as Element | null)?.closest?.('[data-plot-control]') || (e.pointerType === 'mouse' && e.button !== 0)) return
  const p = local(e)
  const target = (e.target as Element).closest?.('[data-plot-seed]')
  dragSeed = target && props.interactive ? Number(target.getAttribute('data-plot-seed')) : -1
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
  if (dragSeed >= 0) {
    pointers.set(e.pointerId, p)
    const s = props.streamlines[dragSeed]
    if (s) {
      const next = props.streamlines.slice()
      next[dragSeed] = { ...s, ...toPlot(p.x, p.y) }
      emit('update:streamlines', next)
    }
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
    if (!moved && dragSeed < 0 && props.trace) { const p = local(e); traceAt.value = findTrace(p.x, p.y) }
    dragSeed = -1
  }
}

const fmt = (v: number) => formatCoord(v, unitsPerPx.value)
const fmtV = (v: number) => (Number.isFinite(v) ? formatCoord(v, 0.001) : '—')
const describe = computed(() => props.ariaLabel ?? (typeof props.fx === 'string' && typeof props.fy === 'string' ? `F(x, y) = (${props.fx}, ${props.fy})` : locale.vectorFieldLabel))

defineExpose({
  /** Zooms in (factor > 1) or out around the center, animated */
  zoom: (factor: number) => zoomAt(factor, undefined, undefined, true),
  /** Back to the default view, animated */
  reset,
  /** Moves the view to show this window, animated */
  showViewport: (v: PlotView) => animateTo(fit(v)),
  play,
  pause,
})
</script>

<template>
  <div
    ref="root"
    class="m3-vector-field m3-plot-surface"
    :class="[interactive ? (panning ? 'cursor-grabbing' : 'cursor-crosshair') : '']"
    :style="{ touchAction: interactive ? 'none' : 'pan-x pan-y' }"
    :tabindex="interactive ? 0 : undefined"
    role="img"
    :aria-label="describe"
    :aria-roledescription="locale.vectorFieldLabel"
    @keydown="handleKey"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="traceAt = pointers.size ? traceAt : null"
  >
    <svg v-if="W && H" class="absolute inset-0 block select-none" :width="W" :height="H" :viewBox="`0 0 ${W} ${H}`" aria-hidden="true">
      <MPlotGrid :view="view" :m="m" :W="W" :H="H" :grid="grid" :axes="axes" :x-label="xLabel" :y-label="yLabel" />
      <path v-for="p in arrowPaths" :key="p.color" :d="p.d" fill="none" :style="{ stroke: p.color }" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      <g v-for="l in lines" :key="'s' + l.i">
        <path :d="l.d" fill="none" :stroke="l.color" stroke-width="2" stroke-linejoin="round" />
        <path :d="l.heads" fill="none" :stroke="l.color" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <circle :cx="m.sx(l.seed.x)" :cy="m.sy(l.seed.y)" r="5" :fill="l.color" />
        <circle
          v-if="l.seed.draggable && interactive"
          :cx="m.sx(l.seed.x)"
          :cy="m.sy(l.seed.y)"
          r="22"
          fill="transparent"
          :data-plot-seed="l.i"
          class="cursor-grab"
        />
      </g>
    </svg>
    <canvas v-show="particleCount" ref="canvas" class="pointer-events-none absolute inset-0 block size-full" aria-hidden="true" />

    <div v-if="error" class="absolute inset-x-0 top-2 z-[1] mx-auto w-fit rounded-sm bg-error-container px-2 py-1 text-body-small text-on-error-container">{{ error }}</div>

    <div
      v-if="traceAt"
      class="pointer-events-none absolute z-[1] -translate-x-1/2"
      :style="{ left: `${Math.min(Math.max(traceAt.sx, 110), W - 110)}px`, top: `${traceAt.sy > 56 ? traceAt.sy - 44 : traceAt.sy + 16}px` }"
    >
      <slot name="trace" :x="traceAt.x" :y="traceAt.y" :u="traceAt.u" :v="traceAt.v">
        <div class="whitespace-nowrap rounded-sm bg-inverse-surface px-2 py-1 font-mono text-body-small text-inverse-on-surface shadow-elevation-2">
          F({{ fmt(traceAt.x) }}, {{ fmt(traceAt.y) }}) = ({{ fmtV(traceAt.u) }}, {{ fmtV(traceAt.v) }})
        </div>
      </slot>
    </div>

    <MPlotControls v-if="controls && interactive" @zoom="(f) => zoomAt(f, undefined, undefined, true)" @reset="reset">
      <MIconButton
        v-if="particleCount"
        :icon="running ? 'pause' : 'play_arrow'"
        variant="tonal"
        size="sm"
        :aria-label="running ? locale.plotPause : locale.plotPlay"
        @click="running ? pause() : play()"
      />
    </MPlotControls>

    <div class="contents" data-plot-control>
      <slot />
    </div>
  </div>
</template>

<script lang="ts">
import type { Camera3D } from '../composables/_plot3d'

/** The orbit camera: `yaw` turns around the vertical, `pitch` lifts above the horizon (radians), `zoom` 1 fits */
export type Plot3DCamera = Camera3D

type Expr2 = string | ((a: number, b: number) => number)

/** A parametric surface: x, y and z of (u, v), as expressions or functions */
export interface Plot3DSurface {
  x: Expr2
  y: Expr2
  z: Expr2
}
</script>

<script setup lang="ts">
/**
 * A 3D surface plot: z = f(x, y) typed as an expression (`sin(x) cos(y)`) or given as a function, or a parametric
 * surface of (u, v), drawn shaded with an M3 color ramp by height (or as a wireframe) inside a box with its numbers.
 * Drag (one finger) orbits it, two fingers or Ctrl + wheel zoom, the arrow keys turn it, + / − zoom and 0 resets;
 * hovering (or tapping) the surface shows the point's coordinates.
 *
 * Its own small projection on a canvas (painter's algorithm, a fixed light), no WebGL or three.js: from the `/math`
 * entry point. Not an M3 spec component.
 *
 * @slot trace Replaces the coordinates label: `{ x, y, z }`
 * @slot default Drawn over the plot (your own controls); the plot's gestures leave it alone
 * @event update:camera The camera after people orbit or zoom it (v-model:camera)
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import MPlotControls from './_MPlotControls.vue'
import { useLocale } from '../composables/useLocale'
import { compileMath } from '../composables/mathExpr'
import { niceStep, ticks, formatTick, formatCoord } from '../composables/_plotSampling'
import {
  DEFAULT_CAMERA, sampleSurface, sampleParametricSurface, projector, buildQuads, rampColor, shade, rgbString,
  pointInQuad, boxCorners, BOX_FACES, directionDepth, type Quad, type SurfaceMesh, type RGB,
} from '../composables/_plot3d'
import { resolveRgb, onThemeChange, fitCanvas } from '../composables/_canvasColors'
import { fastOutSlowIn } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<{
    /** z = f(x, y): an expression in x and y, or a function */
    fn?: Expr2
    /** A parametric surface of (u, v) instead of `fn` */
    surface?: Plot3DSurface
    /** x interval of `fn` */
    xRange?: [number, number]
    /** y interval of `fn` */
    yRange?: [number, number]
    /** u interval of `surface` (default 0..2π) */
    uRange?: [number, number]
    /** v interval of `surface` (default 0..π) */
    vRange?: [number, number]
    /** The z interval shown (`fn`); by default the values' own, trimmed when a few spikes dwarf the rest */
    zRange?: [number, number]
    /** Samples along each side of the grid (more is smoother and slower) */
    resolution?: number
    /** Filled and lit, or only the grid lines */
    mode?: 'shaded' | 'wireframe'
    /** Grid lines over the shaded surface */
    mesh?: boolean
    /** The color ramp from low to high: M3 roles (`primary`) or hex / rgb() colors */
    colors?: string[]
    /** Values for the expression's other names (`a`, `k`) */
    scope?: Record<string, number>
    /** The box's back walls with their grid and numbers */
    axes?: boolean
    xLabel?: string
    yLabel?: string
    zLabel?: string
    /** The camera (v-model:camera) */
    camera?: Plot3DCamera
    /** Where the camera starts when `camera` isn't bound, and what the reset button returns to */
    defaultCamera?: Plot3DCamera
    /** Orbit, zoom and keys; off for a fixed figure */
    interactive?: boolean
    /** What the mouse wheel does: zoom, or only zoom with Ctrl (default, so the page still scrolls) */
    wheel?: 'zoom' | 'ctrl'
    /** The zoom and reset buttons */
    controls?: boolean
    /** Coordinates of the point under the pointer (or a tap) */
    trace?: boolean
    /** Turns slowly until someone touches it (not with reduced motion) */
    autoRotate?: boolean
    /** Accessible description of the figure */
    ariaLabel?: string
  }>(),
  {
    xRange: () => [-3, 3],
    yRange: () => [-3, 3],
    uRange: () => [0, 2 * Math.PI],
    vRange: () => [0, Math.PI],
    resolution: 40,
    mode: 'shaded',
    mesh: true,
    colors: () => ['secondary', 'primary', 'tertiary'],
    axes: true,
    xLabel: 'x',
    yLabel: 'y',
    zLabel: 'z',
    interactive: true,
    wheel: 'ctrl',
    controls: true,
    trace: true,
  },
)

const emit = defineEmits<{ 'update:camera': [Plot3DCamera] }>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const W = ref(0)
const H = ref(0)
const error = ref('')

// ─── Surface ───
function compile2(e: Expr2, names: [string, string]): (a: number, b: number) => number {
  if (typeof e === 'function') return e
  const extra = Object.keys(props.scope ?? {})
  const values = extra.map((k) => props.scope![k]!)
  const c = compileMath(e, [...names, ...extra])
  return (a, b) => c(a, b, ...values)
}

const mesh = computed<SurfaceMesh | null>(() => {
  try {
    error.value = ''
    if (props.surface) {
      const s = props.surface
      return sampleParametricSurface(compile2(s.x, ['u', 'v']), compile2(s.y, ['u', 'v']), compile2(s.z, ['u', 'v']), props.uRange, props.vRange, props.resolution)
    }
    if (props.fn == null) return null
    return sampleSurface(compile2(props.fn, ['x', 'y']), props.xRange, props.yRange, props.resolution, props.zRange)
  } catch (e) {
    error.value = (e as Error).message
    return null
  }
})

// ─── Camera ───
const cam = shallowRef<Plot3DCamera>({ ...(props.camera ?? props.defaultCamera ?? DEFAULT_CAMERA) })
watch(() => props.camera, (c) => { if (c) { stopAnim(); cam.value = { ...c } } }, { deep: true })

const PITCH = Math.PI / 2 - 0.01
function setCam(c: Plot3DCamera, notify = true) {
  cam.value = { yaw: c.yaw, pitch: Math.max(-PITCH, Math.min(PITCH, c.pitch)), zoom: Math.max(0.3, Math.min(8, c.zoom)) }
  if (notify) emit('update:camera', { ...cam.value })
}

let anim = 0
function stopAnim() { if (anim) cancelAnimationFrame(anim); anim = 0 }
function animateCam(target: Plot3DCamera) {
  stopAnim()
  stopSpin()
  if (shouldReduceMotion()) return setCam(target)
  const from = { ...cam.value }
  // The short way round
  let dy = (target.yaw - from.yaw) % (2 * Math.PI)
  if (dy > Math.PI) dy -= 2 * Math.PI
  if (dy < -Math.PI) dy += 2 * Math.PI
  const t0 = performance.now()
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / 300)
    const e = fastOutSlowIn(p)
    setCam({ yaw: from.yaw + dy * e, pitch: from.pitch + (target.pitch - from.pitch) * e, zoom: from.zoom * (target.zoom / from.zoom) ** e }, p === 1)
    anim = p < 1 ? requestAnimationFrame(step) : 0
  }
  anim = requestAnimationFrame(step)
}
const reset = () => animateCam(props.defaultCamera ?? DEFAULT_CAMERA)
const zoomBy = (f: number) => animateCam({ ...cam.value, zoom: cam.value.zoom * f })

// Auto rotation: until the first touch
let spin = 0
let spinLast = 0
function stopSpin() { if (spin) cancelAnimationFrame(spin); spin = 0 }
function startSpin() {
  stopSpin()
  if (!props.autoRotate || shouldReduceMotion() || typeof requestAnimationFrame === 'undefined') return
  spinLast = performance.now()
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - spinLast) / 1000)
    spinLast = now
    cam.value = { ...cam.value, yaw: cam.value.yaw + dt * 0.35 }
    spin = requestAnimationFrame(step)
  }
  spin = requestAnimationFrame(step)
}
watch(() => props.autoRotate, (on) => (on ? startSpin() : stopSpin()))

// ─── Drawing ───
let quads: Quad[] = []
let frame = 0
function requestDraw() {
  if (frame || typeof requestAnimationFrame === 'undefined') return
  frame = requestAnimationFrame(() => { frame = 0; draw() })
}
watch([mesh, cam, W, H, () => props.mode, () => props.mesh, () => props.colors, () => props.axes], requestDraw)
onThemeChange(requestDraw)

function fontOf(): string {
  const family = root.value && typeof getComputedStyle !== 'undefined' ? getComputedStyle(root.value).fontFamily : ''
  return `11px ${family || 'sans-serif'}`
}

function draw() {
  const ctx = fitCanvas(canvas.value, W.value, H.value)
  const ms = mesh.value
  quads = []
  if (!ctx) return
  ctx.clearRect(0, 0, W.value, H.value)
  if (!ms) return
  const c = cam.value
  const project = projector(c, W.value, H.value)
  const el = root.value
  const grid = resolveRgb(el, 'outline-variant')
  const ink = resolveRgb(el, 'on-surface-variant')
  const bg = resolveRgb(el, 'surface-container-lowest')
  const stops: RGB[] = props.colors.map((col) => resolveRgb(el, col))
  const corners = boxCorners(ms.half)
  const P = corners.map(([x, y, z]) => project(x, y, z))

  // Back walls with their grid
  const tickSets = (['x', 'y', 'z'] as const).map((axis) => {
    const [lo, hi] = ms.bounds[axis]
    const step = niceStep(hi - lo, 4)
    return { lo, hi, step, values: ticks(lo, hi, step) }
  })
  const toBox = (axis: 0 | 1 | 2, v: number) => {
    const t = tickSets[axis]!
    const h = axis === 0 ? ms.half.x : axis === 1 ? ms.half.y : ms.half.z
    return ((v - t.lo) / (t.hi - t.lo || 1) * 2 - 1) * h
  }
  if (props.axes) {
    ctx.lineWidth = 1
    for (const face of BOX_FACES) {
      if (directionDepth(c, ...face.normal) <= 0) continue
      ctx.beginPath()
      face.corners.forEach((k, i) => (i ? ctx.lineTo(P[k]![0], P[k]![1]) : ctx.moveTo(P[k]![0], P[k]![1])))
      ctx.closePath()
      ctx.fillStyle = rgbString(grid, 0.12)
      ctx.fill()
      ctx.strokeStyle = rgbString(grid, 1)
      ctx.stroke()
      // Grid lines along the two axes in this wall
      const fixed = face.normal.findIndex((n) => n !== 0)
      const fixedV = face.normal[fixed]! * (fixed === 0 ? ms.half.x : fixed === 1 ? ms.half.y : ms.half.z)
      ctx.strokeStyle = rgbString(grid, 0.7)
      for (const axis of [0, 1, 2] as const) {
        if (axis === fixed) continue
        const other = ([0, 1, 2] as const).find((a) => a !== axis && a !== fixed)!
        const h = other === 0 ? ms.half.x : other === 1 ? ms.half.y : ms.half.z
        for (const v of tickSets[axis]!.values) {
          const a: [number, number, number] = [0, 0, 0], b: [number, number, number] = [0, 0, 0]
          a[fixed] = b[fixed] = fixedV
          a[axis] = b[axis] = toBox(axis, v)
          a[other] = -h; b[other] = h
          const pa = project(...a), pb = project(...b)
          ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke()
        }
      }
    }
  }

  // The surface, back to front
  quads = buildQuads(ms, c, project)
  const wire = props.mode === 'wireframe'
  ctx.lineJoin = 'round'
  for (const q of quads) {
    const base = rampColor(stops, q.t)
    const p = q.pts
    ctx.beginPath()
    ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.lineTo(p[6], p[7]); ctx.closePath()
    if (wire) {
      ctx.strokeStyle = rgbString(base, 0.9)
      ctx.lineWidth = 1
      ctx.stroke()
    } else {
      const lit = shade(base, q.light)
      ctx.fillStyle = rgbString(lit)
      ctx.fill()
      // A hairline of the same color closes the seams between quads; the mesh is a darker one
      ctx.strokeStyle = props.mesh ? rgbString(shade(base, q.light * 0.4), 0.55) : rgbString(lit)
      ctx.lineWidth = props.mesh ? 0.75 : 0.5
      ctx.stroke()
    }
  }

  // Numbers on the front edges of the floor, and up the leftmost vertical edge
  if (props.axes) {
    ctx.font = fontOf()
    ctx.lineWidth = 3
    ctx.strokeStyle = rgbString(bg)
    ctx.fillStyle = rgbString(ink)
    const label = (x: number, y: number, z: number, text: string, align: CanvasTextAlign = 'center', dx = 0) => {
      const [sx, sy] = project(x, y, z)
      ctx.textAlign = align
      ctx.textBaseline = 'middle'
      ctx.strokeText(text, sx + dx, sy)
      ctx.fillText(text, sx + dx, sy)
    }
    const zFloor = -ms.half.z
    // The floor edge along x sits at the y side facing the camera
    const ySide = directionDepth(c, 0, -1, 0) < 0 ? -1 : 1
    const xSide = directionDepth(c, -1, 0, 0) < 0 ? -1 : 1
    const out = 1.18
    for (const v of tickSets[0]!.values) label(toBox(0, v), ySide * ms.half.y * out, zFloor, formatTick(v, tickSets[0]!.step))
    for (const v of tickSets[1]!.values) label(xSide * ms.half.x * out, toBox(1, v), zFloor, formatTick(v, tickSets[1]!.step))
    label(0, ySide * ms.half.y * 1.42, zFloor, props.xLabel)
    label(xSide * ms.half.x * 1.42, 0, zFloor, props.yLabel)
    // The vertical edge furthest left on screen
    let best = 0
    for (let k = 0; k < 4; k++) if (P[k]![0] < P[best]![0]) best = k
    const [cx, cy] = corners[best]!
    for (const v of tickSets[2]!.values) label(cx, cy, toBox(2, v), formatTick(v, tickSets[2]!.step), 'right', -8)
    label(cx, cy, ms.half.z * 1.2, props.zLabel, 'right', -8)
  }
}

// ─── Size ───
let ro: ResizeObserver | null = null
onMounted(() => {
  const el = root.value!
  const measure = () => { W.value = el.clientWidth; H.value = el.clientHeight }
  measure()
  ro = new ResizeObserver(measure)
  ro.observe(el)
  el.addEventListener('wheel', onWheel, { passive: false })
  requestDraw()
  startSpin()
})
onBeforeUnmount(() => {
  ro?.disconnect()
  root.value?.removeEventListener('wheel', onWheel)
  stopAnim()
  stopSpin()
  if (frame) cancelAnimationFrame(frame)
})

// ─── Input ───
function onWheel(e: WheelEvent) {
  if (!props.interactive) return
  if (props.wheel === 'ctrl' && !e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  stopAnim(); stopSpin()
  const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
  setCam({ ...cam.value, zoom: cam.value.zoom * Math.exp(-delta * 0.002) })
}

function onKey(e: KeyboardEvent) {
  if (!props.interactive) return
  const step = 0.12
  const c = cam.value
  const map: Record<string, () => void> = {
    ArrowLeft: () => setCam({ ...c, yaw: c.yaw + step }),
    ArrowRight: () => setCam({ ...c, yaw: c.yaw - step }),
    ArrowUp: () => setCam({ ...c, pitch: c.pitch + step }),
    ArrowDown: () => setCam({ ...c, pitch: c.pitch - step }),
    '+': () => zoomBy(1.25), '=': () => zoomBy(1.25),
    '-': () => zoomBy(1 / 1.25), _: () => zoomBy(1 / 1.25),
    '0': reset, Home: reset,
  }
  const fn = map[e.key]
  if (fn) { e.preventDefault(); stopAnim(); stopSpin(); fn() }
}

interface TraceState { x: number; y: number; z: number; sx: number; sy: number }
const traceAt = ref<TraceState | null>(null)
const pointers = new Map<number, { x: number; y: number }>()
let moved = false
let downAt = { x: 0, y: 0 }
const dragging = ref(false)

function local(e: PointerEvent) {
  const r = root.value!.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function findTrace(px: number, py: number): TraceState | null {
  for (let i = quads.length - 1; i >= 0; i--) {
    const q = quads[i]!
    if (pointInQuad(q.pts, px, py)) return { x: q.center[0], y: q.center[1], z: q.center[2], sx: px, sy: py }
  }
  return null
}

function onPointerDown(e: PointerEvent) {
  if ((e.target as Element | null)?.closest?.('[data-plot-control]') || (e.pointerType === 'mouse' && e.button !== 0)) return
  const p = local(e)
  pointers.set(e.pointerId, p)
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  if (pointers.size === 1) { moved = false; downAt = p }
  stopAnim(); stopSpin()
}

function onPointerMove(e: PointerEvent) {
  const p = local(e)
  const prev = pointers.get(e.pointerId)
  if (!prev) {
    if (props.trace && e.pointerType !== 'touch') traceAt.value = findTrace(p.x, p.y)
    return
  }
  if (!moved && Math.hypot(p.x - downAt.x, p.y - downAt.y) < 4) return
  moved = true
  traceAt.value = null
  if (!props.interactive) return
  dragging.value = true
  if (pointers.size === 1) {
    setCam({ ...cam.value, yaw: cam.value.yaw - (p.x - prev.x) * 0.008, pitch: cam.value.pitch + (p.y - prev.y) * 0.008 })
  } else if (pointers.size === 2) {
    const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)![1]
    const d0 = Math.hypot(prev.x - other.x, prev.y - other.y)
    const d1 = Math.hypot(p.x - other.x, p.y - other.y)
    if (d0 > 0) setCam({ ...cam.value, zoom: cam.value.zoom * (d1 / d0) })
  }
  pointers.set(e.pointerId, p)
}

function onPointerUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)
  if (!pointers.size) {
    dragging.value = false
    if (!moved && props.trace) { const p = local(e); traceAt.value = findTrace(p.x, p.y) }
  }
}

const fmt = (v: number) => {
  const ms = mesh.value
  const span = ms ? Math.max(ms.bounds.x[1] - ms.bounds.x[0], ms.bounds.z[1] - ms.bounds.z[0]) : 1
  return formatCoord(v, span / 400)
}

const describe = computed(() => props.ariaLabel ?? (typeof props.fn === 'string' ? `z = ${props.fn}` : locale.plot3dLabel))

defineExpose({
  /** Back to the default camera, animated */
  reset,
  /** Zooms in (factor > 1) or out, animated */
  zoom: zoomBy,
  /** Turns the camera to these angles (radians), animated */
  showCamera: (c: Partial<Plot3DCamera>) => animateCam({ ...cam.value, ...c }),
})
</script>

<template>
  <div
    ref="root"
    class="m3-plot-3d m3-plot-surface"
    :class="[interactive ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : '']"
    :style="{ touchAction: interactive ? 'none' : 'pan-x pan-y' }"
    :tabindex="interactive ? 0 : undefined"
    role="group"
    :aria-label="describe"
    :aria-roledescription="locale.plot3dLabel"
    @keydown="onKey"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="traceAt = pointers.size ? traceAt : null"
  >
    <canvas ref="canvas" class="absolute inset-0 block size-full select-none" aria-hidden="true" />

    <div v-if="error" class="absolute inset-x-0 top-2 z-[1] mx-auto w-fit rounded-sm bg-error-container px-2 py-1 text-body-small text-on-error-container">{{ error }}</div>

    <div
      v-if="traceAt"
      class="pointer-events-none absolute z-[1] -translate-x-1/2"
      :style="{ left: `${Math.min(Math.max(traceAt.sx, 90), W - 90)}px`, top: `${traceAt.sy > 56 ? traceAt.sy - 44 : traceAt.sy + 16}px` }"
    >
      <slot name="trace" :x="traceAt.x" :y="traceAt.y" :z="traceAt.z">
        <div class="whitespace-nowrap rounded-sm bg-inverse-surface px-2 py-1 font-mono text-body-small text-inverse-on-surface shadow-elevation-2">
          ({{ fmt(traceAt.x) }}, {{ fmt(traceAt.y) }}, {{ fmt(traceAt.z) }})
        </div>
      </slot>
    </div>

    <MPlotControls v-if="controls && interactive" @zoom="zoomBy" @reset="reset" />

    <div class="contents" data-plot-control>
      <slot />
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-plot-surface.m3-plot-3d {
    height: 360px;
  }
}
</style>

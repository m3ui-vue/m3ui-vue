<script lang="ts">
/** A tool of the palette */
export type GeoTool =
  | 'move' | 'point' | 'segment' | 'line' | 'ray' | 'circle' | 'polygon'
  | 'intersect' | 'midpoint' | 'perpendicular' | 'parallel' | 'delete'

export const GEO_TOOLS: GeoTool[] = ['move', 'point', 'segment', 'line', 'ray', 'circle', 'polygon', 'intersect', 'midpoint', 'perpendicular', 'parallel', 'delete']
</script>

<script setup lang="ts">
/**
 * A dynamic geometry board, GeoGebra style: points, segments, lines, rays, circles and polygons, plus intersections,
 * midpoints, and perpendicular / parallel lines that stay true while you drag the free points they hang from. Pick a
 * tool in the palette and tap: tapping empty space makes a new point, tapping a point uses it. The construction is
 * plain JSON (v-model), so it can be saved, undone or built from code. The plane pans and zooms like MFunctionPlot;
 * a focused point moves with the arrow keys, Enter uses it for the current tool, Delete removes it, Escape cancels.
 *
 * SVG, no dependencies: from the `/math` entry point (with `solveGeometry`, the engine). Not an M3 spec component.
 *
 * @slot default Drawn over the board (your own controls); the board's gestures leave it alone
 * @event update:modelValue The construction after any change (v-model)
 * @event update:tool The tool picked in the palette (v-model:tool)
 * @event update:viewport The visible window, after any pan or zoom (v-model:viewport)
 * @event select The object tapped with the move tool (its id), or null
 */
import { computed, ref, watch } from 'vue'
import MPlotGrid from './_MPlotGrid.vue'
import MPlotControls from './_MPlotControls.vue'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { formatCoord, type PlotView } from '../composables/_plotSampling'
import { usePlotView, plotColor } from '../composables/_usePlotView'
import {
  solveGeometry, geoDependents, geoDistance, geoCrossings, polygonArea, nextGeoLabel, nextGeoId,
  type GeoObject, type GeoShape,
} from '../composables/geometry'
import { isRtl } from '../composables/_rtl'

const props = withDefaults(
  defineProps<{
    /** The construction (v-model) */
    modelValue?: GeoObject[]
    /** The current tool (v-model:tool) */
    tool?: GeoTool
    /** Which tools the palette offers, in order */
    tools?: GeoTool[]
    /** The palette at all (off: drive `tool` yourself, or show a fixed figure with the move tool) */
    toolbar?: boolean
    /** The hint for the current tool */
    hints?: boolean
    /** Objects' names */
    labels?: boolean
    /** Lengths of segments, radii of circles and areas of polygons beside their names */
    measure?: boolean
    /** Rounds new and dragged points to multiples of this (also the arrow keys' step, default 0.1) */
    snap?: number
    /** The visible window (v-model:viewport) */
    viewport?: PlotView
    /** Where the view starts and what the reset button returns to, when `viewport` isn't bound. Default x −8..8 */
    defaultViewport?: PlotView
    grid?: boolean
    axes?: boolean
    /** Editing at all; off for a fixed figure (pan and zoom still work) */
    editable?: boolean
    /** What the mouse wheel does: zoom, or only zoom with Ctrl (default, so the page still scrolls) */
    wheel?: 'zoom' | 'ctrl'
    controls?: boolean
    /** Accessible description of the figure */
    ariaLabel?: string
  }>(),
  {
    modelValue: () => [],
    tool: undefined,
    tools: () => GEO_TOOLS,
    toolbar: true,
    hints: true,
    labels: true,
    grid: true,
    axes: true,
    editable: true,
    wheel: 'ctrl',
    controls: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [GeoObject[]]
  'update:tool': [GeoTool]
  'update:viewport': [PlotView]
  select: [string | null]
}>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)

const { W, H, view, m, unitsPerPx, fit, stopAnim, animateTo, zoomAt, reset, handleKey, toPlot, local, pointers, panPinch } = usePlotView({
  root,
  viewport: () => props.viewport,
  defaultViewport: () => props.defaultViewport,
  equalAxes: () => true,
  interactive: () => true,
  wheel: () => props.wheel,
  onViewport: (v) => emit('update:viewport', v),
  fallback: () => ({ xMin: -8, xMax: 8, yMin: 0, yMax: 0 }),
})

// ─── State ───
const objects = ref<GeoObject[]>(props.modelValue)
watch(() => props.modelValue, (v) => { objects.value = v })
function commit(next: GeoObject[]) {
  objects.value = next
  emit('update:modelValue', next)
}

const toolState = ref<GeoTool>(props.tool ?? 'move')
watch(() => props.tool, (t) => { if (t) setTool(t, false) })
function setTool(t: GeoTool, notify = true) {
  toolState.value = t
  pending.value = []
  if (notify) emit('update:tool', t)
}
const tool = computed(() => (props.editable ? toolState.value : 'move'))

/** Objects picked so far for the current tool */
const pending = ref<string[]>([])
const selected = ref<string | null>(null)
const hover = ref<{ x: number; y: number } | null>(null)

const solution = computed(() => solveGeometry(objects.value))
const byId = computed(() => new Map(objects.value.map((o) => [o.id, o])))
const isFree = (o: GeoObject | undefined) => o?.type === 'point' && !o.fixed

// ─── Drawing ───
const snapV = (v: number) => (props.snap ? Math.round(v / props.snap) * props.snap : v)
const fmt = (v: number) => formatCoord(v, 0.01)

function lineEnds(s: Extract<GeoShape, { kind: 'line' }>): [number, number, number, number] {
  if (s.mode === 'segment') return [s.x1, s.y1, s.x2, s.y2]
  const v = view.value
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1
  const len = Math.hypot(dx, dy) || 1
  const reach = Math.hypot(v.xMax - v.xMin, v.yMax - v.yMin) + Math.hypot(s.x1 - (v.xMin + v.xMax) / 2, s.y1 - (v.yMin + v.yMax) / 2)
  const ux = (dx / len) * reach, uy = (dy / len) * reach
  return s.mode === 'ray' ? [s.x1, s.y1, s.x1 + ux, s.y1 + uy] : [s.x1 - ux, s.y1 - uy, s.x1 + ux, s.y1 + uy]
}

interface Drawn {
  id: string
  o: GeoObject
  s: GeoShape
  color: string
  label?: string
  lx: number
  ly: number
  d?: string
}

const DEFAULT_COLOR: Record<string, string> = { point: 'primary', polygon: 'tertiary' }

const drawn = computed(() => {
  const polys: Drawn[] = [], curves: Drawn[] = [], points: Drawn[] = []
  const M = m.value
  for (const o of objects.value) {
    const s = solution.value.get(o.id)
    if (!s || o.hidden) continue
    const color = plotColor(o.color ?? (o.type === 'point' ? 'primary' : s.kind === 'point' ? 'on-surface-variant' : DEFAULT_COLOR[o.type] ?? 'on-surface'), 0)
    let label = props.labels ? o.label : undefined
    if (props.measure && label) {
      if (o.type === 'segment' && s.kind === 'line') label += ` = ${fmt(Math.hypot(s.x2 - s.x1, s.y2 - s.y1))}`
      if (s.kind === 'circle') label += ` (r = ${fmt(s.r)})`
      if (s.kind === 'polygon') label += ` = ${fmt(polygonArea(s.points))}`
    }
    if (s.kind === 'point') {
      points.push({ id: o.id, o, s, color, label, lx: M.sx(s.x) + 9, ly: M.sy(s.y) - 9 })
    } else if (s.kind === 'line') {
      const [x1, y1, x2, y2] = lineEnds(s)
      const d = `M${M.sx(x1).toFixed(1)},${M.sy(y1).toFixed(1)}L${M.sx(x2).toFixed(1)},${M.sy(y2).toFixed(1)}`
      // Label near the defining points' middle, nudged off the line
      const mx = M.sx((s.x1 + s.x2) / 2), my = M.sy((s.y1 + s.y2) / 2)
      const len = Math.hypot(M.sx(s.x2) - M.sx(s.x1), M.sy(s.y2) - M.sy(s.y1)) || 1
      const nx = -(M.sy(s.y2) - M.sy(s.y1)) / len, ny = (M.sx(s.x2) - M.sx(s.x1)) / len
      curves.push({ id: o.id, o, s, color, label, lx: mx + nx * 12, ly: my + ny * 12, d })
    } else if (s.kind === 'circle') {
      curves.push({ id: o.id, o, s, color, label, lx: M.sx(s.cx + s.r * 0.72) + 6, ly: M.sy(s.cy + s.r * 0.72) - 6 })
    } else {
      const d = s.points.map(([x, y], i) => `${i ? 'L' : 'M'}${M.sx(x).toFixed(1)},${M.sy(y).toFixed(1)}`).join('') + 'Z'
      const cx = s.points.reduce((a, p) => a + p[0], 0) / s.points.length, cy = s.points.reduce((a, p) => a + p[1], 0) / s.points.length
      polys.push({ id: o.id, o, s, color, label, lx: M.sx(cx), ly: M.sy(cy), d })
    }
  }
  return { polys, curves, points }
})

const isMarked = (id: string) => pending.value.includes(id) || selected.value === id

/** What the current tool would make next, drawn from the picked point(s) to the pointer */
const preview = computed(() => {
  const h = hover.value
  if (!h || !pending.value.length) return ''
  const M = m.value
  const first = solution.value.get(pending.value[0]!)
  const last = solution.value.get(pending.value[pending.value.length - 1]!)
  const t = tool.value
  if ((t === 'segment' || t === 'line' || t === 'ray') && first?.kind === 'point') {
    const s = { kind: 'line' as const, x1: first.x, y1: first.y, x2: h.x, y2: h.y, mode: t }
    if (Math.hypot(h.x - first.x, h.y - first.y) < 1e-9) return ''
    const [x1, y1, x2, y2] = lineEnds(s)
    return `M${M.sx(x1)},${M.sy(y1)}L${M.sx(x2)},${M.sy(y2)}`
  }
  if (t === 'circle' && first?.kind === 'point') {
    const r = Math.hypot(h.x - first.x, h.y - first.y) / unitsPerPx.value
    return `M${M.sx(first.x) - r},${M.sy(first.y)}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0`
  }
  if (t === 'polygon' && last?.kind === 'point') {
    const pts = pending.value.map((id) => solution.value.get(id)).filter((s): s is Extract<GeoShape, { kind: 'point' }> => s?.kind === 'point')
    return pts.map((p, i) => `${i ? 'L' : 'M'}${M.sx(p.x)},${M.sy(p.y)}`).join('') + `L${M.sx(h.x)},${M.sy(h.y)}`
  }
  return ''
})

// ─── Hit testing ───
function hitAt(px: number, py: number, touch: boolean): string | null {
  const { x, y } = toPlot(px, py)
  const upp = unitsPerPx.value
  const pointR = (touch ? 22 : 12) * upp
  const curveR = (touch ? 14 : 7) * upp
  let best: string | null = null, bestD = pointR
  for (const p of drawn.value.points) {
    const d = geoDistance(p.s, x, y)
    if (d < bestD) { bestD = d; best = p.id }
  }
  if (best) return best
  bestD = curveR
  for (const c of drawn.value.curves) {
    const d = geoDistance(c.s, x, y)
    if (d < bestD) { bestD = d; best = c.id }
  }
  if (best) return best
  // Inside a polygon counts as picking it
  for (const p of [...drawn.value.polys].reverse()) {
    const s = p.s as Extract<GeoShape, { kind: 'polygon' }>
    let inside = false
    for (let i = 0, j = s.points.length - 1; i < s.points.length; j = i++) {
      const [xi, yi] = s.points[i]!, [xj, yj] = s.points[j]!
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
    if (inside || geoDistance(s, x, y) < curveR) return p.id
  }
  return null
}

// ─── Tools ───
/** A new object before it gets its id (and maybe a label) */
type NewGeo = GeoObject extends infer T ? (T extends GeoObject ? Omit<T, 'id' | 'label'> & { label?: string } : never) : never

const POINT_TOOLS = new Set<GeoTool>(['segment', 'line', 'ray', 'circle', 'midpoint', 'polygon'])
const isLine = (id: string) => solution.value.get(id)?.kind === 'line'
const isPointObj = (id: string) => solution.value.get(id)?.kind === 'point'

/** Uses an object (or a new point at `at`) for the current tool */
function apply(hit: string | null, at: { x: number; y: number } | null) {
  const t = tool.value
  let next = objects.value.slice()
  const newPoint = (): string => {
    const id = nextGeoId(next, 'P')
    next.push({ id, type: 'point', x: snapV(at!.x), y: snapV(at!.y), label: nextGeoLabel(next, 'point') })
    return id
  }
  const add = (o: NewGeo, prefix = 'o', point = false) => {
    const id = nextGeoId(next, prefix)
    next.push({ ...o, id, label: o.label ?? nextGeoLabel(next, point ? 'point' : 'other') } as GeoObject)
    return id
  }

  if (t === 'move') {
    selected.value = hit
    emit('select', hit)
    return
  }
  if (t === 'delete') {
    if (!hit) return
    const gone = geoDependents(next, hit)
    commit(next.filter((o) => !gone.has(o.id)))
    return
  }
  if (t === 'point') {
    if (hit && isPointObj(hit)) { selected.value = hit; return }
    if (!at) return
    newPoint()
    commit(next)
    return
  }
  if (POINT_TOOLS.has(t)) {
    // A segment tapped with the midpoint tool: its middle at once
    if (t === 'midpoint' && !pending.value.length && hit && byId.value.get(hit)?.type === 'segment') {
      const seg = byId.value.get(hit) as Extract<GeoObject, { points: [string, string] }>
      add({ type: 'midpoint', of: seg.points }, 'M', true)
      commit(next)
      return
    }
    let id: string | null = hit && isPointObj(hit) ? hit : null
    if (!id) { if (!at) return; id = newPoint() }
    const picked = pending.value
    if (t === 'polygon') {
      if (picked.length >= 3 && id === picked[0]) {
        add({ type: 'polygon', points: [...picked] }, 'poly')
        pending.value = []
      } else if (!picked.includes(id)) {
        pending.value = [...picked, id]
      }
      commit(next)
      return
    }
    if (picked.length === 1 && picked[0] !== id) {
      const [a] = picked
      if (t === 'circle') add({ type: 'circle', center: a!, through: id }, 'c')
      else if (t === 'midpoint') add({ type: 'midpoint', of: [a!, id] }, 'M', true)
      else add({ type: t as 'segment' | 'line' | 'ray', points: [a!, id] }, t === 'segment' ? 's' : t === 'ray' ? 'r' : 'l')
      pending.value = []
    } else {
      pending.value = [id]
    }
    commit(next)
    return
  }
  if (t === 'intersect') {
    const s = hit ? solution.value.get(hit) : undefined
    if (!hit || !s || (s.kind !== 'line' && s.kind !== 'circle')) return
    if (!pending.value.length || pending.value[0] === hit) { pending.value = [hit]; return }
    const a = pending.value[0]!
    const n = geoCrossings(solution.value.get(a)!, s)
    for (let k = 0; k < n; k++) add({ type: 'intersection', of: [a, hit], index: k as 0 | 1 }, 'I', true)
    pending.value = []
    commit(next)
    return
  }
  if (t === 'perpendicular' || t === 'parallel') {
    let id = hit
    if (!id || (!isLine(id) && !isPointObj(id))) { if (!at) return; id = newPoint() }
    const picked = [...pending.value, id]
    const line = picked.find(isLine)
    const point = picked.find((p) => isPointObj(p) || !solution.value.has(p))
    if (line && point) {
      add({ type: t, line, point }, 'l')
      pending.value = []
    } else {
      // Keep at most one of each kind
      pending.value = [id]
    }
    commit(next)
  }
}

function cancel() {
  if (pending.value.length) {
    pending.value = []
    return true
  }
  if (selected.value) { selected.value = null; emit('select', null); return true }
  return false
}

// ─── Input ───
let moved = false
let downAt = { x: 0, y: 0 }
let dragId: string | null = null
const panning = ref(false)

function onPointerDown(e: PointerEvent) {
  if ((e.target as Element | null)?.closest?.('[data-plot-control]') || (e.pointerType === 'mouse' && e.button !== 0)) return
  const p = local(e)
  dragId = null
  if (props.editable && tool.value !== 'delete') {
    const hit = hitAt(p.x, p.y, e.pointerType === 'touch')
    if (hit && isFree(byId.value.get(hit))) dragId = hit
  }
  pointers.set(e.pointerId, p)
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  if (pointers.size === 1) { moved = false; downAt = p }
  else dragId = null
  stopAnim()
}

function onPointerMove(e: PointerEvent) {
  const p = local(e)
  if (e.pointerType !== 'touch') hover.value = toPlot(p.x, p.y)
  if (!pointers.has(e.pointerId)) return
  if (!moved && Math.hypot(p.x - downAt.x, p.y - downAt.y) < (e.pointerType === 'touch' ? 8 : 4)) return
  moved = true
  if (dragId) {
    pointers.set(e.pointerId, p)
    const q = toPlot(p.x, p.y)
    movePoint(dragId, q.x, q.y)
    return
  }
  panning.value = true
  panPinch(e.pointerId, p)
  pointers.set(e.pointerId, p)
}

function onPointerUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)
  if (pointers.size) return
  panning.value = false
  if (!moved) {
    const p = local(e)
    const hit = hitAt(p.x, p.y, e.pointerType === 'touch')
    apply(hit, toPlot(p.x, p.y))
  }
  dragId = null
}

function movePoint(id: string, x: number, y: number) {
  const next = objects.value.map((o) => (o.id === id && o.type === 'point' ? { ...o, x: snapV(x), y: snapV(y) } : o))
  commit(next)
}

function onBoardKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { if (cancel()) { e.preventDefault(); e.stopPropagation() } return }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected.value && props.editable) {
    e.preventDefault()
    const gone = geoDependents(objects.value, selected.value)
    selected.value = null
    commit(objects.value.filter((o) => !gone.has(o.id)))
    return
  }
  handleKey(e)
}

/** A focused point: arrows move it (Shift: ten times), Enter / Space use it for the tool, Delete removes it */
function onPointKey(e: KeyboardEvent, id: string) {
  const o = byId.value.get(id)
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
  if (d && o?.type === 'point' && isFree(o) && props.editable) {
    e.preventDefault(); e.stopPropagation()
    const step = (props.snap || 0.1) * (e.shiftKey ? 10 : 1)
    movePoint(id, o.x + d[0]! * step, o.y + d[1]! * step)
    return
  }
  if ((e.key === 'Enter' || e.key === ' ') && props.editable) {
    e.preventDefault(); e.stopPropagation()
    apply(id, null)
    return
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault(); e.stopPropagation()
    selected.value = id
    onBoardKey(e)
  }
}

// ─── Palette ───
const ICONS: Record<GeoTool, string> = {
  move: 'arrow_selector_tool', point: 'fiber_manual_record', segment: 'horizontal_rule', line: 'linear_scale',
  ray: 'call_made', circle: 'circle', polygon: 'pentagon', intersect: 'join', midpoint: 'adjust',
  perpendicular: 'square_foot', parallel: 'drag_handle', delete: 'delete',
}
const toolName = (t: GeoTool) => ({
  move: locale.geometryMove, point: locale.geometryPoint, segment: locale.geometrySegment, line: locale.geometryLine,
  ray: locale.geometryRay, circle: locale.geometryCircle, polygon: locale.geometryPolygon,
  intersect: locale.geometryIntersect, midpoint: locale.geometryMidpoint, perpendicular: locale.geometryPerpendicular,
  parallel: locale.geometryParallel, delete: locale.geometryDelete,
})[t]
const hint = computed(() => ({
  move: locale.geometryHintMove, point: locale.geometryHintPoint, segment: locale.geometryHintTwoPoints,
  line: locale.geometryHintTwoPoints, ray: locale.geometryHintTwoPoints, midpoint: locale.geometryHintTwoPoints,
  circle: locale.geometryHintCircle, polygon: locale.geometryHintPolygon, intersect: locale.geometryHintIntersect,
  perpendicular: locale.geometryHintThrough, parallel: locale.geometryHintThrough, delete: locale.geometryHintDelete,
})[tool.value])

/** Roving focus in the palette: arrows (mirrored in RTL), Home, End */
function onPaletteKey(e: KeyboardEvent) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
  if (!keys.includes(e.key)) return
  e.preventDefault()
  e.stopPropagation()
  const list = props.tools
  const i = list.indexOf(toolState.value)
  const fwd = isRtl(e.currentTarget as Element) ? e.key === 'ArrowLeft' : e.key === 'ArrowRight'
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (fwd ? 1 : -1) + list.length) % list.length
  setTool(list[j]!)
  const btns = (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button')
  btns[j]?.focus()
}

const pointAria = (d: Drawn) => locale.geometryPointAt
  .replace('{label}', d.o.label ?? '')
  .replace('{x}', fmt((d.s as { x: number }).x))
  .replace('{y}', fmt((d.s as { y: number }).y))

const describe = computed(() => props.ariaLabel ?? locale.geometryLabel)

defineExpose({
  zoom: (factor: number) => zoomAt(factor, undefined, undefined, true),
  reset,
  showViewport: (v: PlotView) => animateTo(fit(v)),
  /** Where every object is, as solved */
  solution,
  /** Drops what the current tool has picked so far */
  cancel,
})
</script>

<template>
  <div
    ref="root"
    class="m3-geometry-board m3-plot-surface"
    :class="[panning ? 'cursor-grabbing' : tool === 'move' ? 'cursor-default' : 'cursor-crosshair']"
    style="touch-action: none"
    tabindex="0"
    role="application"
    :aria-label="describe"
    :aria-roledescription="locale.geometryLabel"
    @keydown="onBoardKey"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="hover = null"
  >
    <svg v-if="W && H" class="absolute inset-0 block select-none" :width="W" :height="H" :viewBox="`0 0 ${W} ${H}`">
      <MPlotGrid :view="view" :m="m" :W="W" :H="H" :grid="grid" :axes="axes" />

      <g v-for="d in drawn.polys" :key="d.id">
        <path :d="d.d" :fill="d.color" :fill-opacity="isMarked(d.id) ? 0.3 : 0.16" :stroke="d.color" :stroke-width="isMarked(d.id) ? 3 : 2" stroke-linejoin="round" />
      </g>

      <g v-for="d in drawn.curves" :key="d.id">
        <template v-if="d.s.kind === 'circle'">
          <circle v-if="isMarked(d.id)" :cx="m.sx(d.s.cx)" :cy="m.sy(d.s.cy)" :r="d.s.r / unitsPerPx" fill="none" class="m3-geo-halo" />
          <circle :cx="m.sx(d.s.cx)" :cy="m.sy(d.s.cy)" :r="d.s.r / unitsPerPx" fill="none" :stroke="d.color" stroke-width="2" />
        </template>
        <template v-else>
          <path v-if="isMarked(d.id)" :d="d.d" class="m3-geo-halo" />
          <path :d="d.d" :stroke="d.color" stroke-width="2" stroke-linecap="round" :stroke-dasharray="d.o.type === 'perpendicular' || d.o.type === 'parallel' ? '7 4' : undefined" />
        </template>
      </g>

      <path v-if="preview" :d="preview" fill="none" class="m3-geo-preview" />

      <g v-for="d in drawn.points" :key="d.id">
        <circle v-if="isMarked(d.id)" :cx="m.sx((d.s as any).x)" :cy="m.sy((d.s as any).y)" r="11" class="m3-geo-halo-dot" />
        <circle
          :cx="m.sx((d.s as any).x)"
          :cy="m.sy((d.s as any).y)"
          :r="isFree(d.o) ? 5.5 : 4.5"
          :fill="d.color"
          class="m3-geo-dot"
        />
        <circle
          :cx="m.sx((d.s as any).x)"
          :cy="m.sy((d.s as any).y)"
          r="14"
          fill="transparent"
          :data-geo-point="d.id"
          class="m3-geo-hit"
          :class="isFree(d.o) && editable ? 'cursor-grab' : ''"
          tabindex="0"
          role="button"
          :aria-label="pointAria(d)"
          :aria-pressed="isMarked(d.id)"
          @keydown="onPointKey($event, d.id)"
        />
      </g>

      <g class="m3-geo-labels" aria-hidden="true">
        <text v-for="d in [...drawn.polys, ...drawn.curves, ...drawn.points].filter((x) => x.label)" :key="'l' + d.id" :x="d.lx" :y="d.ly" class="m3-plot-point-label" :text-anchor="d.s.kind === 'polygon' ? 'middle' : 'start'">{{ d.label }}</text>
      </g>
    </svg>

    <div
      v-if="toolbar && editable"
      class="m3-geo-palette absolute inset-x-2 top-2 z-[1] flex w-fit max-w-[calc(100%-1rem)] gap-0.5 overflow-x-auto rounded-full bg-surface-container p-1 shadow-elevation-1"
      role="toolbar"
      :aria-label="locale.geometryTools"
      data-plot-control
      @keydown="onPaletteKey"
    >
      <MIconButton
        v-for="t in tools"
        :key="t"
        :icon="ICONS[t]"
        size="sm"
        :checked="tool === t"
        :aria-label="toolName(t)"
        :title="toolName(t)"
        :tabindex="tool === t ? 0 : -1"
        @update:checked="setTool(t)"
      />
    </div>

    <div v-if="hints && editable" class="pointer-events-none absolute bottom-2 start-2 z-[1] max-w-[calc(100%-4.5rem)] rounded-sm bg-inverse-surface/90 px-2 py-1 text-body-small text-inverse-on-surface" aria-live="polite">
      {{ hint }}
    </div>

    <MPlotControls v-if="controls" @zoom="(f) => zoomAt(f, undefined, undefined, true)" @reset="reset" />

    <div class="contents" data-plot-control>
      <slot />
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-plot-surface.m3-geometry-board {
    height: 420px;
  }
}
.m3-geo-palette {
  scrollbar-width: none;
}
.m3-geo-dot {
  stroke: var(--color-surface-container-lowest);
  stroke-width: 2;
}
.m3-geo-halo {
  fill: none;
  stroke: var(--color-secondary);
  stroke-opacity: 0.35;
  stroke-width: 8;
  stroke-linecap: round;
}
.m3-geo-halo-dot {
  fill: var(--color-secondary);
  fill-opacity: 0.3;
}
.m3-geo-preview {
  stroke: var(--color-secondary);
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
}
.m3-geo-hit:focus-visible {
  outline: none;
  stroke: var(--color-secondary);
  stroke-width: 2;
}
</style>

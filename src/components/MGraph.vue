<script setup lang="ts">
/**
 * A graph in the graph-theory sense: nodes and edges, directed or not, weighted or not, laid out by force
 * (springy: neighbors follow a dragged node), on a circle, in layers or as a tree (MFlow's layouts), or where you put
 * them. Nodes drag (and move with the arrow keys once focused); `highlight` marks a path (see `graphShortestPath`);
 * the view pans, pinches and zooms like MFlow's.
 *
 * SVG, no dependencies: from the `/math` entry point. For node editors with ports and HTML nodes, use MFlow. Not an
 * M3 spec component.
 *
 * @slot node Replaces a node's label: `{ node, highlighted, selected }` (drawn inside an SVG foreignObject)
 * @slot default Drawn over the graph (your own controls); its gestures leave it alone
 * @event update:nodes The nodes with their positions, after a layout or a drag (v-model:nodes)
 * @event update:selected The node picked by a click, tap or Enter (v-model:selected), or null
 * @event node-click A node was clicked or tapped (or Enter on it): its id
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import MPlotControls from './_MPlotControls.vue'
import { useLocale } from '../composables/useLocale'
import { useZoomPan } from '../composables/_useZoomPan'
import { arrowPath } from '../composables/flowPaths'
import { layoutLayered, layoutTree } from '../composables/flowLayout'
import { layoutCircular, layoutForce, graphDegrees, type GraphEdge, type GraphNode, type GraphPositions } from '../composables/graph'
import { plotColor } from '../composables/_usePlotView'
import type { FlowEdge, FlowNode } from '../composables/useFlow'

const props = withDefaults(
  defineProps<{
    nodes?: GraphNode[]
    edges?: GraphEdge[]
    /** Arrows on every edge (an edge's own `directed` wins) */
    directed?: boolean
    /** Where nodes go: `force` (default), `circular`, `layered` / `tree` (top to bottom, from MFlow), or `none` (their x / y) */
    layout?: 'force' | 'circular' | 'layered' | 'tree' | 'none'
    /** Show each edge's weight (or label) on it; default: when any edge has one */
    weights?: boolean
    /** Node radius, px */
    nodeRadius?: number
    /** Ideal edge length for the force layout, px */
    distance?: number
    /** Nodes (ids, in order: a path) to highlight, with the edges between consecutive ones; the rest fades */
    highlight?: string[]
    /** The selected node (v-model:selected) */
    selected?: string | null
    /** Nodes can be dragged */
    draggable?: boolean
    /** Pan and zoom */
    zoomable?: boolean
    /** What the mouse wheel does: pan, zoom, or scroll the page (Ctrl + wheel always zooms) */
    wheel?: 'pan' | 'zoom' | 'page'
    controls?: boolean
    /** Accessible description of the figure */
    ariaLabel?: string
  }>(),
  {
    nodes: () => [],
    edges: () => [],
    layout: 'force',
    weights: undefined,
    nodeRadius: 20,
    distance: 110,
    highlight: () => [],
    selected: null,
    draggable: true,
    zoomable: true,
    wheel: 'page',
    controls: true,
  },
)

const emit = defineEmits<{
  'update:nodes': [GraphNode[]]
  'update:selected': [string | null]
  'node-click': [string]
}>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)
const content = ref<SVGGElement | null>(null)

// ─── Positions ───
const pos = shallowRef<GraphPositions>({})

function computeLayout(): GraphPositions {
  const ns = props.nodes
  const own = (n: GraphNode) => n.x != null && n.y != null
  if (props.layout === 'none') {
    // Nodes without a place go on a circle
    const circle = layoutCircular(ns, { spacing: props.distance })
    return Object.fromEntries(ns.map((n) => [n.id, own(n) ? { x: n.x!, y: n.y! } : circle[n.id]!]))
  }
  if (props.layout === 'circular') return layoutCircular(ns, { spacing: props.distance })
  if (props.layout === 'layered' || props.layout === 'tree') {
    const d = props.nodeRadius * 2
    const flowNodes: FlowNode[] = ns.map((n) => ({ id: n.id, position: { x: 0, y: 0 }, width: d, height: d }))
    const flowEdges: FlowEdge[] = props.edges.map((e, i) => ({ id: `e${i}`, source: e.source, target: e.target }))
    const sizes = new Map(ns.map((n) => [n.id, { width: d, height: d }]))
    const opts = { sizes, direction: 'TB' as const, gap: props.distance * 0.45, levelGap: props.distance * 0.7 }
    const r = props.layout === 'tree' ? layoutTree(flowNodes, flowEdges, opts) : layoutLayered(flowNodes, flowEdges, opts)
    // Top-left corners → centers
    return Object.fromEntries(ns.map((n) => [n.id, r[n.id] ? { x: r[n.id]!.x + props.nodeRadius, y: r[n.id]!.y + props.nodeRadius } : { x: 0, y: 0 }]))
  }
  return layoutForce(ns, props.edges, { distance: props.distance })
}

// Laid out again only when the graph's shape changes, not when a drag writes positions back
const shapeKey = computed(() => `${props.layout}|${props.nodes.map((n) => n.id).join(',')}|${props.edges.map((e) => `${e.source}>${e.target}`).join(',')}`)
function relayout(notify: boolean) {
  pos.value = computeLayout()
  if (notify && props.layout !== 'none') emitNodes()
  if (!mounted) return
  // The first layout fits at once (the view is still untouched); a later one glides to the new extent
  if (first) { first = false; zp.refresh() } else zp.fit()
}
let first = true
watch(shapeKey, () => relayout(true))
// Positions given for nodes the layout keeps (`none`, or `fixed` ones) follow the prop
watch(() => props.nodes, (ns) => {
  let changed = false
  const next = { ...pos.value }
  for (const n of ns) {
    if ((props.layout === 'none' || n.fixed) && n.x != null && n.y != null && (next[n.id]?.x !== n.x || next[n.id]?.y !== n.y)) {
      next[n.id] = { x: n.x, y: n.y }
      changed = true
    }
  }
  if (changed) pos.value = next
}, { deep: true })

function emitNodes() {
  emit('update:nodes', props.nodes.map((n) => ({ ...n, x: round(pos.value[n.id]?.x ?? 0), y: round(pos.value[n.id]?.y ?? 0) })))
}
const round = (v: number) => Math.round(v * 10) / 10

// ─── View ───
function contentRect() {
  const ps = Object.values(pos.value)
  if (!ps.length) return null
  const r = props.nodeRadius + 8
  const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y)
  let x = Math.min(...xs) - r, y = Math.min(...ys) - r
  let width = Math.max(...xs) + r - x, height = Math.max(...ys) + r - y
  // At least a few nodes' worth, so fitting a small graph doesn't blow it up
  const minW = props.nodeRadius * 14, minH = props.nodeRadius * 9
  if (width < minW) { x -= (minW - width) / 2; width = minW }
  if (height < minH) { y -= (minH - height) / 2; height = minH }
  return { x, y, width, height }
}

let mounted = false
const zp = useZoomPan({
  el: root,
  contentRect,
  // An SVG group, written here rather than by the composable (which takes an HTML element)
  onChange: (vp) => { content.value?.setAttribute('transform', `translate(${vp.x} ${vp.y}) scale(${vp.zoom})`) },
  minZoom: () => 0.2,
  maxZoom: () => 4,
  wheel: () => props.wheel,
  enabled: () => props.zoomable,
  home: () => 'fit',
  fitPadding: () => 24,
  canStart: (e) => !(e.target as Element | null)?.closest?.('[data-graph-node]'),
})

onMounted(() => {
  mounted = true
  relayout(props.layout !== 'none' && props.nodes.some((n) => n.x == null || n.y == null))
})

// ─── Edges ───
const r = computed(() => props.nodeRadius)
const showWeights = computed(() => props.weights ?? props.edges.some((e) => e.weight != null || e.label != null))
const hiNodes = computed(() => new Set(props.highlight))
const hiEdges = computed(() => {
  const s = new Set<string>()
  for (let i = 1; i < props.highlight.length; i++) {
    s.add(`${props.highlight[i - 1]}>${props.highlight[i]}`)
  }
  return s
})
const dimmed = computed(() => props.highlight.length > 0)

const edgeShapes = computed(() => {
  const P = pos.value
  const R = r.value
  const pairs = new Set(props.edges.map((e) => `${e.source}>${e.target}`))
  return props.edges.map((e, i) => {
    const a = P[e.source], b = P[e.target]
    if (!a || !b) return null
    const directed = e.directed ?? props.directed
    const hi = hiEdges.value.has(`${e.source}>${e.target}`) || (!directed && hiEdges.value.has(`${e.target}>${e.source}`))
    const color = e.color ? plotColor(e.color, 0) : hi ? 'var(--color-primary)' : 'var(--color-outline)'
    const text = e.label ?? (e.weight != null ? String(e.weight) : '')
    if (e.source === e.target) {
      // A loop above the node
      const lr = R * 0.75
      const cx = a.x, cy = a.y - R - lr * 0.6
      const d = `M${a.x - R * 0.55},${a.y - R * 0.8} A${lr},${lr} 0 1 1 ${a.x + R * 0.55},${a.y - R * 0.8}`
      const head = directed ? arrowPath(a.x + R * 0.55, a.y - R * 0.8, Math.PI * 0.6, 9, true) : ''
      return { i, d, head, color, hi, text, lx: cx, ly: cy - lr - 4 }
    }
    const dx = b.x - a.x, dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len, uy = dy / len
    // Both directions present: bend each to its own side so both show
    const bend = directed && pairs.has(`${e.target}>${e.source}`) ? 0.22 : 0
    if (!bend) {
      const x1 = a.x + ux * R, y1 = a.y + uy * R
      const x2 = b.x - ux * (R + (directed ? 2 : 0)), y2 = b.y - uy * (R + (directed ? 2 : 0))
      const head = directed ? arrowPath(x2, y2, Math.atan2(uy, ux), 10, true) : ''
      return { i, d: `M${x1},${y1}L${x2},${y2}`, head, color, hi, text, lx: (a.x + b.x) / 2, ly: (a.y + b.y) / 2 }
    }
    // Quadratic curve through a control point off the middle; the ends leave the circles along the curve
    const mx = (a.x + b.x) / 2 - uy * len * bend, my = (a.y + b.y) / 2 + ux * len * bend
    const sa = Math.atan2(my - a.y, mx - a.x), sb = Math.atan2(my - b.y, mx - b.x)
    const x1 = a.x + Math.cos(sa) * R, y1 = a.y + Math.sin(sa) * R
    const x2 = b.x + Math.cos(sb) * (R + 2), y2 = b.y + Math.sin(sb) * (R + 2)
    const head = arrowPath(x2, y2, sb + Math.PI, 10, true)
    return { i, d: `M${x1},${y1}Q${mx},${my} ${x2},${y2}`, head, color, hi, text, lx: (a.x + 2 * mx + b.x) / 4, ly: (a.y + 2 * my + b.y) / 4 }
  }).filter((x): x is NonNullable<typeof x> => !!x)
})

const degrees = computed(() => graphDegrees(props.nodes, props.edges))

// ─── Selection ───
const sel = ref<string | null>(props.selected)
watch(() => props.selected, (s) => { sel.value = s })
function pick(id: string | null) {
  sel.value = id
  emit('update:selected', id)
  if (id) emit('node-click', id)
}

// ─── Dragging nodes (the force layout keeps relaxing around the dragged one) ───
let drag: { id: string; pointerId: number; dx: number; dy: number; moved: boolean; sx: number; sy: number } | null = null
const draggingId = ref<string | null>(null)
let relax = 0

function relaxStep(pinned: string) {
  if (props.layout !== 'force') return
  pos.value = layoutForce(props.nodes, props.edges, { distance: props.distance, initial: pos.value, pinned: new Set([pinned]), iterations: 2, temperature: 6 })
}

function onNodeDown(e: PointerEvent, id: string) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  e.stopPropagation()
  const p = zp.toContent(e.clientX, e.clientY)
  const c = pos.value[id]!
  drag = { id, pointerId: e.pointerId, dx: c.x - p.x, dy: c.y - p.y, moved: false, sx: e.clientX, sy: e.clientY }
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
}

function onNodeMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (e.pointerType === 'touch' ? 8 : 4)) return
  if (!props.draggable) return
  drag.moved = true
  draggingId.value = drag.id
  const p = zp.toContent(e.clientX, e.clientY)
  pos.value = { ...pos.value, [drag.id]: { x: p.x + drag.dx, y: p.y + drag.dy } }
  const id = drag.id
  if (!relax) relax = requestAnimationFrame(() => { relax = 0; relaxStep(id) })
}

function onNodeUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return
  const d = drag
  drag = null
  draggingId.value = null
  if (d.moved) emitNodes()
  else pick(d.id)
}

function onNodeKey(e: KeyboardEvent, id: string) {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(id); return }
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  if (!d || !props.draggable) return
  e.preventDefault()
  const step = e.shiftKey ? 50 : 10
  const c = pos.value[id]!
  pos.value = { ...pos.value, [id]: { x: c.x + d[0]! * step, y: c.y + d[1]! * step } }
  emitNodes()
}

onBeforeUnmount(() => { if (relax) cancelAnimationFrame(relax) })

const nodeAria = (n: GraphNode) => locale.graphNodeAt.replace('{label}', n.label ?? n.id).replace('{degree}', String(degrees.value[n.id] ?? 0))
const describe = computed(() => props.ariaLabel ?? locale.graphLabel)

defineExpose({
  /** Fits the whole graph in view, animated */
  fit: () => zp.fit(),
  zoom: (factor: number) => zp.zoomBy(factor),
  /** Runs the layout again from scratch */
  relayout: () => relayout(true),
})
</script>

<template>
  <div
    ref="root"
    class="m3-graph"
    :class="draggingId ? 'cursor-grabbing' : ''"
    tabindex="0"
    role="group"
    :aria-label="describe"
    :aria-roledescription="locale.graphLabel"
  >
    <svg class="absolute inset-0 block size-full select-none">
      <g ref="content">
        <g v-for="s in edgeShapes" :key="'e' + s.i" :opacity="dimmed && !s.hi ? 0.35 : 1">
          <path :d="s.d" fill="none" :stroke="s.color" :stroke-width="s.hi ? 3.5 : 2" stroke-linecap="round" />
          <path v-if="s.head" :d="s.head" :fill="s.color" :stroke="s.color" stroke-width="1" stroke-linejoin="round" />
          <text v-if="showWeights && s.text" :x="s.lx" :y="s.ly" dy="0.35em" text-anchor="middle" class="m3-graph-weight" :class="{ 'm3-graph-weight-hi': s.hi }">{{ s.text }}</text>
        </g>
        <g
          v-for="n in nodes"
          :key="n.id"
          :transform="`translate(${pos[n.id]?.x ?? 0} ${pos[n.id]?.y ?? 0})`"
          :opacity="dimmed && !hiNodes.has(n.id) ? 0.4 : 1"
          class="m3-graph-node"
          :class="[draggable ? 'cursor-grab' : 'cursor-pointer', { 'is-hi': hiNodes.has(n.id), 'is-selected': sel === n.id }]"
          :style="n.color ? { '--m3-graph-node': plotColor(n.color, 0) } : undefined"
          data-graph-node
          data-zoom-pan-ignore
          tabindex="0"
          role="button"
          :aria-label="nodeAria(n)"
          :aria-pressed="sel === n.id"
          @pointerdown="onNodeDown($event, n.id)"
          @pointermove="onNodeMove"
          @pointerup="onNodeUp"
          @pointercancel="onNodeUp"
          @keydown="onNodeKey($event, n.id)"
        >
          <circle v-if="sel === n.id" :r="r + 5" class="m3-graph-ring" />
          <circle :r="r" class="m3-graph-disc" />
          <foreignObject v-if="$slots.node" :x="-r" :y="-r" :width="2 * r" :height="2 * r">
            <div class="flex size-full items-center justify-center">
              <slot name="node" :node="n" :highlighted="hiNodes.has(n.id)" :selected="sel === n.id" />
            </div>
          </foreignObject>
          <text v-else dy="0.35em" text-anchor="middle" class="m3-graph-label">{{ n.label ?? n.id }}</text>
        </g>
      </g>
    </svg>

    <MPlotControls v-if="controls && zoomable" @zoom="(f) => zp.zoomBy(f)" @reset="zp.fit()" />

    <div class="contents" data-zoom-pan-ignore>
      <slot />
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-graph {
    position: relative;
    height: 360px;
    overflow: hidden;
    touch-action: none;
    border-radius: var(--radius-lg, 16px);
    background-color: var(--color-surface-container-lowest);
    outline: 1px solid var(--color-outline-variant);
    outline-offset: -1px;
  }
  .m3-graph:focus-visible {
    outline: 2px solid var(--color-secondary);
    outline-offset: 2px;
  }
}
.m3-graph-node {
  --m3-graph-node: var(--color-primary-container);
  outline: none;
}
.m3-graph-disc {
  fill: var(--m3-graph-node);
  stroke: var(--color-surface-container-lowest);
  stroke-width: 2;
  transition: fill 150ms;
}
.m3-graph-label {
  fill: var(--color-on-primary-container);
  font-size: 13px;
  font-weight: 500;
  pointer-events: none;
}
.m3-graph-node.is-hi .m3-graph-disc {
  fill: var(--color-primary);
}
.m3-graph-node.is-hi .m3-graph-label {
  fill: var(--color-on-primary);
}
.m3-graph-ring {
  fill: none;
  stroke: var(--color-secondary);
  stroke-width: 2.5;
}
.m3-graph-node:focus-visible .m3-graph-disc {
  stroke: var(--color-secondary);
  stroke-width: 3;
}
.m3-graph-weight {
  fill: var(--color-on-surface-variant);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  paint-order: stroke;
  stroke: var(--color-surface-container-lowest);
  stroke-width: 4px;
  stroke-linejoin: round;
}
.m3-graph-weight-hi {
  fill: var(--color-primary);
  font-weight: 600;
}
</style>

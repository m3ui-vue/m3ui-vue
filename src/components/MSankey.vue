<script lang="ts">
export type { SankeyNode, SankeyLink, SankeyAlign } from '../composables/_sankeyLayout'
import type { SankeyNode as SNode, SankeyLink as SLink } from '../composables/_sankeyLayout'

/** What `select` hands over: the node, or the link, that was picked */
export type SankeySelection = { type: 'node'; node: SNode } | { type: 'link'; link: SLink }
</script>

<script setup lang="ts">
/**
 * A Sankey diagram: how quantities flow from one node to the next (energy, money, visitors), each link as wide as its
 * value. Drawn as SVG with no chart library. Nodes go in columns by their depth and are ordered to reduce crossings;
 * links take the color of their source, their target or a gradient between them. Pointing at a node or a link, or
 * reaching it with the keyboard, highlights everything connected to it up and down the flow. Links that go back (a
 * cycle) are drawn as loops under the diagram, and reported by the `cycle` event.
 *
 * It fills its box (320px tall by default, 448px when vertical; size it with classes) and springs to new data. The
 * diagram is one tab stop: the arrows along the flow go from a node to its links and on to the next node, the ones
 * across it to the neighbors in the column. It stays left to right in right-to-left pages, like the other charts. Not
 * an M3 component.
 *
 * @slot node A node's shape, as SVG: `{ node, value, x, y, width, height, color, active, dimmed }`
 * @slot link A link's shape, as SVG: `{ link, value, d, width, color, loop, active, dimmed }` (`d` outlines a ribbon to
 *   fill, or with `loop`, a line to stroke `width` wide)
 * @slot label A node's label (HTML): `{ node, value, formatted }`
 * @slot tooltip The tooltip's content: `{ node, link, value, formatted }` (`node` or `link`, the other is undefined)
 * @slot empty Shown when there's nothing to draw
 * @event select A node or link was picked with a click, Enter or Space (with `selectable`): `{ type, node | link }`
 * @event hover The node or link under the pointer or the keyboard focus, or null when it leaves
 * @event move A node was moved by hand (`draggable`): the node and where its center is across the flow, 0–1
 * @event cycle The links that close a cycle, when the data has any
 */
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { useContentBox } from '../composables/_useContentBox'
import { useSpringMap } from '../composables/_useSpringMap'
import { useChartMarks } from '../composables/_useChartMarks'
import { useDragPress } from '../composables/_useDragPress'
import { SERIES_ROLES, seriesColor } from '../composables/_chartSeries'
import { colorOf } from '../composables/_colorRole'
import { chartFormatter, percentText, textWidth, type ChartNumberFormat } from '../composables/_chartFormat'
import {
  loopPath, ribbonPath, sankeyConnected, sankeyLayout, spreadLabels,
  type SankeyAlign, type SankeyLayoutLink, type SankeyLayoutNode, type SankeyLink, type SankeyNode,
} from '../composables/_sankeyLayout'
import MChartTip from './_MChartTip.vue'

const props = withDefaults(
  defineProps<{
    /** The flows: `{ source, target, value }` by node id. Links with no positive value are left out */
    links: SankeyLink[]
    /** The nodes' labels, colors and fixed columns. Optional: the ones only named by links are added after these */
    nodes?: SankeyNode[]
    /** `horizontal` flows left to right, `vertical` top to bottom (better on a phone when there are many columns) */
    orientation?: 'horizontal' | 'vertical'
    /**
     * Column of the nodes: `justify` puts the ones nothing leaves in the last column, `start` keeps every node as
     * early as it can be, `end` as late as it can be, `center` moves the first nodes next to what they feed
     */
    align?: SankeyAlign
    /** `auto` orders each column to reduce crossings; `input` keeps the data's order */
    sort?: 'auto' | 'input'
    /** Relaxation passes: more straighten the links a little further, at a cost with hundreds of nodes */
    iterations?: number
    /** Thickness of the nodes, in px */
    nodeWidth?: number
    /** Space between the nodes of a column, in px (less when they wouldn't fit) */
    nodeGap?: number
    /** Color of the links: their `source`'s, their `target`'s, a `gradient` of both, or one M3 role or CSS color */
    linkColor?: 'source' | 'target' | 'gradient' | (string & {})
    /** Colors for the nodes without one of their own, in order: M3 roles or CSS colors */
    colors?: readonly string[]
    /** What gets highlighted with a node or link: the whole `path` through it, its `direct` neighbors, or `none` */
    highlight?: 'path' | 'direct' | 'none'
    /** Names next to the nodes (the ones with no room are left to the tooltip) */
    labels?: boolean
    /** Room for the last column's labels, in px, when horizontal. By default what the names take, up to a third of the
     *  width: set it when the `label` slot draws more than the name */
    labelWidth?: number
    /** Values under the names, where there's room */
    showValues?: boolean
    /** Intl.NumberFormat options for the values, or a function */
    format?: ChartNumberFormat
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Tooltips, highlight and keyboard focus; without it, it's a picture with a text list for screen readers */
    interactive?: boolean
    /** Nodes and links are buttons: a click, Enter or Space emits `select`, and a node toggles `v-model:selected` */
    selectable?: boolean
    /** Nodes slide across the flow by dragging (a long press on touch) or with Shift + arrows */
    draggable?: boolean
    /** Accessible name; defaults to the number of nodes and links, in the app's language */
    label?: string
    /** Spring to new data; false (or reduced motion) jumps */
    animate?: boolean
  }>(),
  {
    orientation: 'horizontal',
    align: 'justify',
    sort: 'auto',
    iterations: 24,
    nodeWidth: 16,
    nodeGap: 16,
    linkColor: 'gradient',
    colors: () => SERIES_ROLES,
    highlight: 'path',
    labels: true,
    showValues: true,
    interactive: true,
    animate: true,
  },
)

const emit = defineEmits<{
  select: [selection: SankeySelection]
  hover: [selection: SankeySelection | null]
  move: [node: SankeyNode, position: number]
  cycle: [links: SankeyLink[]]
}>()

/** The id of the node that stays highlighted, with `selectable` */
const selected = defineModel<string | number | null>('selected', { default: null })
/** Where the nodes moved by hand are: their center across the flow (0–1) by node id. Save it to restore a layout */
const positions = defineModel<Record<string, number>>('positions', { default: () => ({}) })

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const fmt = computed(() => chartFormatter(props.format, lang.value))
const uid = useId()

const root = ref<HTMLElement>()
// The drawing's own box, so padding on the component doesn't shift the labels and tooltip from the SVG
const box = ref<HTMLElement>()
const { width: W, height: H } = useContentBox(box, { width: 320, height: 320 })
const vertical = computed(() => props.orientation === 'vertical')
const nameOf = (n: SankeyNode) => n.label ?? String(n.id)

// ─── Layout ─────────────────────────────────────────────────────────────────────────────────────────────────────
const LABEL_GAP = 6
const LINE = 16
const drag = ref<{ key: string; at: number } | null>(null)

const longest = computed(() => {
  // Only the last column's names need room of their own, but which one that is comes out of the layout
  const names = new Map<string, string>()
  for (const l of props.links) for (const id of [l.source, l.target]) names.set(String(id), String(id))
  for (const n of props.nodes ?? []) names.set(String(n.id), nameOf(n))
  const leaves = new Set(props.links.map((l) => String(l.source)))
  return Math.max(0, ...[...names].filter(([id]) => !leaves.has(id)).map(([, name]) => textWidth(name)))
})
const labelRoom = computed(() => {
  if (!props.labels) return 0
  if (vertical.value) return (props.showValues ? 2 : 1) * LINE + 4
  if (props.labelWidth !== undefined) return Math.min(W.value * 0.6, Math.max(0, props.labelWidth) + LABEL_GAP)
  return Math.min(W.value * 0.34, Math.max(48, longest.value + 4) + LABEL_GAP)
})
const layout = computed(() =>
  sankeyLayout({
    nodes: props.nodes,
    links: props.links,
    main: vertical.value ? H.value : W.value,
    cross: vertical.value ? W.value : H.value,
    mainEnd: labelRoom.value,
    nodeWidth: props.nodeWidth,
    nodeGap: props.nodeGap,
    align: props.align,
    iterations: props.iterations,
    sort: props.sort,
    positions: drag.value ? { ...positions.value, [drag.value.key]: drag.value.at } : positions.value,
  }),
)
const empty = computed(() => !layout.value.links.length)

// A link springs its place on its two nodes rather than in the chart, so it never comes loose from one being dragged
const target = computed(() => {
  const m = new Map<string, number[]>()
  for (const n of layout.value.nodes) m.set(`n:${n.key}`, [n.m0, n.m1, n.c0, n.c1])
  for (const l of layout.value.links) m.set(`l:${l.key}`, [l.s - l.source.c0, l.t - l.target.c0, l.width, l.lane, l.sOut, l.tOut])
  return m
})
const { shown } = useSpringMap(() => target.value, {
  animate: () => props.animate,
  // New nodes and links grow from their middle
  enter: (key, v) => (key.startsWith('n:') ? [v[0]!, v[1]!, (v[2]! + v[3]!) / 2, (v[2]! + v[3]!) / 2] : [v[0]!, v[1]!, 0, v[3]!, v[4]!, v[5]!]),
  frame: () => `${W.value}|${H.value}|${props.orientation}`,
  held: (key) => key === `n:${drag.value?.key}`,
})

// ─── Color and highlight ────────────────────────────────────────────────────────────────────────────────────────
const nodeColor = (n: SankeyLayoutNode) => colorOf(seriesColor(n.index, n.node.color, props.colors))!
function linkPaint(l: SankeyLayoutLink, i: number): string {
  if (l.link.color) return colorOf(l.link.color)!
  if (props.linkColor === 'source') return nodeColor(l.source)
  if (props.linkColor === 'target') return nodeColor(l.target)
  if (props.linkColor === 'gradient') return `url(#${uid}-${i})`
  return colorOf(props.linkColor)!
}

const markKeys = computed(() => {
  const l = layout.value
  return empty.value ? [] : [...l.columns.flat().map((n) => `n:${n.key}`), ...l.links.map((x) => `l:${x.key}`)]
})
const marks = useChartMarks(root, () => markKeys.value, () => props.interactive)
const nodeAt = (key: string | null) => (key?.startsWith('n:') ? layout.value.nodes.find((n) => n.key === key.slice(2)) : undefined)
const linkAt = (key: string | null) => (key?.startsWith('l:') ? layout.value.links.find((l) => l.key === key.slice(2)) : undefined)

const lit = computed(() => {
  if (props.highlight === 'none' || drag.value) return null
  const key = marks.active.value?.slice(2) ?? (props.selectable && selected.value != null ? String(selected.value) : null)
  if (key === null || !(nodeAt(`n:${key}`) || linkAt(`l:${key}`))) return null
  return sankeyConnected(layout.value, key, props.highlight === 'path')
})

const drawnNodes = computed(() =>
  layout.value.nodes.map((n) => {
    const [m0, m1, c0, c1] = shown.value.get(`n:${n.key}`) ?? target.value.get(`n:${n.key}`)!
    // Always a visible sliver, also for a node worth almost nothing
    const size = Math.max(1.5, c1! - c0!)
    const c = (c0! + c1!) / 2 - size / 2
    const box = vertical.value ? { x: c, y: m0!, width: size, height: m1! - m0! } : { x: m0!, y: c, width: m1! - m0!, height: size }
    return { n, key: `n:${n.key}`, ...box, c0: c0!, m0: m0!, m1: m1!, center: (c0! + c1!) / 2, color: nodeColor(n), dimmed: !!lit.value && !lit.value.has(n.key) }
  }),
)
const drawnLinks = computed(() => {
  const at = new Map(drawnNodes.value.map((d) => [d.n, d]))
  return layout.value.links.map((l, i) => {
    const [s, e, width, lane, sOut, tOut] = shown.value.get(`l:${l.key}`) ?? target.value.get(`l:${l.key}`)!
    const a = at.get(l.source)!
    const b = at.get(l.target)!
    const c0 = a.c0 + s!
    const c1 = b.c0 + e!
    return {
      l,
      key: `l:${l.key}`,
      width: Math.max(1, width!),
      d: l.back
        ? loopPath(a.m1, c0, b.m0, c1, width!, lane!, sOut!, tOut!, vertical.value)
        : ribbonPath(a.m1, c0, b.m0, c1, Math.max(1, width!), vertical.value),
      // Where the tooltip goes for the keyboard
      mid: { m: (a.m1 + b.m0) / 2, c: l.back ? lane! : (c0 + c1) / 2 },
      ends: [a.m1, b.m0] as const,
      color: linkPaint(l, i),
      from: nodeColor(l.source),
      to: nodeColor(l.target),
      gradient: props.linkColor === 'gradient' && !l.link.color ? `${uid}-${i}` : null,
      lit: !!lit.value?.has(l.key),
      dimmed: !!lit.value && !lit.value.has(l.key),
    }
  })
})

// ─── Labels ─────────────────────────────────────────────────────────────────────────────────────────────────────
// In a horizontal diagram they sit after their node, in the space before the next column, so only the ones of the same
// column can collide; in a vertical one, under it
const labelSpots = computed(() => {
  const out = new Map<string, { offset: number; after: number; room: number; values: boolean }>()
  const l = layout.value
  if (!props.labels || empty.value) return out
  const total = vertical.value ? W.value : H.value
  l.columns.forEach((column, i) => {
    if (!column.length) return
    const next = l.columns.slice(i + 1).find((c) => c.length)?.[0]
    // Past the loops that turn right after the column, and short of the ones that enter the next
    const after = l.loops[i]!.out
    const along = (next ? next.m0 - l.loops[next.column]!.in : vertical.value ? H.value : W.value) - column[0]!.m1 - after
    const center = (n: SankeyLayoutNode) => (n.c0 + n.c1) / 2
    const lines = (count: number) =>
      column.map((n) => {
        const size = vertical.value
          ? Math.min(Math.max(textWidth(nameOf(n.node)), count > 1 ? textWidth(fmt.value(n.value), 11) : 0) + 8, Math.max(56, total / column.length))
          : count * LINE
        return { center: center(n), size, priority: n.value, reach: (n.c1 - n.c0) / 2 + size / 2 }
      })
    if (vertical.value ? along < LINE + 2 : along < 28) return
    let items = lines(props.showValues && (!vertical.value || along >= 2 * LINE + 2) ? 2 : 1)
    let values = props.showValues && (!vertical.value || along >= 2 * LINE + 2)
    let spots = spreadLabels(items, 0, total)
    if (!vertical.value && values && spots.includes(null)) {
      // Names alone take half the height
      const one = lines(1)
      const tighter = spreadLabels(one, 0, total)
      if (tighter.filter((s) => s !== null).length > spots.filter((s) => s !== null).length) {
        items = one
        spots = tighter
        values = false
      }
    }
    column.forEach((n, k) => {
      const at = spots[k]
      if (at != null) out.set(n.key, { offset: at - center(n), after, room: vertical.value ? items[k]!.size : along - LABEL_GAP * 2, values })
    })
  })
  return out
})
const drawnLabels = computed(() =>
  drawnNodes.value.flatMap((d) => {
    const spot = labelSpots.value.get(d.n.key)
    if (!spot) return []
    const c = d.center + spot.offset
    const style = vertical.value
      ? { left: `${c}px`, top: `${d.m1 + spot.after + 2}px`, maxWidth: `${spot.room}px`, transform: 'translateX(-50%)' }
      : { left: `${d.m1 + spot.after + LABEL_GAP}px`, top: `${c}px`, maxWidth: `${Math.max(0, spot.room)}px`, transform: 'translateY(-50%)' }
    return [{ ...d, style, values: spot.values }]
  }),
)

// ─── Words ──────────────────────────────────────────────────────────────────────────────────────────────────────
const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all)
const inOut = (n: SankeyLayoutNode) =>
  n.in > 0 && n.out > 0 ? [fill(t.sankeyIn, { value: fmt.value(n.in) }), fill(t.sankeyOut, { value: fmt.value(n.out) })] : []
const nodeText = (n: SankeyLayoutNode) => [`${nameOf(n.node)}: ${fmt.value(n.value)}`, ...inOut(n)].join(', ')
const linkText = (l: SankeyLayoutLink) =>
  fill(t.sankeyLink, { source: nameOf(l.source.node), target: nameOf(l.target.node), value: fmt.value(l.value) }) + (l.link.label ? `, ${l.link.label}` : '')
const ariaLabel = computed(() => props.label ?? fill(t.sankeyLabel, { nodes: String(layout.value.nodes.length), links: String(layout.value.links.length) }))

// ─── Interaction ────────────────────────────────────────────────────────────────────────────────────────────────
const activeNode = computed(() => nodeAt(marks.active.value))
const activeLink = computed(() => linkAt(marks.active.value))
const selectionOf = (key: string | null): SankeySelection | null => {
  const n = nodeAt(key)
  if (n) return { type: 'node', node: n.node }
  const l = linkAt(key)
  return l ? { type: 'link', link: l.link } : null
}
watch(marks.active, (key) => emit('hover', selectionOf(key)))

const tip = computed(() => {
  const key = marks.active.value
  if (!key || drag.value) return null
  const p = marks.pointer.value
  if (p && box.value && activeLink.value) {
    const r = box.value.getBoundingClientRect()
    return { x: p.x - r.left, y: p.y - r.top }
  }
  const d = drawnNodes.value.find((n) => n.key === key)
  if (d) return { x: d.x + d.width / 2, y: d.y }
  const mid = drawnLinks.value.find((l) => l.key === key)?.mid
  return mid ? (vertical.value ? { x: mid.c, y: mid.m } : { x: mid.m, y: mid.c }) : null
})

function pick(key: string | null) {
  if (!props.interactive || !props.selectable) return
  const s = selectionOf(key)
  if (!s) return
  if (s.type === 'node') selected.value = selected.value != null && String(selected.value) === String(s.node.id) ? null : s.node.id
  emit('select', s)
}
let justDragged = false
function onClick(e: MouseEvent) {
  if (justDragged) justDragged = false
  else pick(marks.keyOf(e))
}

/** Where the arrows lead: along the flow through the links, across it between neighbors */
function neighbor(key: string, dir: 'next' | 'prev' | 'after' | 'before'): string | undefined {
  const n = nodeAt(key)
  const l = linkAt(key)
  const by = dir === 'after' ? 1 : -1
  if (n) {
    if (dir === 'next' || dir === 'prev') {
      const link = (dir === 'next' ? n.outLinks : n.inLinks)[0]
      return link && `l:${link.key}`
    }
    const column = layout.value.columns[n.column]!
    const to = column[column.indexOf(n) + by]
    return to && `n:${to.key}`
  }
  if (!l) return undefined
  if (dir === 'next') return `n:${l.target.key}`
  if (dir === 'prev') return `n:${l.source.key}`
  const to = l.source.outLinks[l.source.outLinks.indexOf(l) + by]
  return to && `l:${to.key}`
}
function onKeydown(e: KeyboardEvent) {
  const key = marks.keyOf(e)
  if (!props.interactive || !key || e.ctrlKey || e.metaKey || e.altKey) return
  const [prev, next, before, after] = vertical.value
    ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
    : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
  const across = e.key === before || e.key === after
  if (e.key === 'Enter' || e.key === ' ') {
    if (!props.selectable) return
    pick(key)
  } else if (e.key === 'Escape') {
    if (!marks.clear()) return
    e.stopPropagation()
  } else if (e.shiftKey && across) {
    const n = nodeAt(key)
    if (!props.draggable || !n) return
    commitMove(n.key, clampAt(n, (n.c0 + n.c1) / 2 / (layout.value.cross || 1) + (e.key === after ? 0.04 : -0.04)))
  } else if (e.key === 'Home') marks.focus(markKeys.value[0])
  else if (e.key === 'End') marks.focus(`n:${layout.value.columns.flat().at(-1)!.key}`)
  else if (across || e.key === next || e.key === prev) {
    marks.focus(neighbor(key, e.key === next ? 'next' : e.key === prev ? 'prev' : e.key === after ? 'after' : 'before'))
  } else return
  e.preventDefault()
}

// ─── Moving nodes ───────────────────────────────────────────────────────────────────────────────────────────────
function clampAt(n: SankeyLayoutNode, at: number) {
  const half = Math.min(0.5, (n.c1 - n.c0) / 2 / (layout.value.cross || 1))
  return Math.min(1 - half, Math.max(half, at))
}
function commitMove(key: string, at: number) {
  const n = layout.value.nodes.find((x) => x.key === key)
  if (!n) return
  positions.value = { ...positions.value, [key]: at }
  emit('move', n.node, at)
}
let grabbedAt = 0
const press = useDragPress<string>(root, {
  activate: (p) => {
    const n = layout.value.nodes.find((x) => x.key === p.data)
    if (!n) return false
    grabbedAt = (n.c0 + n.c1) / 2 / (layout.value.cross || 1)
    window.addEventListener('keydown', onDragKey, true)
    drag.value = { key: p.data, at: grabbedAt }
  },
  move: (p) => {
    const n = layout.value.nodes.find((x) => x.key === p.data)
    if (!n) return
    const by = vertical.value ? p.x - p.startX : p.y - p.startY
    drag.value = { key: p.data, at: clampAt(n, grabbedAt + by / (layout.value.cross || 1)) }
  },
  end: (p, commit) => {
    window.removeEventListener('keydown', onDragKey, true)
    const at = drag.value?.at
    drag.value = null
    if (commit && at !== undefined) commitMove(p.data, at)
    // The click that ends a drag isn't one on the node. It comes right after, if it comes
    justDragged = true
    setTimeout(() => (justDragged = false))
  },
})
function onDragKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  press.cancel()
}
function onPointerdown(e: PointerEvent) {
  const n = nodeAt(marks.keyOf(e))
  if (props.interactive && props.draggable && n && e.button === 0) press.start(e, n.key)
}
onBeforeUnmount(() => window.removeEventListener('keydown', onDragKey, true))

// ─── Cycles ─────────────────────────────────────────────────────────────────────────────────────────────────────
const cycles = computed(() => layout.value.cycles)
const cycleKey = computed(() => cycles.value.map((l) => `${l.source}→${l.target}`).join('\n'))
const reportCycles = () => { if (cycles.value.length) emit('cycle', [...cycles.value]) }
onMounted(reportCycles)
watch(cycleKey, reportCycles)

defineExpose({
  /** The links that close a cycle */
  cycles,
  /** Moves the keyboard focus to a node */
  focusNode: (id: string | number) => marks.focus(`n:${id}`),
  /** Puts the nodes moved by hand back where the layout wants them */
  resetPositions: () => { positions.value = {} },
})
</script>

<template>
  <div
    ref="root"
    class="m3-sankey"
    :class="vertical && 'm3-sankey-vertical'"
    role="group"
    :aria-label="ariaLabel"
    @pointerdown="onPointerdown"
    @click="onClick"
    @keydown="onKeydown"
  >
    <div ref="box" class="relative h-full">
      <svg
        v-if="!empty"
        class="block select-none overflow-visible"
        :width="W"
        :height="H"
        :viewBox="`0 0 ${W} ${H}`"
        :role="interactive ? 'none' : undefined"
        :aria-hidden="interactive ? undefined : 'true'"
      >
        <defs>
          <template v-for="l in drawnLinks" :key="l.key">
            <linearGradient
              v-if="l.gradient"
              :id="l.gradient"
              gradientUnits="userSpaceOnUse"
              :x1="vertical ? 0 : l.ends[0]"
              :x2="vertical ? 0 : l.ends[1]"
              :y1="vertical ? l.ends[0] : 0"
              :y2="vertical ? l.ends[1] : 0"
            >
              <stop offset="0" :style="{ stopColor: l.from }" />
              <stop offset="1" :style="{ stopColor: l.to }" />
            </linearGradient>
          </template>
        </defs>

        <g
          v-for="l in drawnLinks"
          :key="l.key"
          class="m3-chart-mark transition-opacity duration-200"
          :class="selectable && 'cursor-pointer'"
          :opacity="l.dimmed ? 0.12 : l.lit ? 0.7 : 0.45"
          :role="interactive ? (selectable ? 'button' : 'img') : undefined"
          :aria-label="interactive ? linkText(l.l) : undefined"
          data-sankey-link
          v-bind="marks.mark(l.key)"
        >
          <slot name="link" :link="l.l.link" :value="l.l.value" :d="l.d" :width="l.width" :color="l.color" :loop="l.l.back" :active="l.lit" :dimmed="l.dimmed">
            <path v-if="l.l.back" class="m3-chart-ring" :d="l.d" fill="none" :stroke="l.color" :stroke-width="l.width" />
            <path v-else class="m3-chart-ring" :d="l.d" :fill="l.color" />
          </slot>
          <!-- A hair-thin link still has something to point at -->
          <path v-if="interactive && l.width < 10" :d="l.d" fill="none" stroke="transparent" :stroke-width="l.l.back ? 10 : 10 - l.width" pointer-events="stroke" />
        </g>

        <g
          v-for="d in drawnNodes"
          :key="d.key"
          class="m3-chart-mark transition-opacity duration-200"
          :class="[draggable && interactive ? (vertical ? 'cursor-ew-resize' : 'cursor-ns-resize') : selectable && 'cursor-pointer']"
          :opacity="d.dimmed ? 0.3 : 1"
          :role="interactive ? (selectable ? 'button' : 'img') : undefined"
          :aria-label="interactive ? nodeText(d.n) : undefined"
          :aria-pressed="interactive && selectable ? selected != null && String(selected) === d.n.key : undefined"
          :aria-description="interactive && draggable ? t.sankeyMoveHint : undefined"
          data-sankey-node
          v-bind="marks.mark(d.key)"
        >
          <rect
            v-if="interactive"
            :x="d.x - (vertical ? Math.max(0, 16 - d.width) / 2 : 6)"
            :y="d.y - (vertical ? 6 : Math.max(0, 16 - d.height) / 2)"
            :width="vertical ? Math.max(16, d.width) : d.width + 12"
            :height="vertical ? d.height + 12 : Math.max(16, d.height)"
            fill="transparent"
          />
          <slot name="node" :node="d.n.node" :value="d.n.value" :x="d.x" :y="d.y" :width="d.width" :height="d.height" :color="d.color" :active="!!lit?.has(d.n.key)" :dimmed="d.dimmed">
            <rect :x="d.x" :y="d.y" :width="d.width" :height="d.height" :rx="Math.min(4, d.width / 2, d.height / 2)" :fill="d.color" />
          </slot>
          <rect
            v-if="interactive"
            class="m3-chart-focus"
            :x="d.x - 3.5"
            :y="d.y - 3.5"
            :width="d.width + 7"
            :height="d.height + 7"
            rx="6"
            fill="none"
            pointer-events="none"
          />
        </g>
      </svg>

      <div v-else class="flex h-full items-center justify-center text-body-medium text-on-surface-variant">
        <slot name="empty">{{ t.statsNoData }}</slot>
      </div>

      <div
        v-for="d in drawnLabels"
        :key="d.key"
        class="pointer-events-none absolute text-label-medium text-on-surface transition-opacity duration-200"
        :class="[vertical && 'text-center', d.dimmed && 'opacity-40']"
        :style="d.style"
        :aria-hidden="interactive ? 'true' : undefined"
        dir="auto"
        data-sankey-label
      >
        <slot name="label" :node="d.n.node" :value="d.n.value" :formatted="fmt(d.n.value)">
          <div class="truncate leading-4">{{ nameOf(d.n.node) }}</div>
          <div v-if="d.values" class="truncate text-label-small leading-4 tabular-nums text-on-surface-variant"><bdi>{{ fmt(d.n.value) }}</bdi></div>
        </slot>
      </div>

      <MChartTip v-if="tip && (activeNode || activeLink)" :x="tip.x" :y="tip.y" :width="W">
        <slot name="tooltip" :node="activeNode?.node" :link="activeLink?.link" :value="(activeNode ?? activeLink)!.value" :formatted="fmt((activeNode ?? activeLink)!.value)">
          <template v-if="activeNode">
            <div class="font-medium">{{ nameOf(activeNode.node) }}</div>
            <div class="tabular-nums"><bdi>{{ fmt(activeNode.value) }}</bdi></div>
            <div v-for="line in inOut(activeNode)" :key="line" class="tabular-nums">{{ line }}</div>
          </template>
          <template v-else-if="activeLink">
            <div class="font-medium">{{ nameOf(activeLink.source.node) }} → {{ nameOf(activeLink.target.node) }}</div>
            <div v-if="activeLink.link.label">{{ activeLink.link.label }}</div>
            <div class="tabular-nums"><bdi>{{ fmt(activeLink.value) }}</bdi> · {{ percentText(activeLink.value / activeLink.source.value, lang) }}</div>
          </template>
        </slot>
      </MChartTip>

      <ul v-if="!interactive && !empty" class="sr-only">
        <li v-for="l in layout.links" :key="l.key">{{ linkText(l) }}</li>
      </ul>
    </div>
  </div>
</template>

<style>
/* Defaults in the base layer so a size class on the component wins (see MShape). */
@layer base {
  .m3-sankey {
    display: block;
    height: 20rem;
  }
  .m3-sankey-vertical {
    height: 28rem;
  }
}

/* The keyboard's focus on a mark of a plain SVG chart (MSankey, MFunnel, MActivityRings): outlines don't follow an
   SVG shape, so a node has a ring of its own and a path is stroked. */
.m3-chart-mark {
  outline: none;
}
.m3-chart-focus {
  stroke: none;
}
.m3-chart-mark:focus-visible .m3-chart-focus {
  stroke: var(--color-secondary);
  stroke-width: 3px;
}
.m3-chart-mark:focus-visible .m3-chart-ring:not([stroke]) {
  stroke: var(--color-secondary);
  stroke-width: 3px;
}
.m3-chart-mark:focus-visible .m3-chart-ring[stroke] {
  stroke: var(--color-secondary);
}
</style>

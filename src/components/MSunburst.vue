<script setup lang="ts" generic="T extends HierarchyNode = HierarchyNode">
/**
 * MSunburst — a hierarchy as rings, each arc as wide as its value and each level a ring further out: it shows how the
 * parts are built up, where MTreemap (same data) compares their sizes. Clicking an arc with children zooms in until
 * it's the whole circle; the center says what's shown and goes back a level (`v-model` is the node shown). What's
 * too thin is gathered in "Other". Hovering lights up the path from the first ring. Labels run along the arc or
 * across the ring, whole or not at all. Colors go by first-level branch, lighter further out, or by a `metric` on a
 * color scale. New data springs into place. Tab reaches the chart, Left and Right move around the ring, Down goes to
 * the children, Up to the parent, Enter opens or selects, Escape goes back. It fits its box, 320px tall by default:
 * size it with classes. Angles run clockwise in right-to-left pages too, like other charts. Not an M3 component.
 *
 * @slot center Replaces the middle's content: `{ entry, current, zoomed, back }` (`entry` is the hovered node or, without
 *   one, `current`, the node shown)
 * @slot tooltip Replaces the tooltip's content: `{ entry }`
 * @slot empty What shows without data
 * @event update:modelValue The node now shown (its `id`, or its path of labels), null for the whole
 * @event update:selected The node picked without opening it (a leaf, or any with `drillable` off)
 * @event select A node was clicked or chosen with Enter, opened or not
 * @event hover The node under the pointer or the keyboard focus, or null
 */
import { computed, ref, useId } from 'vue'
import MChartTip from './_MChartTip.vue'
import MScaleLegend from './_MScaleLegend.vue'
import { formatMessage } from '../composables/useLocale'
import { useContentBox } from '../composables/_useContentBox'
import { useHierarchyChart, useZoomMarks, type MarkPaint } from '../composables/_useHierarchyChart'
import {
  arcLabelFit, labelCurve, labelSpoke, ringRadii, sectorPath, sunburstLayout, zoomIntoArc, zoomOutOfArc,
  type SunburstArc, type SunburstRings,
} from '../composables/_sunburstLayout'
import { hierarchyHeight, toEntry, type HierarchyEntry, type HierarchyItem, type HierarchyNode } from '../composables/chartHierarchy'
import type { ChartNumberFormat } from '../composables/_chartFormat'

const props = withDefaults(
  defineProps<{
    /** The tree: a root node, or its first level as an array. Leaves need a `value`; negative and zero ones are left out */
    data: T | T[]
    /** The node shown (v-model): its `id`, or its path of labels ("Europe/Spain") when it has none. Null is the whole */
    modelValue?: string | number | null
    /** The highlighted node (v-model:selected) */
    selected?: string | number | null
    /** Rings drawn at once; deeper levels wait for the zoom */
    depth?: number
    /** Children under this fraction of their parent are grouped in "Other", which opens like any node. 0 draws them all */
    minShare?: number
    /** At most this many children per node, "Other" included */
    maxItems?: number
    /** Largest first, clockwise from the top; false keeps the data's order */
    sort?: boolean
    /** `branch`: each first-level node has a color, lighter in the outer rings. `metric`: each arc's `metric` on a color scale */
    colorBy?: 'branch' | 'metric'
    /** Branch colors in order, M3 roles or CSS colors (a node's own `color` wins) */
    palette?: string[]
    /** metric: `diverging` around `mid` (a change), or `sequential` from low to high (an amount) */
    scale?: 'sequential' | 'diverging'
    /** metric: the scale's low end; from the data by default */
    min?: number
    /** metric: the scale's high end; from the data by default */
    max?: number
    /** metric: the neutral value of a diverging scale (0) */
    mid?: number
    /** metric: color of the low end, an M3 role or CSS color (`error` diverging, `surface-container-highest` sequential) */
    lowColor?: string
    /** metric: color of the middle of a diverging scale */
    midColor?: string
    /** metric: color of the high end (`info` diverging, `primary` sequential) */
    highColor?: string
    /** metric: a number of equal steps, or the values where the color changes. Continuous by default */
    steps?: number | number[]
    /** The color scale below, with `color-by="metric"` */
    legend?: boolean
    /** Space between arcs, px */
    gap?: number
    /** `auto` runs along the arc or across the ring, whichever fits; `curved` and `radial` use only that one; `none` */
    labels?: 'auto' | 'curved' | 'radial' | 'none'
    /** Radius of the middle, as a fraction of the chart's (0 to 0.8). With one or two rings it grows by itself */
    hole?: number
    /** Name of the whole; the root node's label, or "All" */
    rootLabel?: string
    /** Opening an arc with children zooms into it; false only selects */
    drillable?: boolean
    /** Hover, focus and events; false draws a still picture */
    interactive?: boolean
    /** Path, value and share on hover and focus */
    tooltip?: boolean
    /** Values: Intl.NumberFormat options, or a function (bytes, durations) */
    format?: ChartNumberFormat
    /** Metrics: Intl.NumberFormat options, or a function */
    metricFormat?: ChartNumberFormat
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Accessible name; "Sunburst chart" in the app's language by default */
    label?: string
    /** Spring to new data and between nodes; false (or reduced motion) jumps */
    animate?: boolean
  }>(),
  {
    depth: 3,
    minShare: 0.01,
    sort: true,
    colorBy: 'branch',
    scale: 'diverging',
    legend: true,
    gap: 2,
    labels: 'auto',
    hole: 0.3,
    drillable: true,
    interactive: true,
    tooltip: true,
    animate: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [id: string | number | null]
  'update:selected': [id: string | number | null]
  select: [entry: HierarchyEntry<T>]
  hover: [entry: HierarchyEntry<T> | null]
}>()

defineSlots<{
  center?(props: { entry: HierarchyEntry<T>; current: HierarchyEntry<T>; zoomed: boolean; back: () => void }): unknown
  tooltip?(props: { entry: HierarchyEntry<T> }): unknown
  empty?(): unknown
}>()

const root = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const { width: W, height: H } = useContentBox(stage, { width: 320, height: 320 })
const uid = useId()
// Keys hold labels, spaces and all: the labels' curves are numbered instead
const curveIds = new Map<string, string>()
function curveId(key: string): string {
  if (!curveIds.has(key)) curveIds.set(key, `${uid}-${curveIds.size}`)
  return curveIds.get(key)!
}

const chart = useHierarchyChart<T>(props, {
  current: (id) => emit('update:modelValue', id),
  selected: (id) => emit('update:selected', id),
  select: (entry) => emit('select', entry),
  hover: (entry) => emit('hover', entry),
}, root)
const { t, current, focusKey, focusVisible, hovered, pointer, trail } = chart

const arcs = computed(() => sunburstLayout(current.value, Math.max(1, props.depth)))
chart.watchMarks(() => arcs.value)

const rings = computed<SunburstRings>(() => {
  const radius = Math.max(1, Math.min(W.value, H.value) / 2 - 1)
  const count = Math.max(1, Math.min(Math.max(1, props.depth), hierarchyHeight(current.value)))
  // A ring as thick as the whole chart isn't a ring: with few of them the middle takes the room
  const ring = Math.min((radius * (1 - Math.max(0, Math.min(0.8, props.hole)))) / count, radius * 0.35)
  return { hole: radius - ring * count, ring, count }
})

const ringEl = ref<SVGPathElement>()

// ─── Motion: angles in milliradians, radii in px and the opacity in percent, so all settle at a similar distance ─────
type Span = { a0: number; a1: number; level: number }
const vector = (arc: Span, g: SunburstRings, opacity = 100) => [arc.a0 * 1000, arc.a1 * 1000, ...ringRadii(arc.level, g), opacity]
const { drawn, get } = useZoomMarks<T, SunburstArc<T>, SunburstRings>({
  marks: () => arcs.value,
  geometry: () => rings.value,
  size: () => `${W.value}x${H.value}|${props.hole}`,
  current: () => current.value,
  animate: () => props.animate,
  at: (arc, g) => vector(arc, g),
  zoom: (way, dir, arc, pivot, now, before) =>
    vector((way === 'leave') === (dir === 'in') ? zoomIntoArc(arc, pivot) : zoomOutOfArc(arc, pivot), way === 'leave' ? now : before, 0),
  fade: (arc, g) => {
    const mid = (arc.a0 + arc.a1) / 2
    return vector({ a0: mid, a1: mid, level: arc.level }, g, 0)
  },
  write,
})

function arcAt(key: string | undefined): string {
  const v = key === undefined ? undefined : get(key)
  return v ? sectorPath(v[0]! / 1000, v[1]! / 1000, Math.max(0, v[2]!), v[3]!, props.gap, 4) : ''
}
const opacityAt = (key: string) => String(Math.max(0, Math.min(1, (get(key)?.[4] ?? 100) / 100)))
function curveAt(key: string): string {
  const v = get(key)
  if (!v) return ''
  const mid = (v[0]! + v[1]!) / 2000
  // The baseline sits off the middle of the ring so the letters are centered in it, on the side they stand on
  return labelCurve(v[0]! / 1000, v[1]! / 1000, Math.max(1, (v[2]! + v[3]!) / 2 + (Math.cos(mid) < -1e-9 ? 4 : -4)))
}
function spokeAt(key: string): string {
  const v = get(key)
  return v ? labelSpoke(v[0]! / 1000, v[1]! / 1000, v[2]!, v[3]!) : ''
}

function write() {
  for (const [key, el] of chart.els) {
    ;(el as SVGGElement).style.opacity = opacityAt(key)
    el.querySelector('[data-arc]')?.setAttribute('d', arcAt(key))
    el.querySelector('[data-curve]')?.setAttribute('d', curveAt(key))
    el.querySelector('[data-spoke]')?.setAttribute('transform', spokeAt(key))
  }
  ringEl.value?.setAttribute('d', arcAt(focusKey.value))
}

// ─── Arcs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The branch's color, mixed into the surface a bit more in each ring; by depth in the data, so zooming keeps it */
function tint(item: HierarchyItem<T>): MarkPaint {
  const paint = chart.paint(item)
  const fade = Math.min(3, item.depth - 1) * 20
  return props.colorBy === 'metric' || !fade ? paint : { fill: `color-mix(in oklab, ${paint.fill} ${100 - fade}%, var(--color-surface))` }
}

const cells = computed(() =>
  drawn.value.map(({ mark: arc, ghost }) => {
    const [r0, r1] = ringRadii(arc.level, rings.value)
    return {
      ...arc,
      ghost,
      ...tint(arc.item),
      fit: props.labels === 'none' ? null : arcLabelFit(arc.item.label, arc.a0, arc.a1, r0, r1, props.labels),
    }
  }),
)

const tabKey = computed(() => (arcs.value.some((x) => x.key === focusKey.value) ? focusKey.value : arcs.value[0]?.key))
const selectedKey = computed(() => (props.selected == null ? null : String(props.selected)))
const active = computed(() => props.interactive)

function onKeydown(e: KeyboardEvent) {
  if (chart.onKey(e, arcs.value)) return
  const from = arcs.value.find((x) => x.key === tabKey.value)
  if (!from) return
  let to: SunburstArc<T> | undefined
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const ring = arcs.value.filter((x) => x.level === from.level)
    to = ring[(ring.indexOf(from) + (e.key === 'ArrowRight' ? 1 : -1) + ring.length) % ring.length]
  } else if (e.key === 'ArrowDown') to = arcs.value.find((x) => x.item.parent?.key === from.key)
  else if (e.key === 'ArrowUp') to = arcs.value.find((x) => x.key === from.item.parent?.key)
  else return
  e.preventDefault()
  chart.focusMark((to ?? from).key)
}

const tip = computed(() => {
  const item = hovered.value
  const arc = item && arcs.value.find((x) => x.key === item.key)
  if (!arc || !props.tooltip) return null
  const [r0, r1] = ringRadii(arc.level, rings.value)
  const mid = (arc.a0 + arc.a1) / 2
  const r = (r0 + r1) / 2
  return { item: arc.item, x: pointer.value?.x ?? W.value / 2 + r * Math.sin(mid), y: pointer.value?.y ?? H.value / 2 - r * Math.cos(mid) }
})
const tipPath = (item: HierarchyItem<T>) => {
  const path = toEntry(item).path.map((p) => p.label)
  return path.slice(current.value.depth).join(' › ')
}

const zoomed = computed(() => !!current.value.parent)
const shown = computed(() => hovered.value ?? current.value)
const centerSize = computed(() => Math.max(0, rings.value.hole * 2 - 6))
function back(e?: MouseEvent) {
  // A click without a pointer is Enter or Space on the button: the focus ring goes with it to the arcs
  chart.focusVisible.value = e?.detail === 0
  chart.up()
}

defineExpose({
  /** Shows a node: its `id` or path of labels, null for the whole */
  zoomTo: chart.go,
  /** Goes to the parent of the node shown */
  zoomOut: chart.up,
  /** Focuses the chart's current arc */
  focus: () => tabKey.value !== undefined && chart.focusMark(tabKey.value, false),
})
</script>

<template>
  <div ref="root" class="m3-sunburst text-on-surface" role="group" :aria-label="label ?? t.sunburstLabel">
    <div ref="stage" class="relative min-h-0 w-full flex-1">
      <template v-if="arcs.length">
        <svg
          class="absolute inset-0 block select-none"
          :width="W"
          :height="H"
          :viewBox="`${-W / 2} ${-H / 2} ${W} ${H}`"
          :role="active ? 'tree' : 'list'"
          :aria-label="current.label || (label ?? t.sunburstLabel)"
          @pointermove="chart.onPointerMove($event, stage!)"
          @pointerleave="chart.onPointerLeave"
          @click="chart.onClick($event, stage!)"
          @keydown="onKeydown"
          @focusin="chart.onFocusIn"
          @focusout="chart.onFocusOut"
        >
          <g
            v-for="c in cells"
            :key="c.key"
            :ref="(el) => chart.setEl(c.key, el)"
            role="none"
            class="m3-sunburst-part"
            :class="[!c.ink && 'm3-chart-ink', c.ghost && 'pointer-events-none', hovered && !trail.has(c.key) && 'm3-sunburst-dim']"
            :style="{ opacity: opacityAt(c.key), '--m3-fill': c.fill, color: c.ink }"
          >
            <path
              data-arc
              :data-key="c.ghost ? undefined : c.key"
              :d="arcAt(c.key)"
              fill-rule="evenodd"
              :role="c.ghost ? 'presentation' : active ? 'treeitem' : 'listitem'"
              :aria-hidden="c.ghost || undefined"
              :aria-level="active && !c.ghost ? c.level : undefined"
              :aria-expanded="active && !c.ghost && c.item.children.length ? c.level < rings.count : undefined"
              :aria-selected="active && !c.ghost && selectedKey !== null ? c.key === selectedKey : undefined"
              :aria-label="c.ghost ? undefined : chart.describe(c.item)"
              :tabindex="!active || c.ghost ? undefined : c.key === tabKey ? 0 : -1"
              class="m3-sunburst-arc outline-none"
              :class="[
                active && (drillable && c.item.children.length ? 'cursor-zoom-in' : 'cursor-pointer'),
                !c.ghost && c.key === selectedKey && 'm3-sunburst-selected',
              ]"
            />
            <template v-if="c.fit === 'curved'">
              <path :id="curveId(c.key)" data-curve :d="curveAt(c.key)" fill="none" aria-hidden="true" />
              <text class="pointer-events-none text-label-medium" fill="currentColor" text-anchor="middle" aria-hidden="true">
                <textPath :href="`#${curveId(c.key)}`" startOffset="50%">{{ c.item.label }}</textPath>
              </text>
            </template>
            <text
              v-else-if="c.fit === 'radial'"
              data-spoke
              :transform="spokeAt(c.key)"
              class="pointer-events-none text-label-medium"
              fill="currentColor"
              text-anchor="middle"
              dominant-baseline="central"
              aria-hidden="true"
            >{{ c.item.label }}</text>
          </g>
          <!-- Over every arc: a stroke on the arc itself would be half covered by its neighbors -->
          <path v-if="focusVisible && active" ref="ringEl" data-focus-ring :d="arcAt(focusKey)" fill="none" stroke="var(--color-on-surface)" stroke-width="3" class="pointer-events-none" aria-hidden="true" />
        </svg>

        <component
          :is="zoomed && drillable && active ? 'button' : 'div'"
          :type="zoomed && drillable && active ? 'button' : undefined"
          :aria-label="zoomed && drillable && active ? formatMessage(t.sunburstBack, { label: current.parent!.label }) : undefined"
          data-center
          class="m3-sunburst-center absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center overflow-hidden rounded-full p-2 text-center"
          :class="zoomed && drillable && active && 'cursor-zoom-out hover:bg-on-surface/8 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-secondary active:bg-on-surface/10'"
          :style="{ width: `${centerSize}px`, height: `${centerSize}px` }"
          @click="zoomed && drillable && active && back($event)"
        >
          <slot name="center" :entry="toEntry(shown)" :current="toEntry(current)" :zoomed="zoomed" :back="() => back()">
            <span class="line-clamp-2 max-w-full text-label-medium break-words text-on-surface-variant">{{ shown.label }}</span>
            <span class="max-w-full truncate tabular-nums" :class="centerSize >= 110 ? 'text-title-large' : 'text-title-small'"><bdi>{{ chart.fmtValue(shown.value) }}</bdi></span>
            <span v-if="shown !== current && centerSize >= 80" class="text-label-small text-on-surface-variant tabular-nums">{{ chart.fmtShare(shown.value / current.value) }}</span>
          </slot>
        </component>
      </template>
      <div v-else class="flex h-full items-center justify-center text-body-medium text-on-surface-variant">
        <slot name="empty">{{ t.statsNoData }}</slot>
      </div>

      <MChartTip v-if="tip" :x="tip.x" :y="tip.y" :width="W">
        <slot name="tooltip" :entry="toEntry(tip.item)">
          <div class="font-medium">{{ tipPath(tip.item) }}</div>
          <div class="tabular-nums"><bdi>{{ chart.details(tip.item) }}</bdi></div>
        </slot>
      </MChartTip>
    </div>

    <MScaleLegend
      v-if="legend && colorBy === 'metric' && chart.metrics.value.length"
      class="shrink-0"
      :scale="chart.metricScale.value"
      :format="chart.fmtMetric"
      :diverging="scale === 'diverging'"
      :value="hovered?.metric"
    />
    <span class="sr-only" aria-live="polite">{{ chart.live.value }}</span>
  </div>
</template>

<style>
/* Defaults in the base layer so a size class on the component wins (see MShape). */
@layer base {
  .m3-sunburst {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    height: 20rem;
  }
}
.m3-sunburst-arc {
  fill: var(--m3-fill);
}
.m3-sunburst-part > * {
  transition: opacity 150ms;
}
/* Away from the hovered node's path. On the shapes: the group's own opacity belongs to the zoom */
.m3-sunburst-dim > * {
  opacity: 0.4;
}
.m3-sunburst-selected {
  stroke: var(--color-on-surface);
  stroke-width: 2px;
}
.m3-sunburst-center {
  transition: background-color 150ms;
}
</style>

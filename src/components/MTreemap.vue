<script setup lang="ts" generic="T extends HierarchyNode = HierarchyNode">
/**
 * MTreemap — a hierarchy as nested rectangles, each as large as its value: disk usage, a budget, a portfolio, sales by
 * category. Give it the tree (leaves with a `value`; parents add up) and it lays it out squarified, groups with a
 * header, what's too small gathered in "Other". Opening a node zooms into it, with breadcrumbs to come back
 * (`v-model` is the node shown). Colors go by first-level branch, or by a `metric` on a color scale (green up, red
 * down). Labels show whole or not at all; the tooltip has the rest. New data springs into place. Tab reaches the
 * chart, arrows move to the tile on that side (a group is its header), Enter opens or selects, Escape goes back.
 * It fills its box, 320px tall by default: size it with classes. The layout stays left to right in right-to-left
 * pages, like other charts. Not an M3 component.
 *
 * @slot tile Replaces a tile's content: `{ entry, width, height, label }` (its size in px, `label` how the default one
 *   would fit, or null when it's hidden)
 * @slot header Replaces a group header's content: `{ entry, width }`
 * @slot tooltip Replaces the tooltip's content: `{ entry }`
 * @slot breadcrumbs Replaces the breadcrumbs: `{ path, go }` (`path` from the whole to the node shown)
 * @slot empty What shows without data
 * @event update:modelValue The node now shown (its `id`, or its path of labels), null for the whole
 * @event update:selected The node picked without opening it (a leaf, or any with `drillable` off)
 * @event select A node was clicked or chosen with Enter, opened or not
 * @event hover The node under the pointer or the keyboard focus, or null
 */
import { computed, ref } from 'vue'
import MBreadcrumbs from './MBreadcrumbs.vue'
import MIcon from './MIcon.vue'
import MChartTip from './_MChartTip.vue'
import MScaleLegend from './_MScaleLegend.vue'
import { useContentBox } from '../composables/_useContentBox'
import { useHierarchyChart, useZoomMarks } from '../composables/_useHierarchyChart'
import { textWidth } from '../composables/_chartFormat'
import { fitTile, mapBox, nearestTile, treemapLayout, type Box, type TreemapTile } from '../composables/_treemapLayout'
import { toEntry, type HierarchyEntry, type HierarchyNode } from '../composables/chartHierarchy'
import type { ChartNumberFormat } from '../composables/_chartFormat'

const props = withDefaults(
  defineProps<{
    /** The tree: a root node, or its first level as an array. Leaves need a `value`; negative and zero ones are left out */
    data: T | T[]
    /** The node shown (v-model): its `id`, or its path of labels ("Europe/Spain") when it has none. Null is the whole */
    modelValue?: string | number | null
    /** The highlighted node (v-model:selected) */
    selected?: string | number | null
    /** Levels drawn at once; deeper ones wait for the zoom */
    depth?: number
    /** Children under this fraction of their parent are grouped in "Other", which opens like any node. 0 draws them all */
    minShare?: number
    /** At most this many children per node, "Other" included */
    maxItems?: number
    /** Largest first; false keeps the data's order (with worse proportions) */
    sort?: boolean
    /** `branch`: each first-level node has a color. `metric`: each tile's `metric` on a color scale */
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
    /** Space between tiles, px */
    gap?: number
    /** Group names above their tiles */
    headers?: boolean
    /** `fit` shows a label whole or not at all, `truncate` cuts it with an ellipsis, `none` */
    labels?: 'fit' | 'truncate' | 'none'
    /** The value under the label, when it fits */
    showValues?: boolean
    /** The path to the node shown, to go back; there when the data has more than one level */
    breadcrumbs?: boolean
    /** Name of the whole in the breadcrumbs; the root node's label, or "All" */
    rootLabel?: string
    /** Opening a node with children zooms into it; false only selects */
    drillable?: boolean
    /** Hover, focus and events; false draws a still picture */
    interactive?: boolean
    /** Name, value and share on hover and focus */
    tooltip?: boolean
    /** Values: Intl.NumberFormat options, or a function (bytes, durations) */
    format?: ChartNumberFormat
    /** Metrics: Intl.NumberFormat options, or a function */
    metricFormat?: ChartNumberFormat
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Accessible name; "Treemap" in the app's language by default */
    label?: string
    /** Spring to new data and between nodes; false (or reduced motion) jumps */
    animate?: boolean
  }>(),
  {
    depth: 2,
    minShare: 0.005,
    sort: true,
    colorBy: 'branch',
    scale: 'diverging',
    legend: true,
    gap: 3,
    headers: true,
    labels: 'fit',
    showValues: true,
    breadcrumbs: true,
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
  tile?(props: { entry: HierarchyEntry<T>; width: number; height: number; label: ReturnType<typeof fitTile> }): unknown
  header?(props: { entry: HierarchyEntry<T>; width: number }): unknown
  tooltip?(props: { entry: HierarchyEntry<T> }): unknown
  breadcrumbs?(props: { path: HierarchyEntry<T>[]; go: (id: string | number | null) => void }): unknown
  empty?(): unknown
}>()

const root = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const { width: W, height: H } = useContentBox(stage, { width: 320, height: 320 })

const chart = useHierarchyChart<T>(props, {
  current: (id) => emit('update:modelValue', id),
  selected: (id) => emit('update:selected', id),
  select: (entry) => emit('select', entry),
  hover: (entry) => emit('hover', entry),
}, root)
const { t, tree, current, crumbs, focusKey, focusVisible, hovered, pointer } = chart

const HEADER = 24
const tiles = computed(() =>
  treemapLayout(current.value, W.value, H.value, { depth: Math.max(1, props.depth), gap: props.gap, padding: Math.max(4, props.gap), header: props.headers ? HEADER : 0 }),
)
chart.watchMarks(() => tiles.value)

// ─── Motion: x, y, w, h in px and the opacity in percent ───────────────────────────────────────────────────────────
const vector = (b: Box, opacity = 100) => [b.x, b.y, b.w, b.h, opacity]
const view = computed<Box>(() => ({ x: 0, y: 0, w: W.value, h: H.value }))
const { drawn, get } = useZoomMarks<T, TreemapTile<T>, Box>({
  marks: () => tiles.value,
  geometry: () => view.value,
  size: () => `${W.value}x${H.value}`,
  current: () => current.value,
  animate: () => props.animate,
  at: (tile) => vector(tile),
  // Going in, the opened tile's box grows to the whole view; going out, the whole view shrinks into it
  zoom: (way, dir, tile, pivot, box) => vector((way === 'leave') === (dir === 'in') ? mapBox(tile, pivot, box) : mapBox(tile, box, pivot), 0),
  fade: (tile) => vector({ x: tile.x + tile.w / 2, y: tile.y + tile.h / 2, w: 0, h: 0 }, 0),
  write() {
    for (const [key, el] of chart.els) Object.assign((el as HTMLElement).style, styleAt(key))
  },
})

function styleAt(key: string): Record<string, string> {
  const v = get(key)
  if (!v) return {}
  return {
    transform: `translate(${v[0]!.toFixed(2)}px, ${v[1]!.toFixed(2)}px)`,
    width: `${Math.max(0, v[2]!).toFixed(2)}px`,
    height: `${Math.max(0, v[3]!).toFixed(2)}px`,
    opacity: String(Math.max(0, Math.min(1, v[4]! / 100))),
  }
}

// ─── Tiles ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const cells = computed(() =>
  drawn.value.map(({ mark: tile, ghost }) => {
    const { item, w, h, group } = tile
    const paint = chart.paint(item)
    const value = props.showValues ? chart.fmtValue(item.value) : ''
    return {
      ...tile,
      ghost,
      radius: Math.min(group ? 12 : 8, w / 4, h / 4),
      fill: group ? `color-mix(in oklab, ${paint.fill} 20%, var(--color-surface-container-low))` : paint.fill,
      ink: group ? 'var(--color-on-surface)' : paint.ink,
      text: group || props.labels === 'none' ? null : fitTile(item.label, value, w, h, props.labels === 'truncate'),
      value,
      headerValue: group && tile.header > 0 && value && textWidth(item.label, 12) + textWidth(value, 12) + 28 <= w,
    }
  }),
)
const TYPE = { title: 'text-title-medium', large: 'text-label-large', medium: 'text-label-medium', small: 'text-label-small' }

const tabKey = computed(() => (tiles.value.some((x) => x.key === focusKey.value) ? focusKey.value : tiles.value[0]?.key))
const selectedKey = computed(() => (props.selected == null ? null : String(props.selected)))
const active = computed(() => props.interactive)
const nested = computed(() => tree.value.root.children.some((c) => c.children.length > 0))

const DIRS: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }
function onKeydown(e: KeyboardEvent) {
  if (chart.onKey(e, tiles.value)) return
  const dir = DIRS[e.key]
  const from = tiles.value.find((x) => x.key === tabKey.value)
  if (!dir || !from) return
  e.preventDefault()
  chart.focusMark((nearestTile(tiles.value, from, dir) ?? from).key)
}

const tip = computed(() => {
  const item = hovered.value
  const tile = item && tiles.value.find((x) => x.key === item.key)
  if (!tile || !props.tooltip) return null
  return { item: tile.item, x: pointer.value?.x ?? tile.x + tile.w / 2, y: pointer.value?.y ?? tile.y }
})

defineExpose({
  /** Shows a node: its `id` or path of labels, null for the whole */
  zoomTo: chart.go,
  /** Goes to the parent of the node shown */
  zoomOut: chart.up,
  /** Focuses the chart's current tile */
  focus: () => tabKey.value !== undefined && chart.focusMark(tabKey.value, false),
})
</script>

<template>
  <div ref="root" class="m3-treemap text-on-surface" role="group" :aria-label="label ?? t.treemapLabel">
    <slot v-if="breadcrumbs && drillable && interactive && nested" name="breadcrumbs" :path="crumbs.map((i) => toEntry(i))" :go="chart.go">
      <MBreadcrumbs class="shrink-0" :items="crumbs.map((i) => ({ label: i.label }))" @select="(_, i) => chart.go(crumbs[i]?.key)" />
    </slot>

    <div ref="stage" class="relative min-h-0 w-full flex-1">
      <div
        v-if="tiles.length"
        class="absolute inset-0 overflow-hidden rounded-sm select-none"
        :role="active ? 'tree' : 'list'"
        :aria-label="current.label || (label ?? t.treemapLabel)"
        @pointermove="chart.onPointerMove($event, stage!)"
        @pointerleave="chart.onPointerLeave"
        @click="chart.onClick($event, stage!)"
        @keydown="onKeydown"
        @focusin="chart.onFocusIn"
        @focusout="chart.onFocusOut"
      >
        <div
          v-for="c in cells"
          :key="c.key"
          :ref="(el) => chart.setEl(c.key, el)"
          :data-key="c.ghost ? undefined : c.key"
          :data-tile="c.ghost ? undefined : c.group ? 'group' : 'leaf'"
          :role="c.ghost ? 'presentation' : active ? 'treeitem' : 'listitem'"
          :aria-hidden="c.ghost || undefined"
          :aria-level="active && !c.ghost ? c.level : undefined"
          :aria-expanded="active && !c.ghost && c.item.children.length ? c.group : undefined"
          :aria-selected="active && !c.ghost && selectedKey !== null ? c.key === selectedKey : undefined"
          :aria-label="c.ghost ? undefined : chart.describe(c.item)"
          :tabindex="!active || c.ghost ? undefined : c.key === tabKey ? 0 : -1"
          class="m3-treemap-tile absolute top-0 left-0 overflow-hidden outline-none"
          :class="[
            !c.ink && 'm3-chart-ink',
            active && !c.ghost && 'm3-treemap-live',
            active && (drillable && c.item.children.length ? 'cursor-zoom-in' : 'cursor-pointer'),
            c.ghost && 'pointer-events-none',
            !c.ghost && c.key === selectedKey && 'm3-treemap-selected',
            focusVisible && !c.ghost && c.key === focusKey && 'm3-treemap-focus',
          ]"
          :style="{ ...styleAt(c.key), '--m3-fill': c.fill, backgroundColor: 'var(--m3-fill)', color: c.ink, borderRadius: `${c.radius}px` }"
        >
          <!-- The content keeps the size the tile will have, so nothing wraps again on every frame -->
          <div v-if="c.group && c.header" class="flex items-center gap-2 px-2 text-label-medium" :style="{ width: `${c.w}px`, height: `${c.header}px` }">
            <slot name="header" :entry="toEntry(c.item)" :width="c.w">
              <span class="min-w-0 flex-1 truncate">{{ c.item.label }}</span>
              <span v-if="c.headerValue" class="shrink-0 text-on-surface-variant tabular-nums"><bdi>{{ c.value }}</bdi></span>
            </slot>
          </div>
          <div v-else-if="!c.group" class="relative px-1.5 py-1" :style="{ width: `${c.w}px`, height: `${c.h}px` }">
            <slot name="tile" :entry="toEntry(c.item)" :width="c.w" :height="c.h" :label="c.text">
              <template v-if="c.text">
                <div
                  data-tile-label
                  :class="[TYPE[c.text.type], labels === 'truncate' && c.text.lines === 1 ? 'truncate' : 'break-words']"
                >{{ c.item.label }}</div>
                <div v-if="c.text.value" class="text-body-small tabular-nums"><bdi>{{ c.value }}</bdi></div>
                <MIcon v-if="active && drillable && c.item.children.length && c.w >= 88 && c.h >= 72" name="zoom_in" :size="16" class="absolute end-1.5 bottom-1.5" />
              </template>
            </slot>
          </div>
        </div>
      </div>
      <div v-else class="flex h-full items-center justify-center text-body-medium text-on-surface-variant">
        <slot name="empty">{{ t.statsNoData }}</slot>
      </div>

      <MChartTip v-if="tip" :x="tip.x" :y="tip.y" :width="W">
        <slot name="tooltip" :entry="toEntry(tip.item)">
          <div class="font-medium">{{ tip.item.label }}</div>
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
  .m3-treemap {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    height: 20rem;
  }
}
/* The M3 state layer over the tile, in its content color */
.m3-treemap-tile::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background-color: currentColor;
  opacity: 0;
  transition: opacity 150ms;
}
.m3-treemap-live:hover::after {
  opacity: 0.08;
}
.m3-treemap-live:active::after {
  opacity: 0.1;
}
/* Drawn inside: neighbors and the chart's own edge would cover a ring around the tile. In the content color, the one
   that's sure to stand out from the fill */
.m3-treemap-selected {
  box-shadow: inset 0 0 0 2px currentColor;
}
.m3-treemap-focus {
  outline: 3px solid currentColor;
  outline-offset: -5px;
}
</style>

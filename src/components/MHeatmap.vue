<script lang="ts">
/** One cell of `data` given as a list */
export interface HeatmapPoint {
  /** Its column: a category or a number */
  x: string | number
  /** Its row */
  y: string | number
  /** Null (or left out): no data */
  value?: number | null
}

/** `data` as rows of values; null or undefined where there's none */
export type HeatmapMatrix = (number | null | undefined)[][]

/** A cell, as the slots and events get it */
export interface HeatmapMatrixCell<T = HeatmapPoint> {
  x: string | number
  y: string | number
  value: number | null
  row: number
  column: number
  /** The value as text ("No data" when missing) */
  text: string
  /** Your point, when `data` is a list */
  point?: T
}
</script>

<script setup lang="ts" generic="T extends HeatmapPoint = HeatmapPoint">
/**
 * MHeatmap — a matrix of values as tinted cells, for any two categories or numbers: visits by weekday and hour,
 * a correlation matrix, a confusion matrix, retention by cohort. (MCalendarHeatmap is the one for dates.) The scale
 * goes from low to high or both ways from a middle value, continuous or in steps, mixed from theme roles, with the
 * text over each cell in whichever of black or white reads best. Pointing at a cell marks its row and column. Cells
 * share the width, or stay square; when they don't fit it scrolls and the headers stay. A hundred by a hundred cells
 * are fine (keep a matrix that big in a variable, not written in the template). Tab reaches the grid, arrows move by
 * cell, Home and End along the row, with Ctrl to the corners, Page Up and Down by ten rows, Enter or Space select
 * (`v-model`). Mirrored in right-to-left pages, like a table. Not an M3 component.
 *
 * @slot cell Replaces a cell's content: `{ cell }`
 * @slot tooltip Replaces the tooltip's content: `{ cell }`
 * @slot column Replaces a column's label: `{ value, index, text }`
 * @slot row Replaces a row's label: `{ value, index, text }`
 * @slot empty What shows without data
 * @event update:modelValue The cell picked, `{ x, y }`
 * @event select A cell was clicked or chosen with Enter or Space
 * @event hover The cell under the pointer or the keyboard focus, or null
 */
import { computed, nextTick, ref, shallowRef, useSlots, watch } from 'vue'
import MChartTip from './_MChartTip.vue'
import MScaleLegend from './_MScaleLegend.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useContentBox } from '../composables/_useContentBox'
import { useFieldBg } from '../composables/useFieldBg'
import { colorOf } from '../composables/_colorRole'
import type { ChartNumberFormat } from '../composables/_chartFormat'
import { colorScale } from '../composables/_colorScale'
import { heatmapGrid, heatmapTotals } from '../composables/_heatmapGrid'
import { textWidth } from '../composables/_chartFormat'
import { intlNumber } from '../composables/_intl'
import { logicalKey } from '../composables/_rtl'
import { DEFAULT_EFFECTS, useSpring } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<{
    /** Rows of values (`[[1, 2], [3, null]]`, named by `xs` and `ys`) or a list of `{ x, y, value }`. Of repeated points the last one counts */
    data: HeatmapMatrix | T[]
    /** The columns, in order. Left out: 1, 2, 3… for rows of values, or those in the list (as they come, numbers ascending) */
    xs?: (string | number)[]
    /** The rows, top to bottom. Left out: like `xs` */
    ys?: (string | number)[]
    /** The selected cell (v-model) */
    modelValue?: { x: string | number; y: string | number } | null
    /** `sequential` from low to high, or `diverging` both ways from `mid` */
    scale?: 'sequential' | 'diverging'
    /** The scale's low end; from the data by default */
    min?: number
    /** The scale's high end; from the data by default */
    max?: number
    /** The neutral value of a diverging scale (0) */
    mid?: number
    /** Color of the low end, an M3 role or CSS color (`surface-container-highest` sequential, `error` diverging) */
    lowColor?: string
    /** Color of the middle of a diverging scale */
    midColor?: string
    /** Color of the high end (`primary` sequential, `info` diverging) */
    highColor?: string
    /** A number of equal steps, or the values where the color changes. Continuous by default */
    steps?: number | number[]
    /** `fluid` cells share the width (never under `cellSize`), `square` ones are `cellSize` on both sides */
    shape?: 'fluid' | 'square'
    /** Height of a cell and its smallest width, px. Cells with `values` grow to fit them */
    cellSize?: number
    /** Space between cells, px */
    gap?: number
    /** The value written in each cell */
    values?: boolean
    /** Column and row labels */
    axes?: boolean
    /** Text of a column's label */
    formatX?: (x: string | number) => string
    /** Text of a row's label */
    formatY?: (y: string | number) => string
    /** A total per row, per column, or both (true) */
    totals?: boolean | 'row' | 'column'
    /** What the totals are */
    totalsBy?: 'sum' | 'mean'
    /** The color scale below */
    legend?: boolean
    /** Mark the row and column of the hovered cell */
    highlight?: boolean
    /** Row, column and value on hover and focus */
    tooltip?: boolean
    /** Hover, focus and events; false draws a still picture */
    interactive?: boolean
    /** Values: Intl.NumberFormat options, or a function */
    format?: ChartNumberFormat
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Color behind the headers that stay while it scrolls, an M3 role or CSS color; found from the page by default */
    surface?: string
    /** Accessible name; "Heatmap" in the app's language by default */
    label?: string
    /** Fade the colors to new data; false, reduced motion or over 1,500 cells jumps */
    animate?: boolean
  }>(),
  {
    modelValue: null,
    scale: 'sequential',
    shape: 'fluid',
    cellSize: 32,
    gap: 2,
    values: false,
    axes: true,
    totals: false,
    totalsBy: 'sum',
    legend: true,
    highlight: true,
    tooltip: true,
    interactive: true,
    animate: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [cell: { x: string | number; y: string | number }]
  select: [cell: HeatmapMatrixCell<T>]
  hover: [cell: HeatmapMatrixCell<T> | null]
}>()

defineSlots<{
  cell?(props: { cell: HeatmapMatrixCell<T> }): unknown
  tooltip?(props: { cell: HeatmapMatrixCell<T> }): unknown
  column?(props: { value: string | number; index: number; text: string }): unknown
  row?(props: { value: string | number; index: number; text: string }): unknown
  empty?(): unknown
}>()
const slots = useSlots()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)

const root = ref<HTMLElement | null>(null)
const frame = ref<HTMLElement>()
const scroller = ref<HTMLElement>()
const { width: W } = useContentBox(scroller, { width: 320, height: 240 })
const { resolvedFieldBg } = useFieldBg(root, () => colorOf(props.surface))

const grid = computed(() => heatmapGrid<T>(props.data, props.xs, props.ys))
const rowCount = computed(() => (grid.value.xs.length ? grid.value.ys.length : 0))
const colCount = computed(() => grid.value.xs.length)

const ANIMATED_CELLS = 1500
const small = computed(() => rowCount.value * colCount.value <= ANIMATED_CELLS)

// ─── Text ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const formatValue = computed(() => {
  const f = props.format
  if (typeof f === 'function') return f
  const intl = intlNumber(lang.value, f ?? { maximumFractionDigits: 2 })
  return (v: number) => intl.format(v)
})
// Without grouping: a number on an axis may well be a year
const axisText = (v: string | number, f?: (v: string | number) => string) =>
  f ? f(v) : typeof v === 'number' ? intlNumber(lang.value, { useGrouping: false, maximumFractionDigits: 6 }).format(v) : v
const xTexts = computed(() => grid.value.xs.map((v) => axisText(v, props.formatX)))
const yTexts = computed(() => grid.value.ys.map((v) => axisText(v, props.formatY)))

/** Each row's texts: apart from its colors, which change on every frame of an animation */
const rows = computed(() =>
  Array.from({ length: rowCount.value }, (_, r) => {
    const values = grid.value.values[r]!
    const texts = values.map((v) => (v === null ? t.heatmapNoData : formatValue.value(v)))
    return {
      values,
      texts,
      labels: texts.map((value, c) => formatMessage(t.heatmapCell, { x: xTexts.value[c]!, y: yTexts.value[r]!, value }, lang.value)),
    }
  }),
)
const hasMissing = computed(() => rows.value.some((row) => row.values.includes(null)))
const hasValues = computed(() => rows.value.some((row) => row.values.some((v) => v !== null)))

function cellAt(r: number, c: number): HeatmapMatrixCell<T> {
  const g = grid.value
  return { x: g.xs[c]!, y: g.ys[r]!, value: g.values[r]![c]!, row: r, column: c, text: rows.value[r]!.texts[c]!, point: g.points?.[r]?.[c] }
}

// ─── Totals ────────────────────────────────────────────────────────────────────────────────────────────────────────
const rowTotals = computed(() => props.totals === true || props.totals === 'row')
const colTotals = computed(() => props.totals === true || props.totals === 'column')
const totals = computed(() => {
  if (!props.totals) return null
  const x = heatmapTotals(grid.value.values, colCount.value, props.totalsBy)
  const text = (v: number | null) => (v === null ? '' : formatValue.value(v))
  return { rows: x.rows.map(text), columns: x.columns.map(text), all: text(x.all) }
})
const totalName = computed(() => (props.totalsBy === 'mean' ? t.heatmapAverage : t.heatmapTotal))

// ─── Colors ────────────────────────────────────────────────────────────────────────────────────────────────────────
function* everyValue() {
  for (const row of grid.value.values) yield* row
}
const colors = computed(() => {
  const diverging = props.scale === 'diverging'
  return colorScale(everyValue(), {
    type: props.scale,
    min: props.min,
    max: props.max,
    mid: props.mid,
    lowColor: props.lowColor ?? (diverging ? 'error' : 'surface-container-highest'),
    midColor: props.midColor ?? 'surface-container-highest',
    highColor: props.highColor ?? (diverging ? 'info' : 'primary'),
    steps: props.steps,
  })
})
const positions = computed(() => grid.value.values.map((row) => row.map((v) => (v === null ? null : colors.value.position(v)))))
// Thousandths of the scale, what springs when the data changes. Thousands of them would cost more than the fade is worth
const targets = computed(() => (small.value ? positions.value.flat().map((p) => (p ?? 0) * 1000) : []))
const shown = shallowRef<readonly number[]>([...targets.value])
const { snap } = useSpring(() => targets.value, (v) => (shown.value = [...v]), DEFAULT_EFFECTS)
watch([targets, () => `${rowCount.value}x${colCount.value}`], ([, dims], [, was]) => {
  // Other rows or columns: the old colors belong to other cells
  if (!props.animate || dims !== was || shouldReduceMotion()) snap()
})
const fills = computed(() => {
  const n = colCount.value
  return positions.value.map((row, r) =>
    row.map((p, c) => (p === null ? null : colors.value.at(small.value ? (shown.value[r * n + c] ?? p * 1000) / 1000 : p))),
  )
})

// ─── Sizes ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const longest = (texts: readonly string[], size = 12) => {
  let w = 0
  for (const s of texts) w = Math.max(w, textWidth(s, size))
  return w
}
/** Room around the cells for the focus ring and the row and column marks, which the scroller would cut */
const PAD = 4
const size = computed(() => {
  const n = Math.max(1, colCount.value)
  const wanted = Math.max(4, props.cellSize)
  // Written values are never cut: the cells grow and the chart scrolls
  const text = props.values ? Math.max(0, ...rows.value.map((r) => longest(r.texts.filter((_, c) => r.values[c] !== null)))) + 8 : 0
  const colText = colTotals.value ? longest(totals.value!.columns) + 8 : 0
  const min = Math.max(wanted, text, colText)
  const head = props.axes ? Math.min(140, Math.max(longest(yTexts.value), colTotals.value ? textWidth(totalName.value, 12) : 0) + 12) : 0
  const end = rowTotals.value ? Math.max(longest([...totals.value!.rows, totals.value!.all]), textWidth(totalName.value, 12)) + 12 : 0
  const fixed = (head ? head + props.gap : 0) + (end ? end + props.gap : 0)
  const free = (W.value - 2 * PAD - fixed - props.gap * (n - 1)) / n
  const w = props.shape === 'square' ? min : Math.max(min, free)
  const h = props.shape === 'square' ? min : Math.max(wanted, props.values ? 20 : 0)
  return { min, w, h, head, end, width: 2 * PAD + fixed + n * min + props.gap * (n - 1), radius: Math.min(4, w / 4, h / 4) }
})

/** Column labels lie down when they fit; otherwise long ones stand up, and those that would still collide are skipped */
const xAxis = computed(() => {
  const w = longest(xTexts.value)
  const pitch = size.value.w + props.gap
  if (w <= pitch) return { upright: false, every: 1, height: 20 }
  if (grid.value.xs.every((x) => typeof x === 'number')) return { upright: false, every: Math.ceil((w + 6) / pitch), height: 20 }
  return { upright: true, every: Math.max(1, Math.ceil(16 / pitch)), height: Math.min(120, w + 10) }
})
const yEvery = computed(() => Math.max(1, Math.ceil(14 / (size.value.h + props.gap))))

const cellStyle = computed(() => (props.shape === 'square' ? { flex: `0 0 ${size.value.min}px` } : { flex: `1 0 ${size.value.min}px` }))

// ─── Hover, focus, selection ───────────────────────────────────────────────────────────────────────────────────────
const hover = shallowRef<{ r: number; c: number } | null>(null)
const tip = shallowRef<{ x: number; y: number } | null>(null)
const focus = shallowRef({ r: 0, c: 0 })
const hovered = computed(() => {
  const h = hover.value
  return h && h.r < rowCount.value && h.c < colCount.value ? h : null
})
const selected = computed(() => {
  const m = props.modelValue
  return m ? { r: grid.value.ys.indexOf(m.y), c: grid.value.xs.indexOf(m.x) } : { r: -1, c: -1 }
})
// The selected cell is where Tab lands, until the arrows move on
watch(selected, (s) => { if (s.r >= 0 && s.c >= 0) focus.value = s }, { immediate: true })
/** The Tab stop, inside the grid even after it shrinks */
const tabStop = computed(() => ({ r: Math.min(focus.value.r, rowCount.value - 1), c: Math.min(focus.value.c, colCount.value - 1) }))

function setHover(r: number, c: number, el: Element) {
  if (hover.value?.r !== r || hover.value.c !== c) {
    hover.value = { r, c }
    emit('hover', cellAt(r, c))
  }
  const a = el.getBoundingClientRect()
  // Hovered on its way out (a page transition): nothing to place the tooltip in
  const b = frame.value?.getBoundingClientRect()
  if (!b) return
  tip.value = { x: a.left - b.left + a.width / 2, y: a.top - b.top }
}
function clearHover() {
  tip.value = null
  if (!hover.value) return
  hover.value = null
  emit('hover', null)
}
function locate(e: Event) {
  const el = (e.target as Element | null)?.closest?.('[data-c]')
  const row = el?.closest('[data-r]')
  return el && row ? { el, r: Number(row.getAttribute('data-r')), c: Number(el.getAttribute('data-c')) } : null
}
function onPointerMove(e: PointerEvent) {
  if (!props.interactive || e.pointerType === 'touch') return
  const at = locate(e)
  if (!at) return clearHover()
  if (hover.value?.r !== at.r || hover.value.c !== at.c || !tip.value) setHover(at.r, at.c, at.el)
}
function onFocusIn(e: FocusEvent) {
  const at = locate(e)
  if (!at) return
  focus.value = { r: at.r, c: at.c }
  setHover(at.r, at.c, at.el)
}
function onFocusOut(e: FocusEvent) {
  // On to the next cell, not away
  if (!scroller.value?.contains(e.relatedTarget as Node | null)) clearHover()
}
function pick(r: number, c: number) {
  const cell = cellAt(r, c)
  focus.value = { r, c }
  emit('update:modelValue', { x: cell.x, y: cell.y })
  emit('select', cell)
}
function onClick(e: MouseEvent) {
  const at = props.interactive ? locate(e) : null
  if (at) pick(at.r, at.c)
}

async function moveTo(r: number, c: number) {
  focus.value = { r: Math.max(0, Math.min(rowCount.value - 1, r)), c: Math.max(0, Math.min(colCount.value - 1, c)) }
  await nextTick()
  // The scroller's scroll-padding keeps it clear of the headers
  scroller.value?.querySelector<HTMLElement>(`[data-r="${focus.value.r}"] [data-c="${focus.value.c}"]`)?.focus()
}
function onKeydown(e: KeyboardEvent) {
  if (!props.interactive || !locate(e) || e.altKey) return
  const { r, c } = tabStop.value
  const ends = e.ctrlKey || e.metaKey
  switch (logicalKey(e, scroller.value)) {
    case 'ArrowRight': void moveTo(r, c + 1); break
    case 'ArrowLeft': void moveTo(r, c - 1); break
    case 'ArrowDown': void moveTo(r + 1, c); break
    case 'ArrowUp': void moveTo(r - 1, c); break
    case 'PageDown': void moveTo(r + 10, c); break
    case 'PageUp': void moveTo(r - 10, c); break
    case 'Home': void moveTo(ends ? 0 : r, 0); break
    case 'End': void moveTo(ends ? Infinity : r, Infinity); break
    case 'Enter':
    case ' ': pick(r, c); break
    default: return
  }
  e.preventDefault()
}

// A slot reads whatever its page likes, so its rows can't be skipped: a new object never equals the last one
const slotKey = () => (slots.cell || slots.row ? {} : null)
const inked = computed(() => props.values || !!slots.cell)
const layoutKey = computed(() => `${size.value.min}|${size.value.h}|${size.value.head}|${size.value.end}|${props.gap}|${props.shape}|${yEvery.value}|${props.values}|${props.interactive}|${props.axes}`)

defineExpose({
  /** Moves the focus (and the scroll) to a cell */
  focusCell(x: string | number, y: string | number) {
    const r = grid.value.ys.indexOf(y)
    const c = grid.value.xs.indexOf(x)
    if (r >= 0 && c >= 0) void moveTo(r, c)
  },
})
</script>

<template>
  <div ref="root" class="m3-heat-matrix text-on-surface" :style="{ '--m3-heat-matrix-bg': resolvedFieldBg }">
    <!-- Hidden rather than left out: its width is followed from the start, for data that arrives later -->
    <div v-show="rowCount" ref="frame" class="relative flex min-h-0 flex-col">
      <div
        ref="scroller"
        class="min-h-0 overflow-auto"
        :role="interactive ? 'grid' : 'table'"
        :aria-label="label ?? t.heatmapLabel"
        :style="{ scrollPaddingTop: axes ? `${xAxis.height + 6}px` : undefined, scrollPaddingInlineStart: axes ? `${size.head + 6}px` : undefined }"
        @scroll.passive="tip = null"
        @pointermove="onPointerMove"
        @pointerleave="clearHover"
        @click="onClick"
        @keydown="onKeydown"
        @focusin="onFocusIn"
        @focusout="onFocusOut"
      >
        <div role="presentation" class="relative flex flex-col" :class="shape === 'square' && 'w-max'" :style="{ minWidth: `${size.width}px`, padding: `${PAD}px`, gap: `${gap}px` }">
          <!-- Column labels -->
          <div v-if="axes" role="row" class="m3-heat-matrix-head sticky top-0 z-[3] flex text-label-medium text-on-surface-variant" :style="{ gap: `${gap}px`, height: `${xAxis.height}px` }">
            <div role="columnheader" class="m3-heat-matrix-head sticky start-0 z-[1] shrink-0" :style="{ width: `${size.head}px` }" />
            <div
              v-for="(text, c) in xTexts"
              :key="c"
              role="columnheader"
              :aria-label="text"
              class="flex min-w-0 justify-center"
              :class="xAxis.upright ? 'items-end pb-1' : 'items-center'"
              :style="cellStyle"
            >
              <slot name="column" :value="grid.xs[c]!" :index="c" :text="text">
                <span
                  v-if="c % xAxis.every === 0"
                  class="shrink-0 rounded-xs whitespace-nowrap"
                  :class="[
                    xAxis.upright && 'max-h-28 rotate-180 truncate [writing-mode:vertical-rl]',
                    highlight && hovered?.c === c && 'm3-heat-matrix-mark',
                  ]"
                ><bdi>{{ text }}</bdi></span>
              </slot>
            </div>
            <div v-if="rowTotals" role="columnheader" class="flex shrink-0 items-end justify-end pb-0.5 whitespace-nowrap" :style="{ width: `${size.end}px` }">{{ totalName }}</div>
          </div>

          <!-- A row renders again only when something of its own changes: pointing at a cell of a big matrix touches two of them -->
          <div
            v-for="(row, r) in rows"
            :key="r"
            v-memo="[row, fills[r], layoutKey, highlight && hovered?.r === r, tabStop.r === r ? tabStop.c : -1, selected.r === r ? selected.c : -1, totals, slotKey()]"
            role="row"
            :data-r="r"
            class="flex"
            :style="{ gap: `${gap}px`, height: `${size.h}px` }"
          >
            <div
              v-if="axes"
              role="rowheader"
              :aria-label="yTexts[r]"
              class="m3-heat-matrix-head sticky start-0 z-[2] flex shrink-0 items-center text-label-medium text-on-surface-variant"
              :style="{ width: `${size.head}px` }"
            >
              <slot name="row" :value="grid.ys[r]!" :index="r" :text="yTexts[r]!">
                <span v-if="r % yEvery === 0" class="truncate rounded-xs" :class="highlight && hovered?.r === r && 'm3-heat-matrix-mark'">{{ yTexts[r] }}</span>
              </slot>
            </div>
            <div
              v-for="(text, c) in row.texts"
              :key="c"
              :role="interactive ? 'gridcell' : 'cell'"
              :data-c="c"
              :aria-label="row.labels[c]"
              :aria-selected="interactive && selected.r === r ? selected.c === c : undefined"
              :tabindex="interactive ? (tabStop.r === r && tabStop.c === c ? 0 : -1) : undefined"
              class="m3-heat-matrix-cell flex min-w-0 focus-visible:relative focus-visible:z-[1] focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-secondary items-center justify-center overflow-hidden text-label-medium tabular-nums"
              :class="[
                fills[r]![c] === null ? 'm3-chart-missing' : (inked || (selected.r === r && selected.c === c)) && 'm3-chart-ink',
                interactive && 'cursor-pointer',
                selected.r === r && selected.c === c && 'm3-heat-matrix-selected',
              ]"
              :style="{ ...cellStyle, '--m3-fill': fills[r]![c] ?? undefined, borderRadius: `${size.radius}px` }"
            >
              <slot name="cell" :cell="cellAt(r, c)"><template v-if="values && row.values[c] !== null"><bdi>{{ text }}</bdi></template></slot>
            </div>
            <div v-if="rowTotals" :role="interactive ? 'gridcell' : 'cell'" class="flex shrink-0 items-center justify-end text-label-medium tabular-nums" :style="{ width: `${size.end}px` }"><bdi>{{ totals!.rows[r] }}</bdi></div>
          </div>

          <!-- Column totals -->
          <div v-if="colTotals" role="row" class="flex h-6 text-label-medium tabular-nums" :style="{ gap: `${gap}px` }">
            <div v-if="axes" role="rowheader" class="m3-heat-matrix-head sticky start-0 z-[2] flex shrink-0 items-center text-on-surface-variant" :style="{ width: `${size.head}px` }">{{ totalName }}</div>
            <div v-for="(text, c) in totals!.columns" :key="c" :role="interactive ? 'gridcell' : 'cell'" class="flex min-w-0 items-center justify-center" :style="cellStyle"><bdi>{{ text }}</bdi></div>
            <div v-if="rowTotals" :role="interactive ? 'gridcell' : 'cell'" class="flex shrink-0 items-center justify-end font-bold" :style="{ width: `${size.end}px` }"><bdi>{{ totals!.all }}</bdi></div>
          </div>

          <!-- The hovered row and column, drawn over the cells so none of them has to change -->
          <template v-if="highlight && hovered">
            <div
              aria-hidden="true"
              data-band="row"
              class="m3-heat-matrix-band"
              :style="{
                insetInlineStart: `${PAD + (size.head ? size.head + gap : 0)}px`,
                width: `${colCount * (size.w + gap) - gap}px`,
                top: `${PAD + (axes ? xAxis.height + gap : 0) + hovered.r * (size.h + gap)}px`,
                height: `${size.h}px`,
              }"
            />
            <div
              aria-hidden="true"
              data-band="column"
              class="m3-heat-matrix-band"
              :style="{
                insetInlineStart: `${PAD + (size.head ? size.head + gap : 0) + hovered.c * (size.w + gap)}px`,
                width: `${size.w}px`,
                top: `${PAD + (axes ? xAxis.height + gap : 0)}px`,
                height: `${rowCount * (size.h + gap) - gap}px`,
              }"
            />
          </template>
        </div>
      </div>

      <MChartTip v-if="tooltip && hovered && tip" :x="tip.x" :y="tip.y" :width="W">
        <slot name="tooltip" :cell="cellAt(hovered.r, hovered.c)">
          <span class="tabular-nums"><bdi>{{ rows[hovered.r]!.labels[hovered.c] }}</bdi></span>
        </slot>
      </MChartTip>
    </div>
    <div v-if="!rowCount" class="flex min-h-32 items-center justify-center text-body-medium text-on-surface-variant">
      <slot name="empty">{{ t.statsNoData }}</slot>
    </div>

    <MScaleLegend
      v-if="legend && hasValues"
      class="shrink-0"
      :scale="colors"
      :format="formatValue"
      :diverging="scale === 'diverging'"
      :value="hovered ? grid.values[hovered.r]![hovered.c] : null"
      :missing="hasMissing ? t.heatmapNoData : undefined"
    />
  </div>
</template>

<style>
/* Defaults in the base layer so a size class on the component wins (see MShape). */
@layer base {
  .m3-heat-matrix {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }
}
/* The headers that stay while the cells scroll under them */
.m3-heat-matrix-head {
  background-color: var(--m3-heat-matrix-bg, var(--color-surface));
}
.m3-heat-matrix-cell:not(.m3-chart-missing) {
  background-color: var(--m3-fill);
}
.m3-heat-matrix-selected {
  box-shadow: inset 0 0 0 2px currentColor;
}
.m3-heat-matrix-mark {
  color: var(--color-on-surface);
  background-color: var(--color-secondary-container);
  box-shadow: 0 0 0 3px var(--color-secondary-container);
}
.m3-heat-matrix-band {
  position: absolute;
  z-index: 1;
  pointer-events: none;
  border-radius: 4px;
  box-shadow: 0 0 0 1.5px var(--color-on-surface);
}
</style>

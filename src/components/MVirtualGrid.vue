<script lang="ts">
import type { VirtualAlign } from '../composables/_useVirtualRange'

export interface VirtualGridScrollOptions {
  /** Where the item's row lands: at the start (default), center or end of the view, or just enough (`auto`) */
  align?: VirtualAlign
  /** `smooth` animates the scroll */
  behavior?: ScrollBehavior
}
</script>

<script setup lang="ts" generic="T">
/**
 * A grid for very large collections (photo galleries, icon pickers, product grids, file managers) that only
 * renders the rows of cells on screen, plus a few around them. Not an M3 component (a plus): it's built from M3
 * pieces (focus ring, color roles, shape scale) on the same row engine as `MVirtualList`.
 *
 * Columns are a fixed `columns` count or, with `minItemWidth`, as many as fit the grid's own width. Rows are a fixed
 * `itemHeight`, follow the column width through `aspectRatio`, or (with neither) are measured: each row is as tall
 * as its tallest cell, `estimatedItemHeight` standing in until it's rendered. It scrolls itself, so give it a height.
 * `end-reached` fires near the end for infinite loading (show `loading` meanwhile).
 *
 * It's an ARIA grid with one tab stop: arrows move by cell (left/right run on into the next/previous row) and by
 * row, PageUp/PageDown by a screenful, Home/End to the row's ends, Ctrl+Home/End to the first/last item; the focused
 * cell is scrolled into view (and rendered) first. With `selectable`, `v-model` holds the selected keys: click or
 * Space toggles a cell, Shift+click or Shift+moving extends from the last one toggled. Clicks on controls inside a
 * cell (buttons, links, inputs, `[data-grid-action]`) don't select.
 *
 * @slot default One cell: `{ item, index, row, column, selected, focused, toggle }`
 * @slot empty Shown when there are no items (and not `loading`); defaults to the locale's "No results"
 * @slot loading Shown after the rows while `loading`; defaults to a spinner
 * @slot footer After the rows (and the loading indicator)
 * @event endReached The last rows came into view (once per length of `items`)
 * @event update:modelValue The selected keys changed (with `selectable`) — powers v-model
 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import MSpinner from './MSpinner.vue'
import { useLocale } from '../composables/useLocale'
import { logicalKey } from '../composables/_rtl'
import { useVirtualRange } from '../composables/_useVirtualRange'

type Key = string | number

const props = withDefaults(defineProps<{
  /** All the items; only the visible rows are rendered */
  items: T[]
  /** Each item's key: a field name or a function. Defaults to `id`, else the index */
  itemKey?: string | ((item: T, index: number) => Key)
  /** A fixed number of columns. Without it, columns come from `minItemWidth` */
  columns?: number
  /** Responsive columns: as many cells at least this wide (px) as fit the grid's width. 160 when `columns` isn't set */
  minItemWidth?: number
  /** Space between cells, both ways (px) */
  gap?: number
  /** A fixed row height (px) */
  itemHeight?: number
  /** Rows as tall as a column is wide divided by this (width / height: 1 = square, 4/3 = landscape) */
  aspectRatio?: number
  /** Measured rows (no `itemHeight` or `aspectRatio`): a row's height guess until it's rendered (px) */
  estimatedItemHeight?: number
  /** Rows rendered beyond each edge of the view */
  overscan?: number
  /** How many rows before the end `end-reached` fires */
  endThreshold?: number
  /** More items are loading: shows the `#loading` slot after the rows */
  loading?: boolean
  /** Cells can be selected (click, Space, Shift to extend); the keys go to v-model */
  selectable?: boolean
  /** The selected items' keys (v-model) */
  modelValue?: Key[]
  /** With selectable, a check badge on the selected cells' start corner. Turn it off to draw your own from `selected` */
  selectionIndicator?: boolean
  /** The grid's accessible name */
  label?: string
}>(), {
  itemKey: 'id',
  gap: 8,
  estimatedItemHeight: 160,
  overscan: 3,
  endThreshold: 3,
  loading: false,
  selectable: false,
  selectionIndicator: true,
})

const emit = defineEmits<{
  endReached: []
  'update:modelValue': [value: Key[]]
}>()

defineSlots<{
  default?: (props: { item: T; index: number; row: number; column: number; selected: boolean; focused: boolean; toggle: () => void }) => unknown
  empty?: () => unknown
  loading?: () => unknown
  footer?: () => unknown
}>()

const locale = useLocale()

const scroller = ref<HTMLElement | null>(null)
const gridEl = ref<HTMLElement | null>(null)
const topSpacer = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewport = ref(0)
// The grid's own width; 0 until measured (and on the server), when FALLBACK_WIDTH stands in
const width = ref(0)
const FALLBACK_WIDTH = 1024

function keyOf(item: T, index: number): Key {
  if (typeof props.itemKey === 'function') return props.itemKey(item, index)
  const v = (item as Record<string, unknown> | null)?.[props.itemKey]
  return typeof v === 'string' || typeof v === 'number' ? v : index
}

const cols = computed(() => {
  if (props.columns) return Math.max(1, Math.floor(props.columns))
  const min = props.minItemWidth ?? 160
  const w = width.value || FALLBACK_WIDTH
  return Math.max(1, Math.floor((w + props.gap) / (min + props.gap)))
})
const rowCount = computed(() => Math.ceil(props.items.length / cols.value))
const colWidth = computed(() => Math.max(0, ((width.value || FALLBACK_WIDTH) - props.gap * (cols.value - 1)) / cols.value))
// A fixed row height (itemHeight / aspectRatio), or null when rows are measured
const fixedHeight = computed(() => props.itemHeight ?? (props.aspectRatio ? colWidth.value / props.aspectRatio : null))

// A row is known by its first item's key
const rowKeyOf = (r: number) => keyOf(props.items[r * cols.value]!, r * cols.value)

const rows = useVirtualRange({
  count: () => rowCount.value,
  keyOf: rowKeyOf,
  estimate: () => fixedHeight.value ?? props.estimatedItemHeight,
  gap: () => props.gap,
  overscan: () => props.overscan,
  offset: () => scrollTop.value - (topSpacer.value?.offsetTop ?? 0),
  viewport: () => viewport.value,
})
const range = rows.range
const tops = rows.offsets
const padTop = computed(() => tops.value[range.value.start] ?? 0)
// The last row has no gap after it
const padBottom = computed(() => {
  const n = rowCount.value
  if (range.value.end >= n) return 0
  return Math.max(0, (tops.value[n] ?? 0) - props.gap - (tops.value[range.value.end] ?? 0))
})

interface Cell { item: T; index: number; key: Key; column: number }
interface Row { row: number; key: Key; cells: Cell[] }
const visibleRows = computed(() => {
  const out: Row[] = []
  const c = cols.value
  for (let r = range.value.start; r < range.value.end; r++) {
    const cells: Cell[] = []
    for (let k = 0; k < c; k++) {
      const index = r * c + k
      if (index >= props.items.length) break
      const item = props.items[index]!
      cells.push({ item, index, key: keyOf(item, index), column: k })
    }
    out.push({ row: r, key: cells[0]!.key, cells })
  }
  return out
})

// New columns regroup every row: forget the measured heights
watch(cols, () => rows.reset())

// Measures the rendered rows (measured mode only)
function measure() {
  if (fixedHeight.value !== null || !gridEl.value) return
  let changed = false
  for (const el of gridEl.value.querySelectorAll<HTMLElement>(':scope > [role="row"]')) {
    const r = Number(el.dataset.row)
    if (r < rowCount.value && rows.setSize(rowKeyOf(r), el.offsetHeight)) changed = true
  }
  if (changed) rows.invalidate()
}

let reached = -1
function checkEnd() {
  const n = props.items.length
  if (n && range.value.end >= rowCount.value - props.endThreshold && reached !== n) {
    reached = n
    emit('endReached')
  }
}

function onScroll() {
  scrollTop.value = scroller.value?.scrollTop ?? 0
  checkEnd()
}

function readSize() {
  const el = scroller.value
  if (!el) return
  viewport.value = el.clientHeight
  const w = el.clientWidth
  if (w !== width.value) {
    width.value = w
    // A new width can rewrap every cell: measure again
    if (fixedHeight.value === null) rows.reset()
  }
}

let observer: ResizeObserver | undefined
onMounted(() => {
  readSize()
  if (typeof ResizeObserver !== 'undefined' && scroller.value) {
    observer = new ResizeObserver(readSize)
    observer.observe(scroller.value)
  }
  nextTick(() => { measure(); checkEnd() })
})
onUpdated(measure)
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.items.length, () => nextTick(checkEnd))

/** Scrolls so item `index` (its row) is in view */
function scrollToIndex(index: number, options: VirtualGridScrollOptions = {}) {
  const el = scroller.value
  if (!el || !props.items.length) return
  const i = Math.min(Math.max(0, index), props.items.length - 1)
  const r = Math.floor(i / cols.value)
  const to = rows.scrollTarget(r, options.align ?? 'start', el.scrollTop, el.clientHeight, topSpacer.value?.offsetTop ?? 0)
  if (to === null) return
  el.scrollTo({ top: to, behavior: options.behavior ?? 'auto' })
}

// ---- Focus (roving tabindex) ----
const active = ref(0)
const focusWithin = ref(false)
watch(() => props.items.length, (n) => { if (active.value > n - 1) active.value = Math.max(0, n - 1) })
const isRendered = (i: number) => {
  const r = Math.floor(i / cols.value)
  return r >= range.value.start && r < range.value.end
}
// The cell Tab lands on: the active one, or the first rendered one while the active one is scrolled away
const tabStop = computed(() => (isRendered(active.value) ? active.value : range.value.start * cols.value))

const cellEl = (i: number) => gridEl.value?.querySelector<HTMLElement>(`[data-index="${i}"]`) ?? null

/** Moves focus to item `index`, scrolling it into view (and rendering it) first */
async function focusIndex(index: number) {
  const n = props.items.length
  if (!n) return
  const i = Math.min(Math.max(0, index), n - 1)
  active.value = i
  scrollToIndex(i, { align: 'auto' })
  // Render the row now, without waiting for the scroll event
  if (scroller.value) scrollTop.value = scroller.value.scrollTop
  await nextTick()
  cellEl(i)?.focus({ preventScroll: true })
}

defineExpose({ scrollToIndex, focusIndex })

function onFocusin(e: FocusEvent) {
  focusWithin.value = true
  const cell = (e.target as Element).closest?.('[data-index]') as HTMLElement | null
  if (cell && gridEl.value?.contains(cell)) active.value = Number(cell.dataset.index)
}
function onFocusout(e: FocusEvent) {
  if (!gridEl.value?.contains(e.relatedTarget as Node | null)) focusWithin.value = false
}

// ---- Selection ----
const selectedSet = computed(() => new Set(Array.isArray(props.modelValue) ? props.modelValue : []))
const isSelected = (key: Key) => selectedSet.value.has(key)
// Shift extends from `anchor`, on top of what was selected when the anchor was set
let anchor = 0
let base: Key[] = []
function setAnchor(i: number) {
  anchor = i
  base = [...selectedSet.value]
}
function toggle(i: number) {
  if (!props.selectable) return
  const key = keyOf(props.items[i]!, i)
  const next = isSelected(key) ? [...selectedSet.value].filter((k) => k !== key) : [...selectedSet.value, key]
  emit('update:modelValue', next)
  anchor = i
  base = next
}
function extendTo(i: number) {
  const [from, to] = i < anchor ? [i, anchor] : [anchor, i]
  const out = new Set(base)
  for (let k = from; k <= to; k++) out.add(keyOf(props.items[k]!, k))
  emit('update:modelValue', [...out])
}

const isControl = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest('input, textarea, select, button, a, label, [contenteditable], [data-grid-action]')

function onClick(e: MouseEvent) {
  const cell = (e.target as Element).closest?.('[data-index]') as HTMLElement | null
  if (!cell) return
  const i = Number(cell.dataset.index)
  active.value = i
  if (!props.selectable || isControl(e.target)) return
  if (e.shiftKey) extendTo(i)
  else toggle(i)
}

function onKeydown(e: KeyboardEvent) {
  const n = props.items.length
  if (!n || !(e.target as Element).closest?.('[data-index]')) return
  const c = cols.value
  const cur = Math.min(active.value, n - 1)
  const row = Math.floor(cur / c)
  const col = cur % c
  const last = rowCount.value - 1
  const view = viewport.value || 600
  let to: number
  switch (logicalKey(e, gridEl.value)) {
    case 'ArrowRight': to = Math.min(n - 1, cur + 1); break
    case 'ArrowLeft': to = Math.max(0, cur - 1); break
    case 'ArrowDown': to = row < last ? Math.min(n - 1, cur + c) : cur; break
    case 'ArrowUp': to = row > 0 ? cur - c : cur; break
    case 'PageDown': {
      const r = Math.min(last, Math.max(row + 1, rows.indexAt((tops.value[row] ?? 0) + view)))
      to = Math.min(n - 1, r * c + col)
      break
    }
    case 'PageUp': {
      const r = Math.max(0, Math.min(row - 1, rows.indexAt(Math.max(0, (tops.value[row] ?? 0) - view))))
      to = r * c + col
      break
    }
    case 'Home': to = e.ctrlKey || e.metaKey ? 0 : row * c; break
    case 'End': to = e.ctrlKey || e.metaKey ? n - 1 : Math.min(n - 1, row * c + c - 1); break
    case ' ':
    case 'Spacebar':
      if (!props.selectable || isControl(e.target)) return
      e.preventDefault()
      toggle(cur)
      return
    default: return
  }
  e.preventDefault()
  if (e.shiftKey && props.selectable) extendTo(to)
  else setAnchor(to)
  focusIndex(to)
}
</script>

<template>
  <div ref="scroller" class="m3-virtual-grid" @scroll.passive="onScroll">
    <div
      v-if="items.length"
      ref="gridEl"
      role="grid"
      :aria-label="label"
      :aria-rowcount="rowCount"
      :aria-colcount="cols"
      :aria-multiselectable="selectable || undefined"
      @keydown="onKeydown"
      @click="onClick"
      @focusin="onFocusin"
      @focusout="onFocusout"
    >
      <div ref="topSpacer" data-vg-spacer aria-hidden="true" :style="{ height: `${padTop}px` }" />
      <div
        v-for="r in visibleRows"
        :key="r.key"
        role="row"
        :aria-rowindex="r.row + 1"
        :data-row="r.row"
        class="grid"
        :style="{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          columnGap: `${gap}px`,
          marginBottom: r.row < rowCount - 1 ? `${gap}px` : undefined,
          height: fixedHeight !== null ? `${fixedHeight}px` : undefined,
        }"
      >
        <div
          v-for="cell in r.cells"
          :key="cell.key"
          role="gridcell"
          :aria-colindex="cell.column + 1"
          :aria-selected="selectable ? isSelected(cell.key) : undefined"
          :data-index="cell.index"
          :tabindex="cell.index === tabStop ? 0 : -1"
          class="m3-virtual-grid__cell relative min-w-0 rounded-md outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
        >
          <slot
            :item="cell.item"
            :index="cell.index"
            :row="r.row"
            :column="cell.column"
            :selected="isSelected(cell.key)"
            :focused="focusWithin && active === cell.index"
            :toggle="() => toggle(cell.index)"
          />
          <span
            v-if="selectable && selectionIndicator && isSelected(cell.key)"
            aria-hidden="true"
            class="pointer-events-none absolute start-2 top-2 inline-flex size-6 items-center justify-center rounded-full bg-primary text-on-primary shadow-elevation-1"
          >
            <MIcon name="check" :size="18" />
          </span>
        </div>
      </div>
      <div data-vg-spacer aria-hidden="true" :style="{ height: `${padBottom}px` }" />
    </div>
    <div v-else-if="!loading" class="flex items-center justify-center p-6 text-body-medium text-on-surface-variant">
      <slot name="empty">{{ locale.noResults }}</slot>
    </div>
    <div v-if="loading" role="status" :aria-label="locale.loading" class="flex justify-center p-4">
      <slot name="loading"><MSpinner :size="32" /></slot>
    </div>
    <slot name="footer" />
  </div>
</template>

<style>
@layer base {
  .m3-virtual-grid {
    position: relative;
    display: block;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
}
</style>

<script setup lang="ts" generic="T">
/**
 * An `MList` that only renders the rows on screen (and a few around them), so thousands of items scroll
 * smoothly. Rows can have different heights: each is measured once rendered, starting from `itemHeight` as the
 * guess. It takes `MList`'s own props and models (`dense`, `dividers`, `segmented`, `selectable`/`v-model:selected`,
 * `multi-select`/`v-model:checked`/`v-model:selection-mode`), it scrolls itself, so give it a height, and
 * `end-reached` fires near the end for loading more (put a spinner in `#footer`).
 *
 * @slot default One row (an `MListItem`, a single element): `{ item, index }`
 * @slot footer After the rows, e.g. a "loading more" indicator
 * @event endReached The last rows came into view (once per length of `items`)
 * @event update:selected See MList
 * @event update:checked See MList
 * @event update:selectionMode See MList
 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, shallowRef, watch } from 'vue'
import MList from './MList.vue'
import { useVirtualRange } from '../composables/_useVirtualRange'

const props = withDefaults(defineProps<{
  /** All the items; only the visible ones are rendered */
  items: T[]
  /** Each item's key: a field name or a function. Defaults to `id`, else the index */
  itemKey?: string | ((item: T, index: number) => string | number)
  /** Estimated row height in px before a row is measured (56 = a one-line MListItem) */
  itemHeight?: number
  /** Rows rendered beyond each edge of the view */
  overscan?: number
  /** How many rows before the end `end-reached` fires */
  endThreshold?: number
  dense?: boolean
  dividers?: boolean | 'inset'
  segmented?: boolean
  selectable?: boolean
  selected?: string | number | null
  multiSelect?: boolean
  checked?: (string | number)[]
  selectionMode?: boolean
  lines?: 1 | 2 | 3
}>(), {
  itemKey: 'id',
  itemHeight: 56,
  overscan: 6,
  endThreshold: 5,
  dense: false,
  dividers: false,
  segmented: false,
  selectable: false,
  multiSelect: false,
  selectionMode: undefined,
})

const emit = defineEmits<{
  endReached: []
  'update:selected': [value: string | number | null]
  'update:checked': [value: (string | number)[]]
  'update:selectionMode': [value: boolean]
}>()

defineSlots<{
  default?: (props: { item: T; index: number }) => unknown
  footer?: () => unknown
}>()

const scroller = ref<HTMLElement | null>(null)
const topSpacer = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewport = ref(0)
let gap = 0

function keyOf(item: T, index: number): string | number {
  if (typeof props.itemKey === 'function') return props.itemKey(item, index)
  const v = (item as Record<string, unknown> | null)?.[props.itemKey]
  return typeof v === 'string' || typeof v === 'number' ? v : index
}

const rows = useVirtualRange({
  count: () => props.items.length,
  keyOf: (i) => keyOf(props.items[i]!, i),
  estimate: () => props.itemHeight,
  gap: () => gap,
  overscan: () => props.overscan,
  offset: () => scrollTop.value - (topSpacer.value?.offsetTop ?? 0),
  viewport: () => viewport.value,
})
// tops[i] = where row i starts; tops[n] = the total height
const tops = rows.offsets
const range = rows.range
const slice = computed(() => props.items.slice(range.value.start, range.value.end))
const padTop = computed(() => tops.value[range.value.start] ?? 0)
const padBottom = computed(() => (tops.value[props.items.length] ?? 0) - (tops.value[range.value.end] ?? 0))

// Measures the rendered rows (the elements between the two spacers, in order)
function measure() {
  const top = topSpacer.value
  if (!top) return
  if (!gap && top.parentElement) gap = parseFloat(getComputedStyle(top.parentElement).rowGap) || 0
  let changed = false
  let el = top.nextElementSibling as HTMLElement | null
  for (let i = range.value.start; i < range.value.end && el && !el.hasAttribute('data-vl-spacer'); i++) {
    if (rows.setSize(keyOf(props.items[i]!, i), el.offsetHeight)) changed = true
    el = el.nextElementSibling as HTMLElement | null
  }
  if (changed) rows.invalidate()
}

let reached = -1
function checkEnd() {
  const n = props.items.length
  if (n && range.value.end >= n - props.endThreshold && reached !== n) {
    reached = n
    emit('endReached')
  }
}

function onScroll() {
  scrollTop.value = scroller.value?.scrollTop ?? 0
  checkEnd()
}

let observer: ResizeObserver | undefined
onMounted(() => {
  viewport.value = scroller.value?.clientHeight ?? 0
  if (typeof ResizeObserver !== 'undefined' && scroller.value) {
    observer = new ResizeObserver(() => {
      viewport.value = scroller.value?.clientHeight ?? 0
      // A new width can rewrap every row: measure again
      rows.reset()
    })
    observer.observe(scroller.value)
  }
  nextTick(() => { measure(); checkEnd() })
})
onUpdated(measure)
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.items.length, () => nextTick(checkEnd))

/** Scrolls so row `index` is in view: at the start (default), center or end of the list, or just enough (`auto`) */
function scrollToIndex(index: number, align: 'start' | 'center' | 'end' | 'auto' = 'start', behavior: ScrollBehavior = 'auto') {
  const el = scroller.value
  if (!el) return
  const i = Math.min(Math.max(0, index), props.items.length - 1)
  const to = rows.scrollTarget(i, align, el.scrollTop, el.clientHeight, topSpacer.value?.offsetTop ?? 0)
  if (to !== null) el.scrollTo({ top: to, behavior })
}

defineExpose({ scrollToIndex })
const sliceKeys = shallowRef<(string | number)[]>([])
watch(slice, (s) => { sliceKeys.value = s.map((item, i) => keyOf(item, range.value.start + i)) }, { immediate: true })
</script>

<template>
  <div ref="scroller" class="m3-virtual-list" @scroll.passive="onScroll">
    <MList
      :dense="dense"
      :dividers="dividers"
      :segmented="segmented"
      :selectable="selectable"
      :selected="selected"
      :multi-select="multiSelect"
      :checked="checked"
      :selection-mode="selectionMode"
      :lines="lines"
      @update:selected="emit('update:selected', $event)"
      @update:checked="emit('update:checked', $event)"
      @update:selection-mode="emit('update:selectionMode', $event)"
    >
      <li ref="topSpacer" data-vl-spacer role="presentation" aria-hidden="true" class="shrink-0" :style="{ height: `${padTop}px` }" />
      <template v-for="(item, i) in slice" :key="sliceKeys[i]">
        <slot :item="item" :index="range.start + i" />
      </template>
      <li data-vl-spacer role="presentation" aria-hidden="true" class="shrink-0" :style="{ height: `${padBottom}px` }" />
    </MList>
    <slot name="footer" />
  </div>
</template>

<style>
@layer base {
  .m3-virtual-list {
    position: relative;
    display: block;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
}
</style>

<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * Renders only the rows currently in (or near) the viewport, so a table with thousands of rows stays smooth —
 * no pagination needed. Trade-off: no built-in search/filtering, sort is a client-side full-array sort.
 *
 * @event rowClick Emitted with the row's data when you click a row.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import MTableRow from './_MTableRow.vue'
import MTableSortLabel from './_MTableSortLabel.vue'
import { useListens } from '../composables/_tableCompact'
import { expressiveTableClasses, isExpressiveTable, type TableVariant } from '../composables/_tableStyle'
import { useLocale, formatMessage } from '../composables/useLocale'
import { countLabel } from '../composables/_countLabel'

export interface VTableColumn {
  key: string
  label: string
  width?: string
  align?: 'left' | 'center' | 'right'
  sortable?: boolean
}

const props = withDefaults(defineProps<{
  /** Column definitions; see `VTableColumn` */
  columns: VTableColumn[]
  /** All rows — the full array is held in memory, only visible rows are rendered to the DOM */
  rows: Record<string, any>[]
  /** Fixed row height in px, used for the virtualization math */
  rowHeight?: number
  /** Unique key field */
  rowKey?: string
  /** Extra rows rendered above/below the visible viewport, to reduce blank flashes on fast scroll */
  overscan?: number
  /** Scrollable container height (any valid CSS height) */
  maxHeight?: string
  /**
   * The look: `'standard'` (default) is the outlined table; `'expressive'` draws the rows as segmented tiles whose
   * corners morph on hover, press and focus (no frame); `'expressive-contained'` puts those tiles in a rounded tonal
   * frame. Not an M3 spec component (M3 has no data table): built from the M3 Expressive list look
   */
  variant?: TableVariant
}>(), {
  variant: () => globalDefault('MVirtualTable', 'variant', 'standard'),
  rowHeight: 44,
  rowKey: 'id',
  overscan: 5,
  maxHeight: '500px',
})

const emit = defineEmits<{ rowClick: [Record<string, any>] }>()

const scrollEl = ref<HTMLElement>()
const scrollTop = ref(0)
const containerH = ref(400)

const sortKey = ref('')
const sortDir = ref<'asc' | 'desc' | ''>('')

function toggleSort(key: string) {
  if (sortKey.value !== key) { sortKey.value = key; sortDir.value = 'asc' }
  else if (sortDir.value === 'asc') sortDir.value = 'desc'
  else { sortKey.value = ''; sortDir.value = '' }
}

const sortedRows = computed(() => {
  if (!sortKey.value || !sortDir.value) return props.rows
  const key = sortKey.value, dir = sortDir.value
  return [...props.rows].sort((a, b) => {
    const cmp = String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, { numeric: true, sensitivity: 'base' })
    return dir === 'asc' ? cmp : -cmp
  })
})

const totalHeight = computed(() => sortedRows.value.length * props.rowHeight)

const visibleRange = computed(() => {
  const start = Math.max(0, Math.floor(scrollTop.value / props.rowHeight) - props.overscan)
  const end = Math.min(
    sortedRows.value.length,
    Math.ceil((scrollTop.value + containerH.value) / props.rowHeight) + props.overscan
  )
  return { start, end }
})

const visibleRows = computed(() =>
  sortedRows.value.slice(visibleRange.value.start, visibleRange.value.end).map((row, i) => ({
    row,
    index: visibleRange.value.start + i,
    top: (visibleRange.value.start + i) * props.rowHeight,
  }))
)

function onScroll() {
  if (!scrollEl.value) return
  scrollTop.value = scrollEl.value.scrollTop
}

let ro: ResizeObserver | null = null
onMounted(() => {
  if (scrollEl.value) {
    containerH.value = scrollEl.value.clientHeight
    ro = new ResizeObserver((entries) => { containerH.value = entries[0]!.contentRect.height })
    ro.observe(scrollEl.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())

function alignClass(a?: string) { return a === 'center' ? 'text-center' : a === 'right' ? 'text-end' : 'text-start' }

const locale = useLocale()
const listens = useListens()
const x = computed(() => isExpressiveTable(props.variant))
const xc = computed(() => expressiveTableClasses(props.variant))
</script>

<template>
  <div :class="x ? xc.root : 'flex flex-col overflow-hidden rounded-sm border border-outline-variant'">
    <!-- Header -->
    <div :class="x ? 'flex' : 'flex bg-surface-container-high'">
      <div
        v-for="col in columns"
        :key="col.key"
        :style="{ width: col.width || 'auto', flex: col.width ? 'none' : '1' }"
        :class="[
          'px-4 py-3 whitespace-nowrap',
          x ? xc.headText : 'text-label-medium font-medium text-on-surface-variant',
          alignClass(col.align),
          col.sortable ? ['cursor-pointer select-none', !x && 'hover:text-on-surface transition-colors'] : '',
        ]"
        @click="col.sortable ? toggleSort(col.key) : undefined"
      >
        <MTableSortLabel :label="col.label" :sortable="col.sortable" :dir="sortKey === col.key ? sortDir : ''" :variant="variant" />
      </div>
    </div>

    <!-- Virtual scroll body -->
    <div
      ref="scrollEl"
      class="overflow-y-auto"
      :style="{ maxHeight }"
      @scroll="onScroll"
    >
      <div class="relative" :style="{ height: `${totalHeight}px` }">
        <MTableRow
          v-for="{ row, index, top } in visibleRows"
          :key="row[rowKey] ?? index"
          as="div"
          :variant="variant"
          :first="index === 0"
          :last="index === sortedRows.length - 1"
          :interactive="listens('rowClick')"
          class="absolute start-0 end-0 flex"
          :class="!x && ['border-t border-outline-variant transition-colors duration-75 hover:bg-on-surface/8', index % 2 === 0 ? '' : 'bg-surface-container-lowest/50']"
          :style="{ top: `${top}px`, height: `${rowHeight}px` }"
          @click="emit('rowClick', row)"
        >
          <div
            v-for="col in columns"
            :key="col.key"
            class="flex items-center overflow-hidden px-4 text-body-medium"
            :class="[!x && 'text-on-surface', alignClass(col.align)]"
            :style="{ width: col.width || 'auto', flex: col.width ? 'none' : '1' }"
          >
            <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]">
              <span class="truncate">{{ row[col.key] ?? '—' }}</span>
            </slot>
          </div>
        </MTableRow>
      </div>
    </div>

    <!-- Footer -->
    <div :class="x ? [xc.footer, 'pb-1'] : 'border-t border-outline-variant bg-surface-container-lowest px-4 py-2'">
      <span class="text-label-small text-on-surface-variant">
        {{ countLabel(locale.recordCount, sortedRows.length, locale.lang) }}
        <template v-if="visibleRange.end - visibleRange.start < sortedRows.length">
          · {{ formatMessage(locale.showingRange, { start: (visibleRange.start + 1).toLocaleString(locale.lang), end: visibleRange.end.toLocaleString(locale.lang) }, locale.lang) }}
        </template>
      </span>
    </div>
  </div>
</template>

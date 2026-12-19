<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A simple, general-purpose data table — sortable columns, built-in search, pagination, and optional row
 * selection, with an escape hatch to delegate all three to your backend via serverSide.
 *
 * @slot toolbar Extra content in the toolbar next to the search input (filters, buttons, etc.)
 * @slot empty Custom empty-state content, replaces the default icon + text
 * @slot row-actions Per-row action buttons — rendering this slot adds a trailing actions column (in a compact
 *   `mobileLayout` they move into the row's details)
 * @event update:modelValue Emitted when the selection changes — powers v-model
 * @event update:page Emitted when the page changes — powers v-model:page
 * @event rowClick Emitted with the row's data when you click a row (unless `selectOnRowClick` makes the click
 *   select it).
 * @event fetch Emitted instead of filtering locally when serverSide is true
 */
import { computed, onMounted, ref, watch, type VNodeChild } from 'vue'
import MCheckbox from './MCheckbox.vue'
import MIcon from './MIcon.vue'
import MPagination from './MPagination.vue'
import MIconButton from './MIconButton.vue'
import MTableDetails from './_MTableDetails.vue'
import MTableList from './_MTableList.vue'
import MTableRow from './_MTableRow.vue'
import MTableSortLabel from './_MTableSortLabel.vue'
import { expressiveTableClasses, isExpressiveTable, type TableVariant } from '../composables/_tableStyle'
import { priorityColumns, useListens, useTableLayout, type TableMobileLayout, type TablePagination } from '../composables/_tableCompact'
import { useLocale } from '../composables/useLocale'
import { countLabel } from '../composables/_countLabel'

const locale = useLocale()

export interface TableColumn {
  key: string
  label: string
  sortable?: boolean
  width?: string
  align?: 'left' | 'center' | 'right'
  /**
   * Where the column ranks in a compact `mobileLayout`, lowest first: `priority` keeps the top `mobileColumns` (2) in the
   * table (the rest go in each row's details), `list` takes the first three as headline, supporting and trailing
   * text. With none ranked, the first two columns
   */
  priority?: number
}

export interface TableFetchParams {
  page: number
  perPage: number
  search: string
  sortKey: string
  sortDir: 'asc' | 'desc' | ''
}

// Static widths so skeleton markup is stable across re-renders
const SKEL = [65, 80, 50, 75, 90, 55, 70, 85, 60, 78, 88, 52, 70, 83, 58]

const props = withDefaults(
  defineProps<{
    /** Column definitions: { key, label, sortable?, width?, align? } */
    columns: TableColumn[]
    /** Table data rows */
    rows: Record<string, any>[]
    /** Show skeleton loading state */
    loading?: boolean
    /** Text when no rows (defaults to the locale string) */
    emptyText?: string
    /** Unique key field in each row */
    rowKey?: string
    /**
     * Enable row selection with checkboxes (by default only the checkbox toggles a row; clicking the row itself
     * still emits row-click)
     */
    selectable?: boolean
    /**
     * With selectable: `'always'` shows every row's checkbox; `'hover'` keeps them out of the way when selection
     * is a secondary action (M3): a row's checkbox appears while the row is hovered or focused, and all of them
     * once anything is selected. Without hover (touch screens) they always show.
     */
    checkboxes?: 'always' | 'hover'
    /** With selectable, clicking anywhere on a row toggles its selection instead of emitting row-click */
    // Con `selectable`, que el click en cualquier parte de la fila la marque/desmarque (en vez de
    // emitir `rowClick`). Default false: sólo el checkbox selecciona y el click en la fila emite
    // `rowClick`, así una tabla puede seleccionar filas y a la vez abrirlas al click.
    selectOnRowClick?: boolean
    /** Selected rows (v-model) */
    modelValue?: Record<string, any>[]
    /** Rows per page */
    perPage?: number
    /** Show search input */
    searchable?: boolean
    /** Emit `fetch` instead of filtering locally. Requires :total. */
    serverSide?: boolean
    /** Total rows (for server-side pagination) */
    total?: number
    /** Current page (v-model via update:page) */
    page?: number
    /** Placeholder for search input (defaults to the locale string) */
    searchPlaceholder?: string
    /** Text for the selected count badge: a template with `{count}` (plural blocks allowed, see `formatMessage`), or a bare word shown after the number (defaults to the locale string) */
    selectedText?: string
    /**
     * How the table lays out once it's narrower than `mobileBreakpoint` (its own width, not the window's):
     * `'table'` (default) stays a table that scrolls sideways; `'priority'` keeps only the columns with a
     * `priority` and opens each row in place to show the rest (a tap on the row, or its chevron); `'list'` turns
     * the rows into an M3 list whose tap shows every field in a bottom sheet. A tap still emits `rowClick` when you
     * listen to it, and then only the chevron opens a row. Not an M3 pattern (its tables have no mobile layout): a
     * plus, built from M3 lists and sheets
     */
    mobileLayout?: TableMobileLayout
    /** The table width (px) below which `mobileLayout` applies; default 600, M3's compact width class */
    mobileBreakpoint?: number
    /** How many of the ranked columns `mobileLayout="priority"` keeps in the table (the list always uses three) */
    mobileColumns?: number
    /**
     * The look: `'standard'` (default) is the outlined table; `'expressive'` draws the rows as segmented tiles whose
     * corners morph on hover, press, focus and selection (no frame); `'expressive-contained'` puts those tiles in a
     * rounded tonal frame. Not an M3 spec component (M3 has no data table): built from the M3 Expressive list look
     */
    variant?: TableVariant
    /**
     * `true` (default) pages the rows with a paginator in the footer; `'auto'` hides the paginator while there's only
     * one page; `false` shows every row, without paging or paginator (server-side tables show the rows they get)
     */
    pagination?: TablePagination
  }>(),
  {
    loading: false,
    rowKey: 'id',
    selectable: false,
    checkboxes: 'always',
    selectOnRowClick: false,
    modelValue: () => [],
    perPage: 10,
    searchable: true,
    serverSide: false,
    total: 0,
    page: 1,
    mobileLayout: 'table',
    mobileBreakpoint: 600,
    mobileColumns: 2,
    variant: () => globalDefault('MTable', 'variant', 'standard'),
    pagination: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [Record<string, any>[]]
  'update:page': [number]
  fetch: [TableFetchParams]
  rowClick: [Record<string, any>]
}>()

// ── Search ─────────────────────────────────────────────────────────────────
const search = ref('')

// ── Sort ───────────────────────────────────────────────────────────────────
const sortKey = ref('')
const sortDir = ref<'asc' | 'desc' | ''>('')

function toggleSort(key: string) {
  if (sortKey.value !== key) {
    sortKey.value = key
    sortDir.value = 'asc'
  } else if (sortDir.value === 'asc') {
    sortDir.value = 'desc'
  } else {
    sortKey.value = ''
    sortDir.value = ''
  }
}

// ── Pagination ─────────────────────────────────────────────────────────────
const internalPage = ref(1)

const currentPage = computed({
  get: () => (props.serverSide ? (props.page ?? 1) : internalPage.value),
  set: (val: number) => {
    if (props.serverSide) emit('update:page', val)
    else internalPage.value = val
  },
})

// ── Client-side data processing ────────────────────────────────────────────
const processedRows = computed(() => {
  if (props.serverSide) return props.rows

  let result = props.rows

  if (search.value.trim()) {
    const q = search.value.toLowerCase()
    result = result.filter((row) =>
      props.columns.some((col) => {
        const val = row[col.key]
        return val != null && String(val).toLowerCase().includes(q)
      }),
    )
  }

  if (sortKey.value && sortDir.value) {
    const key = sortKey.value
    const dir = sortDir.value
    result = [...result].sort((a, b) => {
      const cmp = String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
      return dir === 'asc' ? cmp : -cmp
    })
  }

  return result
})

const totalCount = computed(() =>
  props.serverSide ? (props.total ?? 0) : processedRows.value.length,
)

const visibleRows = computed(() => {
  if (props.serverSide || props.pagination === false) return props.serverSide ? props.rows : processedRows.value
  const start = (currentPage.value - 1) * props.perPage
  return processedRows.value.slice(start, start + props.perPage)
})

watch([search, sortKey, sortDir], () => {
  if (!props.serverSide) internalPage.value = 1
})

// ── Server-side fetch ──────────────────────────────────────────────────────
const mounted = ref(false)

function emitFetch() {
  emit('fetch', {
    page: currentPage.value,
    perPage: props.perPage,
    search: search.value,
    sortKey: sortKey.value,
    sortDir: sortDir.value,
  })
}

onMounted(() => {
  mounted.value = true
  if (props.serverSide) emitFetch()
})

watch([search, sortKey, sortDir], () => {
  if (!props.serverSide || !mounted.value) return
  internalPage.value = 1
  emitFetch()
})

watch(currentPage, () => {
  if (!props.serverSide || !mounted.value) return
  emitFetch()
})

// ── Row selection ──────────────────────────────────────────────────────────
const selected = computed({
  get: () => props.modelValue ?? [],
  set: (val) => emit('update:modelValue', val),
})

function rowId(row: Record<string, any>) {
  return row[props.rowKey]
}
function isSelected(row: Record<string, any>) {
  return selected.value.some((r) => rowId(r) === rowId(row))
}
function toggleRow(row: Record<string, any>) {
  if (isSelected(row)) selected.value = selected.value.filter((r) => rowId(r) !== rowId(row))
  else selected.value = [...selected.value, row]
}

const allOnPageSelected = computed(
  () => visibleRows.value.length > 0 && visibleRows.value.every((r) => isSelected(r)),
)
const someOnPageSelected = computed(
  () => visibleRows.value.some((r) => isSelected(r)) && !allOnPageSelected.value,
)

function toggleAll() {
  if (allOnPageSelected.value) {
    selected.value = selected.value.filter(
      (r) => !visibleRows.value.some((v) => rowId(v) === rowId(r)),
    )
  } else {
    selected.value = [...selected.value, ...visibleRows.value.filter((r) => !isSelected(r))]
  }
}

const x = computed(() => isExpressiveTable(props.variant))
const xc = computed(() => expressiveTableClasses(props.variant))

const revealOnHover = computed(() => props.selectable && props.checkboxes === 'hover' && selected.value.length === 0)
// Hidden until the row (or the header row) is hovered or holds the focus; always there without hover
// On the checkbox, not its cell: in the expressive variant the cells paint the row's tile
const hiddenCheck = 'opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100'

// ── Compact layouts (mobileLayout) ─────────────────────────────────────────
const rootEl = ref<HTMLElement | null>(null)
const { layout, compact } = useTableLayout(rootEl, () => props.mobileLayout, () => props.mobileBreakpoint)
const showPager = computed(() =>
  props.pagination === true || (props.pagination === 'auto' && totalCount.value > props.perPage),
)
const listens = useListens()
const shownColumns = computed(() => (layout.value === 'priority' ? priorityColumns(props.columns, props.mobileColumns) : props.columns))
const detailColumns = computed(() => {
  if (layout.value !== 'priority') return []
  const shown = new Set(shownColumns.value.map((c) => c.key))
  return props.columns.filter((c) => !shown.has(c.key))
})
const openRows = ref(new Set<string | number>())
function toggleOpen(row: Record<string, any>) {
  const next = new Set(openRows.value)
  const id = rowId(row)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  openRows.value = next
}
function onRowClick(row: Record<string, any>) {
  if (props.selectable && props.selectOnRowClick) toggleRow(row)
  else if (layout.value === 'priority' && !listens('rowClick')) toggleOpen(row)
  else emit('rowClick', row)
}
// A cell as the table draws it: its `cell-<key>` slot, else the value
function renderCell(row: Record<string, any>, col: TableColumn): VNodeChild {
  return slots[`cell-${col.key}`]?.({ row, value: row[col.key], col }) ?? (row[col.key] ?? '—')
}

// ── Helpers ────────────────────────────────────────────────────────────────
// Plain function, not computed: `slots` isn't reactive
function extraCols() {
  return (props.selectable ? 1 : 0) + (hasActions() && layout.value === 'table' ? 1 : 0) + (layout.value === 'priority' ? 1 : 0)
}

function alignClass(align?: string) {
  return align === 'center' ? 'text-center' : align === 'right' ? 'text-end' : 'text-start'
}
function skelWidth(ri: number, ci: number) {
  return `${SKEL[(ri * 3 + ci) % SKEL.length]}%`
}

import { useSlots } from 'vue'
const slots = useSlots()
function hasActions() { return !!slots['row-actions'] }
</script>

<template>
  <div ref="rootEl" :class="x ? xc.root : 'flex flex-col overflow-hidden rounded-sm border border-outline-variant'">

    <!-- ── Toolbar ───────────────────────────────────────────────────────── -->
    <div
      v-if="searchable || $slots.toolbar"
      :class="x ? xc.toolbar : 'flex flex-wrap items-center gap-3 border-b border-outline-variant bg-surface-container-lowest px-4 py-2.5'"
    >
      <!-- Search -->
      <div v-if="searchable" :class="x ? xc.search : 'flex min-w-48 flex-1 items-center gap-2 rounded-full border border-outline-variant bg-surface-container px-3 py-1.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/30 transition-[border-color,box-shadow] duration-150'">
        <MIcon name="search" :size="16" class="shrink-0 text-on-surface-variant" />
        <input
          v-model="search"
          type="text"
          :placeholder="searchPlaceholder ?? locale.search"
          class="w-full bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant"
        />
        <button
          type="button" :aria-label="locale.clearSearch"
          v-if="search"
          class="text-on-surface-variant transition-colors hover:text-on-surface"
          @click="search = ''"
        >
          <MIcon name="close" :size="14" />
        </button>
      </div>

      <!-- Extra toolbar content (filters, buttons, etc.) -->
      <slot name="toolbar" />

      <!-- Selection count pill -->
      <Transition
        enter-active-class="transition-[opacity,transform] duration-150"
        enter-from-class="opacity-0 scale-90"
        leave-active-class="transition-[opacity,transform] duration-100"
        leave-to-class="opacity-0 scale-90"
      >
        <span
          v-if="selectable && selected.length > 0"
          :class="x ? xc.countChip : 'rounded-full bg-primary/12 px-3 py-1 text-label-small font-medium text-primary'"
        >
          {{ countLabel(selectedText ?? locale.selectedCount, selected.length, locale.lang) }}
        </span>
      </Transition>
    </div>

    <!-- ── List (compact mobileLayout="list") ────────────────────────────── -->
    <MTableList
      v-if="layout === 'list'"
      :rows="visibleRows"
      :columns="columns"
      :row-id="rowId"
      :render-cell="renderCell"
      :selectable="selectable"
      :is-selected="isSelected"
      :select-on-row-click="selectOnRowClick"
      :loading="loading"
      :skeleton-count="perPage"
      :detail="!listens('rowClick')"
      :has-actions="hasActions()"
      :variant="variant"
      @toggle="toggleRow"
      @row-click="emit('rowClick', $event)"
    >
      <template #empty>
        <div class="px-4 py-14 text-center">
          <slot name="empty">
            <MIcon name="search_off" :size="36" class="mb-2 text-on-surface-variant opacity-30" />
            <p class="text-body-medium text-on-surface-variant">{{ emptyText ?? locale.noResults }}</p>
          </slot>
        </div>
      </template>
      <template v-if="hasActions()" #actions="{ row }"><slot name="row-actions" :row="row" /></template>
    </MTableList>

    <!-- ── Table ─────────────────────────────────────────────────────────── -->
    <div v-else class="overflow-x-auto">
      <table :class="x ? xc.table : 'w-full border-collapse'">

        <!-- Header -->
        <thead>
          <tr :class="x ? xc.headRow : 'group/row bg-surface-container-high'">
            <th v-if="selectable" class="w-12 px-4 py-3">
              <MCheckbox
                class="flex!"
                :class="revealOnHover && hiddenCheck"
                :model-value="allOnPageSelected"
                :indeterminate="someOnPageSelected"
                @update:model-value="toggleAll"
              />
            </th>
            <th
              v-for="col in shownColumns"
              :key="col.key"
              :style="col.width ? { width: col.width } : undefined"
              :class="[
                'px-4 py-3 whitespace-nowrap',
                x ? xc.headText : 'text-label-medium font-medium text-on-surface-variant',
                alignClass(col.align),
                col.sortable
                  ? ['cursor-pointer select-none', !x && 'hover:text-on-surface transition-colors duration-100']
                  : '',
              ]"
              @click="col.sortable ? toggleSort(col.key) : undefined"
            >
              <MTableSortLabel :label="col.label" :sortable="col.sortable" :dir="sortKey === col.key ? sortDir : ''" :variant="variant" />
            </th>
            <th v-if="hasActions() && layout === 'table'" class="w-1 px-4 py-3" />
            <th v-if="layout === 'priority'" class="w-14 px-2 py-3" />
          </tr>
        </thead>

        <!-- Body -->
        <tbody>
          <!-- Loading skeleton -->
          <template v-if="loading">
            <MTableRow
              v-for="ri in perPage"
              :key="`sk-${ri}`"
              :variant="variant"
              :first="ri === 1"
              :last="ri === perPage"
              :hover-layer="false"
              :class="!x && 'border-t border-outline-variant'"
            >
              <td v-if="selectable" class="px-4 py-3.5">
                <div class="h-4 w-4 animate-pulse rounded bg-on-surface/10" />
              </td>
              <td
                v-for="(col, ci) in shownColumns"
                :key="col.key"
                class="px-4 py-3.5"
              >
                <div
                  class="h-4 animate-pulse rounded-full bg-on-surface/10"
                  :style="{ width: skelWidth(ri, ci) }"
                />
              </td>
              <td v-if="hasActions() && layout === 'table'" class="px-4 py-3.5">
                <div class="ms-auto h-4 w-16 animate-pulse rounded-full bg-on-surface/10" />
              </td>
              <td v-if="layout === 'priority'" />
            </MTableRow>
          </template>

          <!-- Empty state -->
          <template v-else-if="visibleRows.length === 0">
            <MTableRow :variant="variant" first last :hover-layer="false">
              <td
                :colspan="shownColumns.length + extraCols()"
                class="px-4 py-14 text-center"
                :class="!x && 'border-t border-outline-variant'"
              >
                <slot name="empty">
                  <MIcon name="search_off" :size="36" class="mb-2 text-on-surface-variant opacity-30" />
                  <p class="text-body-medium text-on-surface-variant">{{ emptyText ?? locale.noResults }}</p>
                </slot>
              </td>
            </MTableRow>
          </template>

          <!-- Data rows -->
          <template v-else>
            <template v-for="(row, ri) in visibleRows" :key="rowId(row)">
            <MTableRow
              :variant="variant"
              :first="ri === 0"
              :last="ri === visibleRows.length - 1 && !(layout === 'priority' && openRows.has(rowId(row)))"
              :joined-below="layout === 'priority' && openRows.has(rowId(row))"
              :selected="selectable && isSelected(row)"
              :interactive="(selectable && selectOnRowClick) || layout === 'priority' || listens('rowClick')"
              :class="[
                'group/row',
                !x && 'border-t border-outline-variant transition-colors duration-100 hover:bg-on-surface/8',
                !x && selectable && isSelected(row) ? 'bg-primary/6' : '',
                (selectable && selectOnRowClick) || layout === 'priority' ? 'cursor-pointer' : '',
              ]"
              @click="onRowClick(row)"
            >
              <td v-if="selectable" class="px-4 py-3" @click.stop>
                <MCheckbox
                  class="flex!"
                  :class="revealOnHover && hiddenCheck"
                  :model-value="isSelected(row)"
                  @update:model-value="toggleRow(row)"
                />
              </td>
              <td
                v-for="col in shownColumns"
                :key="col.key"
                :class="['px-4 py-3 text-body-medium', !x && 'text-on-surface', alignClass(col.align)]"
              >
                <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]" :col="col">
                  {{ row[col.key] ?? '—' }}
                </slot>
              </td>
              <td v-if="hasActions() && layout === 'table'" class="px-4 py-3 text-end" @click.stop>
                <slot name="row-actions" :row="row" />
              </td>
              <td v-if="layout === 'priority'" class="px-2 py-1 text-end" @click.stop>
                <MIconButton
                  icon="expand_more"
                  :label="locale.expand"
                  :aria-expanded="openRows.has(rowId(row))"
                  class="transition-transform duration-300"
                  :class="openRows.has(rowId(row)) ? 'rotate-180' : ''"
                  @click="toggleOpen(row)"
                />
              </td>
            </MTableRow>
            <!-- The rest of the row, opened in place (mobileLayout="priority") -->
            <MTableRow
              v-if="layout === 'priority'"
              :variant="variant"
              joined-above
              detail
              :last="ri === visibleRows.length - 1"
              :collapsed="!openRows.has(rowId(row))"
              :hover-layer="false"
            >
              <td :colspan="shownColumns.length + extraCols()" class="p-0">
                <MTableDetails :row="row" :columns="detailColumns" :render-cell="renderCell" collapsible :open="openRows.has(rowId(row))">
                  <div v-if="hasActions()" class="flex flex-wrap items-center justify-end gap-2" @click.stop>
                    <slot name="row-actions" :row="row" />
                  </div>
                </MTableDetails>
              </td>
            </MTableRow>
            </template>
          </template>
        </tbody>

      </table>
    </div>

    <!-- ── Footer ────────────────────────────────────────────────────────── -->
    <div v-if="showPager" :class="x ? xc.footer : 'border-t border-outline-variant bg-surface-container-lowest px-4 py-2'">
      <MPagination
        :class="x && 'flex-1'"
        :compact="compact"
        :page="currentPage"
        :per-page="perPage"
        :total="totalCount"
        @update:page="currentPage = $event"
      />
    </div>

  </div>
</template>

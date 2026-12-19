<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A feature-rich data table — everything MTable has, plus column resize/pin/toggle, row grouping, striped/dense
 * density, sticky header, expandable rows, and CSV export.
 *
 * @slot toolbar Extra content in the toolbar next to the search input (filters, buttons, etc.)
 * @slot empty Custom empty-state content, replaces the default icon + text
 * @slot row-actions Per-row action buttons — rendering this slot adds a trailing actions column (in a compact
 *   `mobileLayout` they move into the row's details)
 * @slot row-expand Expanded-row detail content, shown when expandable is true and the row is toggled open (in a
 *   compact `mobileLayout`, below the row's other fields)
 * @event update:modelValue Emitted when the selection changes — powers v-model
 * @event update:page Emitted when the page changes — powers v-model:page
 * @event rowClick Emitted with the row's data when you click a row (unless `selectOnRowClick` makes the click
 *   select it).
 * @event fetch Emitted instead of filtering locally when serverSide is true
 * @event update:sort Emitted when a header click changes the sort — powers v-model:sort
 * @event update:expanded Emitted with the open rows' keys when one is toggled — powers v-model:expanded
 * @event update:hiddenColumns Emitted when the column menu hides or shows one — powers v-model:hidden-columns
 */
import { computed, ref, useSlots, watch, onMounted, type FunctionalComponent, type VNodeChild } from 'vue'
import MCheckbox from './MCheckbox.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MPagination from './MPagination.vue'
import MChip from './MChip.vue'
import MTableDetails from './_MTableDetails.vue'
import MTableList from './_MTableList.vue'
import MMenu from './MMenu.vue'
import MMenuItem from './MMenuItem.vue'
import MTableRow from './_MTableRow.vue'
import MTableSortLabel from './_MTableSortLabel.vue'
import { expressiveTableClasses, isExpressiveTable, type TableVariant } from '../composables/_tableStyle'
import { priorityColumns, useListens, useTableLayout, type TableMobileLayout, type TablePagination } from '../composables/_tableCompact'
import { useLocale } from '../composables/useLocale'
import { countLabel } from '../composables/_countLabel'

const locale = useLocale()

export interface DataTableColumn {
  key: string
  label: string
  sortable?: boolean
  filterable?: boolean
  resizable?: boolean
  width?: string
  minWidth?: string
  align?: 'left' | 'center' | 'right'
  pinned?: 'left' | 'right'
  /** Starts hidden; the column menu (`columnToggle`) can show it */
  hidden?: boolean
  /**
   * Draws the cell instead of the raw value: return text or VNodes (`h(...)`), e.g.
   * `(v) => h(MChip, { label: v })`. A `cell-<key>` slot still wins over it.
   */
  render?: (value: any, row: Record<string, any>, column: DataTableColumn) => VNodeChild
  /**
   * Where the column ranks in a compact `mobileLayout`, lowest first: `priority` keeps the top `mobileColumns` (2) in the
   * table (the rest go in each row's details), `list` takes the first three as headline, supporting and trailing
   * text. With none ranked, the first two columns
   */
  priority?: number
}

/** The table's sort: a column key and its direction, or `null` for the rows' own order */
export type DataTableSort = { key: string; dir: 'asc' | 'desc' } | null

export interface DataTableGroup {
  key: string
  label: string
}

// A column's `render`, as a component so it can return VNodes as well as text
const RenderCell: FunctionalComponent<{ col: DataTableColumn; row: Record<string, any> }> = ({ col, row }) =>
  col.render!(row[col.key], row, col) as ReturnType<FunctionalComponent>

const SKEL = [65, 80, 50, 75, 90, 55, 70, 85, 60, 78]

const props = withDefaults(defineProps<{
  /** Column definitions; see `DataTableColumn` */
  columns: DataTableColumn[]
  /** Table data rows */
  rows: Record<string, any>[]
  /** Show skeleton loading state */
  loading?: boolean
  /** Text when no rows (defaults to the locale string) */
  emptyText?: string
  /** Unique key of each row: a field name, or a function of the row (e.g. a composite key) */
  rowKey?: string | ((row: Record<string, any>) => string | number)
  /** Classes for a row: a string for every row, or a function of the row and its index on the page */
  rowClass?: string | ((row: Record<string, any>, index: number) => string | string[] | Record<string, boolean> | undefined)
  /** The table's caption, for screen readers (visually hidden): what the table lists */
  caption?: string
  /**
   * The sort (v-model:sort): pass it to control or persist it (URL, storage), leave it out and the table keeps its
   * own
   */
  sort?: DataTableSort
  /** Keys of the expanded rows (v-model:expanded); the table keeps its own when left out */
  expanded?: (string | number)[]
  /**
   * Keys of the hidden columns (v-model:hidden-columns), the ones unchecked in the column menu. Left out, the table
   * keeps its own, starting from the columns marked `hidden`
   */
  hiddenColumns?: string[]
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
  /** Enable row expansion (requires the row-expand slot) */
  expandable?: boolean
  /** Alternate row colors */
  striped?: boolean
  /** Compact row height */
  dense?: boolean
  /** Sticky table header */
  stickyHeader?: boolean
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
  /** Group rows by this column key */
  groupBy?: string
  /** Allow hiding/showing columns from a menu */
  columnToggle?: boolean
  /** Show an export-to-CSV button */
  exportable?: boolean
  /** Emit fetch instead of local filtering. Requires :total. */
  serverSide?: boolean
  /** Total rows (for server-side pagination) */
  total?: number
  /** Current page (v-model via update:page) */
  page?: number
  /** Placeholder for search input (defaults to the locale string) */
  searchPlaceholder?: string
  /** Text for the selected count badge: a template with `{count}` (plural blocks allowed, see `formatMessage`), or a bare word shown after the number (defaults to the locale string) */
  selectedText?: string
  /** Text for the total records count: a template with `{count}` (plural blocks allowed, see `formatMessage`), or a bare word shown after the number (defaults to the locale string) */
  recordsText?: string
  /** Aria label for the expand button (defaults to the locale string) */
  expandLabel?: string
  /** Label for the column-toggle button (defaults to the locale string) */
  columnsLabel?: string
  /** Label for the export button (defaults to the locale string) */
  exportLabel?: string
  /** Text for the ungrouped-rows bucket (defaults to the locale string) */
  noGroupText?: string
  /**
   * Reserves a fixed min-height for the table area (any valid CSS min-height value) so switching between
   * loading/empty/loaded doesn't visibly resize the table. Off by default.
   */
  // Alto mínimo del área de la tabla (cualquier valor CSS válido para `min-height`) — reserva
  // espacio fijo para que pasar de "cargando" (skeleton) a "pocos o cero resultados" (o
  // viceversa, al cambiar de filtro/página) no encoja/agrande la tabla visiblemente. Sin valor
  // (default), la tabla vuelve a su comportamiento natural: alto según la cantidad real de filas,
  // sin piso reservado — usalo sólo en tablas puntuales que necesiten ese piso (p. ej. una agenda
  // diaria que suele tener pocos o cero elementos y no debería verse minúscula al filtrar a un día
  // vacío). El estado vacío siempre reserva un mínimo propio independientemente de este prop, ver
  // `emptyStateMinHeight`.
  minHeight?: string
  /**
   * How the table lays out once it's narrower than `mobileBreakpoint` (its own width, not the window's):
   * `'table'` (default) stays a table that scrolls sideways; `'priority'` keeps only the columns with a
   * `priority` and opens each row in place to show the rest, with its actions and `#row-expand` (a tap on the row,
   * or its chevron; v-model:expanded holds the open ones); `'list'` turns the rows into an M3 list whose tap shows
   * every field in a bottom sheet. A tap still emits `rowClick` when you listen to it, and then only the chevron
   * opens a row. Not an M3 pattern (its tables have no mobile layout): a plus, built from M3 lists and sheets
   */
  mobileLayout?: TableMobileLayout
  /** The table width (px) below which `mobileLayout` applies; default 600, M3's compact width class */
  mobileBreakpoint?: number
  /** How many of the ranked columns `mobileLayout="priority"` keeps in the table (the list always uses three) */
  mobileColumns?: number
}>(), {
  loading: false,
  rowKey: 'id',
  selectable: false,
  checkboxes: 'always',
  selectOnRowClick: false,
  modelValue: () => [],
  perPage: 10,
  searchable: true,
  expandable: false,
  mobileLayout: 'table',
  mobileBreakpoint: 600,
  mobileColumns: 2,
  striped: false,
  dense: false,
  stickyHeader: false,
  variant: () => globalDefault('MDataTable', 'variant', 'standard'),
  pagination: true,
  columnToggle: false,
  exportable: false,
  serverSide: false,
  total: 0,
  page: 1,
})

export interface DataTableFetchParams {
  page: number
  perPage: number
  search: string
  sortKey: string
  sortDir: 'asc' | 'desc' | ''
}

const emit = defineEmits<{
  'update:modelValue': [Record<string, any>[]]
  'update:page': [number]
  rowClick: [Record<string, any>]
  fetch: [DataTableFetchParams]
  'update:sort': [DataTableSort]
  'update:expanded': [(string | number)[]]
  'update:hiddenColumns': [string[]]
}>()

const slots = useSlots()
// Funciones planas, no `computed`: `slots` no es reactivo (Vue lo muta in-place
// en vez de reemplazar la referencia), así que un `computed` que lea
// `slots['row-actions']` queda cacheado con el primer valor para siempre y
// nunca se reevalúa si el padre agrega/quita el slot dinámicamente (p.ej.
// `<template v-if="isEditable" #row-actions>`), aunque el padre sí fuerza un
// re-render de este componente en ese caso (slot dinámico = slots no
// estables). Al ser funciones evaluadas en cada render en vez de cacheadas,
// siempre ven el valor actual de `slots` en ese re-render.
function hasActions() { return !!slots['row-actions'] }
function hasExpand() { return props.expandable && !!slots['row-expand'] }

const search = ref('')
// Sort, expanded rows and hidden columns are controlled when their prop is passed (v-model:*), internal otherwise
const localSort = ref<DataTableSort>(null)
const sortState = computed(() => (props.sort !== undefined ? props.sort : localSort.value))
const sortKey = computed(() => sortState.value?.key ?? '')
const sortDir = computed<'asc' | 'desc' | ''>(() => sortState.value?.dir ?? '')
function setSort(v: DataTableSort) {
  localSort.value = v
  emit('update:sort', v)
}
const internalPage = ref(1)
const localExpanded = ref<(string | number)[]>([])
const expanded = computed(() => new Set(props.expanded ?? localExpanded.value))
// A column's own `hidden` is where it starts: the column menu can show it again
const localHidden = ref<string[]>(props.columns.filter((c) => c.hidden).map((c) => c.key))
const hiddenCols = computed(() => new Set(props.hiddenColumns ?? localHidden.value))
function toggleColumn(key: string) {
  const list = [...hiddenCols.value]
  const next = hiddenCols.value.has(key) ? list.filter((k) => k !== key) : [...list, key]
  localHidden.value = next
  emit('update:hiddenColumns', next)
}
const colWidths = ref<Record<string, number>>({})

const visibleColumns = computed(() =>
  props.columns.filter(c => !hiddenCols.value.has(c.key))
)

function toggleSort(key: string) {
  if (sortKey.value !== key) setSort({ key, dir: 'asc' })
  else if (sortDir.value === 'asc') setSort({ key, dir: 'desc' })
  else setSort(null)
}

const currentPage = computed({
  get: () => props.serverSide ? (props.page ?? 1) : internalPage.value,
  set: (val: number) => {
    if (props.serverSide) emit('update:page', val)
    else internalPage.value = val
  },
})

const processedRows = computed(() => {
  if (props.serverSide) return props.rows
  let result = props.rows
  if (search.value.trim()) {
    const q = search.value.toLowerCase()
    result = result.filter(row =>
      visibleColumns.value.some(col => {
        const val = row[col.key]
        return val != null && String(val).toLowerCase().includes(q)
      })
    )
  }
  if (sortKey.value && sortDir.value) {
    const key = sortKey.value, dir = sortDir.value
    result = [...result].sort((a, b) => {
      const cmp = String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, { numeric: true, sensitivity: 'base' })
      return dir === 'asc' ? cmp : -cmp
    })
  }
  return result
})

const groupedRows = computed(() => {
  if (!props.groupBy) return null
  const map = new Map<string, Record<string, any>[]>()
  for (const row of processedRows.value) {
    const key = String(row[props.groupBy] ?? (props.noGroupText ?? locale.noGroup))
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(row)
  }
  return map
})

const totalCount = computed(() => props.serverSide ? (props.total ?? 0) : processedRows.value.length)
const visibleRows = computed(() => {
  if (props.serverSide || props.pagination === false) return props.serverSide ? props.rows : processedRows.value
  const start = (currentPage.value - 1) * props.perPage
  return processedRows.value.slice(start, start + props.perPage)
})

watch([search, sortKey, sortDir], () => {
  if (!props.serverSide) internalPage.value = 1
})

function emitFetch() {
  emit('fetch', {
    page: currentPage.value,
    perPage: props.perPage,
    search: search.value,
    sortKey: sortKey.value,
    sortDir: sortDir.value,
  })
}

const mounted = ref(false)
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

const selected = computed({
  get: () => props.modelValue ?? [],
  set: (val) => emit('update:modelValue', val),
})
function rowId(row: Record<string, any>) {
  return typeof props.rowKey === 'function' ? props.rowKey(row) : row[props.rowKey]
}
function isSelected(row: Record<string, any>) { return selected.value.some(r => rowId(r) === rowId(row)) }
const x = computed(() => isExpressiveTable(props.variant))
const xc = computed(() => expressiveTableClasses(props.variant))

const revealOnHover = computed(() => props.selectable && props.checkboxes === 'hover' && selected.value.length === 0)
// Hidden until the row (or the header row) is hovered or holds the focus; always there without hover
// On the checkbox, not its cell: in the expressive variant the cells paint the row's tile
const hiddenCheck = 'opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100'
function toggleRow(row: Record<string, any>) {
  if (isSelected(row)) selected.value = selected.value.filter(r => rowId(r) !== rowId(row))
  else selected.value = [...selected.value, row]
}
const allOnPageSelected = computed(() => visibleRows.value.length > 0 && visibleRows.value.every(r => isSelected(r)))
const someOnPageSelected = computed(() => visibleRows.value.some(r => isSelected(r)) && !allOnPageSelected.value)
function toggleAll() {
  if (allOnPageSelected.value) selected.value = selected.value.filter(r => !visibleRows.value.some(v => rowId(v) === rowId(r)))
  else selected.value = [...selected.value, ...visibleRows.value.filter(r => !isSelected(r))]
}

function toggleExpand(row: Record<string, any>) {
  const id = rowId(row)
  const list = [...expanded.value]
  const next = expanded.value.has(id) ? list.filter((k) => k !== id) : [...list, id]
  localExpanded.value = next
  emit('update:expanded', next)
}
function isExpanded(row: Record<string, any>) { return expanded.value.has(rowId(row)) }

// ── Compact layouts (mobileLayout) ──
const rootEl = ref<HTMLElement | null>(null)
const { layout, compact } = useTableLayout(rootEl, () => props.mobileLayout, () => props.mobileBreakpoint)
const showPager = computed(() =>
  props.pagination === true || (props.pagination === 'auto' && totalCount.value > props.perPage),
)
const listens = useListens()
const shownColumns = computed(() => (layout.value === 'priority' ? priorityColumns(visibleColumns.value, props.mobileColumns) : visibleColumns.value))
const detailColumns = computed(() => {
  if (layout.value !== 'priority') return []
  const shown = new Set(shownColumns.value.map((c) => c.key))
  return visibleColumns.value.filter((c) => !shown.has(c.key))
})
function onRowClick(row: Record<string, any>) {
  if (props.selectable && props.selectOnRowClick) toggleRow(row)
  else if (layout.value === 'priority' && !listens('rowClick')) toggleExpand(row)
  else emit('rowClick', row)
}
// A cell as the table draws it: its `cell-<key>` slot, else the column's render, else the value
function renderCell(row: Record<string, any>, col: DataTableColumn): VNodeChild {
  const slot = slots[`cell-${col.key}`]
  if (slot) return slot({ row, value: row[col.key], col })
  if (col.render) return col.render(row[col.key], row, col)
  return row[col.key] ?? '—'
}
// The table's own leading expand column and trailing actions column, outside the priority layout
function tableExpand() { return hasExpand() && layout.value === 'table' }
function tableActions() { return hasActions() && layout.value === 'table' }

// Función plana por la misma razón que `hasActions`/`hasExpand` arriba: si
// fuera `computed`, quedaría cacheada con el primer valor de esas dos.
function extraCols() {
  return (props.selectable ? 1 : 0) + (tableActions() ? 1 : 0) + (tableExpand() ? 1 : 0) + (layout.value === 'priority' ? 1 : 0)
}
function alignClass(a?: string) { return a === 'center' ? 'text-center' : a === 'right' ? 'text-end' : 'text-start' }
function skelWidth(ri: number, ci: number) { return `${SKEL[(ri * 3 + ci) % SKEL.length]}%` }

// Alto aproximado de una fila de datos y del thead, en px — usado sólo para calcular cuántas
// filas de skeleton hacen falta para llenar `minHeight` (ver `skeletonRowCount` abajo). No
// necesita ser exacto: subestimar deja un renglón de menos, sobreestimar uno de más, ninguno de
// los dos casos es visualmente grave.
const ROW_HEIGHT_PX = computed(() => (props.dense ? 36 : 48))
const HEADER_HEIGHT_PX = computed(() => (props.dense ? 40 : 48))

/** Convierte un valor de `minHeight` en rem/px a píxeles. `null` si el formato no es alguno de
 * esos dos (p. ej. "50vh", "0", "auto") — en ese caso `skeletonRowCount` cae al viejo heurístico
 * de "3 filas" en vez de intentar adivinar. */
function parseRemOrPx(value: string): number | null {
  const trimmed = value.trim()
  const rem = /^(\d+(?:\.\d+)?)rem$/.exec(trimmed)
  if (rem) return parseFloat(rem[1]!) * 16
  const px = /^(\d+(?:\.\d+)?)px$/.exec(trimmed)
  if (px) return parseFloat(px[1]!)
  return null
}

/** Fallback min-height (px) for the empty-state message when no `minHeight` prop was given —
 * keeps "sin resultados" from looking like a collapsed one-line sliver even on a table that
 * never opted into a reserved floor. Roughly matches the icon + text + breathing room this
 * component always renders in that state. */
const DEFAULT_EMPTY_STATE_MIN_HEIGHT_PX = 200

/**
 * How many skeleton rows to draw while `loading`. Without an explicit `minHeight`, this is just
 * `perPage` — the table's natural, content-driven size, same as before this component ever grew
 * a floor-height feature. Only a caller that explicitly passes `minHeight` (opting into a
 * reserved floor, e.g. a day-agenda table that's often near-empty and shouldn't look tiny) gets
 * the skeleton sized to dynamically fill it instead — `Math.ceil((minHeightPx - headerPx) /
 * rowPx)` using rough per-row/header height constants (36/40px dense, 48/48px normal).
 */
const skeletonRowCount = computed(() => {
  const minHeightPx = props.minHeight ? parseRemOrPx(props.minHeight) : null
  if (minHeightPx !== null) {
    const rows = Math.ceil((minHeightPx - HEADER_HEIGHT_PX.value) / ROW_HEIGHT_PX.value)
    return Math.min(Math.max(rows, 1), props.perPage)
  }
  return props.perPage
})

/**
 * Min-height for the *content* of the empty-state cell (not the `<table>` itself — deliberately
 * not applied there: giving a `<table>` its own `min-height` makes browsers distribute the extra
 * space across table layout inconsistently. Confirmed live in Firefox: it grows *every* row
 * including `<thead>`, visibly thickening the column-header bar, where Chromium only grows the
 * one data row). Centers via flexbox on a plain `<div>` inside the cell instead, entirely
 * independent of the table's own row-height algorithm, so this can never touch the header in any
 * browser. Always resolves to *some* minimum (falls back to `DEFAULT_EMPTY_STATE_MIN_HEIGHT_PX`
 * when `minHeight` wasn't passed or isn't a plain rem/px value) — unlike the loading/loaded
 * states, the empty state always reserves a floor so it never looks collapsed, regardless of
 * whether the caller opted into the general `minHeight` floor.
 */
const emptyStateMinHeight = computed(() => {
  const minHeightPx = props.minHeight ? parseRemOrPx(props.minHeight) : null
  if (minHeightPx === null) return `${DEFAULT_EMPTY_STATE_MIN_HEIGHT_PX}px`
  return `${Math.max(minHeightPx - HEADER_HEIGHT_PX.value, 0)}px`
})

let resizeCol: string | null = null
let resizeStart = 0
let resizeInitial = 0

function onResizeDown(e: PointerEvent, col: DataTableColumn) {
  e.preventDefault()
  resizeCol = col.key
  resizeStart = e.clientX
  resizeInitial = colWidths.value[col.key] ?? 150
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', onResizeUp)
}
function onResizeMove(e: PointerEvent) {
  if (!resizeCol) return
  const w = Math.max(60, resizeInitial + e.clientX - resizeStart)
  colWidths.value = { ...colWidths.value, [resizeCol]: w }
}
function onResizeUp() {
  resizeCol = null
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', onResizeUp)
}

function exportCSV() {
  const cols = visibleColumns.value
  const header = cols.map(c => c.label).join(',')
  const body = processedRows.value.map(row =>
    cols.map(c => {
      const v = String(row[c.key] ?? '')
      return v.includes(',') || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v
    }).join(',')
  ).join('\n')
  const blob = new Blob([`${header}\n${body}`], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = 'data.csv'; a.click()
  URL.revokeObjectURL(url)
}

function colStyle(col: DataTableColumn) {
  const w = colWidths.value[col.key]
  if (w) return { width: `${w}px`, minWidth: col.minWidth }
  return { width: col.width, minWidth: col.minWidth }
}
</script>

<template>
  <div ref="rootEl" :class="x ? xc.root : 'flex flex-col overflow-hidden rounded-sm border border-outline-variant'">

    <!-- Toolbar -->
    <div
      v-if="searchable || columnToggle || exportable || $slots.toolbar"
      :class="x ? xc.toolbar : 'flex flex-wrap items-center gap-3 border-b border-outline-variant bg-surface-container-lowest px-4 py-2.5'"
    >
      <div v-if="searchable" :class="x ? xc.search : 'flex min-w-48 flex-1 items-center gap-2 rounded-full border border-outline-variant bg-surface-container px-3 py-1.5 transition-[border-color,box-shadow] duration-150 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/30'">
        <MIcon name="search" :size="16" class="shrink-0 text-on-surface-variant" />
        <input v-model="search" type="text" :placeholder="searchPlaceholder ?? locale.search" class="w-full bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant" />
        <button type="button" :aria-label="locale.clearSearch" v-if="search" class="text-on-surface-variant transition-colors hover:text-on-surface" @click="search = ''">
          <MIcon name="close" :size="14" />
        </button>
      </div>

      <slot name="toolbar" />

      <Transition enter-active-class="transition-[opacity,transform] duration-150" enter-from-class="opacity-0 scale-90" leave-active-class="transition-[opacity,transform] duration-100" leave-to-class="opacity-0 scale-90">
        <span v-if="selectable && selected.length > 0" :class="x ? xc.countChip : 'rounded-full bg-primary/12 px-3 py-1 text-label-small font-medium text-primary'">
          {{ countLabel(selectedText ?? locale.selectedCount, selected.length, locale.lang) }}
        </span>
      </Transition>

      <!-- Column toggle: an M3 menu of on/off items (it stays open while you tick several) -->
      <MMenu v-if="columnToggle" align="end" :variant="x ? 'expressive' : 'standard'">
        <template #trigger>
          <MIconButton icon="view_column" :label="columnsLabel ?? locale.columns" :size="36" />
        </template>
        <MMenuItem
          v-for="col in columns"
          :key="col.key"
          :checked="!hiddenCols.has(col.key)"
          @update:checked="toggleColumn(col.key)"
        >
          {{ col.label }}
        </MMenuItem>
      </MMenu>

      <MIconButton v-if="exportable" icon="download" :label="exportLabel ?? locale.exportCsv" :size="36" @click="exportCSV" />
    </div>

    <!-- List (compact mobileLayout="list") -->
    <MTableList
      v-if="layout === 'list'"
      :style="{ minHeight }"
      :rows="visibleRows"
      :columns="visibleColumns"
      :row-id="rowId"
      :render-cell="renderCell"
      :selectable="selectable"
      :is-selected="isSelected"
      :select-on-row-click="selectOnRowClick"
      :loading="loading"
      :skeleton-count="skeletonRowCount"
      :detail="!listens('rowClick')"
      :has-actions="hasActions()"
      :variant="variant"
      @toggle="toggleRow"
      @row-click="emit('rowClick', $event)"
    >
      <template #empty>
        <div class="flex flex-col items-center justify-center px-4 py-6 text-center" :style="{ minHeight: emptyStateMinHeight }">
          <slot name="empty">
            <MIcon name="search_off" :size="36" class="mb-2 text-on-surface-variant opacity-30" />
            <p class="text-body-medium text-on-surface-variant">{{ emptyText ?? locale.noResults }}</p>
          </slot>
        </div>
      </template>
      <template v-if="hasActions()" #actions="{ row }"><slot name="row-actions" :row="row" /></template>
      <template v-if="hasExpand()" #expand="{ row }"><slot name="row-expand" :row="row" /></template>
    </MTableList>

    <!-- Table -->
    <div v-else class="overflow-x-auto" :style="{ minHeight }">
      <table :class="x ? xc.table : 'w-full border-collapse'">
        <caption v-if="caption" class="sr-only">{{ caption }}</caption>
        <thead :class="stickyHeader ? ['sticky top-0 z-1', x && xc.stickyHead] : ''">
          <tr :class="x ? xc.headRow : 'group/row bg-surface-container-high'">
            <th v-if="tableExpand()" class="w-10 px-2" :class="dense ? 'py-2' : 'py-3'" />
            <th v-if="selectable" class="w-12 px-4" :class="dense ? 'py-2' : 'py-3'">
              <MCheckbox class="flex!" :class="revealOnHover && hiddenCheck" :model-value="allOnPageSelected" :indeterminate="someOnPageSelected" @update:model-value="toggleAll" />
            </th>
            <th
              v-for="col in shownColumns"
              :key="col.key"
              :style="colStyle(col)"
              :class="[
                'relative whitespace-nowrap',
                x ? xc.headText : 'text-label-medium font-medium text-on-surface-variant',
                dense ? 'px-3 py-2' : 'px-4 py-3',
                alignClass(col.align),
                col.sortable ? ['cursor-pointer select-none', !x && 'hover:text-on-surface transition-colors duration-100'] : '',
              ]"
              @click="col.sortable ? toggleSort(col.key) : undefined"
            >
              <MTableSortLabel :label="col.label" :sortable="col.sortable" :dir="sortKey === col.key ? sortDir : ''" :variant="variant" />
              <!-- Resize handle -->
              <div
                v-if="col.resizable"
                class="absolute end-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/30"
                @pointerdown="onResizeDown($event, col)"
              />
            </th>
            <th v-if="tableActions()" class="w-1 px-4" :class="dense ? 'py-2' : 'py-3'" />
            <th v-if="layout === 'priority'" class="w-14 px-2" :class="dense ? 'py-2' : 'py-3'" />
          </tr>
        </thead>

        <tbody>
          <!-- Loading -->
          <template v-if="loading">
            <MTableRow
              v-for="ri in skeletonRowCount"
              :key="`sk-${ri}`"
              :variant="variant"
              :first="ri === 1"
              :last="ri === skeletonRowCount"
              :hover-layer="false"
              :class="!x && 'border-t border-outline-variant'"
            >
              <td v-if="tableExpand()" :class="dense ? 'px-2 py-2' : 'px-2 py-3'" />
              <td v-if="selectable" :class="dense ? 'px-4 py-2' : 'px-4 py-3.5'">
                <div class="h-4 w-4 animate-pulse rounded bg-on-surface/10" />
              </td>
              <td v-for="(col, ci) in shownColumns" :key="col.key" :class="dense ? 'px-3 py-2' : 'px-4 py-3.5'">
                <div class="h-4 animate-pulse rounded-full bg-on-surface/10" :style="{ width: skelWidth(ri, ci) }" />
              </td>
              <td v-if="tableActions()" :class="dense ? 'px-4 py-2' : 'px-4 py-3.5'">
                <div class="ms-auto h-4 w-16 animate-pulse rounded-full bg-on-surface/10" />
              </td>
              <td v-if="layout === 'priority'" />
            </MTableRow>
          </template>

          <!-- Empty -->
          <template v-else-if="visibleRows.length === 0">
            <MTableRow :variant="variant" first last :hover-layer="false">
              <td :colspan="shownColumns.length + extraCols()" class="px-4 text-center" :class="!x && 'border-t border-outline-variant'">
                <div
                  class="flex flex-col items-center justify-center py-6"
                  :style="{ minHeight: emptyStateMinHeight }"
                >
                  <slot name="empty">
                    <MIcon name="search_off" :size="36" class="mb-2 text-on-surface-variant opacity-30" />
                    <p class="text-body-medium text-on-surface-variant">{{ emptyText ?? locale.noResults }}</p>
                  </slot>
                </div>
              </td>
            </MTableRow>
          </template>

          <!-- Data rows -->
          <template v-else>
            <template v-for="(row, ri) in visibleRows" :key="rowId(row)">
              <MTableRow
                :variant="variant"
                :first="ri === 0"
                :last="ri === visibleRows.length - 1 && !((tableExpand() || layout === 'priority') && isExpanded(row))"
                :joined-below="(tableExpand() || layout === 'priority') && isExpanded(row)"
                :selected="selectable && isSelected(row)"
                :interactive="(selectable && selectOnRowClick) || layout === 'priority' || listens('rowClick')"
                :alt="striped && ri % 2 === 1"
                :class="[
                  typeof rowClass === 'function' ? rowClass(row, ri) : rowClass,
                  'group/row',
                  !x && 'border-t border-outline-variant transition-colors duration-100 hover:bg-on-surface/8',
                  !x && selectable && isSelected(row) ? 'bg-primary/6' : '',
                  !x && striped ? 'even:bg-surface-container-lowest' : '',
                  (selectable && selectOnRowClick) || layout === 'priority' ? 'cursor-pointer' : '',
                ]"
                @click="onRowClick(row)"
              >
                <!-- No 48px minimum interactive room for the 28px expand button: the rows keep their (dense) height -->
                <td v-if="tableExpand()" class="px-2 [--m3-min-interactive-size:0px]" :class="dense ? 'py-1' : 'py-2'" @click.stop>
                  <MIconButton
                    icon="expand_more"
                    :label="expandLabel ?? locale.expand"
                    :size="28"
                    :class="isExpanded(row) ? 'rotate-180' : ''"
                    class="transition-transform duration-200"
                    @click="toggleExpand(row)"
                  />
                </td>
                <td v-if="selectable" :class="dense ? 'px-4 py-1' : 'px-4 py-3'" @click.stop>
                  <MCheckbox class="flex!" :class="revealOnHover && hiddenCheck" :model-value="isSelected(row)" @update:model-value="toggleRow(row)" />
                </td>
                <td
                  v-for="col in shownColumns"
                  :key="col.key"
                  :class="['text-body-medium', !x && 'text-on-surface', alignClass(col.align), dense ? 'px-3 py-1.5' : 'px-4 py-3']"
                >
                  <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]" :col="col">
                    <RenderCell v-if="col.render" :col="col" :row="row" />
                    <template v-else>{{ row[col.key] ?? '—' }}</template>
                  </slot>
                </td>
                <td v-if="tableActions()" class="text-end" :class="dense ? 'px-4 py-1' : 'px-4 py-3'" @click.stop>
                  <slot name="row-actions" :row="row" />
                </td>
                <td v-if="layout === 'priority'" class="px-2 py-1 text-end" @click.stop>
                  <MIconButton
                    icon="expand_more"
                    :label="expandLabel ?? locale.expand"
                    :aria-expanded="isExpanded(row)"
                    class="transition-transform duration-300"
                    :class="isExpanded(row) ? 'rotate-180' : ''"
                    @click="toggleExpand(row)"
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
                :collapsed="!isExpanded(row)"
                :hover-layer="false"
              >
                <td :colspan="shownColumns.length + extraCols()" class="p-0">
                  <MTableDetails :row="row" :columns="detailColumns" :render-cell="renderCell" collapsible :open="isExpanded(row)">
                    <slot v-if="hasExpand()" name="row-expand" :row="row" />
                    <div v-if="hasActions()" class="flex flex-wrap items-center justify-end gap-2" @click.stop>
                      <slot name="row-actions" :row="row" />
                    </div>
                  </MTableDetails>
                </td>
              </MTableRow>
              <!-- Expanded content -->
              <MTableRow
                v-if="tableExpand()"
                :variant="variant"
                joined-above
                detail
                :last="ri === visibleRows.length - 1"
                :collapsed="!isExpanded(row)"
                :hover-layer="false"
              >
                <td :colspan="shownColumns.length + extraCols()" class="p-0" :class="!x && 'border-t border-outline-variant/50 bg-surface-container-lowest'">
                  <div class="dt-expand-grid" :class="isExpanded(row) ? 'dt-expand-open' : ''">
                    <div class="dt-expand-body">
                      <div class="px-6 py-4">
                        <slot name="row-expand" :row="row" />
                      </div>
                    </div>
                  </div>
                </td>
              </MTableRow>
            </template>
          </template>
        </tbody>
      </table>
    </div>

    <!-- Footer -->
    <div :class="x ? [xc.footer, 'justify-between'] : 'flex items-center justify-between gap-4 border-t border-outline-variant bg-surface-container-lowest px-4 py-2'">
      <!-- Narrow: the paginator's range ("1–10 of 25") already says how many -->
      <span v-if="!(compact && showPager)" class="text-label-small text-on-surface-variant">
        {{ countLabel(recordsText ?? locale.recordCount, totalCount, locale.lang) }}
      </span>
      <MPagination v-if="showPager" :compact="compact" :page="currentPage" :per-page="perPage" :total="totalCount" @update:page="currentPage = $event" />
    </div>
  </div>
</template>

<style scoped>
.dt-expand-grid {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 250ms cubic-bezier(0.2, 0, 0, 1);
}
.dt-expand-grid.dt-expand-open {
  grid-template-rows: 1fr;
}
.dt-expand-body {
  min-height: 0;
  overflow: hidden;
}
</style>

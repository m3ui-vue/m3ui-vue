<script lang="ts">
export type NetworkResourceType = 'document' | 'fetch' | 'xhr' | 'script' | 'stylesheet' | 'image' | 'font' | 'media' | 'websocket' | 'other'

/** Timing phases in ms, named as in HAR (`connect` includes `ssl`, as there); missing or negative = didn't happen */
export interface NetworkTimings {
  /** Queued / stalled before it could start */
  blocked?: number
  dns?: number
  /** TCP connection, including `ssl` */
  connect?: number
  /** TLS handshake */
  ssl?: number
  send?: number
  /** Waiting for the first byte (TTFB) */
  wait?: number
  /** Content download */
  receive?: number
}

export interface NetworkEntry {
  id: string | number
  url: string
  method?: string
  /** HTTP status; 0 or missing with `failed` reads "(failed)" */
  status?: number
  statusText?: string
  type?: NetworkResourceType
  mimeType?: string
  /** Bytes transferred */
  size?: number
  /** When it started, in ms from the page's start (or any common origin) */
  start: number
  /** Total time in ms (default: the sum of `timings`) */
  duration?: number
  timings?: NetworkTimings
  /** What started it (a script URL, "parser") */
  initiator?: string
  /** The request failed (blocked, CORS, network error) */
  failed?: boolean
}

export interface NetworkMarker {
  /** ms on the same axis as the entries' `start` */
  time: number
  label: string
  /** A CSS color (default: the error role for `load`, primary otherwise) */
  color?: string
}

export type NetworkSortKey = 'name' | 'status' | 'type' | 'size' | 'time' | 'start'
</script>

<script setup lang="ts">
/**
 * A browser DevTools-style network log: one row per request with its name, status, type, size and time, plus a
 * waterfall column where each request is a bar placed on a shared time ruler and split into its phases (queued,
 * DNS, connect, TLS, waiting for the first byte, download) with DevTools' colors mapped to M3 roles. Click a header
 * to sort, filter by type with the chips or by URL with the search, hover (or focus) a row for its timing
 * breakdown, and mark moments like DOMContentLoaded and load with vertical lines. Rows are virtualized, so a log of
 * thousands of requests stays fast, and columns drop away as its own width shrinks. Takes HAR timings as they are
 * (`fromHar()` converts a whole HAR export). Not an M3 component.
 *
 * @slot name A row's name cell: `{ entry }`
 * @slot empty Shown when no request matches
 * @event select A row was clicked (or Enter on it)
 * @event update:selected The selected entry's id
 * @event update:sort The sort column and direction changed: `({ key, dir })`
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MChip from './MChip.vue'
import MSearchField from './MSearchField.vue'
import MIcon from './MIcon.vue'
import _MPortal from './_MPortal.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import { useVirtualRange } from '../composables/_useVirtualRange'
import { formatBytes, formatDuration } from '../composables/_runStatus'
import { niceStep } from '../composables/_plotSampling'
import { fitPopup, safeX, safeY } from '../composables/_popupPosition'

const props = withDefaults(
  defineProps<{
    entries: NetworkEntry[]
    /** Lines across the waterfall (DOMContentLoaded, load…) */
    markers?: NetworkMarker[]
    /** The selected entry's id (v-model:selected) */
    selected?: string | number | null
    /** Sort column and direction (v-model:sort) */
    sort?: { key: NetworkSortKey; dir: 'asc' | 'desc' }
    /** Show the type filter chips and the URL search */
    toolbar?: boolean
    /** Height of the rows area (CSS); rows scroll inside */
    height?: string
    /** Row height (px) */
    rowHeight?: number
    /** Time axis length in ms (default: the last request's end) */
    duration?: number
  }>(),
  { markers: () => [], selected: null, sort: () => ({ key: 'start', dir: 'asc' }), toolbar: true, height: '360px', rowHeight: 32 },
)

const emit = defineEmits<{
  select: [entry: NetworkEntry]
  'update:selected': [id: string | number]
  'update:sort': [sort: { key: NetworkSortKey; dir: 'asc' | 'desc' }]
}>()

const t = useLocale()
const root = ref<HTMLElement>()
const scroller = ref<HTMLElement>()
const ruler = ref<HTMLElement>()

// Own width → which columns fit; the waterfall column's width → ruler ticks
const width = ref(0)
const wfWidth = ref(0)
const viewH = ref(0)
const scrollTop = ref(0)
let ro: ResizeObserver | null = null
function measure() {
  width.value = root.value?.clientWidth ?? 0
  wfWidth.value = ruler.value?.clientWidth ?? 0
  viewH.value = scroller.value?.clientHeight ?? 0
}
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(measure)
    if (root.value) ro.observe(root.value)
    if (ruler.value) ro.observe(ruler.value)
    if (scroller.value) ro.observe(scroller.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())

const showTypeSize = computed(() => width.value === 0 || width.value >= 720)
const showStatus = computed(() => width.value === 0 || width.value >= 480)
const gridCols = computed(() =>
  [
    'minmax(120px, 2fr)',
    showStatus.value ? '64px' : '',
    showTypeSize.value ? '84px 76px' : '',
    '68px',
    'minmax(120px, 3fr)',
  ].filter(Boolean).join(' '),
)

// Filters
type TypeFilter = 'all' | 'fetch' | 'document' | 'script' | 'stylesheet' | 'image' | 'media' | 'font' | 'websocket' | 'other'
const typeFilter = ref<TypeFilter>('all')
const query = ref('')
const typeChips = computed(() => [
  { value: 'all' as const, label: t.networkAll },
  { value: 'fetch' as const, label: 'Fetch/XHR' },
  { value: 'document' as const, label: 'Doc' },
  { value: 'script' as const, label: 'JS' },
  { value: 'stylesheet' as const, label: 'CSS' },
  { value: 'image' as const, label: 'Img' },
  { value: 'media' as const, label: t.networkMedia },
  { value: 'font' as const, label: t.networkFont },
  { value: 'websocket' as const, label: 'WS' },
  { value: 'other' as const, label: t.networkOther },
])
const typeOf = (e: NetworkEntry): NetworkResourceType => e.type ?? 'other'
const filterTypeOf = (e: NetworkEntry): TypeFilter => { const ty = typeOf(e); return ty === 'xhr' ? 'fetch' : ty }

function nameOf(e: NetworkEntry): string {
  try {
    const u = new URL(e.url, 'http://x')
    const last = u.pathname.split('/').filter(Boolean).pop()
    return (last ?? u.host) + u.search || e.url
  } catch {
    return e.url
  }
}
function hostOf(e: NetworkEntry): string {
  try { return new URL(e.url).host } catch { return '' }
}

// Phases → segments (ms); HAR's connect includes ssl
function phasesOf(e: NetworkEntry): { key: string; ms: number }[] {
  const tm = e.timings
  if (!tm) return []
  const v = (x?: number) => (x != null && x > 0 ? x : 0)
  const ssl = v(tm.ssl)
  return [
    { key: 'blocked', ms: v(tm.blocked) },
    { key: 'dns', ms: v(tm.dns) },
    { key: 'connect', ms: Math.max(0, v(tm.connect) - ssl) },
    { key: 'ssl', ms: ssl },
    { key: 'send', ms: v(tm.send) },
    { key: 'wait', ms: v(tm.wait) },
    { key: 'receive', ms: v(tm.receive) },
  ].filter((p) => p.ms > 0)
}
function durationOf(e: NetworkEntry): number {
  if (e.duration != null) return e.duration
  return phasesOf(e).reduce((a, p) => a + p.ms, 0)
}

const PHASE_CLASS: Record<string, string> = {
  blocked: 'bg-outline-variant',
  dns: 'bg-tertiary',
  connect: 'bg-warning',
  ssl: 'bg-secondary',
  send: 'bg-on-surface-variant',
  wait: 'bg-success',
  receive: 'bg-primary',
}
function phaseLabel(key: string): string {
  const map: Record<string, string> = {
    blocked: t.networkQueued, dns: t.networkDns, connect: t.networkConnect, ssl: t.networkTls,
    send: t.networkSend, wait: t.networkWait, receive: t.networkReceive,
  }
  return map[key] ?? key
}

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return props.entries.filter((e) => (typeFilter.value === 'all' || filterTypeOf(e) === typeFilter.value) && (!q || e.url.toLowerCase().includes(q)))
})

const sortLocal = ref(props.sort)
watch(() => props.sort, (s) => { sortLocal.value = s })
function sortBy(key: NetworkSortKey) {
  const s = sortLocal.value
  const next = { key, dir: s.key === key && s.dir === 'asc' ? 'desc' as const : 'asc' as const }
  sortLocal.value = next
  emit('update:sort', next)
}
const sorted = computed(() => {
  const { key, dir } = sortLocal.value
  const val = (e: NetworkEntry): number | string => {
    switch (key) {
      case 'name': return nameOf(e).toLowerCase()
      case 'status': return e.status ?? 0
      case 'type': return typeOf(e)
      case 'size': return e.size ?? -1
      case 'time': return durationOf(e)
      default: return e.start
    }
  }
  const out = [...filtered.value]
  out.sort((a, b) => {
    const x = val(a), y = val(b)
    const c = x < y ? -1 : x > y ? 1 : a.start - b.start
    return dir === 'asc' ? c : -c
  })
  return out
})
const ariaSort = (key: NetworkSortKey) => (sortLocal.value.key === key ? (sortLocal.value.dir === 'asc' ? 'ascending' : 'descending') : 'none')

// Time axis
const axisEnd = computed(() => {
  if (props.duration) return props.duration
  let end = 0
  for (const e of props.entries) end = Math.max(end, e.start + durationOf(e))
  for (const m of props.markers) end = Math.max(end, m.time)
  return Math.max(1, end * 1.04)
})
const pct = (ms: number) => `${(ms / axisEnd.value) * 100}%`
const ticks = computed(() => {
  const count = Math.max(2, Math.floor((wfWidth.value || 400) / 90))
  const step = niceStep(axisEnd.value, count)
  const out: number[] = []
  for (let v = step; v < axisEnd.value; v += step) out.push(v)
  return { step, list: out }
})
const gridBg = computed(() => {
  const stepPct = (ticks.value.step / axisEnd.value) * 100
  return {
    backgroundImage: 'linear-gradient(to right, var(--color-outline-variant) 1px, transparent 1px)',
    backgroundSize: `${stepPct}% 100%`,
    backgroundRepeat: 'repeat-x',
  }
})
function markerColor(m: NetworkMarker) {
  return m.color ?? (/load/i.test(m.label) && !/content/i.test(m.label) ? 'var(--color-error)' : 'var(--color-primary)')
}

// Virtual rows
const vr = useVirtualRange({
  count: () => sorted.value.length,
  keyOf: (i) => sorted.value[i]!.id,
  estimate: () => props.rowHeight,
  gap: () => 0,
  overscan: () => 8,
  offset: () => scrollTop.value,
  viewport: () => viewH.value,
})
const visible = computed(() => {
  const { start, end } = vr.range.value
  return sorted.value.slice(start, end).map((entry, k) => ({ entry, index: start + k }))
})
const totalHeight = computed(() => sorted.value.length * props.rowHeight)

// Summary
const totalSize = computed(() => filtered.value.reduce((a, e) => a + (e.size ?? 0), 0))
const finish = computed(() => filtered.value.reduce((a, e) => Math.max(a, e.start + durationOf(e)), 0))

function statusText(e: NetworkEntry): string {
  if (e.failed || e.status === 0) return t.networkFailed
  return e.status != null ? String(e.status) : t.networkPending
}
function statusClass(e: NetworkEntry): string {
  if (e.failed || e.status === 0 || (e.status ?? 0) >= 400) return 'text-error'
  if ((e.status ?? 0) >= 300) return 'text-on-surface-variant'
  return 'text-on-surface'
}
const typeLabel = (e: NetworkEntry) => (typeOf(e) === 'stylesheet' ? 'css' : typeOf(e) === 'script' ? 'js' : typeOf(e))

// Selection + keyboard (roving focus over all rows, scrolled into view)
const selectedLocal = ref(props.selected)
watch(() => props.selected, (s) => { selectedLocal.value = s })
const focusIndex = ref(0)
function select(e: NetworkEntry) {
  selectedLocal.value = e.id
  emit('update:selected', e.id)
  emit('select', e)
}
function focusRow(i: number) {
  const n = sorted.value.length
  if (!n) return
  i = Math.max(0, Math.min(n - 1, i))
  focusIndex.value = i
  const sc = scroller.value
  if (sc) {
    const to = vr.scrollTarget(i, 'auto', sc.scrollTop, sc.clientHeight)
    if (to !== null) { sc.scrollTop = to; scrollTop.value = to }
  }
  nextTick(() => (scroller.value?.querySelector(`[data-row-index="${i}"]`) as HTMLElement | null)?.focus())
}
function onRowKeydown(ev: KeyboardEvent, i: number, e: NetworkEntry) {
  const page = Math.max(1, Math.floor((viewH.value || 320) / props.rowHeight) - 1)
  if (ev.key === 'ArrowDown') focusRow(i + 1)
  else if (ev.key === 'ArrowUp') focusRow(i - 1)
  else if (ev.key === 'PageDown') focusRow(i + page)
  else if (ev.key === 'PageUp') focusRow(i - page)
  else if (ev.key === 'Home') focusRow(0)
  else if (ev.key === 'End') focusRow(sorted.value.length - 1)
  else if (ev.key === 'Enter' || ev.key === ' ') select(e)
  else return
  ev.preventDefault()
}
watch(() => sorted.value.length, (n) => { if (focusIndex.value >= n) focusIndex.value = Math.max(0, n - 1) })

// Hover / focus details card
const hover = ref<{ entry: NetworkEntry; x: number; y: number } | null>(null)
const card = ref<HTMLElement>()
const cardPos = ref({ left: 0, top: 0 })
let hideTimer: ReturnType<typeof setTimeout> | undefined
function showDetails(entry: NetworkEntry, el: HTMLElement) {
  clearTimeout(hideTimer)
  const r = el.getBoundingClientRect()
  hover.value = { entry, x: r.left + r.width * 0.55, y: r.bottom }
  nextTick(placeCard)
}
function hideDetails() {
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => { hover.value = null }, 80)
}
function placeCard() {
  const h = hover.value
  const c = card.value
  if (!h || !c) return
  const w = c.offsetWidth, ht = c.offsetHeight
  const rowTop = h.y - props.rowHeight
  cardPos.value = {
    left: fitPopup([h.x - w / 2], w, safeX()),
    top: fitPopup([h.y + 4, rowTop - ht - 4], ht, safeY()),
  }
}
onBeforeUnmount(() => clearTimeout(hideTimer))
const hoverPhases = computed(() => (hover.value ? phasesOf(hover.value.entry) : []))

function onScroll() {
  scrollTop.value = scroller.value?.scrollTop ?? 0
  hover.value = null
}

defineExpose({ /** Scrolls a row (by index in the shown order) into view and focuses it */ focusRow })
</script>

<template>
  <div ref="root" class="m3-network-waterfall flex min-w-0 flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface text-on-surface">
    <div v-if="toolbar" class="flex flex-wrap items-center gap-2 border-b border-outline-variant bg-surface-container-low px-3 py-2">
      <MSearchField v-model="query" :placeholder="t.networkFilter" size="sm" clearable class="min-w-40 max-w-72 flex-1" />
      <div class="flex flex-wrap gap-1.5" role="group" :aria-label="t.networkTypes">
        <MChip
          v-for="c in typeChips"
          :key="c.value"
          type="filter"
          :selected="typeFilter === c.value"
          @click="typeFilter = c.value"
        >{{ c.label }}</MChip>
      </div>
    </div>

    <div
      role="table"
      :aria-label="t.networkLabel"
      :aria-rowcount="sorted.length + 1"
      class="flex min-h-0 flex-col"
    >
      <!-- Header -->
      <div role="row" aria-rowindex="1" class="grid border-b border-outline-variant bg-surface-container text-label-medium text-on-surface-variant" :style="{ gridTemplateColumns: gridCols }">
        <div
          v-for="col in [
            { key: 'name', label: t.networkName, show: true },
            { key: 'status', label: t.networkStatus, show: showStatus },
            { key: 'type', label: t.networkType, show: showTypeSize },
            { key: 'size', label: t.networkSize, show: showTypeSize },
            { key: 'time', label: t.networkTime, show: true },
          ].filter((c) => c.show)"
          :key="col.key"
          role="columnheader"
          :aria-sort="ariaSort(col.key as NetworkSortKey)"
          class="min-w-0 border-e border-outline-variant"
        >
          <button
            type="button"
            class="flex h-8 w-full items-center gap-1 px-2 text-start outline-none hover:bg-on-surface/[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
            :class="col.key !== 'name' && 'justify-end'"
            @click="sortBy(col.key as NetworkSortKey)"
          >
            <span class="truncate">{{ col.label }}</span>
            <MIcon v-if="sortLocal.key === col.key" :name="sortLocal.dir === 'asc' ? 'arrow_upward' : 'arrow_downward'" :size="14" />
          </button>
        </div>
        <div role="columnheader" :aria-sort="ariaSort('start')" class="relative min-w-0" dir="ltr">
          <button
            ref="ruler"
            type="button"
            class="relative block h-8 w-full overflow-hidden outline-none hover:bg-on-surface/[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
            :aria-label="t.networkWaterfall"
            @click="sortBy('start')"
          >
            <span
              v-for="tk in ticks.list"
              :key="tk"
              class="absolute top-0 flex h-full items-end border-s border-outline-variant ps-1 pb-1 text-[10px] tabular-nums leading-none"
              :style="{ left: pct(tk) }"
            >{{ formatDuration(tk) }}</span>
            <MIcon v-if="sortLocal.key === 'start'" :name="sortLocal.dir === 'asc' ? 'arrow_upward' : 'arrow_downward'" :size="14" class="absolute end-1 top-1" />
          </button>
        </div>
      </div>

      <!-- Rows -->
      <div ref="scroller" class="relative overflow-y-auto overflow-x-hidden" :style="{ height }" @scroll.passive="onScroll">
        <div v-if="!sorted.length" class="flex h-full items-center justify-center p-6 text-body-medium text-on-surface-variant">
          <slot name="empty">{{ t.networkEmpty }}</slot>
        </div>
        <div v-else class="relative" :style="{ height: `${totalHeight}px` }">
          <div
            v-for="{ entry, index } in visible"
            :key="entry.id"
            role="row"
            :aria-rowindex="index + 2"
            :aria-selected="selectedLocal === entry.id"
            :tabindex="index === focusIndex ? 0 : -1"
            :data-row-index="index"
            :data-entry="entry.id"
            class="absolute inset-x-0 grid cursor-default items-center text-body-small outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
            :class="[
              selectedLocal === entry.id ? 'bg-secondary-container text-on-secondary-container' : index % 2 ? 'bg-surface-container-lowest hover:bg-on-surface/[0.08]' : 'hover:bg-on-surface/[0.08]',
            ]"
            :style="{ gridTemplateColumns: gridCols, top: `${index * rowHeight}px`, height: `${rowHeight}px` }"
            @click="select(entry); focusIndex = index"
            @keydown="onRowKeydown($event, index, entry)"
            @pointerenter="(ev) => { if (ev.pointerType === 'mouse') showDetails(entry, ev.currentTarget as HTMLElement) }"
            @pointerleave="hideDetails"
            @focus="(ev) => { focusIndex = index; showDetails(entry, ev.currentTarget as HTMLElement) }"
            @blur="hideDetails"
          >
            <div role="cell" class="flex min-w-0 items-center gap-2 px-2" :title="entry.url">
              <slot name="name" :entry="entry">
                <span class="min-w-0 truncate" :class="(entry.failed || entry.status === 0 || (entry.status ?? 0) >= 400) && 'text-error'">{{ nameOf(entry) }}</span>
                <span v-if="!showStatus && entry.status && entry.status >= 400" class="text-error">{{ entry.status }}</span>
              </slot>
            </div>
            <div v-if="showStatus" role="cell" class="truncate px-2 text-end tabular-nums" :class="statusClass(entry)">{{ statusText(entry) }}</div>
            <template v-if="showTypeSize">
              <div role="cell" class="truncate px-2 text-end text-on-surface-variant">{{ typeLabel(entry) }}</div>
              <div role="cell" class="truncate px-2 text-end tabular-nums">{{ formatBytes(entry.size) }}</div>
            </template>
            <div role="cell" class="truncate px-2 text-end tabular-nums">{{ formatDuration(durationOf(entry)) }}</div>
            <div role="cell" class="relative h-full min-w-0" dir="ltr" :style="gridBg">
              <span
                v-for="(m, mi) in markers"
                :key="mi"
                class="absolute inset-y-0 w-px"
                :style="{ left: pct(m.time), background: markerColor(m) }"
              />
              <span
                class="absolute top-1/2 flex h-2.5 -translate-y-1/2 overflow-hidden rounded-xs"
                :style="{ left: pct(entry.start), width: `max(2px, ${pct(durationOf(entry))})` }"
              >
                <template v-if="phasesOf(entry).length">
                  <span
                    v-for="p in phasesOf(entry)"
                    :key="p.key"
                    class="h-full"
                    :class="[PHASE_CLASS[p.key], p.key === 'blocked' && 'opacity-70']"
                    :style="{ flexGrow: p.ms, flexBasis: 0 }"
                  />
                </template>
                <span v-else class="h-full w-full" :class="entry.failed ? 'bg-error' : 'bg-primary'" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="flex flex-wrap gap-x-3 gap-y-1 border-t border-outline-variant bg-surface-container-low px-3 py-1.5 text-label-medium text-on-surface-variant" role="status">
      <span>{{ formatMessage(sorted.length === entries.length ? t.networkCount : t.networkCountFiltered, { count: sorted.length, total: entries.length }, t.lang) }}</span>
      <span>{{ formatMessage(t.networkTransferred, { size: formatBytes(totalSize) || '0 B' }) }}</span>
      <span>{{ formatMessage(t.networkFinish, { time: formatDuration(finish) || '0ms' }) }}</span>
      <span v-for="(m, mi) in markers" :key="mi" class="flex items-center gap-1">
        <span class="size-2 rounded-full" :style="{ background: markerColor(m) }" />{{ m.label }}: {{ formatDuration(m.time) }}
      </span>
    </div>

    <_MPortal>
      <div
        v-if="hover"
        ref="card"
        class="pointer-events-none fixed z-[400] w-72 rounded-md bg-surface-container p-3 text-body-small text-on-surface shadow-elevation-2"
        :style="{ left: `${cardPos.left}px`, top: `${cardPos.top}px` }"
        role="tooltip"
      >
        <div class="mb-1 break-all font-medium">{{ hover.entry.method ?? 'GET' }} {{ hover.entry.url }}</div>
        <div class="mb-2 flex flex-wrap gap-x-3 text-on-surface-variant">
          <span :class="statusClass(hover.entry)">{{ statusText(hover.entry) }} {{ hover.entry.statusText }}</span>
          <span v-if="hover.entry.size != null">{{ formatBytes(hover.entry.size) }}</span>
          <span>{{ formatMessage(t.networkStartedAt, { time: formatDuration(hover.entry.start) || '0ms' }) }}</span>
        </div>
        <table v-if="hoverPhases.length" class="w-full">
          <tbody>
            <tr v-for="p in hoverPhases" :key="p.key">
              <td class="py-0.5 pe-2"><span class="inline-block size-2.5 rounded-xs align-middle" :class="PHASE_CLASS[p.key]" /></td>
              <td class="w-full py-0.5">{{ phaseLabel(p.key) }}</td>
              <td class="py-0.5 text-end tabular-nums">{{ formatDuration(p.ms) }}</td>
            </tr>
            <tr class="border-t border-outline-variant font-medium">
              <td />
              <td class="pt-1">{{ t.networkTotal }}</td>
              <td class="pt-1 text-end tabular-nums">{{ formatDuration(durationOf(hover.entry)) }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else class="font-medium">{{ t.networkTotal }}: {{ formatDuration(durationOf(hover.entry)) }}</div>
        <div v-if="hover.entry.initiator" class="mt-1 truncate text-on-surface-variant">{{ formatMessage(t.networkInitiator, { name: hover.entry.initiator }) }}</div>
      </div>
    </_MPortal>
  </div>
</template>

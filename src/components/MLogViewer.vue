<script setup lang="ts">
/**
 * A log viewer for dev tools and admin panels: thousands of lines virtualized (only the ones on screen render), each
 * with its time, level, source and message, an expandable JSON `data` payload, and ANSI colors (the 16 basic colors,
 * bold, dim, italic, underline; every other escape is dropped, and text is never rendered as HTML). The toolbar
 * filters by level, searches (plain or regex) with highlighted matches and previous/next, and toggles wrapping and
 * follow. Following keeps the newest line in view; scrolling up pauses it and a pill counts the lines that arrive
 * meanwhile. Only the last `maxLines` are kept. Lines come from `lines` (appended items are detected, so pushing to the
 * array is cheap) or the exposed `append()`.
 *
 * Keyboard: the list takes focus; ↑/↓, Page Up/Down, Home/End move the active line (End resumes following), Enter or
 * →/← open and close its data, Ctrl/⌘+C copies it when no text is selected. In the search field Enter and Shift+Enter
 * go to the next and previous match. ANSI colors come from `--m3-ansi-0` … `--m3-ansi-15` (and `--m3-ansi-bg-*`),
 * set from the theme's colors on the root: override them for another palette.
 *
 * @slot toolbar Extra controls at the end of the toolbar
 * @slot empty Shown when there are no lines (or none pass the filters): `{ filtered }`
 * @event update:levels The level filter changed — powers v-model:levels
 * @event update:search The search text changed — powers v-model:search
 * @event update:regex The regex toggle changed — powers v-model:regex
 * @event update:follow Following started or paused — powers v-model:follow
 * @event update:wrap The wrap toggle changed — powers v-model:wrap
 * @event clear The clear button (or `clear()`) emptied the view
 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, shallowRef, useId, watch } from 'vue'
import MChip from './MChip.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MCopyButton from './MCopyButton.vue'
import MSearchField from './MSearchField.vue'
import MJsonViewer from './MJsonViewer.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import { useVirtualRange } from '../composables/_useVirtualRange'
import { markSegments, parseAnsi, type AnsiSegment, type MarkedSegment } from '../composables/_ansi'
import { globalDefault } from '../composables/_useDefaults'
import { editorSurfaceClasses, isExpressiveEditor, type EditorVariant } from '../composables/_editorSurface'

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogLine {
  /** When it happened: a Date, epoch milliseconds or a date string (shown as given when it doesn't parse) */
  time?: Date | number | string
  /** Its level; `warning`, `err`, `critical` and the like are understood too */
  level?: LogLevel | (string & {})
  /** The text; ANSI color escapes are rendered as colors */
  message: string
  /** Where it came from (a service, logger or file), shown before the message */
  source?: string
  /** A structured payload, opened under the line as a JSON tree */
  data?: unknown
}

const LEVELS: LogLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

const props = withDefaults(
  defineProps<{
    /** The lines: plain strings or `LogLine`s. Items appended to the array (in place or in a new one) are detected */
    lines?: (string | LogLine)[]
    /** How many lines are kept; older ones are dropped as new ones arrive */
    maxLines?: number
    /** Shows the time column */
    showTime?: boolean
    /** How times are written: `Intl.DateTimeFormat` options (in the locale's language) or a function */
    timeFormat?: Intl.DateTimeFormatOptions | ((time: Date) => string)
    /** Shows each line's number (counted since the first line received, so it survives trimming) */
    lineNumbers?: boolean
    /** Reads the level out of plain string lines (`ERROR`, `[WARN]`, `level=info` near the start) */
    detectLevel?: boolean
    /** Shows the toolbar (filters, search, toggles); the models keep working without it */
    toolbar?: boolean
    /** The list's accessible name. Defaults to the locale's `logViewerLabel` */
    label?: string
    /** Estimated line height in px before a line is measured */
    itemHeight?: number
    /** Lines rendered beyond each edge of the view */
    overscan?: number
    /**
     * The look: `'standard'` (default) is the outlined viewer; `'expressive'` a tonal tile with level pills in their
     * container colors, rounded lines and a SecondaryContainer active line, toggles that morph; `'expressive-contained'`
     * puts the lines in a surface tile inside a tonal frame. Not an M3 spec component: built from the M3 Expressive
     * vocabulary. `createM3UI({ expressive: true })` makes `'expressive'` the default
     */
    variant?: EditorVariant
  }>(),
  {
    lines: () => [],
    maxLines: 10000,
    showTime: true,
    lineNumbers: false,
    detectLevel: true,
    toolbar: true,
    itemHeight: 24,
    overscan: 10,
    variant: () => globalDefault('MLogViewer', 'variant', 'standard'),
  },
)

/** The levels shown (lines without a level always are) */
const levels = defineModel<LogLevel[]>('levels', { default: () => ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] })
/** The search text: matches are highlighted, not filtered */
const search = defineModel<string>('search', { default: '' })
/** Treats the search as a regular expression */
const regex = defineModel<boolean>('regex', { default: false })
/** Keeps the newest line in view; scrolling up pauses it */
const follow = defineModel<boolean>('follow', { default: true })
/** Wraps long lines instead of scrolling sideways */
const wrap = defineModel<boolean>('wrap', { default: false })

const emit = defineEmits<{ clear: [] }>()

defineSlots<{
  toolbar?: () => unknown
  empty?: (props: { filtered: boolean }) => unknown
}>()

const locale = useLocale()
const uid = useId()

// ---- Entries: the kept lines, parsed once ----

interface Entry {
  seq: number
  level?: LogLevel
  time?: string
  text: string
  segs: AnsiSegment[]
  source?: string
  data?: unknown
  hasData: boolean
}

const LEVEL_ALIASES: Record<string, LogLevel> = {
  trace: 'trace', verbose: 'trace', debug: 'debug', dbg: 'debug', info: 'info', information: 'info', notice: 'info',
  warn: 'warn', warning: 'warn', error: 'error', err: 'error', fatal: 'fatal', critical: 'fatal', crit: 'fatal',
  panic: 'fatal', emerg: 'fatal', alert: 'fatal',
}
const normalizeLevel = (l: unknown): LogLevel | undefined => (typeof l === 'string' ? LEVEL_ALIASES[l.toLowerCase()] : undefined)

const DETECT = /\b(TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|CRIT(?:ICAL)?)\b|\blevel=["']?(\w+)/
function detect(text: string): LogLevel | undefined {
  const m = DETECT.exec(text.slice(0, 64))
  return m ? normalizeLevel(m[1] ?? m[2]) : undefined
}

const timeFormatter = computed(() => {
  const f = props.timeFormat
  if (typeof f === 'function') return f
  const opts: Intl.DateTimeFormatOptions = f ?? { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hourCycle: 'h23' }
  let fmt: Intl.DateTimeFormat
  try { fmt = new Intl.DateTimeFormat(locale.lang, opts) } catch { fmt = new Intl.DateTimeFormat('en', opts) }
  return (d: Date) => fmt.format(d)
})

function formatTime(t: LogLine['time']): string | undefined {
  if (t === undefined || t === null || t === '') return undefined
  const d = t instanceof Date ? t : new Date(t)
  if (Number.isNaN(d.getTime())) return String(t)
  return timeFormatter.value(d)
}

let nextSeq = 0
// Raw times are kept so a new format (or language) can rewrite them
const rawTimes = new Map<number, LogLine['time']>()

function parse(line: string | LogLine): Entry {
  const seq = nextSeq++
  if (typeof line === 'string') {
    const segs = parseAnsi(line)
    const text = segs.map((s) => s.text).join('')
    return { seq, text, segs, level: props.detectLevel ? detect(text) : undefined, hasData: false }
  }
  const segs = parseAnsi(String(line.message ?? ''))
  const text = segs.map((s) => s.text).join('')
  if (line.time !== undefined) rawTimes.set(seq, line.time)
  return {
    seq,
    text,
    segs,
    level: normalizeLevel(line.level) ?? (props.detectLevel && line.level === undefined ? detect(text) : undefined),
    time: formatTime(line.time),
    source: line.source,
    data: line.data,
    hasData: line.data !== undefined,
  }
}

const entries = shallowRef<Entry[]>([])
const expanded = ref(new Set<number>())
const unseen = ref(0)

watch(timeFormatter, () => {
  entries.value = entries.value.map((e) => (rawTimes.has(e.seq) ? { ...e, time: formatTime(rawTimes.get(e.seq)) } : e))
})

function passes(e: Entry) {
  return !e.level || levels.value.includes(e.level)
}

/** Adds parsed lines at the end, keeping the last `maxLines` */
function pushEntries(items: (string | LogLine)[]) {
  if (!items.length) return
  const max = Math.max(1, props.maxLines)
  const fresh = items.slice(-max).map(parse)
  const all = entries.value.concat(fresh)
  const drop = Math.max(0, all.length - max)
  if (!follow.value) unseen.value += fresh.filter(passes).length
  if (drop) trimFront(all, drop)
  else entries.value = all
  if (follow.value) nextTick(stickToBottom)
}

/** Drops the first `drop` of `all`, keeping what's on screen in place when not following */
function trimFront(all: Entry[], drop: number) {
  const removed = all.slice(0, drop)
  // Height of the removed lines that were shown: the view moves up by that much
  const shownBefore = Math.min(removed.filter(passes).length, visible.value.length)
  const lost = rows.offsets.value[shownBefore] ?? 0
  entries.value = all.slice(drop)
  rows.forget(removed.map((e) => e.seq))
  for (const e of removed) rawTimes.delete(e.seq)
  if (removed.some((e) => expanded.value.has(e.seq))) {
    const next = new Set(expanded.value)
    for (const e of removed) next.delete(e.seq)
    expanded.value = next
  }
  if (!follow.value && lost > 0) {
    nextTick(() => {
      const el = scroller.value
      if (!el) return
      programmatic = true
      el.scrollTop = Math.max(0, el.scrollTop - lost)
      lastTop = el.scrollTop
      scrollTop.value = el.scrollTop
    })
  }
}

// What was last seen of `lines`, to tell appended items from a new array
let seenLast: unknown = undefined
let seenLen = 0

function ingest(arr: (string | LogLine)[]) {
  const n = arr.length
  let fresh: (string | LogLine)[]
  if (seenLen === 0) fresh = arr.slice()
  else if (n >= seenLen && arr[seenLen - 1] === seenLast) fresh = arr.slice(seenLen)
  else {
    let p = -1
    for (let i = n - 1; i >= 0; i--) if (arr[i] === seenLast) { p = i; break }
    if (p >= 0) fresh = arr.slice(p + 1)
    else {
      // Something else entirely: start over
      resetEntries()
      fresh = arr.slice()
    }
  }
  seenLast = arr[n - 1]
  seenLen = n
  pushEntries(fresh)
}

function resetEntries() {
  entries.value = []
  expanded.value = new Set()
  rawTimes.clear()
  unseen.value = 0
  rows.reset()
}

watch(() => props.lines, (arr) => ingest(arr), { deep: 1 })
watch(() => props.maxLines, (max) => {
  const all = entries.value
  if (all.length > max) trimFront(all, all.length - Math.max(1, max))
})

// ---- Filtering, counts, search ----

const visible = computed(() => {
  const all = entries.value
  if (levels.value.length >= LEVELS.length) return all
  return all.filter(passes)
})

const hasTime = computed(() => props.showTime && entries.value.some((e) => e.time))
const hasLevel = computed(() => entries.value.some((e) => e.level))

const counts = computed(() => {
  const c: Record<LogLevel, number> = { trace: 0, debug: 0, info: 0, warn: 0, error: 0, fatal: 0 }
  for (const e of entries.value) if (e.level) c[e.level]++
  return c
})

function toggleLevel(level: LogLevel, on: boolean) {
  const set = new Set(levels.value)
  if (on) set.add(level)
  else set.delete(level)
  levels.value = LEVELS.filter((l) => set.has(l))
}

const searchRe = computed<RegExp | null | false>(() => {
  const q = search.value
  if (!q) return null
  try {
    return new RegExp(regex.value ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  } catch {
    return false
  }
})
const invalidRegex = computed(() => searchRe.value === false)

interface Match { seq: number; index: number; start: number; end: number; nth: number }
const search_ = computed(() => {
  const re = searchRe.value
  const list: Match[] = []
  const bySeq = new Map<number, [number, number][]>()
  if (!re) return { list, bySeq }
  const shown = visible.value
  for (let i = 0; i < shown.length; i++) {
    const e = shown[i]!
    re.lastIndex = 0
    let m: RegExpExecArray | null
    let ranges: [number, number][] | undefined
    while ((m = re.exec(e.text))) {
      if (m[0].length === 0) { re.lastIndex++; continue }
      if (!ranges) bySeq.set(e.seq, (ranges = []))
      list.push({ seq: e.seq, index: i, start: m.index, end: m.index + m[0].length, nth: ranges.length })
      ranges.push([m.index, m.index + m[0].length])
    }
  }
  return { list, bySeq }
})
const matches = computed(() => search_.value.list)

const current = ref(-1)
let currentKey: { seq: number; start: number } | null = null
watch(matches, (list) => {
  if (!currentKey) { current.value = -1; return }
  const k = currentKey
  current.value = list.findIndex((m) => m.seq === k.seq && m.start === k.start)
  if (current.value < 0) currentKey = null
})

/** Moves to the next (1) or previous (-1) match; from none, the first one at or after the top of the view */
function goMatch(dir: 1 | -1, align: 'center' | 'auto' = 'center') {
  const list = matches.value
  if (!list.length) return
  let i: number
  if (current.value < 0) {
    const top = rows.indexAt(scrollTop.value)
    i = list.findIndex((m) => m.index >= top)
    if (i < 0) i = dir === 1 ? 0 : list.length - 1
  } else i = (current.value + dir + list.length) % list.length
  current.value = i
  const m = list[i]!
  currentKey = { seq: m.seq, start: m.start }
  active.value = m.seq
  reveal(m.index, align)
}

watch([search, regex], () => {
  current.value = -1
  currentKey = null
  if (matches.value.length) goMatch(1, 'auto')
})

const matchLabel = computed(() => {
  const n = matches.value.length
  if (!search.value) return ''
  return formatMessage(locale.logMatchCount, { current: current.value < 0 ? 0 : current.value + 1, total: n }, locale.lang)
})

function onSearchKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    goMatch(e.shiftKey ? -1 : 1)
  }
}

// ---- Virtualization ----

const scroller = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewport = ref(0)

const rows = useVirtualRange({
  count: () => visible.value.length,
  keyOf: (i) => visible.value[i]!.seq,
  estimate: () => props.itemHeight,
  gap: () => 0,
  overscan: () => props.overscan,
  offset: () => scrollTop.value,
  viewport: () => viewport.value,
})
const range = rows.range
const slice = computed(() => visible.value.slice(range.value.start, range.value.end))
const padTop = computed(() => rows.offsets.value[range.value.start] ?? 0)
const padBottom = computed(() => (rows.offsets.value[visible.value.length] ?? 0) - (rows.offsets.value[range.value.end] ?? 0))

function measure() {
  const el = scroller.value
  if (!el) return
  let changed = false
  for (const row of el.querySelectorAll<HTMLElement>('[data-log-seq]')) {
    if (rows.setSize(Number(row.dataset.logSeq), row.offsetHeight)) changed = true
  }
  if (changed) rows.invalidate()
  if (follow.value) stickToBottom()
}

// ---- Follow ----

let programmatic = false
let lastTop = 0

function stickToBottom() {
  const el = scroller.value
  if (!el) return
  const to = Math.max(0, el.scrollHeight - el.clientHeight)
  if (Math.abs(el.scrollTop - to) > 1) {
    programmatic = true
    el.scrollTop = to
  }
  lastTop = el.scrollTop
  scrollTop.value = el.scrollTop
}

function onScroll() {
  const el = scroller.value
  if (!el) return
  const top = el.scrollTop
  const atBottom = top + el.clientHeight >= el.scrollHeight - 8
  if (atBottom) {
    unseen.value = 0
    if (!follow.value && !programmatic) follow.value = true
  } else if (!programmatic && top < lastTop - 1 && follow.value) follow.value = false
  programmatic = false
  lastTop = top
  scrollTop.value = top
}

/** Scrolls to the newest line and follows from there */
function scrollToBottom() {
  unseen.value = 0
  follow.value = true
  if (visible.value.length) active.value = visible.value[visible.value.length - 1]!.seq
  nextTick(stickToBottom)
}

watch(follow, (on) => {
  if (on) {
    unseen.value = 0
    nextTick(stickToBottom)
  }
})

/** Empties the view (lines arriving later still show) */
function clear() {
  resetEntries()
  active.value = null
  scrollTop.value = 0
  lastTop = 0
  emit('clear')
}

/** Adds lines at the end, for streams that aren't kept in an array of the app's */
function append(...items: (string | LogLine)[]) {
  pushEntries(items)
}

// ---- Active line, keyboard ----

const active = ref<number | null>(null)
const activeIndex = computed(() => (active.value === null ? -1 : visible.value.findIndex((e) => e.seq === active.value)))
const rowId = (seq: number) => `${uid}-l${seq}`
const activeDescendant = computed(() => {
  const i = activeIndex.value
  return i >= range.value.start && i < range.value.end ? rowId(active.value!) : undefined
})

/** Brings visible line `index` into view; anything short of the last line pauses following */
function reveal(index: number, align: 'center' | 'auto' | 'start' | 'end' = 'auto') {
  const el = scroller.value
  if (!el) return
  if (index < visible.value.length - 1) follow.value = false
  const to = rows.scrollTarget(index, align, el.scrollTop, el.clientHeight)
  if (to !== null && Math.abs(to - el.scrollTop) > 1) {
    programmatic = true
    el.scrollTop = to
    lastTop = el.scrollTop
    scrollTop.value = el.scrollTop
  }
}

function moveActive(to: number) {
  const n = visible.value.length
  if (!n) return
  const i = Math.max(0, Math.min(n - 1, to))
  active.value = visible.value[i]!.seq
  if (i === n - 1 && to >= n - 1) scrollToBottom()
  else reveal(i)
}

function toggleData(e: Entry, open = !expanded.value.has(e.seq)) {
  if (!e.hasData || open === expanded.value.has(e.seq)) return
  const next = new Set(expanded.value)
  if (open) next.add(e.seq)
  else next.delete(e.seq)
  expanded.value = next
}

function onKeydown(ev: KeyboardEvent) {
  if ((ev.target as HTMLElement).closest('button, a, input, [data-log-data]')) return
  const n = visible.value.length
  if (!n) return
  const i = activeIndex.value
  const page = Math.max(1, Math.floor((scroller.value?.clientHeight || 600) / props.itemHeight) - 1)
  let handled = true
  switch (ev.key) {
    case 'ArrowDown': moveActive(i < 0 ? rows.indexAt(scrollTop.value) : i + 1); break
    case 'ArrowUp': moveActive(i < 0 ? rows.indexAt(scrollTop.value) : i - 1); break
    case 'PageDown': moveActive((i < 0 ? 0 : i) + page); break
    case 'PageUp': moveActive((i < 0 ? 0 : i) - page); break
    case 'Home': moveActive(0); break
    case 'End': moveActive(n - 1); break
    case 'Enter':
    case ' ':
      if (i >= 0) toggleData(visible.value[i]!)
      break
    case 'ArrowRight':
      if (i >= 0) toggleData(visible.value[i]!, true)
      break
    case 'ArrowLeft':
      if (i >= 0) toggleData(visible.value[i]!, false)
      break
    default:
      handled = false
      if ((ev.key === 'c' || ev.key === 'C') && (ev.ctrlKey || ev.metaKey) && i >= 0 && !window.getSelection?.()?.toString()) {
        handled = true
        void writeClipboard(lineText(visible.value[i]!))
      }
  }
  if (handled) ev.preventDefault()
}

// ---- Copy ----

function lineText(e: Entry) {
  const parts: string[] = []
  if (e.time) parts.push(e.time)
  if (e.level) parts.push(e.level.toUpperCase())
  if (e.source) parts.push(`[${e.source}]`)
  parts.push(e.text)
  let out = parts.join(' ')
  if (e.hasData) {
    try { out += ` ${JSON.stringify(e.data)}` } catch { /* circular: left out */ }
  }
  return out
}

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

const copiedAll = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
async function copyAll() {
  if (await writeClipboard(visible.value.map(lineText).join('\n'))) {
    copiedAll.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copiedAll.value = false), 2000)
  }
}

// ---- Rendering ----

const LEVEL_TEXT: Record<LogLevel, string> = {
  trace: 'text-on-surface-variant',
  debug: 'text-secondary',
  info: 'text-info',
  warn: 'text-warning',
  error: 'text-error',
  fatal: 'bg-error text-on-error',
}
const LEVEL_ROW: Record<LogLevel, string> = {
  trace: 'text-on-surface-variant',
  debug: '',
  info: '',
  warn: 'bg-warning-container/30',
  error: 'bg-error-container/35',
  fatal: 'bg-error-container/60',
}
/** Expressive level pills: each level in its container color */
const LEVEL_PILL: Record<LogLevel, string> = {
  trace: 'bg-surface-container-highest text-on-surface-variant',
  debug: 'bg-secondary-container text-on-secondary-container',
  info: 'bg-info-container text-on-info-container',
  warn: 'bg-warning-container text-on-warning-container',
  error: 'bg-error-container text-on-error-container',
  fatal: 'bg-error text-on-error',
}
const x = computed(() => isExpressiveEditor(props.variant))
const xc = computed(() => editorSurfaceClasses(props.variant))
/** `true` in the expressive looks, else unset so the app's own default stays */
const morph = computed(() => (x.value ? true : undefined))
const levelName = (l: LogLevel) => locale[`logLevel${l[0]!.toUpperCase()}${l.slice(1)}` as 'logLevelInfo']

function partsOf(e: Entry): MarkedSegment[] {
  const ranges = search_.value.bySeq.get(e.seq)
  const m = current.value >= 0 ? matches.value[current.value] : undefined
  return markSegments(e.segs, ranges, m && m.seq === e.seq ? m.nth : -1)
}

function partStyle(p: MarkedSegment) {
  if (p.mark) return undefined
  const s: Record<string, string> = {}
  if (p.fg !== undefined) s.color = `var(--m3-ansi-${p.fg})`
  if (p.bg !== undefined) s.backgroundColor = `var(--m3-ansi-bg-${p.bg})`
  return s
}
function partClass(p: MarkedSegment) {
  return [
    p.bold && 'font-bold',
    p.dim && 'opacity-70',
    p.italic && 'italic',
    p.underline && 'underline',
    p.mark === 'match' && 'rounded-xs bg-tertiary-container text-on-tertiary-container',
    p.mark === 'current' && 'rounded-xs bg-tertiary text-on-tertiary',
  ]
}

const newLinesLabel = computed(() => formatMessage(locale.logNewLines, { count: unseen.value }, locale.lang))

// ---- Lifecycle ----

let observer: ResizeObserver | undefined
let lastWidth = 0
onMounted(() => {
  const el = scroller.value
  viewport.value = el?.clientHeight ?? 0
  lastWidth = el?.clientWidth ?? 0
  if (typeof ResizeObserver !== 'undefined' && el) {
    observer = new ResizeObserver(() => {
      viewport.value = el.clientHeight
      // A new width rewraps every wrapped line: measure again
      if (wrap.value && el.clientWidth !== lastWidth) rows.reset()
      lastWidth = el.clientWidth
      if (follow.value) nextTick(stickToBottom)
    })
    observer.observe(el)
  }
  nextTick(measure)
  // A search given from the start marks its first match, without scrolling to it
  const first = matches.value[0]
  if (first) {
    current.value = 0
    currentKey = { seq: first.seq, start: first.start }
  }
})
onUpdated(measure)
onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(copiedTimer)
})
watch(wrap, () => rows.reset())

ingest(props.lines)

defineExpose({ scrollToBottom, clear, append })
</script>

<template>
  <div dir="ltr" class="m3-log-viewer text-on-surface" :class="x ? xc.root : 'overflow-hidden rounded-md border border-outline-variant bg-surface'" :data-variant="x ? variant : undefined">
    <!-- Toolbar: levels, search, toggles -->
    <div v-if="toolbar" :class="x ? [xc.header, 'flex-wrap gap-x-3 gap-y-2'] : 'flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-outline-variant bg-surface-container-low px-3 py-2'">
      <div role="group" :aria-label="locale.logLevels" class="flex flex-wrap items-center gap-2">
        <MChip
          v-for="lv in LEVELS"
          :key="lv"
          type="filter"
          :selected="levels.includes(lv)"
          :data-level="lv"
          @update:selected="toggleLevel(lv, $event)"
        >
          {{ levelName(lv) }}
          <span class="tabular-nums opacity-70">{{ counts[lv] }}</span>
        </MChip>
      </div>
      <div class="flex min-w-0 flex-1 items-center justify-end gap-1">
        <MSearchField
          v-model="search"
          size="sm"
          class="min-w-40 max-w-80 flex-1"
          :class="invalidRegex ? 'ring-2 ring-error' : ''"
          :placeholder="locale.logSearch"
          :aria-invalid="invalidRegex || undefined"
          :title="invalidRegex ? locale.logInvalidRegex : undefined"
          @keydown="onSearchKeydown"
        >
          <template #trailing>
            <span v-if="search" class="shrink-0 text-label-medium tabular-nums text-on-surface-variant" aria-live="polite" data-log-count>{{ invalidRegex ? locale.logInvalidRegex : matchLabel }}</span>
          </template>
        </MSearchField>
        <MIconButton v-model:checked="regex" icon="regular_expression" size="xs" :morph="morph" :label="locale.logRegex" data-log-regex />
        <MIconButton icon="keyboard_arrow_up" size="xs" :morph="morph" :label="locale.logPrevMatch" :disabled="!matches.length" data-log-prev @click="goMatch(-1)" />
        <MIconButton icon="keyboard_arrow_down" size="xs" :morph="morph" :label="locale.logNextMatch" :disabled="!matches.length" data-log-next @click="goMatch(1)" />
        <span class="mx-1 h-6 w-px shrink-0 bg-outline-variant" aria-hidden="true" />
        <MIconButton v-model:checked="wrap" icon="wrap_text" size="xs" :morph="morph" :label="locale.logWrap" data-log-wrap />
        <MIconButton v-model:checked="follow" icon="vertical_align_bottom" size="xs" :morph="morph" :label="locale.logFollow" data-log-follow />
        <MIconButton :icon="copiedAll ? 'check' : 'content_copy'" size="xs" :morph="morph" :label="copiedAll ? locale.copied : locale.logCopyAll" :disabled="!visible.length" data-log-copy-all @click="copyAll" />
        <MIconButton icon="delete_sweep" size="xs" :morph="morph" :label="locale.clear" :disabled="!entries.length" data-log-clear @click="clear" />
        <slot name="toolbar" />
      </div>
    </div>

    <div class="relative min-h-0 flex-1" :class="x ? xc.body : ''">
      <div
        ref="scroller"
        role="listbox"
        tabindex="0"
        :aria-label="label ?? locale.logViewerLabel"
        :aria-activedescendant="activeDescendant"
        class="m3-log-viewer-scroller absolute inset-0 overflow-auto font-mono text-body-small outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary"
        @scroll.passive="onScroll"
        @keydown="onKeydown"
      >
        <div class="min-w-full" :class="wrap ? '' : 'w-max'">
          <div aria-hidden="true" :style="{ height: `${padTop}px` }" data-log-spacer />
          <div
            v-for="(e, k) in slice"
            :id="rowId(e.seq)"
            :key="e.seq"
            role="option"
            :aria-selected="active === e.seq"
            :aria-setsize="visible.length"
            :aria-posinset="range.start + k + 1"
            :aria-expanded="e.hasData ? expanded.has(e.seq) : undefined"
            :data-log-seq="e.seq"
            :data-level="e.level"
            class="group relative"
            :class="[x ? 'px-1.5' : e.level ? LEVEL_ROW[e.level] : '', active === e.seq ? 'm3-log-active' : '']"
            @click="active = e.seq"
          >
            <div class="flex min-h-6 items-start gap-2 px-3 py-0.5 leading-5 hover:bg-on-surface/8" :class="x ? ['rounded-md', e.level ? LEVEL_ROW[e.level] : ''] : ''">
              <span v-if="lineNumbers" class="w-10 shrink-0 select-none text-end tabular-nums text-on-surface-variant/70">{{ e.seq + 1 }}</span>
              <span v-if="hasTime" class="shrink-0 tabular-nums text-on-surface-variant" :class="e.time ? '' : 'invisible'" data-log-time>{{ e.time ?? '00:00:00.000' }}</span>
              <span v-if="hasLevel" class="shrink-0" :class="x ? 'w-14' : 'w-12'">
                <span v-if="e.level && x" class="inline-flex h-5 items-center rounded-full px-2 font-sans text-label-small font-medium uppercase" :class="LEVEL_PILL[e.level]" data-log-level>{{ e.level }}</span>
                <span v-else-if="e.level" class="rounded-xs px-1 font-bold uppercase" :class="LEVEL_TEXT[e.level]" data-log-level>{{ e.level }}</span>
              </span>
              <button
                v-if="e.hasData"
                type="button"
                tabindex="-1"
                class="-mx-1 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-surface-variant hover:bg-on-surface/8"
                :aria-label="expanded.has(e.seq) ? locale.collapse : locale.expand"
                data-log-toggle
                @click.stop="active = e.seq; toggleData(e)"
              >
                <MIcon name="chevron_right" :size="18" class="transition-transform motion-reduce:transition-none" :class="expanded.has(e.seq) ? 'rotate-90' : ''" />
              </button>
              <span v-if="e.source" class="shrink-0 text-primary" data-log-source>{{ e.source }}</span>
              <span class="min-w-0 flex-1" :class="wrap ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre'" data-log-message><template v-for="(p, j) in partsOf(e)" :key="j"><span v-if="p.fg !== undefined || p.bg !== undefined || p.bold || p.dim || p.italic || p.underline || p.mark" :class="partClass(p)" :style="partStyle(p)" :data-mark="p.mark">{{ p.text }}</span><template v-else>{{ p.text }}</template></template></span>
              <span class="m3-log-actions sticky end-1 -my-0.5 shrink-0 rounded-full bg-surface-container-highest opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                <MCopyButton :value="lineText(e)" size="xs" tabindex="-1" />
              </span>
            </div>
            <div v-if="e.hasData && expanded.has(e.seq)" class="font-mono" :class="x ? 'my-1 ps-14' : 'border-t border-outline-variant/60 bg-surface-container-lowest px-3 py-1 ps-16'" data-log-data @click.stop>
              <MJsonViewer :data="e.data" root-name="data" :expand-depth="1" :variant="x ? 'expressive' : 'standard'" />
            </div>
          </div>
          <div aria-hidden="true" :style="{ height: `${padBottom}px` }" data-log-spacer />
        </div>
        <div v-if="!visible.length" class="flex h-full items-center justify-center p-6 text-body-medium text-on-surface-variant" data-log-empty>
          <slot name="empty" :filtered="entries.length > 0">{{ entries.length ? locale.logFilteredEmpty : locale.logEmpty }}</slot>
        </div>
      </div>

      <Transition
        enter-active-class="transition duration-200 ease-out motion-reduce:transition-none"
        enter-from-class="translate-y-2 opacity-0"
        leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
        leave-to-class="translate-y-2 opacity-0"
      >
        <button
          v-if="!follow && unseen > 0"
          type="button"
          class="absolute bottom-3 left-1/2 flex h-10 -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-primary pe-4 ps-3 font-sans text-label-large text-on-primary shadow-elevation-3 hover:shadow-elevation-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
          data-log-jump
          @click="scrollToBottom"
        >
          <MIcon name="arrow_downward" :size="18" />
          {{ newLinesLabel }}
        </button>
      </Transition>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-log-viewer {
    display: flex;
    flex-direction: column;
    height: 400px;
    --m3-ansi-0: var(--color-outline);
    --m3-ansi-1: var(--color-error);
    --m3-ansi-2: var(--color-success);
    --m3-ansi-3: var(--color-warning);
    --m3-ansi-4: var(--color-info);
    --m3-ansi-5: var(--color-tertiary);
    --m3-ansi-6: color-mix(in oklab, var(--color-info) 50%, var(--color-success));
    --m3-ansi-7: var(--color-on-surface-variant);
    --m3-ansi-8: var(--color-outline);
    --m3-ansi-9: color-mix(in oklab, var(--color-error) 70%, var(--color-on-surface));
    --m3-ansi-10: color-mix(in oklab, var(--color-success) 70%, var(--color-on-surface));
    --m3-ansi-11: color-mix(in oklab, var(--color-warning) 70%, var(--color-on-surface));
    --m3-ansi-12: color-mix(in oklab, var(--color-info) 70%, var(--color-on-surface));
    --m3-ansi-13: color-mix(in oklab, var(--color-tertiary) 70%, var(--color-on-surface));
    --m3-ansi-14: color-mix(in oklab, var(--m3-ansi-6) 70%, var(--color-on-surface));
    --m3-ansi-15: var(--color-on-surface);
    --m3-ansi-bg-0: var(--color-inverse-surface);
    --m3-ansi-bg-1: var(--color-error-container);
    --m3-ansi-bg-2: var(--color-success-container);
    --m3-ansi-bg-3: var(--color-warning-container);
    --m3-ansi-bg-4: var(--color-info-container);
    --m3-ansi-bg-5: var(--color-tertiary-container);
    --m3-ansi-bg-6: color-mix(in oklab, var(--color-info-container) 50%, var(--color-success-container));
    --m3-ansi-bg-7: var(--color-surface-container-highest);
    --m3-ansi-bg-8: var(--color-outline-variant);
    --m3-ansi-bg-9: var(--color-error-container);
    --m3-ansi-bg-10: var(--color-success-container);
    --m3-ansi-bg-11: var(--color-warning-container);
    --m3-ansi-bg-12: var(--color-info-container);
    --m3-ansi-bg-13: var(--color-tertiary-container);
    --m3-ansi-bg-14: var(--m3-ansi-bg-6);
    --m3-ansi-bg-15: var(--color-surface-container-highest);
  }
}
.m3-log-viewer .m3-log-active > :first-child {
  box-shadow: inset 3px 0 0 var(--color-primary);
}
.m3-log-viewer.m3-editor-x .m3-log-active > :first-child {
  box-shadow: none;
  background: var(--color-secondary-container);
  color: var(--color-on-secondary-container);
}
.m3-log-viewer .m3-log-active .m3-log-actions {
  opacity: 1;
}
@media (hover: none) {
  .m3-log-viewer .m3-log-actions { display: none; }
  .m3-log-viewer.m3-editor-x .m3-log-active > :first-child {
  box-shadow: none;
  background: var(--color-secondary-container);
  color: var(--color-on-secondary-container);
}
.m3-log-viewer .m3-log-active .m3-log-actions { display: inline-flex; }
}
</style>

<script lang="ts">
/** A branch, tag or other ref pointing at a commit */
export interface GitRef {
  name: string
  /** `head` is the checked out branch (`HEAD -> main`), `remote` a remote-tracking branch (`origin/main`) */
  type?: 'head' | 'branch' | 'remote' | 'tag'
}

/** One commit of `MGitGraph` */
export interface GitCommit {
  hash: string
  /** Parent hashes, first parent first; none for the root commit */
  parents?: string[]
  /** The commit message; only its first line is shown */
  message: string
  author?: string
  /** When it was committed: a Date, epoch milliseconds or a date string */
  date?: Date | number | string
  /** Refs pointing at it, as `GitRef`s or plain names (shown as branches) */
  refs?: (GitRef | string)[]
  [key: string]: unknown
}
</script>

<script setup lang="ts">
/**
 * A commit history with its graph, like `git log --graph` in a Git client: each commit on its lane, branch and merge
 * lines drawn as curves between lanes in M3 accent colors (one per branch, cycling through `laneColors`), and per row
 * the message with the refs pointing there as chips (HEAD, branches, remote branches, tags), the author, the date
 * (written by `Intl` in the app's language, or relative) and the short hash. Only the rows on screen render, so a
 * history of tens of thousands of commits scrolls smoothly. Columns drop out as the component narrows (hash, then
 * author, then date). The lane layout is the exported `gitGraphLayout()`, usable on its own. Not an M3 component.
 *
 * Commits must come newest first in topological order (every commit before its parents), as `git log --topo-order`
 * prints them.
 *
 * Keyboard: the list takes focus; ↑/↓, Page Up/Down, Home/End move the selection, Enter emits `activate`.
 *
 * @slot message A row's message instead of the first line of `message`: `{ commit, selected }`
 * @slot empty Shown when there are no commits
 * @event update:modelValue The selected commit's hash changed — powers v-model
 * @event select A commit was selected (click or keys)
 * @event activate A commit was double-clicked or Enter was pressed on it
 * @event refClick A ref chip was clicked: `(ref, commit)`
 */
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import { useLocale } from '../composables/useLocale'
import { useVirtualRange } from '../composables/_useVirtualRange'
import { gitGraphLayout } from '../composables/gitGraphLayout'

const props = withDefaults(
  defineProps<{
    /** The history, newest first in topological order */
    commits: GitCommit[]
    /** Selected commit hash (v-model) */
    modelValue?: string | null
    /** Height of a row in px */
    rowHeight?: number
    /** Width of a lane in px */
    laneWidth?: number
    /** Colors of the branches, cycled: CSS colors, M3 roles by default */
    laneColors?: string[]
    /** Characters of the hash shown */
    hashLength?: number
    /** How dates are written: `Intl.DateTimeFormat` options (default `{ year: 'numeric', month: 'short', day: 'numeric' }`), `'relative'` ("3 days ago") or a function */
    dateFormat?: Intl.DateTimeFormatOptions | 'relative' | ((date: Date) => string)
    /** Show the author column (it still hides when the component is narrow) */
    showAuthor?: boolean
    /** Show the date column */
    showDate?: boolean
    /** Show the hash column */
    showHash?: boolean
    /** Rows rendered beyond each edge of the view */
    overscan?: number
    /** Accessible name of the list. Default: the locale's `gitGraphLabel` */
    label?: string
  }>(),
  {
    modelValue: null,
    rowHeight: 36,
    laneWidth: 16,
    laneColors: () => [
      'var(--color-primary)',
      'var(--color-tertiary)',
      'var(--color-error)',
      'var(--color-success)',
      'var(--color-secondary)',
      'var(--color-warning)',
      'var(--color-info)',
      'var(--color-outline)',
    ],
    hashLength: 7,
    showAuthor: true,
    showDate: true,
    showHash: true,
    overscan: 8,
  },
)

const emit = defineEmits<{
  'update:modelValue': [hash: string | null]
  select: [commit: GitCommit]
  activate: [commit: GitCommit]
  refClick: [ref: GitRef, commit: GitCommit]
}>()

defineSlots<{
  message?: (props: { commit: GitCommit; selected: boolean }) => unknown
  empty?: () => unknown
}>()

const locale = useLocale()
const uid = useId()

const layout = computed(() => gitGraphLayout(props.commits, { colors: props.laneColors.length }))
const graphWidth = computed(() => Math.max(1, layout.value.lanes) * props.laneWidth + 8)
const laneX = (lane: number) => 4 + lane * props.laneWidth + props.laneWidth / 2
const colorOf = (i: number) => props.laneColors[i % props.laneColors.length]

function segmentPath(s: { from: number; to: number; part: 'top' | 'bottom' | 'full' }) {
  const h = props.rowHeight
  const x1 = laneX(s.from)
  const x2 = laneX(s.to)
  const [y1, y2] = s.part === 'top' ? [0, h / 2] : s.part === 'bottom' ? [h / 2, h] : [0, h]
  if (x1 === x2) return `M${x1} ${y1}V${y2}`
  const m = (y1 + y2) / 2
  return `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`
}

// ---- Refs and dates ----

function refsOf(c: GitCommit): GitRef[] {
  return (c.refs ?? []).map((r) => (typeof r === 'string' ? { name: r, type: 'branch' as const } : r))
}
const REF_CLASS: Record<NonNullable<GitRef['type']>, string> = {
  head: 'bg-primary text-on-primary',
  branch: 'bg-secondary-container text-on-secondary-container',
  remote: 'border border-outline-variant text-on-surface-variant',
  tag: 'bg-tertiary-container text-on-tertiary-container',
}
const REF_ICON: Record<NonNullable<GitRef['type']>, string> = { head: 'radio_button_checked', branch: 'call_split', remote: 'cloud', tag: 'sell' }

const formatDate = computed<(d: Date) => string>(() => {
  const f = props.dateFormat ?? { year: 'numeric', month: 'short', day: 'numeric' }
  if (typeof f === 'function') return f
  if (f === 'relative') {
    let rtf: Intl.RelativeTimeFormat
    try { rtf = new Intl.RelativeTimeFormat(locale.lang, { numeric: 'auto' }) } catch { rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }) }
    const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]
    return (d: Date) => {
      const sec = (d.getTime() - Date.now()) / 1000
      for (const [u, s] of units) if (Math.abs(sec) >= s) return rtf.format(Math.round(sec / s), u)
      return rtf.format(Math.round(sec), 'second')
    }
  }
  let dtf: Intl.DateTimeFormat
  try { dtf = new Intl.DateTimeFormat(locale.lang, f) } catch { dtf = new Intl.DateTimeFormat('en', f) }
  return (d: Date) => dtf.format(d)
})
function dateText(c: GitCommit) {
  if (c.date == null) return ''
  const d = c.date instanceof Date ? c.date : new Date(c.date)
  return Number.isNaN(d.getTime()) ? String(c.date) : formatDate.value(d)
}
const firstLine = (m: string) => m.split('\n', 1)[0]!

// ---- Selection ----

const indexOf = computed(() => new Map(props.commits.map((c, i) => [c.hash, i])))
const selectedIndex = computed(() => (props.modelValue == null ? -1 : indexOf.value.get(props.modelValue) ?? -1))

function selectIndex(i: number, scroll = false) {
  const c = props.commits[i]
  if (!c) return
  if (c.hash !== props.modelValue) {
    emit('update:modelValue', c.hash)
    emit('select', c)
  }
  if (scroll) scrollToIndex(i, 'auto')
}

// ---- Virtualization ----

const scroller = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewport = ref(0)
const rows = useVirtualRange({
  count: () => props.commits.length,
  keyOf: (i) => i,
  estimate: () => props.rowHeight,
  gap: () => 0,
  overscan: () => props.overscan,
  offset: () => scrollTop.value,
  viewport: () => viewport.value,
})
const range = rows.range
const total = computed(() => props.commits.length * props.rowHeight)
const slice = computed(() => {
  const out: { commit: GitCommit; index: number }[] = []
  for (let i = range.value.start; i < range.value.end; i++) out.push({ commit: props.commits[i]!, index: i })
  return out
})

function onScroll() {
  scrollTop.value = scroller.value?.scrollTop ?? 0
}

function scrollToIndex(i: number, align: 'start' | 'center' | 'end' | 'auto' = 'center') {
  const el = scroller.value
  if (!el) return
  const to = rows.scrollTarget(i, align, el.scrollTop, el.clientHeight)
  if (to !== null) {
    el.scrollTop = to
    scrollTop.value = el.scrollTop
  }
}

/** Scrolls a commit into view (centered by default) */
function scrollToCommit(hash: string, align: 'start' | 'center' | 'end' | 'auto' = 'center') {
  const i = indexOf.value.get(hash)
  if (i !== undefined) scrollToIndex(i, align)
}

let observer: ResizeObserver | undefined
onMounted(() => {
  viewport.value = scroller.value?.clientHeight ?? 0
  if (typeof ResizeObserver !== 'undefined' && scroller.value) {
    observer = new ResizeObserver(() => { viewport.value = scroller.value?.clientHeight ?? 0 })
    observer.observe(scroller.value)
  }
  if (selectedIndex.value >= 0) scrollToIndex(selectedIndex.value, 'auto')
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.rowHeight, () => rows.reset())

// ---- Keyboard ----

function onKeydown(e: KeyboardEvent) {
  const n = props.commits.length
  if (!n) return
  const cur = selectedIndex.value
  const page = Math.max(1, Math.floor((scroller.value?.clientHeight || 600) / props.rowHeight) - 1)
  let next: number
  switch (e.key) {
    case 'ArrowDown': next = cur < 0 ? 0 : cur + 1; break
    case 'ArrowUp': next = cur < 0 ? 0 : cur - 1; break
    case 'PageDown': next = cur + page; break
    case 'PageUp': next = cur - page; break
    case 'Home': next = 0; break
    case 'End': next = n - 1; break
    case 'Enter':
      if (cur >= 0) { e.preventDefault(); emit('activate', props.commits[cur]!) }
      return
    default: return
  }
  e.preventDefault()
  selectIndex(Math.min(n - 1, Math.max(0, next)), true)
}

const rowId = (i: number) => `m3-git-${uid}-${i}`
const activeDescendant = computed(() => (selectedIndex.value >= 0 ? rowId(selectedIndex.value) : undefined))

defineExpose({ scrollToCommit })
</script>

<template>
  <div class="m3-git-graph @container relative flex min-h-0 flex-col overflow-hidden bg-surface text-on-surface">
    <div
      ref="scroller"
      role="listbox"
      tabindex="0"
      :aria-label="label ?? locale.gitGraphLabel"
      :aria-activedescendant="activeDescendant"
      class="relative min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary"
      @scroll.passive="onScroll"
      @keydown="onKeydown"
    >
      <div v-if="!commits.length" class="flex h-full min-h-32 flex-col items-center justify-center gap-2 p-6 text-on-surface-variant">
        <slot name="empty">
          <MIcon name="commit" :size="32" class="opacity-40" />
          <p class="text-body-medium">{{ locale.gitGraphEmpty }}</p>
        </slot>
      </div>
      <div v-else class="relative" :style="{ height: `${total}px` }">
        <div
          v-for="{ commit, index } in slice"
          :id="rowId(index)"
          :key="commit.hash"
          role="option"
          :aria-selected="index === selectedIndex"
          :aria-setsize="commits.length"
          :aria-posinset="index + 1"
          :data-hash="commit.hash"
          class="absolute inset-x-0 flex cursor-pointer items-center gap-3 pe-3 text-body-medium"
          :class="index === selectedIndex ? 'bg-secondary-container text-on-secondary-container' : 'hover:bg-on-surface/8'"
          :style="{ top: `${index * rowHeight}px`, height: `${rowHeight}px` }"
          @click="selectIndex(index)"
          @dblclick="emit('activate', commit)"
        >
          <svg
            class="shrink-0 overflow-visible"
            :width="graphWidth"
            :height="rowHeight"
            aria-hidden="true"
            data-git-graph
          >
            <path
              v-for="(s, k) in layout.rows[index]!.segments"
              :key="k"
              :d="segmentPath(s)"
              fill="none"
              :stroke="colorOf(s.color)"
              stroke-width="2"
              stroke-linecap="round"
            />
            <circle
              :cx="laneX(layout.rows[index]!.lane)"
              :cy="rowHeight / 2"
              :r="layout.rows[index]!.merge ? 3.5 : 4.5"
              :fill="layout.rows[index]!.merge ? 'var(--color-surface)' : colorOf(layout.rows[index]!.color)"
              :stroke="colorOf(layout.rows[index]!.color)"
              :stroke-width="layout.rows[index]!.merge ? 2 : 0"
            />
            <circle
              v-if="refsOf(commit).some((r) => r.type === 'head')"
              :cx="laneX(layout.rows[index]!.lane)"
              :cy="rowHeight / 2"
              r="7.5"
              fill="none"
              :stroke="colorOf(layout.rows[index]!.color)"
              stroke-width="1.5"
            />
          </svg>
          <div class="flex min-w-0 flex-1 items-center gap-1.5">
            <button
              v-for="r in refsOf(commit)"
              :key="`${r.type}:${r.name}`"
              type="button"
              tabindex="-1"
              class="inline-flex h-5 max-w-40 shrink-0 cursor-pointer items-center gap-1 rounded-sm px-1.5 text-label-small font-medium"
              :class="REF_CLASS[r.type ?? 'branch']"
              :data-ref-type="r.type ?? 'branch'"
              @click.stop="emit('refClick', r, commit)"
            >
              <MIcon :name="REF_ICON[r.type ?? 'branch']" :size="12" />
              <span class="truncate">{{ r.name }}</span>
            </button>
            <span class="min-w-0 truncate">
              <slot name="message" :commit="commit" :selected="index === selectedIndex">{{ firstLine(commit.message) }}</slot>
            </span>
          </div>
          <span
            v-if="showAuthor && commit.author"
            class="hidden w-32 shrink-0 truncate text-body-small @md:block"
            :class="index === selectedIndex ? '' : 'text-on-surface-variant'"
            data-git-author
          >{{ commit.author }}</span>
          <span
            v-if="showDate"
            class="hidden w-28 shrink-0 truncate text-end text-body-small tabular-nums @sm:block"
            :class="index === selectedIndex ? '' : 'text-on-surface-variant'"
            data-git-date
          >{{ dateText(commit) }}</span>
          <span
            v-if="showHash"
            class="hidden shrink-0 font-mono text-label-medium @2xl:block"
            :class="index === selectedIndex ? '' : 'text-on-surface-variant'"
            data-git-hash
          >{{ commit.hash.slice(0, hashLength) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

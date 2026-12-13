<script setup lang="ts">
/**
 * A test explorer, like an editor's Testing panel: files, suites and tests as a tree with status icons (running
 * tests morph with MLoadingIndicator), durations, a summary bar with counts and a segmented progress bar, filters
 * by status, search, and a details pane for the selected test with its error, an expected / received diff
 * (MDiffViewer) and the stack. It doesn't run anything itself: Run all, Rerun failed and each row's rerun button
 * emit events, and you update `tests` as results come in. A group's status rolls up from its children when it has
 * none. The details sit beside the tree from `breakpoint` (its own width) up, below it otherwise. Arrow keys move in
 * the tree (right / left expand and collapse). Not an M3 component.
 *
 * @slot details The details pane for the selected node: `{ node, path }`
 * @slot empty Shown when no test matches the filters
 * @event run Run a node (a row's rerun button, Enter + R) or everything (`null`, the Run all button)
 * @event run-failed Rerun the failed tests: `(nodes)`
 * @event stop The Stop button while `running`
 * @event select A node was selected
 * @event update:selected The selected node's id
 * @event update:filter The status filter changed
 */
import { computed, nextTick, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MButton from './MButton.vue'
import MChip from './MChip.vue'
import MSearchField from './MSearchField.vue'
import MLoadingIndicator from './MLoadingIndicator.vue'
import MDiffViewer from './MDiffViewer.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { formatDuration, rollupStatus, runStatusLabel, runStatusStyle } from '../composables/_runStatus'
import { logicalKey } from '../composables/_rtl'

export type TestStatus = 'passed' | 'failed' | 'skipped' | 'running' | 'pending' | 'todo'

export interface TestError {
  message: string
  /** What the assertion expected (shown as a diff against `actual`) */
  expected?: string
  /** What it got */
  actual?: string
  /** The stack trace */
  stack?: string
}

export interface TestNode {
  id: string
  name: string
  /** A leaf's result; a group without one rolls up from its children */
  status?: TestStatus
  /** ms; a group without one sums its children */
  duration?: number
  children?: TestNode[]
  error?: TestError
  /** `file` shows a file icon; default: `suite` with children, `test` without */
  kind?: 'file' | 'suite' | 'test'
  /** A line after the name (a file's path, a test's tags) */
  caption?: string
}

export type TestFilter = 'all' | 'failed' | 'passed' | 'skipped'

const props = withDefaults(
  defineProps<{
    tests: TestNode[]
    /** The selected node's id (v-model:selected) */
    selected?: string | null
    /** Status filter (v-model:filter) */
    filter?: TestFilter
    /** A run is in progress: Run all becomes Stop */
    running?: boolean
    /** Show the search field */
    search?: boolean
    /** From this width (px, its own) the details sit beside the tree */
    breakpoint?: number
    /** Limit the tree's height (CSS), scrolling inside */
    maxHeight?: string
    /** Show the details pane */
    details?: boolean
  }>(),
  { selected: null, filter: 'all', running: false, search: true, breakpoint: 760, details: true },
)

const emit = defineEmits<{
  run: [node: TestNode | null]
  'run-failed': [nodes: TestNode[]]
  stop: []
  select: [node: TestNode]
  'update:selected': [id: string]
  'update:filter': [filter: TestFilter]
}>()

const t = useLocale()
const root = ref<HTMLElement>()
const { width } = useWindowSizeClass(root)
const side = computed(() => width.value >= props.breakpoint)
const query = ref('')
const filterLocal = ref<TestFilter>(props.filter)
watch(() => props.filter, (f) => { filterLocal.value = f })
function setFilter(f: TestFilter) {
  filterLocal.value = f
  emit('update:filter', f)
}

const isGroup = (n: TestNode) => !!n.children?.length

// Rolled-up status and duration, by id
const info = computed(() => {
  const map = new Map<string, { status: TestStatus; duration?: number; parent?: TestNode; depth: number }>()
  const walk = (n: TestNode, depth: number, parent?: TestNode): { status: TestStatus; duration?: number } => {
    let status = n.status
    let duration = n.duration
    if (isGroup(n)) {
      const kids = n.children!.map((c) => walk(c, depth + 1, n))
      if (!status) {
        const r = rollupStatus(kids.map((k) => k.status))
        status = (r === 'success' ? 'passed' : r) as TestStatus
      }
      if (duration == null) {
        const ds = kids.map((k) => k.duration).filter((d): d is number => d != null)
        if (ds.length) duration = ds.reduce((a, b) => a + b, 0)
      }
    }
    const out = { status: status ?? 'pending', duration }
    map.set(n.id, { ...out, parent, depth })
    return out
  }
  for (const n of props.tests) walk(n, 0)
  return map
})
const statusOf = (n: TestNode) => info.value.get(n.id)?.status ?? 'pending'
const durationOf = (n: TestNode) => info.value.get(n.id)?.duration

const leaves = computed(() => {
  const out: TestNode[] = []
  const walk = (n: TestNode) => (isGroup(n) ? n.children!.forEach(walk) : out.push(n))
  props.tests.forEach(walk)
  return out
})
const counts = computed(() => {
  const c = { passed: 0, failed: 0, skipped: 0, running: 0, pending: 0, todo: 0 }
  for (const l of leaves.value) c[statusOf(l)]++
  return c
})
const total = computed(() => leaves.value.length)
const totalDuration = computed(() => props.tests.reduce((a, n) => a + (durationOf(n) ?? 0), 0))
const done = computed(() => counts.value.passed + counts.value.failed + counts.value.skipped + counts.value.todo)
const failedLeaves = computed(() => leaves.value.filter((l) => statusOf(l) === 'failed'))
const segments = computed(() =>
  (['passed', 'failed', 'skipped', 'todo', 'running'] as const)
    .filter((k) => counts.value[k])
    .map((k) => ({ key: k, pct: (counts.value[k] / Math.max(1, total.value)) * 100, fill: runStatusStyle(k).fill })),
)

// Which nodes pass the filter and the search: a leaf that matches, or a group with a match below (or whose own name
// matches the search, which keeps all of it)
const visibleIds = computed(() => {
  const q = query.value.trim().toLowerCase()
  const f = filterLocal.value
  if (!q && f === 'all') return null
  const ids = new Set<string>()
  const walk = (n: TestNode, forced: boolean): boolean => {
    const nameHit = !!q && n.name.toLowerCase().includes(q)
    let hit = false
    if (isGroup(n)) {
      for (const c of n.children!) if (walk(c, forced || nameHit)) hit = true
    } else {
      const statusOk = f === 'all' || statusOf(n) === f
      hit = statusOk && (!q || forced || nameHit)
    }
    if (hit) ids.add(n.id)
    return hit
  }
  for (const n of props.tests) walk(n, false)
  return ids
})

// Expanded groups: top level and the way to every failure at first
const expandedSet = ref(new Set<string>())
function seedExpanded() {
  const s = new Set<string>()
  for (const n of props.tests) if (isGroup(n)) s.add(n.id)
  for (const l of failedLeaves.value) {
    let p = info.value.get(l.id)?.parent
    while (p) { s.add(p.id); p = info.value.get(p.id)?.parent }
  }
  expandedSet.value = s
}
seedExpanded()
const isExpanded = (n: TestNode) => visibleIds.value !== null || expandedSet.value.has(n.id)
function toggle(n: TestNode, open?: boolean) {
  const s = new Set(expandedSet.value)
  if (open ?? !s.has(n.id)) s.add(n.id)
  else s.delete(n.id)
  expandedSet.value = s
}
function expandAll(open: boolean) {
  const s = new Set<string>()
  if (open) {
    const walk = (n: TestNode) => { if (isGroup(n)) { s.add(n.id); n.children!.forEach(walk) } }
    props.tests.forEach(walk)
  }
  expandedSet.value = s
}

interface Row { node: TestNode; depth: number }
const rows = computed(() => {
  const out: Row[] = []
  const walk = (n: TestNode, depth: number) => {
    if (visibleIds.value && !visibleIds.value.has(n.id)) return
    out.push({ node: n, depth })
    if (isGroup(n) && isExpanded(n)) n.children!.forEach((c) => walk(c, depth + 1))
  }
  props.tests.forEach((n) => walk(n, 0))
  return out
})

// Selection and roving focus
const selectedLocal = ref<string | null>(props.selected)
watch(() => props.selected, (s) => { selectedLocal.value = s })
const focusId = ref<string | null>(null)
const tabStop = computed(() => (rows.value.some((r) => r.node.id === focusId.value) ? focusId.value : rows.value.find((r) => r.node.id === selectedLocal.value)?.node.id ?? rows.value[0]?.node.id))

const allById = computed(() => {
  const m = new Map<string, TestNode>()
  const walk = (n: TestNode) => { m.set(n.id, n); n.children?.forEach(walk) }
  props.tests.forEach(walk)
  return m
})
const selectedNode = computed(() => (selectedLocal.value ? allById.value.get(selectedLocal.value) ?? null : null))
const selectedPath = computed(() => {
  const out: TestNode[] = []
  let n: TestNode | undefined = selectedNode.value ?? undefined
  while (n) { out.unshift(n); n = info.value.get(n.id)?.parent }
  return out
})

function select(n: TestNode) {
  selectedLocal.value = n.id
  focusId.value = n.id
  emit('update:selected', n.id)
  emit('select', n)
}

const rowEls = new Map<string, HTMLElement>()
function focusRow(id: string | undefined) {
  if (!id) return
  focusId.value = id
  nextTick(() => rowEls.get(id)?.focus())
}

function onRowKeydown(e: KeyboardEvent, i: number) {
  const row = rows.value[i]!
  const n = row.node
  const key = logicalKey(e, root.value)
  if (key === 'ArrowDown') focusRow(rows.value[i + 1]?.node.id)
  else if (key === 'ArrowUp') focusRow(rows.value[i - 1]?.node.id)
  else if (key === 'Home') focusRow(rows.value[0]?.node.id)
  else if (key === 'End') focusRow(rows.value[rows.value.length - 1]?.node.id)
  else if (key === 'ArrowRight') {
    if (isGroup(n) && !isExpanded(n)) toggle(n, true)
    else if (isGroup(n)) focusRow(rows.value[i + 1]?.node.id)
    else return
  } else if (key === 'ArrowLeft') {
    if (isGroup(n) && isExpanded(n) && visibleIds.value === null) toggle(n, false)
    else focusRow(info.value.get(n.id)?.parent?.id)
  } else if (key === 'Enter' || key === ' ') select(n)
  else if (key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) emit('run', n)
  else return
  e.preventDefault()
}

const kindIcon = (n: TestNode) => (n.kind === 'file' ? 'description' : isGroup(n) || n.kind === 'suite' ? 'folder_open' : '')
const filters = computed(() => [
  { value: 'all' as const, label: t.testAll, count: total.value },
  { value: 'failed' as const, label: t.runFailed, count: counts.value.failed },
  { value: 'passed' as const, label: t.runPassed, count: counts.value.passed },
  { value: 'skipped' as const, label: t.runSkipped, count: counts.value.skipped + counts.value.todo },
])
</script>

<template>
  <div ref="root" class="m3-test-runner flex min-w-0 flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface">
    <!-- Summary -->
    <div class="flex flex-col gap-2 border-b border-outline-variant bg-surface-container-low p-3">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-label-large" role="status" aria-live="polite">
          <span class="flex items-center gap-1 text-success"><MIcon name="check_circle" filled :size="18" />{{ counts.passed }}</span>
          <span class="flex items-center gap-1 text-error"><MIcon name="cancel" filled :size="18" />{{ counts.failed }}</span>
          <span class="flex items-center gap-1 text-on-surface-variant"><MIcon name="do_not_disturb_on" filled :size="18" />{{ counts.skipped + counts.todo }}</span>
          <span class="text-on-surface-variant">{{ formatMessage(t.testProgress, { done, total }) }}</span>
          <span v-if="totalDuration" class="tabular-nums text-on-surface-variant">{{ formatDuration(totalDuration) }}</span>
        </div>
        <div class="ms-auto flex items-center gap-1">
          <MButton v-if="failedLeaves.length && !running" variant="text" size="sm" icon="replay" @click="emit('run-failed', failedLeaves)">{{ t.testRerunFailed }}</MButton>
          <MButton v-if="running" variant="tonal" size="sm" icon="stop" color="error" @click="emit('stop')">{{ t.testStop }}</MButton>
          <MButton v-else variant="filled" size="sm" icon="play_arrow" @click="emit('run', null)">{{ t.testRunAll }}</MButton>
        </div>
      </div>
      <div
        class="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-surface-container-highest"
        role="progressbar"
        :aria-valuenow="done"
        aria-valuemin="0"
        :aria-valuemax="total"
        :aria-label="formatMessage(t.testProgress, { done, total })"
      >
        <div v-for="s in segments" :key="s.key" class="h-full rounded-full transition-[width] duration-300" :class="s.fill" :style="{ width: `${s.pct}%` }" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex flex-wrap gap-2" role="group" :aria-label="t.testFilter">
          <MChip
            v-for="f in filters"
            :key="f.value"
            type="filter"
            :selected="filterLocal === f.value"
            @click="setFilter(f.value)"
          >{{ f.label }} {{ f.count }}</MChip>
        </div>
        <MSearchField v-if="search" v-model="query" :placeholder="t.testSearch" size="sm" clearable class="min-w-40 flex-1" />
        <div class="flex">
          <MIconButton icon="unfold_more" size="xs" :label="t.testExpandAll" @click="expandAll(true)" />
          <MIconButton icon="unfold_less" size="xs" :label="t.testCollapseAll" @click="expandAll(false)" />
        </div>
      </div>
    </div>

    <div class="flex min-h-0 flex-1" :class="side ? 'flex-row' : 'flex-col'">
      <!-- Tree -->
      <div class="min-h-0 min-w-0 overflow-auto py-1" :class="side && details ? 'w-1/2 border-e border-outline-variant' : 'flex-1'" :style="{ maxHeight }">
        <ul v-if="rows.length" role="tree" :aria-label="t.testTree" class="flex flex-col">
          <li
            v-for="(r, i) in rows"
            :key="r.node.id"
            :ref="(el) => { if (el) rowEls.set(r.node.id, el as HTMLElement); else rowEls.delete(r.node.id) }"
            role="treeitem"
            :aria-level="r.depth + 1"
            :aria-expanded="isGroup(r.node) ? isExpanded(r.node) : undefined"
            :aria-selected="selectedLocal === r.node.id"
            :tabindex="tabStop === r.node.id ? 0 : -1"
            class="m3-test-row group/row relative flex min-h-10 cursor-pointer items-center gap-2 pe-1 outline-none before:pointer-events-none before:absolute before:inset-0 before:bg-on-surface before:opacity-0 before:transition-opacity hover:before:opacity-[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
            :class="selectedLocal === r.node.id ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface'"
            :style="{ paddingInlineStart: `${r.depth * 20 + 4}px` }"
            :data-test="r.node.id"
            :data-status="statusOf(r.node)"
            @click="select(r.node)"
            @keydown="onRowKeydown($event, i)"
            @focus="focusId = r.node.id"
          >
            <span class="flex size-6 shrink-0 items-center justify-center">
              <button
                v-if="isGroup(r.node)"
                type="button"
                tabindex="-1"
                class="flex size-6 items-center justify-center rounded-full text-on-surface-variant hover:bg-on-surface/[0.08]"
                :aria-label="isExpanded(r.node) ? t.testCollapse : t.testExpand"
                @click.stop="toggle(r.node)"
              >
                <MIcon name="chevron_right" :size="20" class="transition-transform" :class="isExpanded(r.node) && 'rotate-90 m3-rtl:-rotate-90'" />
              </button>
            </span>
            <span class="flex size-5 shrink-0 items-center justify-center">
              <MLoadingIndicator v-if="statusOf(r.node) === 'running'" :size="22" :label="t.runRunning" />
              <MIcon v-else :name="runStatusStyle(statusOf(r.node)).icon" filled :size="18" :class="runStatusStyle(statusOf(r.node)).text" :label="runStatusLabel(statusOf(r.node), t)" />
            </span>
            <MIcon v-if="kindIcon(r.node)" :name="kindIcon(r.node)" :size="18" class="shrink-0 text-on-surface-variant" />
            <span class="min-w-0 flex-1 truncate text-body-medium" :class="isGroup(r.node) && 'font-medium'">
              {{ r.node.name }}
              <span v-if="r.node.caption" class="ms-1 text-body-small text-on-surface-variant">{{ r.node.caption }}</span>
            </span>
            <span v-if="durationOf(r.node) != null" class="shrink-0 text-body-small tabular-nums" :class="(durationOf(r.node) ?? 0) > 1000 && !isGroup(r.node) ? 'text-warning' : 'text-on-surface-variant'">
              {{ formatDuration(durationOf(r.node)) }}
            </span>
            <span class="m3-test-rerun shrink-0">
              <MIconButton icon="play_arrow" size="xs" :label="formatMessage(t.testRun, { name: r.node.name })" tabindex="-1" @click.stop="emit('run', r.node)" />
            </span>
          </li>
        </ul>
        <div v-else class="px-4 py-10 text-center text-body-medium text-on-surface-variant">
          <slot name="empty">{{ t.testEmpty }}</slot>
        </div>
      </div>

      <!-- Details -->
      <div v-if="details" class="min-h-0 min-w-0 overflow-auto" :class="side ? 'w-1/2' : 'border-t border-outline-variant'" :style="side ? { maxHeight } : undefined" data-test-details>
        <slot name="details" :node="selectedNode" :path="selectedPath">
          <div v-if="selectedNode" class="flex flex-col gap-3 p-4">
            <div class="flex items-start gap-2">
              <MLoadingIndicator v-if="statusOf(selectedNode) === 'running'" :size="28" />
              <MIcon v-else :name="runStatusStyle(statusOf(selectedNode)).icon" filled :size="24" :class="runStatusStyle(statusOf(selectedNode)).text" />
              <div class="min-w-0 flex-1">
                <div class="text-body-small text-on-surface-variant">{{ selectedPath.slice(0, -1).map((p) => p.name).join(' › ') }}</div>
                <div class="text-title-medium text-on-surface">{{ selectedNode.name }}</div>
                <div class="text-body-small text-on-surface-variant">
                  {{ runStatusLabel(statusOf(selectedNode), t) }}<template v-if="durationOf(selectedNode) != null"> · {{ formatDuration(durationOf(selectedNode)) }}</template>
                </div>
              </div>
              <MIconButton icon="replay" size="sm" variant="tonal" :label="formatMessage(t.testRun, { name: selectedNode.name })" @click="emit('run', selectedNode)" />
            </div>
            <template v-if="selectedNode.error">
              <pre class="whitespace-pre-wrap break-words rounded-md bg-error-container p-3 font-mono text-body-small text-on-error-container">{{ selectedNode.error.message }}</pre>
              <MDiffViewer
                v-if="selectedNode.error.expected != null && selectedNode.error.actual != null"
                :original="selectedNode.error.expected"
                :modified="selectedNode.error.actual"
                mode="unified"
                :toggle="false"
                :original-label="t.testExpected"
                :modified-label="t.testReceived"
                :line-numbers="false"
                :context="-1"
              />
              <details v-if="selectedNode.error.stack" class="rounded-md bg-surface-container">
                <summary class="cursor-pointer px-3 py-2 text-label-large text-on-surface-variant">{{ t.testStack }}</summary>
                <pre class="overflow-x-auto px-3 pb-3 font-mono text-body-small text-on-surface-variant" dir="ltr">{{ selectedNode.error.stack }}</pre>
              </details>
            </template>
            <p v-else-if="isGroup(selectedNode)" class="text-body-medium text-on-surface-variant">
              {{ formatMessage(t.testGroupSummary, { passed: selectedNode.children!.filter((c) => statusOf(c) === 'passed').length, total: selectedNode.children!.length }) }}
            </p>
          </div>
          <div v-else class="flex h-full min-h-32 items-center justify-center p-6 text-center text-body-medium text-on-surface-variant">
            {{ t.testSelectHint }}
          </div>
        </slot>
      </div>
    </div>
  </div>
</template>

<style>
@media (hover: hover) {
  .m3-test-row:not(:hover):not(:focus-visible) .m3-test-rerun {
    opacity: 0;
  }
}
</style>

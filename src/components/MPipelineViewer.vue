<script setup lang="ts">
/**
 * A CI/CD pipeline at a glance, as GitLab or GitHub Actions draw it: stages as columns of jobs joined by
 * connectors, each job with its status (running ones spin and their connectors flow), duration (ticking live from
 * `startedAt` while it runs), a retry button when it failed and a play button when it waits for a manual start.
 * Jobs with `steps` expand in place to list them. Without `needs` the stages connect column to column; give jobs
 * `needs` (job ids) and the connectors follow those instead (a DAG). It scrolls sideways when the stages don't fit,
 * and below `breakpoint` (its own width) it turns into a compact vertical list. Arrow keys move between jobs.
 * Not an M3 component.
 *
 * @slot job A job card's content: `{ job, stage, status, duration, expanded }`
 * @slot stage-header A stage's header: `{ stage, status, duration }`
 * @event select A job was clicked (or Enter on it): `(job, stage)`
 * @event retry The retry button of a failed or canceled job: `(job, stage)`
 * @event retry-stage The retry button of a failed stage: `(stage)`
 * @event run The play button of a manual job: `(job, stage)`
 * @event update:expanded The ids of the expanded jobs
 * @event update:selected The selected job's id
 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { formatDuration, rollupStatus, runStatusLabel, runStatusStyle, type RunStatus } from '../composables/_runStatus'
import { isRtl, logicalKey } from '../composables/_rtl'

export type PipelineStatus = RunStatus

export interface PipelineStep {
  name: string
  status?: PipelineStatus
  /** ms */
  duration?: number
}

export interface PipelineJob {
  id: string
  name: string
  status: PipelineStatus
  /** How long it took (ms); for a running job without it, the time since `startedAt` */
  duration?: number
  /** When it started (ms timestamp or Date), so a running job's time ticks */
  startedAt?: number | Date
  /** Ids of the jobs it waits for; when any job has `needs`, connectors follow them instead of the stages */
  needs?: string[]
  /** A failure here doesn't fail the pipeline (shown as a warning) */
  allowFailure?: boolean
  /** Steps listed when the job is expanded */
  steps?: PipelineStep[]
  /** Show the retry button when failed or canceled (default true) */
  retryable?: boolean
  /** A short line under the name (runner, branch, artifact size…) */
  caption?: string
}

export interface PipelineStage {
  id: string
  name: string
  jobs: PipelineJob[]
  /** Overrides the status rolled up from its jobs */
  status?: PipelineStatus
}

const props = withDefaults(
  defineProps<{
    stages: PipelineStage[]
    /** Ids of the jobs whose steps are shown (v-model:expanded) */
    expanded?: string[]
    /** The selected job's id (v-model:selected) */
    selected?: string | null
    /** Horizontal columns, a vertical list, or by its own width (`breakpoint`) */
    orientation?: 'auto' | 'horizontal' | 'vertical'
    /** Below this width (px, its own) `auto` shows the vertical list */
    breakpoint?: number
    /** Draw connectors between jobs */
    connectors?: boolean
    /** Width of a stage column (px) */
    columnWidth?: number
  }>(),
  { expanded: () => [], selected: null, orientation: 'auto', breakpoint: 600, connectors: true, columnWidth: 232 },
)

const emit = defineEmits<{
  select: [job: PipelineJob, stage: PipelineStage]
  retry: [job: PipelineJob, stage: PipelineStage]
  'retry-stage': [stage: PipelineStage]
  run: [job: PipelineJob, stage: PipelineStage]
  'update:expanded': [ids: string[]]
  'update:selected': [id: string]
}>()

const t = useLocale()
const root = ref<HTMLElement>()
const content = ref<HTMLElement>()
const { width } = useWindowSizeClass(root)

const vertical = computed(() =>
  props.orientation === 'vertical' || (props.orientation === 'auto' && width.value > 0 && width.value < props.breakpoint),
)

// Live clock for running jobs, ticking only while one has a start time
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
const anyLive = computed(() => props.stages.some((s) => s.jobs.some((j) => j.status === 'running' && j.startedAt != null && j.duration == null)))
watch(anyLive, (live) => {
  clearInterval(clock)
  clock = undefined
  if (live) clock = setInterval(() => { now.value = Date.now() }, 1000)
}, { immediate: true })

function jobDuration(j: PipelineJob): number | undefined {
  if (j.duration != null) return j.duration
  if (j.status === 'running' && j.startedAt != null) return Math.max(0, now.value - +j.startedAt)
  return undefined
}
function jobStatus(j: PipelineJob): PipelineStatus {
  return j.status === 'failed' && j.allowFailure ? 'warning' : j.status
}
function stageStatus(s: PipelineStage): PipelineStatus {
  return s.status ?? rollupStatus(s.jobs.map(jobStatus))
}
function stageDuration(s: PipelineStage): number | undefined {
  const ds = s.jobs.map(jobDuration).filter((d): d is number => d != null)
  return ds.length ? Math.max(...ds) : undefined
}
const pipelineStatus = computed(() => rollupStatus(props.stages.map(stageStatus)))

const statusLabel = (st: string) => runStatusLabel(st, t)

const isExpanded = (j: PipelineJob) => props.expanded.includes(j.id)
function toggleExpanded(j: PipelineJob) {
  emit('update:expanded', isExpanded(j) ? props.expanded.filter((id) => id !== j.id) : [...props.expanded, j.id])
}
function select(j: PipelineJob, s: PipelineStage) {
  emit('update:selected', j.id)
  emit('select', j, s)
  if (j.steps?.length) toggleExpanded(j)
}
const canRetry = (j: PipelineJob) => (j.status === 'failed' || j.status === 'canceled') && j.retryable !== false

// Connectors
interface Edge { d: string; status: PipelineStatus; key: string }
const edges = ref<Edge[]>([])
const svgSize = ref({ w: 0, h: 0 })
const jobEls = new Map<string, HTMLElement>()
const dag = computed(() => props.stages.some((s) => s.jobs.some((j) => j.needs?.length)))

function rectIn(el: HTMLElement, base: DOMRect) {
  const r = el.getBoundingClientRect()
  return { left: r.left - base.left, right: r.right - base.left, top: r.top - base.top, bottom: r.bottom - base.top, cy: r.top - base.top + Math.min(r.height, 56) / 2 }
}

/** An orthogonal path with rounded corners: out of `a`, along to `mx`, across to `b`'s row, into `b` */
function elbow(ax: number, ay: number, mx: number, bx: number, by: number): string {
  if (Math.abs(ay - by) < 1) return `M${ax},${ay} H${bx}`
  const r = Math.min(8, Math.abs(by - ay) / 2, Math.abs(mx - ax), Math.abs(bx - mx))
  const sx = Math.sign(mx - ax) || 1
  const sy = Math.sign(by - ay)
  const sx2 = Math.sign(bx - mx) || 1
  return `M${ax},${ay} H${mx - sx * r} Q${mx},${ay} ${mx},${ay + sy * r} V${by - sy * r} Q${mx},${by} ${mx + sx2 * r},${by} H${bx}`
}

function measure() {
  if (!props.connectors || vertical.value || !content.value) { edges.value = []; return }
  const base = content.value.getBoundingClientRect()
  const rtl = isRtl(content.value)
  svgSize.value = { w: content.value.scrollWidth, h: content.value.scrollHeight }
  const out: Edge[] = []
  const pos = (id: string) => { const el = jobEls.get(id); return el ? rectIn(el, base) : null }
  const link = (from: PipelineJob, to: PipelineJob, gapMid?: number) => {
    const a = pos(from.id), b = pos(to.id)
    if (!a || !b) return
    const ax = rtl ? a.left : a.right
    const bx = rtl ? b.right : b.left
    const mx = gapMid ?? (bx + (rtl ? 1 : -1) * 20)
    out.push({ d: elbow(ax, a.cy, mx, bx, b.cy), status: jobStatus(from), key: `${from.id}>${to.id}` })
  }
  if (dag.value) {
    const all = new Map(props.stages.flatMap((s) => s.jobs.map((j) => [j.id, j] as const)))
    for (const s of props.stages) for (const j of s.jobs) for (const n of j.needs ?? []) { const from = all.get(n); if (from) link(from, j) }
  } else {
    for (let i = 0; i < props.stages.length - 1; i++) {
      const a = props.stages[i]!, b = props.stages[i + 1]!
      const firstA = a.jobs[0] && pos(a.jobs[0].id), firstB = b.jobs[0] && pos(b.jobs[0].id)
      if (!firstA || !firstB) continue
      const mid = rtl ? (firstA.left + firstB.right) / 2 : (firstA.right + firstB.left) / 2
      for (const from of a.jobs) for (const to of b.jobs) link(from, to, mid)
    }
  }
  edges.value = out
}

let ro: ResizeObserver | null = null
let queued = false
function queueMeasure() {
  if (queued) return
  queued = true
  requestAnimationFrame(() => { queued = false; measure() })
}
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(queueMeasure)
    if (content.value) ro.observe(content.value)
    for (const el of jobEls.values()) ro.observe(el)
  }
})
onUpdated(() => {
  if (ro) for (const el of jobEls.values()) ro.observe(el)
  queueMeasure()
})
watch(vertical, () => nextTick(measure))
onBeforeUnmount(() => { ro?.disconnect(); clearInterval(clock) })

function setJobEl(id: string, el: unknown) {
  if (el) jobEls.set(id, el as HTMLElement)
  else jobEls.delete(id)
}

// Arrow keys: up/down within a stage, left/right (mirrored right to left) across stages
function onJobKeydown(e: KeyboardEvent, si: number, ji: number) {
  const key = logicalKey(e, root.value)
  let s = si, j = ji
  if (vertical.value) {
    const flat = props.stages.flatMap((st, a) => st.jobs.map((_, b) => [a, b] as const))
    const at = flat.findIndex(([a, b]) => a === si && b === ji)
    if (key === 'ArrowDown') [s, j] = flat[Math.min(flat.length - 1, at + 1)]!
    else if (key === 'ArrowUp') [s, j] = flat[Math.max(0, at - 1)]!
    else return
  } else if (key === 'ArrowDown') j = Math.min(props.stages[si]!.jobs.length - 1, ji + 1)
  else if (key === 'ArrowUp') j = Math.max(0, ji - 1)
  else if (key === 'ArrowRight' || key === 'ArrowLeft') {
    const step = key === 'ArrowRight' ? 1 : -1
    s = si + step
    while (props.stages[s] && !props.stages[s]!.jobs.length) s += step
    if (!props.stages[s]) return
    j = Math.min(ji, props.stages[s]!.jobs.length - 1)
  } else return
  e.preventDefault()
  const id = props.stages[s]?.jobs[j]?.id
  if (id) (jobEls.get(id)?.querySelector('[data-pipeline-job]') as HTMLElement | null)?.focus()
}

defineExpose({ /** Re-measures the connectors (after a layout change it can't observe) */ measure })
</script>

<template>
  <div
    ref="root"
    class="m3-pipeline-viewer relative min-w-0"
    role="group"
    :aria-label="formatMessage(t.pipelineLabel, { status: statusLabel(pipelineStatus) })"
    :data-orientation="vertical ? 'vertical' : 'horizontal'"
  >
    <!-- Horizontal: stage columns joined by connectors -->
    <div v-if="!vertical" class="overflow-x-auto pb-2">
      <div ref="content" class="relative flex w-max items-start gap-12 p-1">
        <svg
          v-if="connectors && edges.length"
          class="pointer-events-none absolute left-0 top-0 overflow-visible"
          :width="svgSize.w"
          :height="svgSize.h"
          aria-hidden="true"
        >
          <path
            v-for="e in edges"
            :key="e.key"
            :d="e.d"
            fill="none"
            stroke-width="2"
            stroke-linecap="round"
            :stroke="e.status === 'success' || e.status === 'passed' || e.status === 'failed' || e.status === 'warning' || e.status === 'running' ? runStatusStyle(e.status).stroke : 'var(--color-outline-variant)'"
            :class="e.status === 'running' && 'm3-pipeline-flow'"
          />
        </svg>

        <section
          v-for="(stage, si) in stages"
          :key="stage.id"
          class="relative flex shrink-0 flex-col gap-2"
          :style="{ width: `${columnWidth}px` }"
          :data-stage="stage.id"
        >
          <header class="flex min-h-10 items-center gap-2 px-1">
            <slot name="stage-header" :stage="stage" :status="stageStatus(stage)" :duration="stageDuration(stage)">
              <MIcon
                :name="runStatusStyle(stageStatus(stage)).icon"
                :size="20"
                filled
                :class="[runStatusStyle(stageStatus(stage)).text, stageStatus(stage) === 'running' && 'motion-safe:animate-spin']"
                :label="statusLabel(stageStatus(stage))"
              />
              <h3 class="min-w-0 flex-1 truncate text-title-small font-medium text-on-surface">{{ stage.name }}</h3>
              <span v-if="stageDuration(stage) != null" class="text-label-small tabular-nums text-on-surface-variant">{{ formatDuration(stageDuration(stage)) }}</span>
              <MIconButton
                v-if="stageStatus(stage) === 'failed'"
                icon="replay"
                size="xs"
                :label="formatMessage(t.pipelineRetryStage, { name: stage.name })"
                @click="emit('retry-stage', stage)"
              />
            </slot>
          </header>

          <div
            v-for="(job, ji) in stage.jobs"
            :key="job.id"
            :ref="(el) => setJobEl(job.id, el)"
            class="relative rounded-lg border transition-colors"
            :class="selected === job.id ? 'border-secondary bg-secondary-container text-on-secondary-container' : 'border-outline-variant bg-surface-container-low'"
            :data-job="job.id"
            :data-status="jobStatus(job)"
          >
            <div class="flex min-h-14 items-center gap-1 pe-1">
              <button
                type="button"
                data-pipeline-job
                class="relative flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-lg py-2 ps-3 text-start outline-none before:absolute before:inset-0 before:rounded-lg before:bg-on-surface before:opacity-0 before:transition-opacity hover:before:opacity-[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary active:before:opacity-[0.12]"
                :aria-expanded="job.steps?.length ? isExpanded(job) : undefined"
                :aria-label="`${job.name}, ${statusLabel(jobStatus(job))}${jobDuration(job) != null ? ', ' + formatDuration(jobDuration(job)) : ''}`"
                @click="select(job, stage)"
                @keydown="onJobKeydown($event, si, ji)"
              >
                <slot name="job" :job="job" :stage="stage" :status="jobStatus(job)" :duration="jobDuration(job)" :expanded="isExpanded(job)">
                  <MIcon
                    :name="runStatusStyle(jobStatus(job)).icon"
                    :size="20"
                    filled
                    class="shrink-0"
                    :class="[runStatusStyle(jobStatus(job)).text, jobStatus(job) === 'running' && 'motion-safe:animate-spin']"
                  />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-body-medium font-medium">{{ job.name }}</span>
                    <span v-if="job.caption || jobDuration(job) != null" class="block truncate text-body-small text-on-surface-variant">
                      <span v-if="jobDuration(job) != null" class="tabular-nums">{{ formatDuration(jobDuration(job)) }}</span>
                      <span v-if="job.caption && jobDuration(job) != null"> · </span>
                      {{ job.caption }}
                    </span>
                  </span>
                  <MIcon v-if="job.steps?.length" :name="isExpanded(job) ? 'expand_less' : 'expand_more'" :size="20" class="shrink-0 text-on-surface-variant" />
                </slot>
              </button>
              <MIconButton v-if="canRetry(job)" icon="replay" size="xs" :label="formatMessage(t.pipelineRetry, { name: job.name })" @click="emit('retry', job, stage)" />
              <MIconButton v-else-if="job.status === 'manual'" icon="play_arrow" size="xs" variant="tonal" color="tertiary" :label="formatMessage(t.pipelineRun, { name: job.name })" @click="emit('run', job, stage)" />
            </div>
            <ol v-if="job.steps?.length && isExpanded(job)" class="flex flex-col gap-0.5 border-t border-outline-variant px-3 py-2">
              <li v-for="(step, k) in job.steps" :key="k" class="flex items-center gap-2 text-body-small">
                <MIcon :name="runStatusStyle(step.status ?? 'pending').icon" :size="16" filled :class="[runStatusStyle(step.status ?? 'pending').text, step.status === 'running' && 'motion-safe:animate-spin']" />
                <span class="min-w-0 flex-1 truncate text-on-surface">{{ step.name }}</span>
                <span v-if="step.duration != null" class="tabular-nums text-on-surface-variant">{{ formatDuration(step.duration) }}</span>
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>

    <!-- Vertical: stages stacked, jobs hanging off a line in the stage's color -->
    <ol v-else class="flex flex-col gap-1">
      <li v-for="(stage, si) in stages" :key="stage.id" class="flex flex-col" :data-stage="stage.id">
        <div class="flex min-h-10 items-center gap-2 px-1">
          <slot name="stage-header" :stage="stage" :status="stageStatus(stage)" :duration="stageDuration(stage)">
            <MIcon
              :name="runStatusStyle(stageStatus(stage)).icon"
              :size="20"
              filled
              :class="[runStatusStyle(stageStatus(stage)).text, stageStatus(stage) === 'running' && 'motion-safe:animate-spin']"
              :label="statusLabel(stageStatus(stage))"
            />
            <h3 class="min-w-0 flex-1 truncate text-title-small font-medium text-on-surface">{{ stage.name }}</h3>
            <span v-if="stageDuration(stage) != null" class="text-label-small tabular-nums text-on-surface-variant">{{ formatDuration(stageDuration(stage)) }}</span>
            <MIconButton v-if="stageStatus(stage) === 'failed'" icon="replay" size="xs" :label="formatMessage(t.pipelineRetryStage, { name: stage.name })" @click="emit('retry-stage', stage)" />
          </slot>
        </div>
        <div class="ms-[11px] flex flex-col gap-1 border-s-2 py-1 ps-4" :style="{ borderColor: ['success', 'passed', 'failed', 'running', 'warning'].includes(stageStatus(stage)) ? runStatusStyle(stageStatus(stage)).stroke : 'var(--color-outline-variant)' }">
          <div
            v-for="(job, ji) in stage.jobs"
            :key="job.id"
            :ref="(el) => setJobEl(job.id, el)"
            class="rounded-lg"
            :class="selected === job.id ? 'bg-secondary-container text-on-secondary-container' : ''"
            :data-job="job.id"
            :data-status="jobStatus(job)"
          >
            <div class="flex min-h-12 items-center gap-1 pe-1">
              <button
                type="button"
                data-pipeline-job
                class="relative flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-lg px-2 text-start outline-none before:absolute before:inset-0 before:rounded-lg before:bg-on-surface before:opacity-0 before:transition-opacity hover:before:opacity-[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
                :aria-expanded="job.steps?.length ? isExpanded(job) : undefined"
                :aria-label="`${job.name}, ${statusLabel(jobStatus(job))}${jobDuration(job) != null ? ', ' + formatDuration(jobDuration(job)) : ''}`"
                @click="select(job, stage)"
                @keydown="onJobKeydown($event, si, ji)"
              >
                <slot name="job" :job="job" :stage="stage" :status="jobStatus(job)" :duration="jobDuration(job)" :expanded="isExpanded(job)">
                  <MIcon :name="runStatusStyle(jobStatus(job)).icon" :size="18" filled class="shrink-0" :class="[runStatusStyle(jobStatus(job)).text, jobStatus(job) === 'running' && 'motion-safe:animate-spin']" />
                  <span class="min-w-0 flex-1 truncate text-body-medium">{{ job.name }}</span>
                  <span v-if="jobDuration(job) != null" class="text-body-small tabular-nums text-on-surface-variant">{{ formatDuration(jobDuration(job)) }}</span>
                  <MIcon v-if="job.steps?.length" :name="isExpanded(job) ? 'expand_less' : 'expand_more'" :size="20" class="shrink-0 text-on-surface-variant" />
                </slot>
              </button>
              <MIconButton v-if="canRetry(job)" icon="replay" size="xs" :label="formatMessage(t.pipelineRetry, { name: job.name })" @click="emit('retry', job, stage)" />
              <MIconButton v-else-if="job.status === 'manual'" icon="play_arrow" size="xs" variant="tonal" color="tertiary" :label="formatMessage(t.pipelineRun, { name: job.name })" @click="emit('run', job, stage)" />
            </div>
            <ol v-if="job.steps?.length && isExpanded(job)" class="flex flex-col gap-0.5 px-3 pb-2 ps-9">
              <li v-for="(step, k) in job.steps" :key="k" class="flex items-center gap-2 text-body-small">
                <MIcon :name="runStatusStyle(step.status ?? 'pending').icon" :size="16" filled :class="runStatusStyle(step.status ?? 'pending').text" />
                <span class="min-w-0 flex-1 truncate text-on-surface">{{ step.name }}</span>
                <span v-if="step.duration != null" class="tabular-nums text-on-surface-variant">{{ formatDuration(step.duration) }}</span>
              </li>
            </ol>
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>

<style>
.m3-pipeline-flow {
  stroke-dasharray: 6 6;
  animation: m3-pipeline-flow 0.8s linear infinite;
}
@keyframes m3-pipeline-flow {
  to { stroke-dashoffset: -12; }
}
@media (prefers-reduced-motion: reduce) {
  .m3-pipeline-flow { animation: none; }
}
</style>

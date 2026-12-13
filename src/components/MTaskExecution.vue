<script lang="ts">
/** A step of an agent's plan */
export interface TaskStep {
  id: string
  /** What the step does */
  title: string
  /** A line under it */
  description?: string
  /** Where it is (default pending) */
  status?: 'pending' | 'running' | 'done' | 'error' | 'skipped'
  /** When it started (ms since the epoch, `Date.now()`): its time ticks while it runs */
  startedAt?: number
  /** How long it took, in ms (wins over `startedAt`) */
  duration?: number
  /** Why it failed */
  error?: string
  /** Its output, as lines or one text: shown behind a "Logs" toggle (opened by itself when the step fails) */
  logs?: string | string[]
  /** Steps inside it */
  substeps?: TaskStep[]
}
</script>

<script setup lang="ts">
/**
 * An AI agent's plan as a live checklist: each step with its status (pending, a spinner while running, done,
 * failed, skipped) on a rail that fills as the work advances, its elapsed time, substeps, an error and collapsible
 * logs, under a header with the progress ("3 of 7 steps"), a progress bar and the total time. Not an M3 component
 * (built from M3 pieces). `steps` is a v-model: update a step's status as the agent reports it; with `interactive`
 * the user can retry a failed step, skip one or mark it done, which updates the model and emits the action.
 *
 * @slot title Replaces the header's title
 * @slot step Replaces a step's title / description / error block; `step`, `depth`
 * @event retry Retry was pressed on a failed step (it's set back to pending)
 * @event skip Skip was pressed (the step is set to skipped)
 * @event done "Mark as done" was pressed (the step is set to done)
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import MProgressBar from './MProgressBar.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import MTaskStep from './_MTaskStep.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatElapsed } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** A title over the plan */
    title?: string
    /** Retry / skip / mark done buttons on the steps */
    interactive?: boolean
    /** Shows each step's time and the total */
    elapsed?: boolean
    /** Shows the header (title, progress, bar) */
    header?: boolean
    /** Opens a step's logs when it fails */
    logsOnError?: boolean
  }>(),
  { interactive: false, elapsed: true, header: true, logsOnError: true },
)

/** The steps (v-model:steps) */
const steps = defineModel<TaskStep[]>('steps', { default: () => [] })
const emit = defineEmits<{ retry: [step: TaskStep]; skip: [step: TaskStep]; done: [step: TaskStep] }>()

const t = useLocale()

const all = computed(() => {
  const out: TaskStep[] = []
  const walk = (list: TaskStep[]) => list.forEach((s) => { out.push(s); if (s.substeps) walk(s.substeps) })
  walk(steps.value)
  return out
})
const finished = computed(() => steps.value.filter((s) => s.status === 'done' || s.status === 'skipped').length)
const running = computed(() => all.value.some((s) => s.status === 'running'))
const failed = computed(() => steps.value.some((s) => s.status === 'error'))
const complete = computed(() => steps.value.length > 0 && finished.value === steps.value.length)
const percent = computed(() => (steps.value.length ? (finished.value / steps.value.length) * 100 : 0))

// A clock that ticks only while something runs
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
watch(running, (on) => {
  clearInterval(timer)
  timer = undefined
  now.value = Date.now()
  if (on && typeof window !== 'undefined') timer = setInterval(() => { now.value = Date.now() }, 250)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(timer))

const total = computed(() => {
  let sum = 0
  let any = false
  for (const s of steps.value) {
    const ms = s.duration ?? (s.status === 'running' && s.startedAt != null ? now.value - s.startedAt : undefined)
    if (ms != null) { sum += Math.max(0, ms); any = true }
  }
  return any ? sum : undefined
})

function patch(list: TaskStep[], id: string, change: Partial<TaskStep>): TaskStep[] {
  return list.map((s) => (s.id === id ? { ...s, ...change } : s.substeps ? { ...s, substeps: patch(s.substeps, id, change) } : s))
}
function onAction(step: TaskStep, action: 'retry' | 'skip' | 'done') {
  const status = action === 'retry' ? 'pending' : action === 'skip' ? 'skipped' : 'done'
  steps.value = patch(steps.value, step.id, { status, ...(action === 'retry' ? { error: undefined, duration: undefined, startedAt: undefined } : {}) })
  if (action === 'retry') emit('retry', step)
  else if (action === 'skip') emit('skip', step)
  else emit('done', step)
}
</script>

<template>
  <section class="m3-task-execution flex flex-col gap-4" :aria-label="title" :aria-busy="running || undefined">
    <header v-if="header" class="flex flex-col gap-2">
      <div class="flex items-center gap-3">
        <span class="flex size-6 shrink-0 items-center justify-center">
          <MCircleProgressBar v-if="running" indeterminate :size="20" :thickness="2.5" hide-label aria-hidden="true" />
          <MIcon v-else-if="failed" name="error" :size="22" filled class="text-error" />
          <MIcon v-else-if="complete" name="task_alt" :size="22" class="text-primary" />
          <MIcon v-else name="checklist" :size="22" class="text-on-surface-variant" />
        </span>
        <h4 class="min-w-0 flex-1 truncate text-title-medium text-on-surface"><slot name="title">{{ title }}</slot></h4>
        <span class="shrink-0 text-body-small tabular-nums text-on-surface-variant" aria-live="polite">
          {{ formatMessage(t.aiStepsProgress, { done: finished, total: steps.length }, t.lang) }}<template v-if="elapsed && total != null"> · {{ formatElapsed(total, t.lang) }}</template>
        </span>
      </div>
      <MProgressBar :value="percent" :color="failed ? 'error' : 'primary'" hide-label :label="formatMessage(t.aiStepsProgress, { done: finished, total: steps.length }, t.lang)" />
    </header>

    <ol class="m-0 list-none p-0">
      <MTaskStep
        v-for="(s, i) in steps"
        :key="s.id"
        :step="s"
        :now="now"
        :last="i === steps.length - 1"
        :depth="0"
        :interactive="interactive"
        :elapsed="elapsed"
        :logs-on-error="logsOnError"
        @action="onAction"
      >
        <template v-if="$slots.step" #step="p"><slot name="step" v-bind="p" /></template>
      </MTaskStep>
    </ol>
  </section>
</template>

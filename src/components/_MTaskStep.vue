<script setup lang="ts">
// One step of MTaskExecution, with its substeps (recursive): the status dot on a rail, title, elapsed time,
// description, error, logs disclosure and (interactive) retry / skip / mark done.
import { computed, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MButton from './MButton.vue'
import MCollapse from './MCollapse.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import MTaskStep from './_MTaskStep.vue'
import { useLocale } from '../composables/useLocale'
import { formatElapsed, RUN_STATUS_KEY, RUN_STATUS_LOOK } from '../composables/_aiKit'
import type { TaskStep } from './MTaskExecution.vue'

const props = defineProps<{
  step: TaskStep
  now: number
  last: boolean
  depth: number
  interactive: boolean
  elapsed: boolean
  logsOnError: boolean
}>()
const emit = defineEmits<{ action: [step: TaskStep, action: 'retry' | 'skip' | 'done'] }>()
defineSlots<{ step?: (p: { step: TaskStep; depth: number }) => unknown }>()

const t = useLocale()
const logsId = useId()
const status = computed(() => props.step.status ?? 'pending')
const look = computed(() => RUN_STATUS_LOOK[status.value])
const ms = computed(() => {
  if (props.step.duration != null) return props.step.duration
  if (props.step.startedAt != null && status.value === 'running') return Math.max(0, props.now - props.step.startedAt)
  return undefined
})
const logLines = computed(() => (Array.isArray(props.step.logs) ? props.step.logs : props.step.logs ? props.step.logs.split('\n') : []))
const logsOpen = ref(props.logsOnError && status.value === 'error')
watch(status, (s) => {
  if (s === 'error' && props.logsOnError && logLines.value.length) logsOpen.value = true
})
const small = computed(() => props.depth > 0)
</script>

<template>
  <li class="m3-task-step relative flex gap-3" :data-status="status" :aria-current="status === 'running' ? 'step' : undefined">
    <!-- The rail: the status dot, and a line down to the next step -->
    <div class="relative flex shrink-0 flex-col items-center" :class="small ? 'w-5' : 'w-6'">
      <span class="relative z-[1] flex items-center justify-center bg-inherit" :class="small ? 'size-5' : 'size-6'">
        <Transition
          mode="out-in"
          enter-active-class="transition-[opacity,transform] duration-200 ease-out"
          enter-from-class="opacity-0 scale-50"
          leave-active-class="transition-opacity duration-100"
          leave-to-class="opacity-0"
        >
          <MCircleProgressBar
            v-if="status === 'running'"
            key="running"
            indeterminate
            :size="small ? 16 : 20"
            :thickness="2.5"
            hide-label
            aria-hidden="true"
          />
          <MIcon v-else :key="status" :name="look.icon" :size="small ? 18 : 22" :filled="look.filled" :class="look.color" aria-hidden="true" />
        </Transition>
      </span>
      <span
        v-if="!last"
        class="w-0.5 flex-1 rounded-full transition-colors duration-300"
        :class="status === 'done' ? 'bg-primary' : 'bg-outline-variant'"
        aria-hidden="true"
      />
    </div>

    <div class="flex min-w-0 flex-1 flex-col" :class="last ? 'pb-0' : small ? 'pb-2' : 'pb-4'">
      <slot name="step" :step="step" :depth="depth">
        <div class="flex min-h-6 items-start gap-2">
          <span
            class="min-w-0 flex-1"
            :class="[
              small ? 'text-body-medium' : 'text-title-small',
              status === 'skipped' ? 'text-on-surface-variant line-through' : status === 'pending' ? 'text-on-surface-variant' : 'text-on-surface',
            ]"
          >
            {{ step.title }}
            <span class="sr-only">, {{ t[RUN_STATUS_KEY[status]] }}</span>
          </span>
          <span v-if="elapsed && ms != null" class="shrink-0 text-body-small tabular-nums text-on-surface-variant">{{ formatElapsed(ms, t.lang) }}</span>
        </div>
        <p v-if="step.description" class="mt-0.5 text-body-small text-on-surface-variant">{{ step.description }}</p>
        <p v-if="step.error && status === 'error'" class="mt-1 flex items-start gap-1.5 text-body-small text-error" role="alert">
          <MIcon name="error" :size="16" class="mt-px shrink-0" />
          <span class="min-w-0 whitespace-pre-wrap break-words">{{ step.error }}</span>
        </p>
      </slot>

      <div v-if="logLines.length || (interactive && status !== 'done' && status !== 'skipped')" class="-ms-3 mt-1 flex flex-wrap items-center gap-1">
        <MButton
          v-if="logLines.length"
          variant="text"
          size="xs"
          :icon="logsOpen ? 'expand_less' : 'expand_more'"
          :aria-expanded="logsOpen"
          :aria-controls="logsId"
          @click="logsOpen = !logsOpen"
        >{{ t.aiLogs }} · {{ logLines.length }}</MButton>
        <template v-if="interactive">
          <MButton v-if="status === 'error'" variant="text" size="xs" icon="refresh" @click="emit('action', step, 'retry')">{{ t.aiRetry }}</MButton>
          <MButton v-if="status === 'pending' || status === 'error'" variant="text" size="xs" icon="check" @click="emit('action', step, 'done')">{{ t.aiMarkDone }}</MButton>
          <MButton v-if="status === 'pending' || status === 'error' || status === 'running'" variant="text" size="xs" icon="skip_next" @click="emit('action', step, 'skip')">{{ t.aiSkip }}</MButton>
        </template>
      </div>
      <MCollapse v-if="logLines.length" :id="logsId" :open="logsOpen">
        <pre class="mt-1 max-h-48 overflow-auto rounded-lg bg-surface-container-highest px-3 py-2 font-mono text-body-small text-on-surface" dir="ltr">{{ logLines.join('\n') }}</pre>
      </MCollapse>

      <ol v-if="step.substeps?.length" class="m-0 mt-2 list-none p-0">
        <MTaskStep
          v-for="(s, i) in step.substeps"
          :key="s.id"
          :step="s"
          :now="now"
          :last="i === step.substeps.length - 1"
          :depth="depth + 1"
          :interactive="interactive"
          :elapsed="elapsed"
          :logs-on-error="logsOnError"
          @action="(st, a) => emit('action', st, a)"
        >
          <template v-if="$slots.step" #step="p"><slot name="step" v-bind="p" /></template>
        </MTaskStep>
      </ol>
    </div>
  </li>
</template>

<script setup lang="ts">
/**
 * A tool call an AI agent made: its name, status (a spinner while running, a check when done, an error icon when it
 * failed) and duration on a collapsible card that opens to the arguments and the result. Objects and arrays show in an
 * MJsonViewer, strings as preformatted text. Not an M3 component (built from M3 pieces). The duration is measured
 * while `status` is `running` unless you pass `duration`.
 *
 * @slot args Replaces the arguments view; `args`
 * @slot result Replaces the result view; `result`
 * @slot default Extra content at the end of the body (a preview, a link)
 * @slot icon Replaces the status icon; `status`
 */
import { computed } from 'vue'
import MIcon from './MIcon.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import MJsonViewer from './MJsonViewer.vue'
import MAiDisclosure from './_MAiDisclosure.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatElapsed, useElapsed, type AiStatus } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** The tool's name (`search_web`) */
    name: string
    /** A readable title instead of "Running {name}" / "Ran {name}" / "{name} failed" */
    title?: string
    /** Running, done, or failed */
    status?: AiStatus
    /** How long it took, in ms. Unset: measured while `status` is `running` */
    duration?: number
    /** The arguments it was called with (an object shows as a JSON tree, a string as text) */
    args?: unknown
    /** What it returned */
    result?: unknown
    /** Why it failed, shown in the body */
    error?: string
    /** Levels of the JSON trees expanded at first */
    expandDepth?: number
  }>(),
  { status: 'done', expandDepth: 1 },
)

/** Open or collapsed (v-model:open) */
const open = defineModel<boolean>('open', { default: false })

const t = useLocale()
const running = computed(() => props.status === 'running')
const elapsed = useElapsed(running, () => props.duration)

const label = computed(() => {
  if (props.title) return props.title
  const tpl = props.status === 'running' ? t.aiToolRunning : props.status === 'error' ? t.aiToolError : t.aiToolDone
  return formatMessage(tpl, { name: props.name }, t.lang)
})
const meta = computed(() => (elapsed.value == null ? undefined : formatElapsed(elapsed.value, t.lang)))

const isTree = (v: unknown) => v !== null && typeof v === 'object'
const asText = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v))
const hasArgs = computed(() => props.args !== undefined)
const hasResult = computed(() => props.result !== undefined)
</script>

<template>
  <MAiDisclosure v-model:open="open" class="m3-tool-call" :label="label" :meta="meta" :data-status="status">
    <template #leading>
      <slot name="icon" :status="status">
        <span class="flex h-6 w-6 shrink-0 items-center justify-center">
          <MCircleProgressBar v-if="status === 'running'" indeterminate variant="circle" :size="20" :thickness="2.5" :label="label" hide-label />
          <MIcon v-else-if="status === 'error'" name="error" :size="20" class="text-error" />
          <MIcon v-else name="check_circle" :size="20" class="text-primary" />
        </span>
      </slot>
    </template>

    <div class="flex flex-col gap-3 text-body-medium">
      <section v-if="hasArgs || $slots.args">
        <h4 class="mb-1 text-label-medium text-on-surface-variant">{{ t.aiArguments }}</h4>
        <slot name="args" :args="args">
          <MJsonViewer v-if="isTree(args)" :data="args" :root-name="name" :expand-depth="expandDepth" />
          <pre v-else class="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-surface-container-highest px-3 py-2 font-mono text-body-small text-on-surface" dir="ltr">{{ asText(args) }}</pre>
        </slot>
      </section>
      <section v-if="hasResult || $slots.result">
        <h4 class="mb-1 text-label-medium text-on-surface-variant">{{ t.aiResult }}</h4>
        <slot name="result" :result="result">
          <MJsonViewer v-if="isTree(result)" :data="result" root-name="result" :expand-depth="expandDepth" />
          <pre v-else class="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-container-highest px-3 py-2 font-mono text-body-small text-on-surface" dir="ltr">{{ asText(result) }}</pre>
        </slot>
      </section>
      <p v-if="error" class="flex items-start gap-2 text-error" role="alert">
        <MIcon name="error" :size="18" class="mt-0.5 shrink-0" />
        <span class="min-w-0 whitespace-pre-wrap break-words">{{ error }}</span>
      </p>
      <slot />
    </div>
  </MAiDisclosure>
</template>

<script setup lang="ts">
/**
 * An AI model's reasoning, collapsed to one line: "Thinking…" with a shimmer while it runs, "Thought for 12s" once it's
 * done, opening to the reasoning text. Not an M3 component (built from M3 pieces). The duration is measured from when
 * `status` turns `running` until it changes, unless you pass `duration`.
 *
 * @slot default The reasoning, instead of the `content` text
 * @slot icon Replaces the leading icon
 */
import { computed } from 'vue'
import MIcon from './MIcon.vue'
import MAiDisclosure from './_MAiDisclosure.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatElapsed, useElapsed } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** Still reasoning, or finished */
    status?: 'running' | 'done'
    /** The reasoning text (or use the default slot) */
    content?: string
    /** How long it took, in ms. Unset: measured while `status` is `running` */
    duration?: number
    /** Replaces the header text ("Thinking…" / "Thought for {duration}") */
    label?: string
    /** Material Symbol before the label; empty for none */
    icon?: string
  }>(),
  { status: 'done', content: '', icon: 'lightbulb' },
)

/** Open or collapsed (v-model:open) */
const open = defineModel<boolean>('open', { default: false })

const t = useLocale()
const running = computed(() => props.status === 'running')
const elapsed = useElapsed(running, () => props.duration)

const text = computed(() => {
  if (props.label) return props.label
  if (running.value || elapsed.value == null) return t.aiThinking
  return formatMessage(t.aiThoughtFor, { duration: formatElapsed(elapsed.value, t.lang) }, t.lang)
})
</script>

<template>
  <MAiDisclosure
    v-model:open="open"
    class="m3-thinking"
    variant="plain"
    :label="text"
    :shimmer="running"
    :disabled="!content && !$slots.default"
  >
    <template #leading>
      <slot name="icon">
        <MIcon v-if="icon" :name="icon" :size="20" class="shrink-0 text-on-surface-variant" />
      </slot>
    </template>
    <div class="whitespace-pre-wrap text-body-medium text-on-surface-variant">
      <slot>{{ content }}</slot>
    </div>
  </MAiDisclosure>
</template>

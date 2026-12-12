<script setup lang="ts">
// The collapsible shell MThinking and MToolCallCard share: a header button (leading slot, label, meta, chevron)
// over an MCollapse. `card` is an outlined surface; `plain` is a bare row whose body hangs off a start rule.
import { useId } from 'vue'
import MIcon from './MIcon.vue'
import MCollapse from './MCollapse.vue'

const props = withDefaults(
  defineProps<{ open: boolean; label: string; meta?: string; variant?: 'card' | 'plain'; shimmer?: boolean; disabled?: boolean }>(),
  { variant: 'card', shimmer: false, disabled: false },
)
const emit = defineEmits<{ 'update:open': [boolean] }>()
const id = useId()

function toggle() {
  if (!props.disabled) emit('update:open', !props.open)
}
</script>

<template>
  <div
    class="m3-ai-disclosure"
    :class="variant === 'card' ? 'overflow-hidden rounded-xl border border-outline-variant bg-surface-container-low' : ''"
  >
    <button
      type="button"
      class="m3-ai-disclosure__head relative flex w-full items-center gap-2 text-start outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
      :class="[
        variant === 'card' ? 'min-h-12 px-3' : 'min-h-10 rounded-full pe-2 ps-1 -ms-1 w-fit max-w-full',
        disabled ? 'cursor-default' : 'cursor-pointer',
      ]"
      :aria-expanded="open"
      :aria-controls="id"
      :disabled="disabled"
      @click="toggle"
    >
      <span class="pointer-events-none absolute inset-0 rounded-[inherit] bg-on-surface opacity-0 transition-opacity duration-150 m3-ai-disclosure__layer" aria-hidden="true" />
      <slot name="leading" />
      <span
        class="min-w-0 truncate"
        :class="[variant === 'card' ? 'flex-1 text-title-small text-on-surface' : 'text-label-large text-on-surface-variant', shimmer && 'm3-ai-shimmer']"
      >{{ label }}</span>
      <span v-if="meta" class="shrink-0 text-body-small tabular-nums text-on-surface-variant">{{ meta }}</span>
      <MIcon
        v-if="!disabled"
        name="expand_more"
        :size="20"
        class="shrink-0 text-on-surface-variant transition-transform duration-300"
        :class="open && 'rotate-180'"
      />
    </button>
    <MCollapse :id="id" :open="open">
      <div :class="variant === 'card' ? 'border-t border-outline-variant px-3 py-3' : 'mt-1 mb-2 border-s-2 border-outline-variant ps-4 ms-2'">
        <slot />
      </div>
    </MCollapse>
  </div>
</template>

<style>
.m3-ai-disclosure__head:not(:disabled):hover .m3-ai-disclosure__layer { opacity: 0.08; }
.m3-ai-disclosure__head:not(:disabled):active .m3-ai-disclosure__layer { opacity: 0.1; }

.m3-ai-shimmer {
  background: linear-gradient(90deg, var(--color-on-surface-variant) 0%, var(--color-on-surface-variant) 40%, var(--color-on-surface) 50%, var(--color-on-surface-variant) 60%, var(--color-on-surface-variant) 100%);
  background-size: 300% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: m3-ai-shimmer 2s linear infinite;
}
@keyframes m3-ai-shimmer {
  from { background-position: 100% 0; }
  to { background-position: 0% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .m3-ai-shimmer { animation: none; color: var(--color-on-surface-variant); background: none; }
}
:root[data-m3-motion='reduce'] .m3-ai-shimmer { animation: none; color: var(--color-on-surface-variant); background: none; }
</style>

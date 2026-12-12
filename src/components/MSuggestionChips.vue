<script lang="ts">
/** A prompt suggestion: plain text, or a label with the prompt it sends and an icon */
export type PromptSuggestion = string | { label: string; value?: string; icon?: string }
</script>

<script setup lang="ts">
/**
 * A row of prompt suggestions (M3 suggestion chips): one line that scrolls sideways, or wrapped onto as many lines as
 * it needs. Choosing one emits `select` with its prompt. Not an M3 component as a whole (the chips are).
 *
 * @slot chip Replaces a chip's content; `suggestion`, `label`, `index`
 * @event select A suggestion was chosen: its prompt (`value`, or the label) and the item
 */
import { computed } from 'vue'
import MChip from './MChip.vue'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /** The suggestions */
    suggestions: PromptSuggestion[]
    /** One scrolling line (default), or wrapped lines */
    layout?: 'scroll' | 'wrap'
    /** Elevated chips (for over images or busy surfaces) instead of outlined */
    elevated?: boolean
    /** Disables every chip */
    disabled?: boolean
    /** The group's accessible name (default: the locale's `aiSuggestions`) */
    label?: string
  }>(),
  { layout: 'scroll', elevated: false, disabled: false },
)

const emit = defineEmits<{ select: [value: string, suggestion: PromptSuggestion] }>()
const t = useLocale()

const items = computed(() =>
  props.suggestions.map((s) => (typeof s === 'string' ? { label: s, value: s, icon: undefined } : { label: s.label, value: s.value ?? s.label, icon: s.icon })),
)
</script>

<template>
  <div
    class="m3-suggestion-chips"
    :class="layout === 'wrap' ? 'm3-suggestion-chips--wrap' : 'm3-suggestion-chips--scroll'"
    role="group"
    :aria-label="label ?? t.aiSuggestions"
  >
    <MChip
      v-for="(item, i) in items"
      :key="i"
      type="suggestion"
      clickable
      :icon="item.icon"
      :elevated="elevated"
      :disabled="disabled"
      class="shrink-0"
      @click="emit('select', item.value, suggestions[i]!)"
    >
      <slot name="chip" :suggestion="suggestions[i]" :label="item.label" :index="i">{{ item.label }}</slot>
    </MChip>
  </div>
</template>

<style>
@layer base {
  .m3-suggestion-chips {
    display: flex;
    gap: 8px;
  }
  .m3-suggestion-chips--wrap {
    flex-wrap: wrap;
  }
  .m3-suggestion-chips--scroll {
    overflow-x: auto;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
    /* room for elevated chips' shadow and the focus ring, which overflow would clip */
    padding-block: 4px;
  }
  .m3-suggestion-chips--scroll::-webkit-scrollbar {
    display: none;
  }
}
</style>

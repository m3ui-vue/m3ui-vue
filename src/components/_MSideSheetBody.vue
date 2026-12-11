<script setup lang="ts">
// MSideSheet's header, scrolling content and actions, shared by its modal and standard variants
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'

defineProps<{
  title?: string
  titleId: string
  /** The content leaves horizontal moves to the sheet's drag */
  panY?: boolean
  /** Shows the close button */
  closable?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const locale = useLocale()
</script>

<template>
  <!-- Header: the headline in title-large, a standard icon button to close (M3 side sheet anatomy) -->
  <div v-if="title || $slots.header" class="flex shrink-0 items-center justify-between gap-2 border-b border-outline-variant py-3 ps-6 pe-3">
    <div :id="titleId" class="min-w-0">
      <slot name="header">
        <h2 class="text-title-large text-on-surface">{{ title }}</h2>
      </slot>
    </div>
    <MIconButton v-if="closable" data-sheet-close icon="close" :label="locale.close" @click="emit('close')" />
  </div>

  <!-- Content -->
  <div class="flex-1 overflow-y-auto px-6 py-4" :class="panY ? 'touch-pan-y' : ''">
    <slot />
  </div>

  <!-- Actions -->
  <div v-if="$slots.actions" class="shrink-0 border-t border-outline-variant px-6 py-4">
    <slot name="actions" />
  </div>
</template>

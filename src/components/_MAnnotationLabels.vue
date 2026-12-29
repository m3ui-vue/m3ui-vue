<script setup lang="ts">
/**
 * MTextAnnotator's row of labels (internal): over the text (a legend, and the brush), in the picker on a selection and
 * in the popover of an annotation.
 */
import { colorOf } from '../composables/_colorRole'

defineProps<{
  labels: { id: string; name: string; color: string; key?: string; description?: string }[]
  /** The pressed one */
  active?: string | null
  /** Names and colors only, nothing to press */
  still?: boolean
}>()
const emit = defineEmits<{ pick: [id: string] }>()
</script>

<template>
  <div class="flex flex-wrap gap-1.5">
    <component
      :is="still ? 'span' : 'button'"
      v-for="l in labels"
      :key="l.id"
      v-bind="still ? {} : { type: 'button', 'aria-pressed': l.id === active, 'aria-keyshortcuts': l.key }"
      :title="l.description"
      class="flex min-h-8 items-center gap-2 rounded-sm px-2.5 text-label-large text-on-surface outline-offset-2 focus-visible:outline-2 focus-visible:outline-secondary"
      :class="still ? '' : 'cursor-pointer pointer-coarse:min-h-11'"
      :style="{
        backgroundColor: `color-mix(in srgb, ${colorOf(l.color)} ${l.id === active ? 38 : 14}%, transparent)`,
        boxShadow: l.id === active ? `inset 0 0 0 2px ${colorOf(l.color)}` : undefined,
      }"
      @click="still || emit('pick', l.id)"
    >
      <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: colorOf(l.color) }" />
      {{ l.name }}
      <kbd v-if="l.key && !still" class="font-mono text-label-small text-on-surface-variant pointer-coarse:hidden">{{ l.key.toUpperCase() }}</kbd>
    </component>
  </div>
</template>

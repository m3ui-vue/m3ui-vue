<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the selected values of MMultiSelect / MMultiAutocomplete as chips, the
 * first `max` of them plus a "+N" (its tooltip lists the rest) that expands to all, and back.
 */
import { computed, ref } from 'vue'
import MIcon from './MIcon.vue'
import { vTooltip } from '../directives/vTooltip'
import { vOverflowTitle } from '../composables/_fieldLayout'
import { useLocale } from '../composables/useLocale'

const props = defineProps<{
  /** The selected values, in order */
  values: unknown[]
  /** A value's label */
  labelOf: (value: unknown) => string
  max: number
  disabled: boolean
}>()
const emit = defineEmits<{ remove: [value: unknown] }>()

const locale = useLocale()
const expanded = ref(false)
const overflowCount = computed(() => Math.max(0, props.values.length - props.max))
const chips = computed(() => {
  const all = props.values.map((value) => ({ value, label: props.labelOf(value) }))
  return expanded.value ? all : all.slice(0, props.max)
})
const overflowLabels = computed(() => props.values.slice(props.max).map(props.labelOf).join(', '))
</script>

<template>
  <span
    v-for="(chip, i) in chips"
    :key="i"
    class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-label-small"
    :class="disabled ? 'bg-on-surface/12 text-on-surface/38' : 'bg-secondary-container text-on-secondary-container'"
  >
    <span v-overflow-title class="min-w-0 truncate">{{ chip.label }}</span>
    <button
      v-if="!disabled"
      :aria-label="`${locale.remove} ${chip.label}`"
      type="button"
      class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full hover:bg-on-secondary-container/8"
      @click.stop="emit('remove', chip.value)"
    >
      <MIcon name="close" :size="12" />
    </button>
  </span>
  <span
    v-if="overflowCount > 0 && !expanded"
    v-tooltip="overflowLabels"
    class="cursor-pointer rounded-full bg-surface-container-high px-2 py-0.5 text-label-small text-on-surface-variant transition-colors hover:bg-on-surface/8"
    @click.stop="expanded = true"
  >
    +{{ overflowCount }}
  </span>
  <span
    v-if="expanded && values.length > max"
    class="cursor-pointer rounded-full bg-surface-container-high px-2 py-0.5 text-label-small text-on-surface-variant transition-colors hover:bg-on-surface/8"
    @click.stop="expanded = false"
  >
    <MIcon name="unfold_less" :size="14" />
  </span>
</template>

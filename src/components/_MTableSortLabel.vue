<script setup lang="ts">
// A column header's label with its sort indicator, shared by MTable, MDataTable and MVirtualTable. Standard: the
// label plus an arrow. Expressive: the sorted column's label sits in a SecondaryContainer pill and its arrow turns
// over between ascending and descending (see _tableStyle.ts).
import { computed } from 'vue'
import MIcon from './MIcon.vue'
import { isExpressiveTable, type TableVariant } from '../composables/_tableStyle'

const props = defineProps<{
  label: string
  sortable?: boolean
  /** This column's sort direction, '' when it isn't the sorted one */
  dir?: 'asc' | 'desc' | ''
  variant?: TableVariant
}>()

const expressive = computed(() => isExpressiveTable(props.variant))
</script>

<template>
  <span
    v-if="expressive"
    class="-mx-2.5 -my-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors duration-150"
    :class="dir ? 'bg-secondary-container text-on-secondary-container' : sortable && 'hover:bg-on-surface/8 hover:text-on-surface'"
  >
    {{ label }}
    <span v-if="sortable" class="inline-flex">
      <MIcon
        v-if="dir"
        name="arrow_upward"
        :size="16"
        class="transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
        :class="dir === 'desc' && 'rotate-180'"
      />
      <MIcon v-else name="unfold_more" :size="16" class="opacity-40" />
    </span>
  </span>
  <span v-else class="inline-flex items-center gap-1">
    {{ label }}
    <span v-if="sortable" class="inline-flex">
      <MIcon v-if="dir === 'asc'" name="arrow_upward" :size="14" class="text-primary" />
      <MIcon v-else-if="dir === 'desc'" name="arrow_downward" :size="14" class="text-primary" />
      <MIcon v-else name="unfold_more" :size="14" class="opacity-30" />
    </span>
  </span>
</template>

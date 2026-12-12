<script setup lang="ts">
/**
 * The trailing end of the select family's fields (internal, not exported): MSelect, MMultiSelect, MAutocomplete,
 * MMultiAutocomplete, MCascader and MTreeSelect. Compose's trailing slot: 48dp boxes flush with the end edge (see
 * _fieldLayout's FIELD_TRAILING): the clear button, then the arrow (ExposedDropdownMenuDefaults.TrailingIcon, 12dp
 * from the edge), turned while the list is open. A chip field (`top`) keeps them on its first row.
 */
import MIcon from './MIcon.vue'
import { FIELD_ICON_BOX, FIELD_TRAILING, FIELD_TRAILING_TOP } from '../composables/_fieldLayout'

defineProps<{
  /** Shows the clear button (emits `clear`) */
  clearable?: boolean
  clearLabel: string
  /** The list is open: the arrow points up */
  open?: boolean
  disabled?: boolean
  /** On the first row of a field that grows (chips) instead of centered */
  top?: boolean
}>()

const emit = defineEmits<{ clear: [] }>()
</script>

<template>
  <div :class="top ? FIELD_TRAILING_TOP : FIELD_TRAILING">
    <span v-if="clearable" :class="FIELD_ICON_BOX">
      <button
        :aria-label="clearLabel"
        type="button"
        class="pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
        @click.stop="emit('clear')"
      >
        <MIcon name="close" :size="18" />
      </button>
    </span>
    <span :class="FIELD_ICON_BOX">
      <MIcon
        name="arrow_drop_down"
        :size="24"
        class="transition-transform duration-200"
        :class="[open ? 'rotate-180' : '', disabled ? 'text-on-surface/38' : 'text-on-surface-variant']"
      />
    </span>
  </div>
</template>

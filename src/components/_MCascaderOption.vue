<script setup lang="ts">
/*
 * Internal (not exported from index.ts): one option of an MCascader column (or of its search results). The select
 * family's menu row: in a multiple choice a tri-state checkbox (clickable on its own: the row's click opens a branch),
 * the option's icon, the label (or a search result's path with the matches in bold), a check on the selected option,
 * and on a branch the chevron toward the next column (mirrored right to left) or, while its children load, a small
 * spinner. On the active path the row takes `secondary-container`; the selected option the family's selected look.
 * The role, id, aria and row events come from the parent as attrs.
 */
import { computed } from 'vue'
import MIcon from './MIcon.vue'
import MCheckbox from './MCheckbox.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'

const props = defineProps<{
  label: string
  /** A search result: the path's text in pieces, the matching ones in bold */
  segments?: ReadonlyArray<{ text: string; mark?: boolean }>
  icon?: string
  /** Has children, or may load some: the chevron */
  branch: boolean
  loading: boolean
  /** Several can be checked: a checkbox */
  multiple: boolean
  check: 'on' | 'off' | 'mixed'
  /** Single choice: the option v-model holds */
  selected: boolean
  /** On the active path (its column's open option) */
  inPath: boolean
  disabled: boolean
  /** The keyboard's active option: the focus ring of a menu item */
  active: boolean
  expressive: boolean
  loadingLabel: string
}>()

const emit = defineEmits<{ check: [] }>()

const rowClass = computed(() => {
  const look = props.selected
    ? props.expressive ? 'bg-tertiary-container text-on-tertiary-container' : 'bg-secondary-container text-on-secondary-container font-medium'
    : props.inPath ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface'
  return [
    'relative flex min-h-11 items-center gap-2 py-2.5 text-body-large outline-none select-none',
    'transition-[border-radius,background-color,color] duration-200',
    'before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-current before:transition-opacity',
    props.expressive ? `mx-1 ps-4 pe-2 ${props.selected || props.inPath ? 'rounded-md' : 'rounded-xs'}` : 'ps-3 pe-2',
    look,
    props.disabled ? 'cursor-not-allowed opacity-38 before:opacity-0' : 'cursor-pointer before:opacity-0 hover:before:opacity-8',
    props.active ? 'outline-3 outline-solid outline-secondary -outline-offset-3' : '',
  ]
})
</script>

<template>
  <div :class="rowClass" :aria-busy="loading || undefined">
    <!-- Only the look of a checkbox (the option is what's read): a click on it checks, a click on the row opens a branch -->
    <span
      v-if="multiple"
      class="-my-1 -ms-1 flex size-8 shrink-0 items-center justify-center rounded-full"
      :class="disabled ? '' : 'hover:bg-on-surface/8'"
      aria-hidden="true"
      data-cascader-check
      @click.stop="!disabled && emit('check')"
    >
      <span inert class="pointer-events-none flex">
        <MCheckbox :model-value="check === 'on'" :indeterminate="check === 'mixed'" :disabled="disabled" />
      </span>
    </span>
    <MIcon v-if="icon" :name="icon" :size="20" class="shrink-0" :class="selected || inPath ? '' : 'text-on-surface-variant'" />
    <span class="min-w-0 flex-1 truncate">
      <slot>
        <template v-if="segments">
          <template v-for="(s, i) in segments" :key="i"><mark v-if="s.mark" class="bg-transparent font-bold text-inherit">{{ s.text }}</mark><template v-else>{{ s.text }}</template></template>
        </template>
        <template v-else>{{ label }}</template>
      </slot>
    </span>
    <MIcon v-if="selected && !multiple" name="check" :size="20" class="shrink-0" />
    <span v-if="branch || loading" class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
      <MCircleProgressBar v-if="loading" indeterminate variant="circle" :size="16" :thickness="2" :gap-size="2" :aria-label="loadingLabel" />
      <MIcon v-else name="chevron_right" :size="20" :class="selected || inPath ? '' : 'text-on-surface-variant'" />
    </span>
  </div>
</template>

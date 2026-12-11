<script setup lang="ts">
/*
 * Internal (not exported from index.ts): one node of MTreeSelect's list, a `treeitem` of a flat tree (its place
 * given by aria-level / aria-posinset / aria-setsize, so the keyboard's aria-activedescendant points at a row and not
 * at a whole subtree). Indented by its depth; the chevron (MTree's: `chevron_right` turning a quarter) or, while its
 * children load, a small spinner; in a multiple choice a tri-state checkbox, only a look (the row is what's read and
 * clicked); the item's icon; the label with the search match in bold. The parent handles the clicks.
 */
import { computed } from 'vue'
import MIcon from './MIcon.vue'
import MCheckbox from './MCheckbox.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import { selectOptionClasses } from '../composables/_selectMenuStyle'

const props = defineProps<{
  label: string
  icon?: string
  depth: number
  posinset: number
  setsize: number
  /** Has children, or may load some */
  expandable: boolean
  expanded: boolean
  loading: boolean
  /** Several can be checked: a checkbox, aria-checked */
  multiple: boolean
  /** Single choice: the selected node */
  selected: boolean
  /** Multiple choice: its checkbox */
  check: 'on' | 'off' | 'mixed'
  disabled: boolean
  /** The keyboard's active row: the focus ring of a menu item */
  active: boolean
  expressive: boolean
  /** The search text, shown in bold where the label contains it */
  query: string
  expandLabel: string
  collapseLabel: string
  loadingLabel: string
}>()

const emit = defineEmits<{ toggle: [] }>()

const parts = computed(() => {
  const q = props.query.trim()
  if (!q) return null
  const i = props.label.toLocaleLowerCase().indexOf(q.toLocaleLowerCase())
  if (i < 0) return null
  return [props.label.slice(0, i), props.label.slice(i, i + q.length), props.label.slice(i + q.length)] as const
})

const rowClass = computed(() => {
  const ring = props.active ? 'outline-3 outline-solid outline-secondary -outline-offset-3' : ''
  if (props.expressive) {
    const on = !props.multiple && props.selected
    return [selectOptionClasses({ on, disabled: props.disabled }), on ? 'rounded-md' : 'rounded-xs', ring]
  }
  return [
    'flex min-h-11 items-center gap-2 pe-4 py-2 text-body-large transition-colors',
    props.disabled ? 'cursor-not-allowed opacity-38 text-on-surface' : 'cursor-pointer text-on-surface hover:bg-on-surface/8',
    !props.multiple && props.selected ? 'bg-secondary-container text-on-secondary-container font-medium' : '',
    ring,
  ]
})
</script>

<template>
  <div
    role="treeitem"
    :aria-level="depth + 1"
    :aria-posinset="posinset"
    :aria-setsize="setsize"
    :aria-expanded="expandable ? expanded : undefined"
    :aria-selected="multiple ? undefined : selected"
    :aria-checked="multiple ? (check === 'mixed' ? 'mixed' : check === 'on') : undefined"
    :aria-disabled="disabled || undefined"
    :aria-busy="loading || undefined"
    :class="rowClass"
    :style="{ paddingInlineStart: `${8 + depth * 24}px` }"
  >
    <!-- The chevron: a click target only (the keyboard expands with Right / Left), so not a button of its own -->
    <span
      class="flex size-6 shrink-0 items-center justify-center rounded-full"
      :class="expandable && !loading ? 'hover:bg-on-surface/8' : ''"
      :title="expandable && !loading ? (expanded ? collapseLabel : expandLabel) : undefined"
      aria-hidden="true"
      data-tree-select-toggle
      @click.stop="expandable && !loading && emit('toggle')"
    >
      <MCircleProgressBar v-if="loading" indeterminate variant="circle" :size="16" :thickness="2" :gap-size="2" :aria-label="loadingLabel" />
      <MIcon
        v-else-if="expandable"
        name="chevron_right"
        :size="20"
        class="text-on-surface-variant transition-transform duration-200"
        :class="expanded ? 'rotate-90 m3-rtl:-rotate-90' : ''"
      />
    </span>
    <!-- Only the look of a checkbox: the row is what's focused, read and clicked -->
    <span v-if="multiple" inert class="pointer-events-none flex size-6 shrink-0 items-center justify-center">
      <MCheckbox :model-value="check === 'on'" :indeterminate="check === 'mixed'" :disabled="disabled" />
    </span>
    <MIcon v-if="icon" :name="icon" :size="20" class="shrink-0" :class="!multiple && selected ? '' : 'text-on-surface-variant'" />
    <span class="min-w-0 flex-1 truncate">
      <slot>
        <template v-if="parts">{{ parts[0] }}<mark class="bg-transparent font-bold text-inherit">{{ parts[1] }}</mark>{{ parts[2] }}</template>
        <template v-else>{{ label }}</template>
      </slot>
    </span>
    <MIcon v-if="!multiple && selected" name="check" :size="20" class="shrink-0" />
  </div>
</template>

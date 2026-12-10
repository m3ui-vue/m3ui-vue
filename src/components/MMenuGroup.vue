<script setup lang="ts">
/**
 * A group of items in an MMenu or MContextMenu, Compose's DropdownMenuGroup: an optional title over a divider
 * (MenuDefaults.DropdownMenuGroupLabel), then its items. In an expressive menu each group is its own rounded box,
 * like a `<MMenuDivider gap />` split. With `v-model` its items that have a `value` become one choice
 * (SelectableDropdownMenuItem), or with `multiple` each an on/off setting kept in an array
 * (CheckableDropdownMenuItem). It can also hold anything else (icon buttons, chips, a slider): it then just gives
 * them the group's box.
 *
 * @slot default The group's items or content
 * @slot title Replaces the title text
 */
import { computed, inject, provide } from 'vue'

const props = withDefaults(defineProps<{
  /** Text over the group, with a divider under it */
  title?: string
  /**
   * The value of the chosen item (one choice), or with `multiple` the values of the checked ones. Leave unset
   * and the items work on their own (`selected`, `v-model:checked`)
   */
  modelValue?: unknown
  /** Each item with a `value` is an on/off setting and `modelValue` an array */
  multiple?: boolean
}>(), { modelValue: undefined, multiple: false })

const emit = defineEmits<{ 'update:modelValue': [unknown] }>()

const menuColor = inject<{ value: 'standard' | 'vibrant' } | null>('m-menu-color', null)
const titleClass = computed(() => (menuColor?.value === 'vibrant' ? 'text-on-tertiary-container' : 'text-on-surface'))

const values = () => (Array.isArray(props.modelValue) ? props.modelValue : [])

provide('m-menu-group', {
  bound: () => props.modelValue !== undefined,
  multiple: () => props.multiple,
  isOn: (v: unknown) => (props.multiple ? values().includes(v) : props.modelValue === v),
  pick(v: unknown) {
    if (!props.multiple) return emit('update:modelValue', v)
    const list = values()
    emit('update:modelValue', list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  },
})
</script>

<template>
  <div role="group" :aria-label="title || undefined" data-m3-menu-group-content>
    <template v-if="title || $slots.title">
      <!-- DropdownMenuGroupLabel: labelLarge, 32dp tall, 12dp in at the start and 4dp at the end; the divider
           12dp in from the sides with 2dp above and below (HorizontalDividerPadding) -->
      <div class="flex min-h-8 items-center ps-3 pe-1 text-label-large font-medium" :class="titleClass" aria-hidden="true">
        <slot name="title">{{ title }}</slot>
      </div>
      <hr class="mx-3 my-0.5 border-outline-variant" />
    </template>
    <slot />
  </div>
</template>

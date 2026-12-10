<script setup lang="ts" generic="T extends AppBarRowItem = AppBarRowItem">
/**
 * A column of app bar actions that collapses what doesn't fit its height into a ⋮ overflow menu (M3 Expressive
 * `AppBarColumn`), for a vertical toolbar or a rail. MAppBarRow stacked top to bottom: same items, slots and events.
 *
 * @slot item Draws a `custom` item in the column. Props: `{ item }`.
 * @slot menu-item Draws a `custom` item in the overflow menu. Props: `{ item, close }`.
 * @event click Emitted with the item on a click, in the column or in the menu.
 * @event toggle Emitted with the item and its new state when a toggle item is flipped.
 */
import MAppBarRow, { type AppBarRowItem } from './MAppBarRow.vue'

defineProps<{
  /** The actions, in order of importance: the first ones stay in the column */
  items: T[]
  /** Most items shown before the rest go into the menu (at most `maxItemCount - 1` with more items than this) */
  maxItemCount?: number
  /** Accessible name and tooltip of the ⋮ button — defaults to the locale's `moreOptions` */
  overflowLabel?: string
}>()
const emit = defineEmits<{ click: [item: T]; toggle: [item: T, checked: boolean] }>()
defineSlots<{
  item?(props: { item: T }): unknown
  'menu-item'?(props: { item: T; close: () => void }): unknown
}>()
</script>

<template>
  <MAppBarRow
    :items="items"
    :max-item-count="maxItemCount"
    :overflow-label="overflowLabel"
    vertical
    @click="(item) => emit('click', item as T)"
    @toggle="(item, checked) => emit('toggle', item as T, checked)"
  >
    <template v-if="$slots.item" #item="{ item }"><slot name="item" :item="item as T" /></template>
    <template v-if="$slots['menu-item']" #menu-item="{ item, close }"><slot name="menu-item" :item="item as T" :close="close" /></template>
  </MAppBarRow>
</template>

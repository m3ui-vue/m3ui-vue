<script setup lang="ts">
/**
 * M3's classic 80dp bottom navigation bar (Compose's NavigationBar): 3 to 5 destinations, each an icon in a pill
 * indicator over its label, with badges, links (`to`) and disabled items. The selected item's indicator grows
 * and fades in on a spring, as in Compose.
 *
 * @event update:modelValue Emitted when an item is clicked — powers v-model
 */
import MNavBarItem from './_MNavBarItem.vue'
import type { ItemLink } from '../composables/_useItemLink'
import { containerColorStyle } from '../composables/_colorRole'

export interface NavBarItem {
  value: string | number
  label: string
  icon: string
  /** Icon shown while the item is selected (Compose's samples swap to a filled icon); defaults to `icon` */
  selectedIcon?: string
  /** Plus, not in Compose: overrides the component's `fillSelected` for this item */
  fillSelected?: boolean
  badge?: number
  badgeDot?: boolean
  /** Not selectable: icon and label at 38% of the unselected color, no hover. */
  disabled?: boolean
  /** Makes the item a link: a vue-router location (rendered as RouterLink), or a URL without vue-router. */
  to?: ItemLink
}

const props = withDefaults(defineProps<{
  /** Active item value, v-model */
  modelValue: string | number
  /** Array of nav bar items (see `NavBarItem`) */
  items: NavBarItem[]
  /**
   * Show every item's label. When false only the selected item shows its label, and the icon slides up to make
   * room for it (Compose's `alwaysShowLabel`); unselected items stay labelled for assistive technology
   */
  alwaysShowLabel?: boolean
  /**
   * Pads the bar by the bottom and side safe areas (gesture bar, notch), as Compose's `windowInsets` does, when the
   * page draws under them (viewport-fit=cover, Capacitor). Turn it off for a bar that doesn't sit at the bottom of the screen
   */
  safeArea?: boolean
  /**
   * Draw the selected item's `icon` filled (the Material Symbols FILL axis, eased in over 200ms) instead of naming
   * a second `selectedIcon`. A plus, not in Compose (its samples swap to a filled icon). An item's `selectedIcon`
   * wins; an item's own `fillSelected` overrides this
   */
  fillSelected?: boolean
  /**
   * Container color, as Compose's `containerColor`: an M3 role (`surface-container-high`) or any CSS color
   * (`transparent` for none). Defaults to surface-container
   */
  containerColor?: string
  /**
   * Content color (Compose's `contentColor`): the text color and `--m3-content-color` inside the bar. Defaults
   * to the role that goes on `containerColor` (`contentColorFor`); the items keep their own item colors
   */
  contentColor?: string
}>(), { alwaysShowLabel: true, safeArea: true, fillSelected: false })

defineEmits<{ 'update:modelValue': [string | number] }>()
</script>

<template>
  <!-- NavigationBar: a SurfaceContainer surface with no elevation (NavigationBarDefaults.Elevation = Level0) and no
       divider; items 8dp apart (NavigationBarItemHorizontalPadding). The safe area adds to the 80dp height: the
       items keep their size above it -->
  <nav
    class="flex w-full items-center gap-2 bg-surface-container"
    :style="containerColorStyle(props.containerColor, props.contentColor)"
    :class="safeArea ? 'h-[calc(5rem+var(--m3-safe-bottom))] pb-(--m3-safe-bottom) ps-(--m3-safe-start) pe-(--m3-safe-end)' : 'h-20'"
  >
    <MNavBarItem
      v-for="item in items"
      :key="item.value"
      :item="item"
      :selected="item.value === modelValue"
      variant="bar"
      :always-show-label="alwaysShowLabel"
      :fill-selected="fillSelected"
      @select="$emit('update:modelValue', item.value)"
    />
  </nav>
</template>

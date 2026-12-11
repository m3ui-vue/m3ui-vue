<script setup lang="ts">
/**
 * M3 Expressive's shorter navigation bar (64dp, vs. MNavigationBar's classic 80dp) — a genuinely separate
 * component, not just a size variant.
 *
 * @event update:modelValue Emitted when an item is clicked — powers v-model
 */
import { computed } from 'vue'
import MNavBarItem from './_MNavBarItem.vue'
import type { ItemLink } from '../composables/_useItemLink'
import { containerColorStyle } from '../composables/_colorRole'

export interface ShortNavBarItem {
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

const props = withDefaults(
  defineProps<{
    /** Active item value, v-model */
    modelValue: string | number
    /** Array of nav bar items (see `ShortNavBarItem`) */
    items: ShortNavBarItem[]
    /**
     * 'equal' fills the bar edge to edge (small screens); 'centered' groups items toward the middle instead,
     * recommended for medium/landscape screens
     */
    // 'equal' (ShortNavigationBarArrangement.EqualWeight): items evenly fill the bar — recommended
    // for small-width screens. 'centered' (.Centered): items are grouped toward the center instead
    // of stretching edge to edge — recommended for medium-width screens, paired with iconPosition
    // 'start'. Real Compose computes this via a custom MeasurePolicy at layout time; ported here as
    // the same closed-form percentage formula (calculateCenteredContentHorizontalPadding), since it
    // only ever depends on the item count, not on measured content size.
    arrangement?: 'equal' | 'centered'
    /**
     * 'top' stacks the icon above the label; 'start' places it beside the label in one wider pill — typically
     * paired with arrangement='centered'
     */
    // NavigationItemIconPosition — 'top' stacks icon above label (ShortNavigationBarItem's
    //  default); 'start' places the icon beside the label inside a single wider pill, meant for
    //  the 'centered' arrangement on wider/landscape layouts.
    iconPosition?: 'top' | 'start'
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
  }>(),
  {
    arrangement: 'equal',
    iconPosition: 'top',
    safeArea: true,
    fillSelected: false,
  },
)

defineEmits<{ 'update:modelValue': [string | number] }>()

// calculateCenteredContentHorizontalPadding: 3 items -> 20% each side, 4 -> 15%, 5 -> 10%,
// 6 -> 5%, 7+ -> 0. Matches the real formula verbatim: ((100 - 10*(n+3)) / 2) / 100.
const centeredPadding = computed(() => {
  const n = props.items.length
  if (props.arrangement !== 'centered' || n > 6) return 0
  return ((100 - 10 * (n + 3)) / 2)
})
// The inline padding replaces the class's side safe areas, so it adds them itself
const centeredStyle = computed(() => {
  const side = (inset: string) => props.safeArea
    ? `calc(${centeredPadding.value}% + var(${inset}))`
    : `${centeredPadding.value}%`
  return { paddingLeft: side('--m3-safe-left'), paddingRight: side('--m3-safe-right') }
})
</script>

<template>
  <!-- ShortNavigationBar: a SurfaceContainer surface with no elevation and no divider -->
  <nav
    class="flex w-full items-center bg-surface-container"
    :class="safeArea ? 'h-[calc(4rem+var(--m3-safe-bottom))] pb-(--m3-safe-bottom) ps-(--m3-safe-start) pe-(--m3-safe-end)' : 'h-16'"
    :style="[containerColorStyle(containerColor, contentColor), arrangement === 'centered' ? centeredStyle : {}]"
  >
    <!-- Top: 56x32dp pill above the label. Start: one 40dp pill hugging icon + label with 16dp sides
         (ActiveIndicatorLeadingSpace/TrailingSpace), its label in the icon's color -->
    <MNavBarItem
      v-for="item in items"
      :key="item.value"
      :item="item"
      :selected="item.value === modelValue"
      variant="short"
      :icon-position="iconPosition"
      :fill-selected="fillSelected"
      @select="$emit('update:modelValue', item.value)"
    />
  </nav>
</template>

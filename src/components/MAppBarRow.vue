<script lang="ts">
/** An item of MAppBarRow / MAppBarColumn: Compose's `clickableItem`, `toggleableItem` (with `checked`) or `customItem` */
export interface AppBarRowItem {
  /** Keeps the item's identity when the list changes (default: its index) */
  key?: string | number
  /** Material Symbol of its icon button */
  icon?: string
  /** Its tooltip and accessible name in the bar, and its text in the overflow menu */
  label: string
  disabled?: boolean
  /** Called on a click, in the bar or in the menu */
  onClick?: () => void
  /** Makes it a toggle (an icon toggle button; a checkable item in the menu) */
  checked?: boolean
  /** Called with the new state when the toggle is flipped */
  onCheckedChange?: (checked: boolean) => void
  /** Drawn by the `#item` slot in the bar and the `#menu-item` slot in the menu */
  custom?: boolean
}
</script>

<script setup lang="ts" generic="T extends AppBarRowItem = AppBarRowItem">
/**
 * A row of app bar actions that collapses what doesn't fit into a ⋮ overflow menu (M3 Expressive `AppBarRow`).
 * Put it in an app bar's or toolbar's actions slot. Items show in order as icon buttons with a tooltip while they
 * fit (and up to `maxItemCount`); the rest go into the menu, by label. Its width is what the bar leaves it: inside
 * a box that sizes to its content (a floating toolbar), give that box a width or a max-width.
 *
 * @slot item Draws a `custom` item in the bar. Props: `{ item }`.
 * @slot menu-item Draws a `custom` item in the overflow menu. Props: `{ item, close }`.
 * @event click Emitted with the item on a click, in the bar or in the menu.
 * @event toggle Emitted with the item and its new state when a toggle item is flipped.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import MMenu from './MMenu.vue'
import MMenuItem from './MMenuItem.vue'
import { vTooltip } from '../directives/vTooltip'
import { useLocale } from '../composables/useLocale'
import { overflowFit } from '../composables/_overflowFit'

const props = withDefaults(defineProps<{
  /** The actions, in order of importance: the first ones stay in the bar */
  items: T[]
  /**
   * Most items shown in the bar before the rest go into the menu. With more items than this, at most
   * `maxItemCount - 1` show, the last place going to the ⋮ button
   */
  maxItemCount?: number
  /** Stacks them top to bottom (MAppBarColumn), the menu collapsing what doesn't fit the height */
  vertical?: boolean
  /** Accessible name and tooltip of the ⋮ button — defaults to the locale's `moreOptions` */
  overflowLabel?: string
}>(), { maxItemCount: Infinity, vertical: false })

const emit = defineEmits<{ click: [item: T]; toggle: [item: T, checked: boolean] }>()
defineSlots<{
  item?(props: { item: T }): unknown
  'menu-item'?(props: { item: T; close: () => void }): unknown
}>()

const t = useLocale()
const rootEl = ref<HTMLElement | null>(null)
const indicatorEl = ref<HTMLElement | null>(null)
const itemEls: HTMLElement[] = []
const visibleCount = ref(props.items.length)
/** The room the row asks for along its axis: every item's, or what maxItemCount lets it show */
const fullSize = ref<number | null>(null)

const keyOf = (item: T, i: number) => item.key ?? i
const overflowing = computed(() => visibleCount.value < props.items.length)
const hiddenItems = computed(() => props.items.slice(visibleCount.value))

const sizeOf = (el: HTMLElement) => (props.vertical ? el.offsetHeight : el.offsetWidth)

// Measures every item (the hidden ones too: they're laid out out of the flow) and fits them in the room the row
// has, as Compose's OverflowMeasurePolicy
function fit() {
  const root = rootEl.value
  if (!root) return
  const sizes = props.items.map((_, i) => (itemEls[i] ? sizeOf(itemEls[i]!) : 0))
  const available = props.vertical ? root.clientHeight : root.clientWidth
  const indicator = indicatorEl.value ? sizeOf(indicatorEl.value) : 0
  // The most it can ever show: every item, or with more than maxItemCount, maxItemCount - 1 of them and the ⋮
  // (asking for the rest's room too would take it from the bar's title)
  const capped = props.items.length > props.maxItemCount
  fullSize.value = capped
    ? sizes.slice(0, Math.max(0, props.maxItemCount - 1)).reduce((a, b) => a + b, 0) + indicator
    : sizes.reduce((a, b) => a + b, 0)
  visibleCount.value = overflowFit(sizes, available, indicator, props.maxItemCount)
}

let observer: ResizeObserver | null = null
function observe() {
  if (!observer) return
  observer.disconnect()
  if (rootEl.value) observer.observe(rootEl.value)
  if (indicatorEl.value) observer.observe(indicatorEl.value)
  itemEls.slice(0, props.items.length).forEach((el) => el && observer!.observe(el))
}
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(() => fit())
  observe()
  fit()
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => [props.items.length, props.items.map((it, i) => keyOf(it, i)).join('|'), props.maxItemCount, props.vertical], async () => {
  await nextTick()
  observe()
  fit()
})

// The row asks for every item's room and shrinks (flex, max-width) to what its bar gives it
const rootStyle = computed(() => {
  if (fullSize.value == null) return undefined
  return props.vertical ? { height: `${fullSize.value}px`, maxHeight: '100%' } : { width: `${fullSize.value}px`, maxWidth: '100%' }
})

function click(item: T) {
  item.onClick?.()
  emit('click', item)
}
function toggle(item: T, checked: boolean) {
  item.onCheckedChange?.(checked)
  emit('toggle', item, checked)
}
</script>

<template>
  <div ref="rootEl" class="m3-app-bar-row" :class="{ 'm3-app-bar-row--vertical': vertical }" :style="rootStyle">
    <div
      v-for="(item, i) in items"
      :key="keyOf(item, i)"
      :ref="(el) => { itemEls[i] = el as HTMLElement }"
      class="m3-app-bar-row-item"
      :class="{ 'm3-app-bar-row-hidden': i >= visibleCount }"
      :inert="i >= visibleCount || undefined"
      :aria-hidden="i >= visibleCount || undefined"
    >
      <slot v-if="item.custom" name="item" :item="item" />
      <MIconButton
        v-else-if="item.checked !== undefined"
        v-tooltip="item.label"
        :icon="item.icon ?? 'more_horiz'"
        :label="item.label"
        :checked="item.checked"
        :disabled="item.disabled"
        @update:checked="toggle(item, $event)"
      />
      <MIconButton
        v-else
        v-tooltip="item.label"
        :icon="item.icon ?? 'more_horiz'"
        :label="item.label"
        :disabled="item.disabled"
        @click="click(item)"
      />
    </div>

    <div
      ref="indicatorEl"
      class="m3-app-bar-row-item"
      :class="{ 'm3-app-bar-row-hidden': !overflowing }"
      :inert="!overflowing || undefined"
      :aria-hidden="!overflowing || undefined"
    >
      <MMenu>
        <template #trigger>
          <MIconButton v-tooltip="overflowLabel ?? t.moreOptions" :icon="vertical ? 'more_horiz' : 'more_vert'" :label="overflowLabel ?? t.moreOptions" />
        </template>
        <template #default="{ close }">
          <template v-for="(item, i) in hiddenItems" :key="keyOf(item, visibleCount + i)">
            <slot v-if="item.custom" name="menu-item" :item="item" :close="close" />
            <!-- With their icons (Compose's DropdownMenuItem shows only the label here); a toggle also shows its state -->
            <MMenuItem
              v-else-if="item.checked !== undefined"
              :icon="item.icon"
              :checked="item.checked"
              :disabled="item.disabled"
              :keep-open="false"
              @update:checked="toggle(item, $event)"
            >
              {{ item.label }}
            </MMenuItem>
            <MMenuItem v-else :icon="item.icon" :disabled="item.disabled" @click="click(item)">{{ item.label }}</MMenuItem>
          </template>
        </template>
      </MMenu>
    </div>
  </div>
</template>

<style>
@layer base {
  /* Defaults on a class, not utilities on the root, so the consumer's own classes win */
  .m3-app-bar-row {
    position: relative;
    display: flex;
    align-items: center;
    flex: 0 1 auto;
    min-width: 0;
  }
  .m3-app-bar-row--vertical {
    flex-direction: column;
    min-height: 0;
  }
}
.m3-app-bar-row-item {
  flex: none;
  display: flex;
}
/* Out of the flow but still laid out, so it can be measured */
.m3-app-bar-row-hidden {
  position: absolute;
  top: 0;
  inset-inline-start: 0;
  visibility: hidden;
  pointer-events: none;
}
</style>

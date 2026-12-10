<script setup lang="ts">
/*
 * Internal: one group box of an expressive menu (MMenu, MContextMenu, MMenuItem's flyout submenus), Compose's
 * DropdownMenuGroup with MenuDefaults.groupShape(index, count): a lone group has 16dp corners; in a stack the first
 * rounds its top 16dp and its bottom 8dp, the last the other way round, the middle ones 8dp. Once the pointer has
 * been over a group, it keeps that shape only while hovered and morphs to 8dp (InactiveContainerShape) otherwise,
 * on FastSpatial, so the group under the pointer stands out.
 */
import { computed, ref } from 'vue'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'

const props = defineProps<{
  index: number
  count: number
  /** The panel's background class */
  bg: string
}>()

const LARGE = 16
const SMALL = 8
const el = ref<HTMLElement>()
const hovered = ref(false)
const hasBeenHovered = ref(false)

const shape = computed(() => {
  if (props.count === 1) return [LARGE, LARGE, LARGE, LARGE]
  if (props.index === 0) return [LARGE, LARGE, SMALL, SMALL]
  if (props.index === props.count - 1) return [SMALL, SMALL, LARGE, LARGE]
  return [SMALL, SMALL, SMALL, SMALL]
})

// top-left, top-right, bottom-right, bottom-left; written by the spring only (useSpring applies it on mount), never
// bound in the template, which would put it back on any re-render
useSpring(
  () => (hasBeenHovered.value && !hovered.value ? [SMALL, SMALL, SMALL, SMALL] : shape.value),
  ([tl, tr, br, bl]) => { if (el.value) el.value.style.borderRadius = `${tl}px ${tr}px ${br}px ${bl}px` },
  FAST_SPATIAL,
)

function onEnter(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  hovered.value = true
  hasBeenHovered.value = true
}
function onLeave(e: PointerEvent) {
  if (e.pointerType === 'mouse') hovered.value = false
}
</script>

<template>
  <div
    ref="el"
    class="shadow-elevation-2"
    data-m3-menu-group
    @pointerenter="onEnter"
    @pointerleave="onLeave"
  >
    <!-- overflow-hidden on its own box: on the shadowed one it would clip the shadow -->
    <div class="overflow-hidden rounded-[inherit] py-0.5" :class="bg">
      <slot />
    </div>
  </div>
</template>

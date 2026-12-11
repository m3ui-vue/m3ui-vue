<script setup lang="ts">
/**
 * Appends a label to its content, after Compose's experimental `Label` (Label.kt): the label is placed as a plain
 * tooltip is (above, or below when there's no room) and shows while the content is pressed, dragged or hovered,
 * or always with `persistent`. Unlike a tooltip it has no delay, doesn't show on focus, isn't interactive and
 * doesn't animate (Compose's BasicTooltipBox with enableUserInput and focusable off). Compose's samples put it on a
 * slider thumb, to show the value while it's dragged.
 *
 * @slot default The content the label is anchored to
 * @slot label The label itself, drawn as is (Compose's `label`); without it, `text` in a plain tooltip
 */
import MPortal from './_MPortal.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { placeTooltip } from '../composables/_tooltipTrigger'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  /** The label's text, in a plain tooltip (inverse surface, bodySmall), as Compose's samples draw it */
  text?: string
  /**
   * Compose's `isPersistent`: the label always shows, anchored to the content. Without it, it shows only while the
   * content is pressed (or dragged from a press) or a mouse hovers it
   */
  persistent?: boolean
}>(), { persistent: false })

const anchorEl = ref<HTMLElement>()
const labelEl = ref<HTMLElement>()
const style = ref<Record<string, string>>({})

// Compose's HandleInteractions: active presses (which a drag continues) and hovers; shown while any is active
const presses = new Set<number>()
const hovered = ref(false)
const pressed = ref(false)
const visible = computed(() => props.persistent || pressed.value || hovered.value)

/** Places the label against its content again (when the content moved without a scroll or a resize) */
function reposition() {
  if (!anchorEl.value || !labelEl.value) return
  const pos = placeTooltip(anchorEl.value, labelEl.value, 'top')
  style.value = { top: `${pos.top}px`, left: `${pos.left}px` }
}

// While a press lasts the content may move under it (a slider thumb): follow it every frame
let frame = 0
function follow() {
  reposition()
  frame = requestAnimationFrame(follow)
}

function onPointerEnter(e: PointerEvent) {
  if (e.pointerType !== 'touch') hovered.value = true
}
function onPointerLeave(e: PointerEvent) {
  if (e.pointerType !== 'touch') hovered.value = false
}
function onPointerDown(e: PointerEvent) {
  presses.add(e.pointerId)
  pressed.value = true
  window.addEventListener('pointerup', onPointerUp, true)
  window.addEventListener('pointercancel', onPointerUp, true)
}
function onPointerUp(e: PointerEvent) {
  if (!presses.delete(e.pointerId)) return
  if (presses.size) return
  pressed.value = false
  window.removeEventListener('pointerup', onPointerUp, true)
  window.removeEventListener('pointercancel', onPointerUp, true)
}

let observer: ResizeObserver | null = null
function onScrollOrResize() {
  if (visible.value) reposition()
}

watch(pressed, (p) => {
  cancelAnimationFrame(frame)
  if (p) frame = requestAnimationFrame(follow)
})

async function onVisible(v: boolean) {
  observer?.disconnect()
  observer = null
  window.removeEventListener('scroll', onScrollOrResize, true)
  window.removeEventListener('resize', onScrollOrResize)
  if (!v) return
  await nextTick()
  reposition()
  window.addEventListener('scroll', onScrollOrResize, true)
  window.addEventListener('resize', onScrollOrResize)
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(reposition)
    if (anchorEl.value) observer.observe(anchorEl.value)
    if (labelEl.value) observer.observe(labelEl.value)
  }
}
// In the browser only (SSR renders a persistent label's markup, unplaced)
onMounted(() => {
  watch(visible, onVisible, { immediate: true })
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  window.removeEventListener('pointerup', onPointerUp, true)
  window.removeEventListener('pointercancel', onPointerUp, true)
  window.removeEventListener('scroll', onScrollOrResize, true)
  window.removeEventListener('resize', onScrollOrResize)
})

defineExpose({
  /** Places the label against its content again, for content that moved without a scroll or a resize */
  reposition,
  /** Whether the label shows */
  isVisible: visible,
})
</script>

<template>
  <span
    ref="anchorEl"
    v-bind="$attrs"
    class="inline-flex"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @pointerdown="onPointerDown"
  >
    <slot />
  </span>

  <MPortal>
    <div
      v-if="visible"
      ref="labelEl"
      data-label
      class="pointer-events-none fixed z-400"
      :style="style"
    >
      <slot name="label">
        <div
          v-if="text"
          class="min-h-6 min-w-10 max-w-[200px] rounded bg-inverse-surface px-2 py-1 text-body-small text-inverse-on-surface"
        >
          {{ text }}
        </div>
      </slot>
    </div>
  </MPortal>
</template>

<script setup lang="ts">
/**
 * A constrained scroll area — vertical, horizontal, or both directions. Shows the browser's scrollbar, or M3's
 * own: `scrollbar="indicator"` is the thin visual-only one (Compose's `Modifier.nonInteractiveScrollbar`),
 * `scrollbar="interactive"` the 8dp one you can drag or click to jump (`Modifier.interactiveScrollbar`). Both
 * appear while scrolling and fade out after; hovering the interactive one keeps it visible.
 *
 * @slot default The scrolling content.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { createScrollbar, type ScrollbarController } from '../composables/_scrollbar'

const props = withDefaults(
  defineProps<{
    /** Scroll direction */
    direction?: 'vertical' | 'horizontal' | 'both'
    /** Fixed height (CSS value) */
    height?: string
    /** Maximum height (CSS value) */
    maxHeight?: string
    /**
     * `native`: the browser's scrollbar. `indicator`: M3's thin scrollbar, visual only (scroll with the wheel,
     * touch or keys). `interactive`: M3's 8dp scrollbar; drag its thumb, or press the track to jump there.
     * `none`: no scrollbar at all.
     */
    scrollbar?: 'native' | 'indicator' | 'interactive' | 'none'
    /** With `scrollbar="indicator"` or `"interactive"`: show it only while scrolling, fading out after (false keeps it visible) */
    scrollbarFade?: boolean
  }>(),
  { direction: 'vertical', scrollbar: 'native', scrollbarFade: true },
)

const overflowClasses: Record<string, string> = {
  vertical: 'overflow-y-auto overflow-x-hidden',
  horizontal: 'overflow-x-auto overflow-y-hidden',
  both: 'overflow-auto',
}

const classes = computed(() => [
  overflowClasses[props.direction],
  props.scrollbar !== 'native' && 'm3-scrollable-hidden relative',
])

const style = computed(() => ({
  height: props.height,
  maxHeight: props.maxHeight,
}))

// M3 scrollbars: the shared engine also behind v-scrollbar (NonInteractiveScrollbarDefaults / InteractiveScrollbarDefaults)
const rootEl = ref<HTMLElement>()
let bar: ScrollbarController | undefined
const options = () => ({
  mode: props.scrollbar as 'indicator' | 'interactive',
  direction: props.direction,
  fade: props.scrollbarFade,
})
function attach() {
  const own = props.scrollbar === 'indicator' || props.scrollbar === 'interactive'
  if (!own) {
    bar?.destroy()
    bar = undefined
  } else if (bar) bar.update(options())
  else if (rootEl.value) bar = createScrollbar(rootEl.value, options())
}
onMounted(attach)
onUnmounted(() => bar?.destroy())
watch(() => [props.scrollbar, props.scrollbarFade, props.direction], attach, { flush: 'post' })
</script>

<template>
  <div ref="rootEl" :class="classes" :style="style">
    <slot />
  </div>
</template>

<style>
.m3-scrollable-hidden {
  scrollbar-width: none;
}
.m3-scrollable-hidden::-webkit-scrollbar {
  display: none;
}
.m3-scrollable-track {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  opacity: 0;
  z-index: 1;
}
.m3-scrollable-thumb {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  /* Outline at 70% (NonInteractiveScrollbarDefaults; the interactive one goes 80% hovered, 95% pressed). The
     color switches at once, as InteractiveScrollbar.kt draws colors.thumbColor(...) straight, with no transition */
  background: color-mix(in srgb, var(--m3-scrollbar-thumb, var(--color-outline)) var(--m3-thumb-alpha, 70%), transparent);
}
</style>

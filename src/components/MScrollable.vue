<script setup lang="ts">
/**
 * A constrained scroll area — vertical, horizontal, or both directions. Shows the browser's scrollbar, or M3's
 * own: `scrollbar="indicator"` is the thin visual-only one (Compose's `Modifier.nonInteractiveScrollbar`),
 * `scrollbar="interactive"` the 8dp one you can drag or click to jump (`Modifier.interactiveScrollbar`). Both
 * appear while scrolling and fade out after; hovering the interactive one keeps it visible. `scrollbar="expressive"`
 * (our own, not M3) is thin while scrolling and widens with the mouse near it, to drag it.
 *
 * @slot default The scrolling content.
 * @event thumbInteraction Each interaction with the interactive scrollbar's thumb, as Compose emits them into its
 *   `thumbInteractionSource`: `{ axis, type, state }`, type one of `hover-enter`, `hover-exit`, `press`, `release`,
 *   `press-cancel`, `drag-start`, `drag-stop`, `drag-cancel`
 * @event update:thumbState The thumbs' states after each interaction (`v-model:thumb-state`)
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  createScrollbar,
  type ScrollbarBands,
  type ScrollbarColors,
  type ScrollbarController,
  type ScrollbarMode,
  type ScrollbarThumbInteraction,
  type ScrollbarThumbStates,
} from '../composables/_scrollbar'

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
     * `expressive` (not M3): thin while scrolling; with the mouse near the edge it widens, shows its track and works
     * like the interactive one. Touch never widens it. `none`: no scrollbar at all.
     */
    scrollbar?: 'native' | 'indicator' | 'interactive' | 'expressive' | 'none'
    /** With any scrollbar but the native one: show it only while scrolling, fading out after (false keeps it visible) */
    scrollbarFade?: boolean
    /**
     * M3 scrollbar colors. A CSS color is the shorthand: the thumb in that color at M3's 70% (80% hovered, 95%
     * pressed or dragged). An object is Compose's `InteractiveScrollbarColors`, each color used as given:
     * `{ thumbColor, hoveredThumbColor, pressedThumbColor, draggedThumbColor, trackColor }`; any left out keeps
     * its default (outline at those opacities, a transparent track). The indicator uses `thumbColor` and `trackColor`;
     * the expressive one shows its track only while wide, on-surface at 10% by default
     */
    scrollbarColors?: string | ScrollbarColors
    /**
     * Stretches of the content with their own scrollbar colors, `{ start, end, thumbColor, trackColor? }` in px from
     * the start of the content, or a function `(el, axis) => bands` that measures them: the thumb and the track take
     * the color of what they are beside. The function runs on mount, when sizes or the page's theme change and when
     * the prop does (`measureBands()` on the component asks for it), never while scrolling
     */
    scrollbarBands?: ScrollbarBands
    /**
     * The interactive thumb's state per axis, `{ vertical?: { hovered, pressed, dragged }, horizontal?: ... }`
     * (`v-model:thumb-state`, Compose's hoisted `thumbInteractionSource`). Bound, it also drives the thumb's look, so
     * a state set from outside previews it (look only: turn `scrollbarFade` off to see it)
     */
    thumbState?: ScrollbarThumbStates
  }>(),
  { direction: 'vertical', scrollbar: 'native', scrollbarFade: true },
)

const emit = defineEmits<{
  thumbInteraction: [interaction: ScrollbarThumbInteraction]
  'update:thumbState': [state: ScrollbarThumbStates]
}>()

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
// The states reported so far, so each update carries both axes
let states: ScrollbarThumbStates = {}
function onThumbInteraction(interaction: ScrollbarThumbInteraction) {
  states = { ...states, [interaction.axis]: interaction.state }
  emit('thumbInteraction', interaction)
  emit('update:thumbState', states)
}
const options = () => ({
  mode: props.scrollbar as ScrollbarMode,
  direction: props.direction,
  fade: props.scrollbarFade,
  colors: props.scrollbarColors,
  bands: props.scrollbarBands,
  thumbState: props.thumbState,
  onThumbInteraction,
})
function attach() {
  const own = props.scrollbar !== 'native' && props.scrollbar !== 'none'
  if (!own) {
    bar?.destroy()
    bar = undefined
  } else if (bar) bar.update(options())
  else if (rootEl.value) bar = createScrollbar(rootEl.value, options())
}
onMounted(attach)
onUnmounted(() => bar?.destroy())
watch(() => [props.scrollbar, props.scrollbarFade, props.direction, props.scrollbarColors, props.scrollbarBands, props.thumbState], attach, {
  flush: 'post',
  deep: true,
})
defineExpose({
  /** Calls the `scrollbarBands` function again, when its colors changed and no size did */
  measureBands: () => bar?.measureBands(),
})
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
/* The scroll range, and the point inside it that sticks to the visible area's top left: the browser holds the
   scrollbar in place in the same frame it scrolls the content */
.m3-scrollable-layer {
  position: absolute;
  top: 0;
  left: 0;
  margin: 0;
  direction: ltr;
  pointer-events: none;
  z-index: 1;
}
.m3-scrollable-anchor {
  position: sticky;
  top: 0;
  left: 0;
  display: block;
  width: 0;
  height: 0;
}
.m3-scrollable-track {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  opacity: 0;
}
.m3-scrollable-rail {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  opacity: 0;
  background: color-mix(in srgb, var(--color-on-surface) 10%, transparent);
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

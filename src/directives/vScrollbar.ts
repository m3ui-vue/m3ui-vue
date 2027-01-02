import type { Directive } from 'vue'
import { createScrollbar, type ScrollbarController, type ScrollbarMode, type ScrollbarOptions } from '../composables/_scrollbar'

/** Options for `v-scrollbar`. */
export interface ScrollbarDirectiveOptions extends ScrollbarOptions {
  /** Gives the browser's own scrollbar back while true. */
  disabled?: boolean
}

/**
 * `v-scrollbar` value: nothing or `true` (the indicator), `false` (off), `'indicator'` / `'interactive'` / `'expressive'`, or an
 * options object.
 */
export type ScrollbarValue = boolean | ScrollbarMode | ScrollbarDirectiveOptions | null | undefined

function normalize(value: ScrollbarValue): ScrollbarDirectiveOptions {
  if (value === false) return { disabled: true }
  if (typeof value === 'string') return { mode: value }
  if (value === true || value == null) return {}
  return value
}

const bars = new WeakMap<HTMLElement, ScrollbarController>()

function apply(el: HTMLElement, value: ScrollbarValue) {
  const options = normalize(value)
  const bar = bars.get(el)
  if (options.disabled) {
    bar?.destroy()
    bars.delete(el)
  } else if (bar) bar.update(options)
  else bars.set(el, createScrollbar(el, options))
}

/**
 * Replaces a scroll container's own scrollbar with M3's: the thin one that shows while scrolling and fades out
 * after (Compose's `Modifier.nonInteractiveScrollbar`), or with `'interactive'` the 8dp one whose thumb you can
 * drag and whose track you can press to jump (`Modifier.interactiveScrollbar`). `'expressive'` (our own, not M3) is
 * thin while scrolling and widens with the mouse near the edge, to drag it. Put it on the element that
 * scrolls (`overflow-auto`); it follows the axes that element scrolls on, the page's direction (the vertical one
 * sits on the left in right-to-left), and its size as content changes. Wheel, touch and keyboard scrolling stay
 * the browser's. Options: `{ mode, direction, fade, thickness, expandedThickness, hoverArea, collapseDelay, thumbMinLength, thumbMaxLengthFraction, fadeDelay,
 * fadeDuration, mainAxisInset, crossAxisInset, thumbColor, trackColor, colors, bands, thumbState, onThumbInteraction,
 * disabled }`: `thumbColor` is one color with M3's opacities per state, `colors` Compose's per-state
 * `InteractiveScrollbarColors`, `onThumbInteraction` / `thumbState` its `thumbInteractionSource` (observe the thumb's
 * hover, press and drag; drive its look), `bands` gives stretches of the content their own
 * scrollbar colors. Not for elements that can't
 * hold children (`<textarea>`). Registered globally as `v-scrollbar` by `createM3UI()`; import `vScrollbar` to use
 * it without the plugin.
 */
export const vScrollbar: Directive<HTMLElement, ScrollbarValue> = {
  mounted(el, binding) {
    apply(el, binding.value)
  },
  updated(el, binding) {
    apply(el, binding.value)
  },
  beforeUnmount(el) {
    bars.get(el)?.destroy()
    bars.delete(el)
  },
}

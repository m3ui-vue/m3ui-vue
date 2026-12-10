<script setup lang="ts">
/*
 * Internal: the time pickers' AM/PM toggle, Compose's updated one (TimePicker.kt's ToggleItem, on by default since
 * ComposeMaterial3Flags.isUpdatedTimepickerToggleEnabled): two ToggleButtons, not a bordered box with a divider. Each
 * is a pill that becomes a 12dp rounded square when checked or pressed, on the ToggleButton's FastSpatial spring;
 * the checked one is primary-container with bold text, the other surface-container-lowest.
 *
 * `layout`:
 * - `'stack'` (VerticalPeriodToggle) beside the time fields: 52dp wide (56 vibrant), as tall as `height`, 4dp apart
 *   (8 vibrant: VibrantPeriodTogglePadding).
 * - `'row'` (HorizontalPeriodToggle) under the time fields of the landscape dial: 216 × 38dp (40 vibrant), 4dp apart
 *   (16 vibrant: VibrantSeparatorWidth).
 * - `'side'` (SideControlColumn's SideControlItem) in the uncontained scroll / input side column: 40dp pills, at
 *   least 40dp wide, in 48dp touch targets (8dp between the pills).
 *
 * The labels shrink to fit a narrow item (PeriodToggleAutoSize: title-medium first, then 1px steps down to 6px), so
 * a long localized period ("vorm.", "a. m.", "ص") never spills out.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  pm: boolean
  periods: readonly [string, string]
  disabled?: boolean
  layout?: 'stack' | 'row' | 'side'
  vibrant?: boolean
  /** The stack's height in px: the time fields' */
  height?: number
}>(), { layout: 'stack', height: 80 })

const emit = defineEmits<{ 'update:pm': [pm: boolean] }>()
const locale = useLocale()

const gap = computed(() => {
  if (props.layout === 'side') return 8
  if (props.layout === 'row') return props.vibrant ? 16 : 4
  return props.vibrant ? 8 : 4
})
const itemH = computed(() => {
  if (props.layout === 'side') return 40
  if (props.layout === 'row') return props.vibrant ? 40 : 38
  return (props.height - gap.value) / 2
})
// A pill's corners are half its height (the items are wider than tall, or circles)
const full = computed(() => itemH.value / 2)

const rootStyle = computed(() => {
  if (props.layout === 'row') return { gap: `${gap.value}px`, width: '216px', height: `${itemH.value}px` }
  if (props.layout === 'side') return { gap: `${gap.value}px` }
  return { gap: `${gap.value}px`, height: `${props.height}px`, width: props.vibrant ? '56px' : '52px' }
})

const els: (HTMLElement | null)[] = [null, null]
const labels: (HTMLElement | null)[] = [null, null]
const pressed = ref(-1)
useSpring(
  () => [0, 1].map((i) => (pressed.value === i || (i === 1) === props.pm ? 12 : full.value)),
  (v) => els.forEach((el, i) => { if (el) el.style.borderRadius = `${v[i]}px` }),
  FAST_SPATIAL,
)

// PeriodToggleAutoSize: lay out at the full size first, only step down (1px at a time, 6px at least) on overflow.
// Written imperatively: the size depends on the measured text, not on reactive state
const MIN_FONT = 6
function fit() {
  for (const el of labels) {
    if (!el) continue
    el.style.fontSize = ''
    el.style.lineHeight = ''
    const max = parseFloat(getComputedStyle(el).fontSize) || 16
    let size = max
    while (el.scrollWidth > el.clientWidth && size > MIN_FONT) {
      size -= 1
      el.style.fontSize = `${size}px`
      // title-medium's 24/16 line height, kept proportional as Compose does (em line height)
      el.style.lineHeight = `${size * 1.5}px`
    }
  }
}
onMounted(fit)
watch(() => [props.periods[0], props.periods[1], props.layout, props.vibrant, props.height], () => nextTick(fit))
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="locale.timePeriodToggle"
    class="flex shrink-0"
    :class="layout === 'row' ? 'flex-row' : layout === 'side' ? 'flex-col items-center' : 'flex-col'"
    :style="rootStyle"
  >
    <button
      v-for="(text, i) in periods"
      :key="i"
      :ref="(el) => { els[i] = el as HTMLElement | null }"
      type="button"
      role="radio"
      :aria-checked="(i === 1) === pm"
      :disabled="disabled"
      class="relative flex cursor-pointer items-center justify-center overflow-hidden px-1 text-title-medium transition-colors duration-150 disabled:cursor-default disabled:opacity-38 before:pointer-events-none before:absolute before:inset-0 before:bg-current before:opacity-0 before:transition-opacity before:content-[''] enabled:hover:before:opacity-[0.08] enabled:focus-visible:before:opacity-[0.1] enabled:active:before:opacity-[0.1]"
      :class="[
        (i === 1) === pm
          ? 'bg-primary-container font-bold text-on-primary-container'
          : 'bg-surface-container-lowest text-on-surface-variant',
        layout === 'side' ? 'min-w-10' : layout === 'row' ? 'min-w-0 flex-1' : 'w-full',
      ]"
      :style="{ height: `${itemH}px` }"
      @pointerdown="pressed = i"
      @pointerup="pressed = -1"
      @pointerleave="pressed = -1"
      @pointercancel="pressed = -1"
      @click="emit('update:pm', i === 1)"
    >
      <span :ref="(el) => { labels[i] = el as HTMLElement | null }" class="block max-w-full overflow-hidden whitespace-nowrap">{{ text }}</span>
    </button>
  </div>
</template>

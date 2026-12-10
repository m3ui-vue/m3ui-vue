<script setup lang="ts">
/**
 * Internal: the time pickers' AM/PM toggle, Compose's updated one (TimePicker.kt's ToggleItem, on by default since
 * ComposeMaterial3Flags.isUpdatedTimepickerToggleEnabled): two ToggleButtons, not a bordered box with a divider. Each
 * is a pill that becomes a 12dp rounded square when checked or pressed, on the ToggleButton's FastSpatial spring;
 * the checked one is primary-container with bold text, the other surface-container-lowest.
 *
 * `layout`: `'stack'` beside the dial's or the keyboard's time fields (52dp wide, as tall as the fields, 4dp apart,
 * 8dp in a vibrant picker: VibrantPeriodTogglePadding); `'circles'` beside the scroll wheels (56dp circles, 8dp
 * apart: SideControlColumn).
 */
import { computed, ref } from 'vue'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  pm: boolean
  periods: readonly [string, string]
  disabled?: boolean
  layout?: 'stack' | 'circles'
  vibrant?: boolean
  /** The stack's height in px: the time fields' */
  height?: number
}>(), { layout: 'stack', height: 80 })

const emit = defineEmits<{ 'update:pm': [pm: boolean] }>()
const locale = useLocale()

const gap = computed(() => (props.layout === 'circles' ? 8 : props.vibrant ? 8 : 4))
const itemH = computed(() => (props.layout === 'circles' ? 56 : (props.height - gap.value) / 2))
// A pill's corners are half its height (the items are wider than tall, or circles)
const full = computed(() => itemH.value / 2)

const els: (HTMLElement | null)[] = [null, null]
const pressed = ref(-1)
useSpring(
  () => [0, 1].map((i) => (pressed.value === i || (i === 1) === props.pm ? 12 : full.value)),
  (v) => els.forEach((el, i) => { if (el) el.style.borderRadius = `${v[i]}px` }),
  FAST_SPATIAL,
)
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="locale.timePeriodToggle"
    class="flex shrink-0 flex-col"
    :class="layout === 'circles' ? 'w-14' : 'w-13'"
    :style="{ gap: `${gap}px`, height: layout === 'stack' ? `${height}px` : undefined }"
  >
    <button
      v-for="(text, i) in periods"
      :key="i"
      :ref="(el) => { els[i] = el as HTMLElement | null }"
      type="button"
      role="radio"
      :aria-checked="(i === 1) === pm"
      :disabled="disabled"
      class="relative flex w-full cursor-pointer items-center justify-center overflow-hidden px-1 text-title-medium transition-colors duration-150 disabled:cursor-default disabled:opacity-38 before:pointer-events-none before:absolute before:inset-0 before:bg-current before:opacity-0 before:transition-opacity before:content-[''] enabled:hover:before:opacity-[0.08] enabled:focus-visible:before:opacity-[0.1] enabled:active:before:opacity-[0.1]"
      :class="(i === 1) === pm
        ? 'bg-primary-container font-bold text-on-primary-container'
        : 'bg-surface-container-lowest text-on-surface-variant'"
      :style="{ height: `${itemH}px` }"
      @pointerdown="pressed = i"
      @pointerup="pressed = -1"
      @pointerleave="pressed = -1"
      @pointercancel="pressed = -1"
      @click="emit('update:pm', i === 1)"
    >
      {{ text }}
    </button>
  </div>
</template>

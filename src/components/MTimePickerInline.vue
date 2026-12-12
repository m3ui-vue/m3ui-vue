<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * M3's time picker inline, on the page: Compose's `TimePicker` (the clock dial), `TimeInput` (typed hour and minute)
 * and `TimeScroll` (wheels) as composables, without a dialog, a headline or OK / Cancel. The value follows every
 * change (v-model, HH:MM 24-hour), as Compose's TimePickerState. MTimePicker (docked or `mode="modal"`) shows the same picker
 * in a dialog or a dropdown.
 *
 * `toggle` adds the keyboard toggle: with `mode="scroll"` it's Compose's uncontained form (`TimeScroll(toggle = …)`
 * and `TimeInput(toggle = …)`, taller fields and a side column with AM / PM and the toggle); with the dial it sits
 * under the dial.
 *
 * @event update:modelValue Emitted with the time (HH:MM, 24-hour) on every change — powers v-model
 * @event update:displayMode Emitted when the toggle switches between picker and input — powers v-model:display-mode
 */
import MTimePickerContent from './_MTimePickerContent.vue'
import type { TimePickerLayout } from '../composables/_useTimePickerLayout'

withDefaults(defineProps<{
  /** The time (HH:MM, 24-hour; v-model). Null shows 12:00 */
  modelValue: string | null
  /** 24-hour clock (an inner 13–23 ring on the dial, a 00–23 wheel) instead of 1–12 with AM / PM */
  use24h?: boolean
  /** Minute increment for the dial's drag, the wheels and typed minutes */
  minuteStep?: number
  /** The picker: a clock `dial` (Compose's TimePicker) or `scroll` wheels (TimeScroll) */
  mode?: 'dial' | 'scroll'
  /** Shows the `picker` or the keyboard `input` (Compose's TimeInput; v-model:display-mode) */
  displayMode?: 'picker' | 'input'
  /** The dial's layout (Compose's TimePickerLayoutType): fields over the dial, beside it, or `auto` by the viewport's orientation */
  layout?: TimePickerLayout
  /** M3 Expressive's vibrant look (Compose's TimePicker(shapes) / vibrantColors()) */
  vibrant?: boolean
  /** A button switching between the picker and the keyboard input */
  toggle?: boolean
}>(), {
  use24h: false,
  minuteStep: 5,
  mode: 'dial',
  displayMode: 'picker',
  layout: 'vertical',
  vibrant: () => globalDefault('MTimePickerInline', 'vibrant', false),
  toggle: false,
})

const emit = defineEmits<{
  'update:modelValue': [time: string]
  'update:displayMode': [mode: 'picker' | 'input']
}>()
</script>

<template>
  <MTimePickerContent
    inline
    :model-value="modelValue"
    :use24h="use24h"
    :minute-step="minuteStep"
    :mode="mode"
    :display-mode="displayMode"
    :layout="layout"
    :vibrant="vibrant"
    :toggle="toggle"
    @change="emit('update:modelValue', $event)"
    @update:display-mode="emit('update:displayMode', $event)"
  />
</template>

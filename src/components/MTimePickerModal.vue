<script setup lang="ts">
/**
 * A modal, centered time picker with a clock dial (or, with `mode="scroll"`, M3 Expressive's scroll wheels from
 * MTimeScroll) and a keyboard input mode. Supports AM/PM toggle and 24h format. Its content is shared with
 * MTimePicker's dropdown panel (_MTimePickerContent).
 *
 * @event update:modelValue Emitted when a time is confirmed — powers v-model
 * @event update:show Emitted when the dialog opens or closes — powers v-model:show
 */
import MDialog from './MDialog.vue'
import MTimePickerContent from './_MTimePickerContent.vue'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  /** Selected time in HH:MM format (v-model) */
  modelValue: string | null
  /** Controls dialog visibility (v-model:show) */
  show?: boolean
  /** Use 24-hour format (shows inner ring 13-23) */
  use24h?: boolean
  /** Minute increment step */
  minuteStep?: number
  /** Dialog title */
  title?: string
  /** How the time is picked before switching to keyboard input: a clock `dial`, or `scroll` wheels (MTimeScroll) */
  mode?: 'dial' | 'scroll'
  /**
   * M3 Expressive's vibrant time picker (Compose's VibrantTimePickerDialog + TimePicker(shapes)): a surface-container
   * dialog without a headline, 12dp around, the dial and time fields on surface-container-lowest, 16dp round fields
   * with the selected digits in primary
   */
  vibrant?: boolean
}>(), {
  vibrant: false,
  modelValue: null,
  show: false,
  use24h: false,
  minuteStep: 5,
  mode: 'dial',
})

const locale = useLocale()
const emit = defineEmits<{
  'update:modelValue': [string | null]
  'update:show': [boolean]
}>()

function cancel() { emit('update:show', false) }

function confirm(time: string) {
  emit('update:modelValue', time)
  emit('update:show', false)
}

// Escape or the scrim (MDialog) cancel, like the Cancel button
function onDialog(open: boolean) {
  if (!open) cancel()
}
</script>

<template>
  <!-- MDialog's bare box: scrim, Escape, scroll lock, the open/close animation and dialog semantics. Its content
       mounts each time it opens, and loads the value then -->
  <!-- A vibrant dialog is surface-container (TimePickerDialogDefaults.vibrantContainerColor), same 28dp corners -->
  <MDialog
    :model-value="show"
    bare
    max-width="328px"
    :title="title || locale.selectTime"
    :class="vibrant ? 'bg-surface-container' : undefined"
    @update:model-value="onDialog"
  >
    <MTimePickerContent
      :model-value="modelValue"
      :use24h="use24h"
      :minute-step="minuteStep"
      :title="title"
      :mode="mode"
      :vibrant="vibrant"
      @confirm="confirm"
      @cancel="cancel"
    />
  </MDialog>
</template>

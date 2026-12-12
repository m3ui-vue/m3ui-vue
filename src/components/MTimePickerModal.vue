<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * **Deprecated since 2.0.0: use MTimePicker with `mode="modal"`, or MTimePickerInline inside an MDialog. Kept working until it is removed in a later major.**
 *
 * A modal, centered time picker with a clock dial (or, with `mode="scroll"`, M3 Expressive's scroll wheels from
 * MTimeScroll) and a keyboard input mode. Supports AM/PM toggle and 24h format. Its content is shared with
 * MTimePicker's dropdown panel (_MTimePickerContent).
 *
 * Like Compose's TimePickerDialog it can open straight on the keyboard input (`displayMode="input"`), and lays the
 * dial beside the time fields (`layout="horizontal"`, or `"auto"` on a landscape viewport).
 *
 * @event update:modelValue Emitted when a time is confirmed — powers v-model
 * @event update:show Emitted when the dialog opens or closes — powers v-model:show
 * @event update:displayMode Emitted when the keyboard toggle switches between picker and input — powers v-model:display-mode
 */
import { computed, ref, watch } from 'vue'
import MDialog from './MDialog.vue'
import MTimePickerContent from './_MTimePickerContent.vue'
import { useLocale } from '../composables/useLocale'
import { useTimePickerLayout, type TimePickerLayout } from '../composables/_useTimePickerLayout'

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
  /**
   * What it opens on (Compose's TimePickerDisplayMode): the `picker` (the dial, or the wheels with `mode="scroll"`)
   * or the keyboard `input`; the toggle switches between them (v-model:display-mode)
   */
  displayMode?: 'picker' | 'input'
  /**
   * The dial's layout (Compose's TimePickerLayoutType): the time fields over the dial (`vertical`), beside it
   * (`horizontal`), or `auto`: beside it while the viewport is wider than tall, as Compose's default on Android
   */
  layout?: TimePickerLayout
}>(), {
  vibrant: () => globalDefault('MTimePickerModal', 'vibrant', false),
  displayMode: 'picker',
  layout: 'vertical',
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
  'update:displayMode': ['picker' | 'input']
}>()

// The shown mode, for the dialog's name and width; reset to the prop each time it opens
const display = ref(props.displayMode)
watch(() => [props.show, props.displayMode] as const, () => { display.value = props.displayMode })
function onDisplay(m: 'picker' | 'input') {
  display.value = m
  emit('update:displayMode', m)
}
const { horizontal } = useTimePickerLayout(() => props.layout)
// Landscape (dial view only): 216dp of fields + 36dp (vibrant 52dp) + the 256dp dial + 24dp padding each side
// (VibrantTimePickerCustomLayout's landscape padding too)
const landscape = computed(() => horizontal.value && display.value === 'picker' && props.mode === 'dial')
const maxWidth = computed(() => (landscape.value ? (props.vibrant ? '572px' : '556px') : '328px'))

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
    :max-width="maxWidth"
    :title="title || (display === 'input' ? locale.enterTime : locale.selectTime)"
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
      :display-mode="displayMode"
      :layout="layout"
      @update:display-mode="onDisplay"
      @confirm="confirm"
      @cancel="cancel"
    />
  </MDialog>
</template>

<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A time field whose picker opens under it: M3's time picker (clock dial, with a keyboard toggle to typed hour and
 * minute; or scroll wheels with `picker="scroll"`), the same content as MTimePickerModal, which `mode="modal"` opens
 * instead.
 *
 * @event update:modelValue Emitted with the picked time.
 * @event update:displayMode The mode the toggle switched to (the picker or the keyboard input) — powers v-model:display-mode
 */
import MPortal from './_MPortal.vue'
import MTimePickerModal from './MTimePickerModal.vue'
import MTimePickerContent from './_MTimePickerContent.vue'
import { computed, ref } from 'vue'
import MPickerTrigger from './_MPickerTrigger.vue'
import { usePickerField, type PickerFieldBaseProps } from '../composables/_usePickerField'
import type { PopupMode } from '../composables/_usePopupMode'
import { useLocale } from '../composables/useLocale'
import { DROPDOWN_TRANSITION } from '../composables/_useDropdownPopup'

const props = withDefaults(defineProps<PickerFieldBaseProps & {
  /** Selected time (HH:MM, v-model) */
  modelValue: string | null
  /** Placeholder shown when no time is selected — falls back to label, then the current locale's string */
  placeholder?: string
  /** Minute increment step */
  minuteStep?: number
  /** Use 24-hour format */
  use24h?: boolean
  /** M3 Expressive's vibrant picker (Compose's VibrantTimePickerDialog look), in the panel and in the dialog */
  vibrant?: boolean
  /**
   * How it opens: a panel under the field (`docked`), the same picker as a dialog (`modal`, its `MTimePickerModal`), or
   * `auto`: the dialog in a compact window (under 600px wide, a phone), the panel otherwise
   */
  mode?: PopupMode
  /** How the time is picked before switching to keyboard input: a clock `dial`, or `scroll` wheels (MTimeScroll); MTimePickerModal's `mode` */
  picker?: 'dial' | 'scroll'
  /** What it opens on: the `picker` or the keyboard `input` (Compose's TimePickerDisplayMode) */
  displayMode?: 'picker' | 'input'
  /** The dial's layout in the dialog (`mode="modal"`): `vertical`, `horizontal` (dial beside the fields) or `auto` (by the viewport's orientation) */
  layout?: 'vertical' | 'horizontal' | 'auto'
  /** The dialog's title (`mode="modal"`); defaults to the label, then the locale's "Select time" ("Enter time" when typing) */
  dialogTitle?: string
}>(), { vibrant: () => globalDefault('MTimePicker', 'vibrant', false), tonal: () => globalDefault('MTimePicker', 'tonal', false), minuteStep: 5, use24h: true, picker: 'dial', displayMode: 'picker', layout: 'vertical' })

const locale = useLocale()

const emit = defineEmits<{ blur: []; 'update:modelValue': [string | null]; 'update:displayMode': ['picker' | 'input'] }>()

const { validation, rootEl, open, modal, trigger, panelEl, dropPos, triggerProps, onFocusOut } = usePickerField(props, {
  setValue: (v) => emit('update:modelValue', v),
  onBlur: () => emit('blur'),
})


const parsed = computed(() => {
  if (!props.modelValue) return { h: 12, m: 0 }
  const parts = props.modelValue.split(':').map(Number)
  return { h: parts[0] ?? 12, m: parts[1] ?? 0 }
})

function pad(n: number) { return String(n).padStart(2, '0') }

// OK in the panel
function pick(time: string) {
  emit('update:modelValue', time)
  open.value = false
}

function clear() {
  emit('update:modelValue', null)
}

// 24-hour HH:MM, or the 12-hour clock in the app's language (h:mm AM/PM, from Intl) with use24h false
const displayValue = computed(() => {
  if (!props.modelValue) return ''
  const { h, m } = parsed.value
  if (props.use24h) return `${pad(h)}:${pad(m)}`
  try {
    return new Intl.DateTimeFormat(locale.lang, { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(2000, 0, 1, h, m))
  } catch {
    return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`
  }
})

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})
</script>

<template>
  <div ref="rootEl" class="flex flex-col gap-1" @focusout="onFocusOut">
    <MPickerTrigger
      ref="trigger"
      v-bind="triggerProps"
      :value="displayValue"
      value-class="font-mono"
      :placeholder="label || placeholder || locale.selectTime"
      icon="schedule"
      :clearable="!!modelValue"
      @toggle="open = !open"
      @clear="clear"
    />

    <MPortal>
      <Transition v-bind="DROPDOWN_TRANSITION">
        <div
          v-if="open && !modal"
          ref="panelEl"
          role="dialog"
          :aria-label="label || locale.selectTime"
          class="fixed z-500 w-[328px] max-w-[calc(100vw-1rem)] rounded-[28px] shadow-elevation-3"
          :class="vibrant ? 'bg-surface-container' : 'bg-surface-container-high'"
          :style="dropPos"
        >
          <MTimePickerContent
            :model-value="modelValue"
            :use24h="use24h"
            :minute-step="minuteStep"
            :title="label"
            :vibrant="vibrant"
            :mode="picker"
            :display-mode="displayMode"
            @confirm="pick"
            @cancel="open = false"
            @update:display-mode="emit('update:displayMode', $event)"
          />
        </div>
      </Transition>
    </MPortal>
    <!-- mode="modal": the picker's dialog instead of the panel -->
    <MTimePickerModal
      v-if="modal"
      :show="open"
      :model-value="modelValue"
      :use24h="use24h"
      :minute-step="minuteStep"
      :title="dialogTitle || label || undefined"
      :vibrant="vibrant"
      :mode="picker"
      :display-mode="displayMode"
      :layout="layout"
      @update:show="open = $event"
      @update:model-value="emit('update:modelValue', $event)"
      @update:display-mode="emit('update:displayMode', $event)"
    />
  </div>
</template>

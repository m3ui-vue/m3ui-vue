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
import { computed, ref, watchEffect } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MPickerTrigger from './_MPickerTrigger.vue'
import type { PickerFieldProps } from '../composables/_fieldLayout'
import { useLocale } from '../composables/useLocale'
import { useDropdownPopup } from '../composables/_useDropdownPopup'

const props = withDefaults(defineProps<PickerFieldProps & {
  /** Selected time (HH:MM, v-model) */
  modelValue: string | null
  /** Field label */
  label?: string
  /** Placeholder shown when no time is selected — falls back to label, then the current locale's string */
  placeholder?: string
  /** Disables the picker */
  disabled?: boolean
  /** The expressive look (Compose's `roundedShape` + `tonalColors()`): 12dp corners all round and the label inside the box; outlined with an `outline-variant` border, filled on `surface-container` with no indicator line */
  tonal?: boolean
  /** Error state. A string is also the message (`:error="errors.x"`) */
  error?: boolean | string
  /** Error message shown when error is true */
  errorLabel?: string
  /** Marks as required — adds a red asterisk after the label; inside an `MForm` or with `rules`, also validates it */
  required?: boolean
  /**
   * Validation rules: functions `(value, ctx) => true | 'message'` (may be async; see the built-in `required`,
   * `email`, `minLength`…) or a Standard Schema (zod, valibot…). Checked in order; the first failure is shown
   */
  rules?: ValidationRule | ValidationRule[]
  /** When the rules are checked and shown: on leaving the field (default; live after that), while typing, or only on submit (`MForm`) */
  validateOn?: ValidateOn
  /** Wait this long (ms) after the value stops changing before re-checking (one request for an async rule, not one per key). Defaults to its `MForm`'s */
  validateDebounce?: number
  /** The key of this field in its `MForm`'s values, errors and schema */
  name?: string
  /** Hint text below the field */
  hint?: string
  /** Minute increment step */
  minuteStep?: number
  /** Use 24-hour format */
  use24h?: boolean
  /** Overrides the auto-detected background color used to cut the floating label out of the border */
  fieldBg?: string
  /** M3 Expressive's vibrant picker (Compose's VibrantTimePickerDialog look), in the panel and in the dialog */
  vibrant?: boolean
  /** How it opens: a panel under the field (`docked`), or the same picker as a dialog (`modal`, its `MTimePickerModal`) */
  mode?: 'docked' | 'modal'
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

const rootEl = ref<HTMLElement | null>(null)
const validation = useFieldValidation({
  value: () => props.modelValue,
  rules: () => props.rules,
  required: () => props.required,
  error: () => props.error,
  errorLabel: () => props.errorLabel,
  name: () => props.name,
  validateOn: () => props.validateOn,
  validateDebounce: () => props.validateDebounce,
  disabled: () => props.disabled,
  focus: () => { triggerEl.value?.querySelector('button')?.focus() },
  el: () => triggerEl.value,
  setValue: (v) => emit('update:modelValue', v as string | null),
})
/** Its own `disabled` or its MForm's */
const isDisabled = validation.disabled
const { hasError, message: errorMessage, messageId } = validation

const open = ref(false)
const trigger = ref<InstanceType<typeof MPickerTrigger> | null>(null)
// The field's box (the panel's anchor), mirrored as soon as the trigger has rendered it
const triggerEl = ref<HTMLElement | null>(null)
watchEffect(() => {
  triggerEl.value = trigger.value?.field ?? null
}, { flush: 'sync' })
const panelEl = ref<HTMLElement | null>(null)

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

// Under the field (above it when it doesn't fit), following it while open; a click outside or Escape closes it
const { style: dropPos } = useDropdownPopup({
  open: () => open.value && props.mode !== 'modal',
  anchor: triggerEl,
  popup: panelEl,
  close: () => (open.value = false),
})

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})

// Last: it watches `open`, declared above
const onFocusOut = useFocusLeave(() => rootEl.value, () => {
  validation.onBlur()
  emit('blur')
}, () => open.value)
</script>

<template>
  <div ref="rootEl" class="flex flex-col gap-1" @focusout="onFocusOut">
    <MPickerTrigger
      ref="trigger"
      :label="label"
      :required="required"
      :tonal="tonal"
      :variant="variant"
      :label-position="labelPosition"
      :label-alignment="labelAlignment"
      :disabled="isDisabled"
      :error="hasError"
      :open="open"
      :value="displayValue"
      value-class="font-mono"
      :placeholder="label || placeholder || locale.selectTime"
      icon="schedule"
      :clearable="!!modelValue"
      :error-message="errorMessage"
      :hint="hint"
      :message-id="messageId"
      :field-bg="fieldBg"
      @toggle="open = !open"
      @clear="clear"
    />

    <MPortal>
      <Transition
        enter-active-class="transition-[opacity,transform] duration-150"
        enter-from-class="opacity-0 -translate-y-1 scale-[0.98]"
        leave-active-class="transition-[opacity,transform] duration-100"
        leave-to-class="opacity-0 -translate-y-1 scale-[0.98]"
      >
        <div
          v-if="open && mode !== 'modal'"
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
      v-if="mode === 'modal'"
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

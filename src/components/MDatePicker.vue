<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * An inline, dropdown-anchored calendar date picker with locale support and min/max range clamping.
 *
 * @event update:modelValue Emitted with the picked date.
 * @event update:displayMode The mode the dialog's toggle switched to (`mode="modal"`) — powers v-model:display-mode
 */
import MPortal from './_MPortal.vue'
import MDatePickerModal from './MDatePickerModal.vue'
import { computed, ref, watch, watchEffect } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MPickerTrigger from './_MPickerTrigger.vue'
import type { PickerFieldProps } from '../composables/_fieldLayout'
import MCalendarMonth from './_MCalendarMonth.vue'
import { useLocale } from '../composables/useLocale'
import { useDropdownPopup } from '../composables/_useDropdownPopup'

const props = withDefaults(defineProps<PickerFieldProps & {
  /** Selected date (YYYY-MM-DD, v-model) */
  modelValue: string | null
  /** Field label */
  label?: string
  /** Placeholder shown when no date is selected — falls back to label, then the current locale's string */
  placeholder?: string
  /** Minimum selectable date (YYYY-MM-DD) */
  min?: string
  /** Maximum selectable date (YYYY-MM-DD) */
  max?: string
  /**
   * First and last year the year grid (opened from the month's title) offers, as `[from, to]`; the years min/max
   * leave no day in are disabled. Default 1900–2100, as Compose's DatePickerDefaults.YearRange
   */
  yearRange?: [number, number]
  /**
   * Which days can be picked, on top of min/max (Compose's `SelectableDates.isSelectableDate`): called with each day
   * as YYYY-MM-DD; false shows it disabled
   */
  selectableDates?: (iso: string) => boolean
  /** Which years can be picked (`SelectableDates.isSelectableYear`): a year left out is disabled in the year grid, with all its days */
  selectableYears?: (year: number) => boolean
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
  /**
   * Locale for month/day names. Falls back to the app's configured locale (createM3UI({ locale })) — same
   * pattern as MRelativeTime
   */
  locale?: string
  /** Overrides the auto-detected background color used to cut the floating label out of the border */
  fieldBg?: string
  /** Aria label for the previous-month button — defaults to the current locale's string */
  prevMonthLabel?: string
  /** Aria label for the next-month button — defaults to the current locale's string */
  nextMonthLabel?: string
  /** How it opens: a panel under the field (`docked`), or the same picker as a dialog (`modal`, its `MDatePickerModal`) */
  mode?: 'docked' | 'modal'
  /** The dialog's title (`mode="modal"`); defaults to the label, then the locale's "Select date" */
  dialogTitle?: string
  /**
   * What the dialog (`mode="modal"`) opens on: the month grid (`picker`) or the typed date (`input`, Compose's
   * `initialDisplayMode = DisplayMode.Input`); v-model:display-mode keeps the toggle's choice for the next time
   */
  displayMode?: 'picker' | 'input'
  /** Show the dialog's header toggle between picking and typing (`mode="modal"`, Compose's showModeToggle) */
  showModeToggle?: boolean
}>(), { tonal: () => globalDefault('MDatePicker', 'tonal', false), displayMode: 'picker', showModeToggle: true })

const localeStrings = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? localeStrings.lang)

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

const viewDate = ref(props.modelValue ? new Date(props.modelValue + 'T00:00:00') : new Date())
watch(() => props.modelValue, (v) => {
  if (v) viewDate.value = new Date(v + 'T00:00:00')
})

function selectDay(iso: string) {
  emit('update:modelValue', iso)
  open.value = false
}

function clear() {
  emit('update:modelValue', null)
}

const displayValue = computed(() => {
  if (!props.modelValue) return ''
  const d = new Date(props.modelValue + 'T00:00:00')
  return new Intl.DateTimeFormat(resolvedLocale.value, { day: 'numeric', month: 'short', year: 'numeric' }).format(d)
})

// Under the field (above it when it doesn't fit), following it while open; a click outside or Escape closes it
const { style: dropPos } = useDropdownPopup({
  open: () => open.value && props.mode !== 'modal',
  anchor: triggerEl,
  popup: panelEl,
  close: () => (open.value = false),
})

watch(open, (v) => {
  if (v) {
  }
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
    <!-- Trigger -->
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
      :placeholder="placeholder || label || localeStrings.selectDate"
      icon="calendar_today"
      :clearable="!!modelValue"
      :error-message="errorMessage"
      :hint="hint"
      :message-id="messageId"
      :field-bg="fieldBg"
      @toggle="open = !open"
      @clear="clear"
    />

    <!-- Calendar dropdown -->
    <MPortal>
      <Transition
        enter-active-class="transition-[opacity,transform] duration-150"
        enter-from-class="opacity-0 -translate-y-1 scale-[0.98]"
        leave-active-class="transition-[opacity,transform] duration-100"
        leave-to-class="opacity-0 -translate-y-1 scale-[0.98]"
      >
        <!-- The docked picker as Compose's DatePickerDocked: a 360dp surface-container-high Surface, shapes.large
             (16dp), shadowElevation 6dp (level 3), holding DatePicker(title = null, headline = null,
             showModeToggle = false), i.e. DatePickerContent with its 12dp sides and no other padding -->
        <div
          v-if="open && mode !== 'modal'"
          ref="panelEl"
          role="dialog"
          :aria-label="label || localeStrings.selectDate"
          class="fixed z-500 w-[360px] rounded-lg bg-surface-container-high px-3 shadow-elevation-3"
          :style="dropPos"
        >
          <MCalendarMonth
            v-model:view="viewDate"
            :start="modelValue"
            :min="min"
            :max="max"
            :year-range="yearRange"
            :selectable-dates="selectableDates"
            :selectable-years="selectableYears"
            :locale="resolvedLocale"
            :prev-label="prevMonthLabel"
            :next-label="nextMonthLabel"
            @pick="selectDay"
          />
        </div>
      </Transition>
    </MPortal>
    <!-- mode="modal": the picker's dialog instead of the panel -->
    <MDatePickerModal
      v-if="mode === 'modal'"
      :show="open"
      :model-value="modelValue"
      :min="min"
      :max="max"
      :year-range="yearRange"
      :selectable-dates="selectableDates"
      :selectable-years="selectableYears"
      :locale="resolvedLocale"
      :title="dialogTitle || label || undefined"
      :display-mode="displayMode"
      :show-mode-toggle="showModeToggle"
      @update:show="open = $event"
      @update:model-value="emit('update:modelValue', $event)"
      @update:display-mode="emit('update:displayMode', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * An inline, dropdown-anchored calendar for selecting a start and end date, with range highlighting.
 *
 * @event update:modelValue Emitted with the picked range.
 * @event update:displayMode The mode the dialog's toggle switched to (`mode="modal"`) — powers v-model:display-mode
 */
import MPortal from './_MPortal.vue'
import MDateRangePickerModal from './MDateRangePickerModal.vue'
import { computed, ref, watch, watchEffect } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MPickerTrigger from './_MPickerTrigger.vue'
import type { PickerFieldProps } from '../composables/_fieldLayout'
import MCalendarMonth from './_MCalendarMonth.vue'
import { useLocale } from '../composables/useLocale'
import { useDropdownPopup } from '../composables/_useDropdownPopup'

export interface DateRange {
  start: string | null
  end: string | null
}

const props = withDefaults(defineProps<PickerFieldProps & {
  /** Selected date range (v-model); see `DateRange` */
  modelValue: DateRange
  /** Field label */
  label?: string
  /** Placeholder shown when no range is selected — falls back to label, then the current locale's string */
  placeholder?: string
  /** Minimum date (YYYY-MM-DD) */
  min?: string
  /** Maximum date (YYYY-MM-DD) */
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
  /** Header text shown while picking the start date — defaults to the current locale's string */
  pickStartText?: string
  /** Header text shown while picking the end date — defaults to the current locale's string */
  pickEndText?: string
  /** How it opens: a panel under the field (`docked`), or the same picker as a dialog (`modal`, its `MDateRangePickerModal`) */
  mode?: 'docked' | 'modal'
  /** The dialog's title (`mode="modal"`); defaults to the label, then the locale's "Select range" */
  dialogTitle?: string
  /**
   * What the dialog (`mode="modal"`) opens on: the month grid (`picker`) or the two typed dates (`input`, Compose's
   * `initialDisplayMode = DisplayMode.Input`); v-model:display-mode keeps the toggle's choice for the next time
   */
  displayMode?: 'picker' | 'input'
  /** Show the dialog's header toggle between picking and typing (`mode="modal"`, Compose's showModeToggle) */
  showModeToggle?: boolean
  /**
   * The dialog (`mode="modal"`): `true` fills the screen, as Compose's DateRangePickerSample; `false`: a centered 360px
   * dialog; `'auto'`: full screen while the window's shorter side is at most 480px (MDC-Android's range picker rule),
   * the dialog otherwise, switching live on resize
   */
  fullscreen?: boolean | 'auto'
  /** The dialog's confirm button text (`mode="modal"`) — defaults to the current locale's "Save" */
  confirmText?: string
}>(), { tonal: () => globalDefault('MDateRangePicker', 'tonal', false), displayMode: 'picker', showModeToggle: true, fullscreen: 'auto' })

const localeStrings = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? localeStrings.lang)

const emit = defineEmits<{ blur: []; 'update:modelValue': [DateRange]; 'update:displayMode': ['picker' | 'input'] }>()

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
  setValue: (v) => emit('update:modelValue', v as DateRange),
  isEmpty: (v) => !(v as DateRange | null)?.start || !(v as DateRange | null)?.end,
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
const picking = ref<'start' | 'end'>('start')

const viewDate = ref(
  props.modelValue.start ? new Date(props.modelValue.start + 'T00:00:00') : new Date()
)
watch(() => props.modelValue.start, (v) => {
  if (v) viewDate.value = new Date(v + 'T00:00:00')
})

function selectDay(iso: string) {
  if (picking.value === 'start') {
    emit('update:modelValue', { start: iso, end: null })
    picking.value = 'end'
  } else {
    const s = props.modelValue.start!
    if (iso < s) {
      emit('update:modelValue', { start: iso, end: null })
    } else {
      emit('update:modelValue', { start: s, end: iso })
      picking.value = 'start'
      open.value = false
    }
  }
}

const displayValue = computed(() => {
  const f = new Intl.DateTimeFormat(resolvedLocale.value, { day: 'numeric', month: 'short' })
  const s = props.modelValue.start ? f.format(new Date(props.modelValue.start + 'T00:00:00')) : '—'
  const e = props.modelValue.end ? f.format(new Date(props.modelValue.end + 'T00:00:00')) : '—'
  if (!props.modelValue.start && !props.modelValue.end) return ''
  return `${s}  →  ${e}`
})

function clear() { emit('update:modelValue', { start: null, end: null }); picking.value = 'start' }

// Under the field (above it when it doesn't fit), following it while open; a click outside or Escape closes it
const { style: dropPos } = useDropdownPopup({
  open: () => open.value && props.mode !== 'modal',
  anchor: triggerEl,
  popup: panelEl,
  close: () => (open.value = false),
})

watch(open, (v) => {
  if (v) {
    picking.value = props.modelValue.start && !props.modelValue.end ? 'end' : 'start'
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
      :placeholder="label || placeholder || localeStrings.selectRange"
      icon="date_range"
      :clearable="!!(modelValue.start || modelValue.end)"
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
          :aria-label="label || localeStrings.selectRange"
          class="fixed z-500 w-[360px] rounded-lg bg-surface-container-high px-3 shadow-elevation-3"
          :style="dropPos"
        >
          <!-- A plus (Compose has no docked range picker): which end is being picked, over the single picker's insides -->
          <p class="pt-3 text-center text-label-large text-on-surface-variant">
            {{ picking === 'start' ? (pickStartText ?? localeStrings.pickStart) : (pickEndText ?? localeStrings.pickEnd) }}
          </p>

          <MCalendarMonth
            range
            v-model:view="viewDate"
            :start="modelValue.start"
            :end="modelValue.end"
            :preview="picking === 'end'"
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
    <MDateRangePickerModal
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
      :fullscreen="fullscreen"
      :confirm-text="confirmText"
      @update:show="open = $event"
      @update:model-value="emit('update:modelValue', $event)"
      @update:display-mode="emit('update:displayMode', $event)"
    />
  </div>
</template>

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
import { computed, ref, watch } from 'vue'
import MPickerTrigger from './_MPickerTrigger.vue'
import { usePickerField, type PickerFieldBaseProps } from '../composables/_usePickerField'
import type { PopupMode } from '../composables/_usePopupMode'
import MCalendarMonth from './_MCalendarMonth.vue'
import { useLocale } from '../composables/useLocale'
import { DROPDOWN_TRANSITION } from '../composables/_useDropdownPopup'

const props = withDefaults(defineProps<PickerFieldBaseProps & {
  /** Selected date (YYYY-MM-DD, v-model) */
  modelValue: string | null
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
   * Split the month's title into a month button, which lays a grid of the twelve months over the days, and a year
   * button (the year grid), to jump to a month in one tap. Not in M3, whose pickers only jump by year
   */
  monthPicker?: boolean
  /**
   * Which days can be picked, on top of min/max (Compose's `SelectableDates.isSelectableDate`): called with each day
   * as YYYY-MM-DD; false shows it disabled
   */
  selectableDates?: (iso: string) => boolean
  /** Which years can be picked (`SelectableDates.isSelectableYear`): a year left out is disabled in the year grid, with all its days */
  selectableYears?: (year: number) => boolean
  /**
   * Locale for month/day names. Falls back to the app's configured locale (createM3UI({ locale })) — same
   * pattern as MRelativeTime
   */
  locale?: string
  /** Aria label for the previous-month button — defaults to the current locale's string */
  prevMonthLabel?: string
  /** Aria label for the next-month button — defaults to the current locale's string */
  nextMonthLabel?: string
  /**
   * How it opens: a panel under the field (`docked`), the same picker as a dialog (`modal`, its `MDatePickerModal`), or
   * `auto`: the dialog in a compact window (under 600px wide, a phone), the panel otherwise
   */
  mode?: PopupMode
  /** The dialog's title (`mode="modal"`); defaults to the label, then the locale's "Select date" */
  dialogTitle?: string
  /**
   * What the dialog (`mode="modal"`) opens on: the month grid (`picker`) or the typed date (`input`, Compose's
   * `initialDisplayMode = DisplayMode.Input`); v-model:display-mode keeps the toggle's choice for the next time
   */
  displayMode?: 'picker' | 'input'
  /** Show the dialog's header toggle between picking and typing (`mode="modal"`, Compose's showModeToggle) */
  showModeToggle?: boolean
}>(), { tonal: () => globalDefault('MDatePicker', 'tonal', false), monthPicker: () => globalDefault('MDatePicker', 'monthPicker', false), displayMode: 'picker', showModeToggle: true })

const localeStrings = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? localeStrings.lang)

const emit = defineEmits<{ blur: []; 'update:modelValue': [string | null]; 'update:displayMode': ['picker' | 'input'] }>()

const { validation, rootEl, open, modal, trigger, panelEl, dropPos, triggerProps, onFocusOut } = usePickerField(props, {
  setValue: (v) => emit('update:modelValue', v),
  onBlur: () => emit('blur'),
})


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
</script>

<template>
  <div ref="rootEl" class="flex flex-col gap-1" @focusout="onFocusOut">
    <!-- Trigger -->
    <MPickerTrigger
      ref="trigger"
      v-bind="triggerProps"
      :value="displayValue"
      :placeholder="placeholder || label || localeStrings.selectDate"
      icon="calendar_today"
      :clearable="!!modelValue"
      @toggle="open = !open"
      @clear="clear"
    />

    <!-- Calendar dropdown -->
    <MPortal>
      <Transition v-bind="DROPDOWN_TRANSITION">
        <!-- The docked picker as Compose's DatePickerDocked: a 360dp surface-container-high Surface, shapes.large
             (16dp), shadowElevation 6dp (level 3), holding DatePicker(title = null, headline = null,
             showModeToggle = false), i.e. DatePickerContent with its 12dp sides and no other padding -->
        <div
          v-if="open && !modal"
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
            :month-picker="monthPicker"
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
      v-if="modal"
      :show="open"
      :model-value="modelValue"
      :min="min"
      :max="max"
      :year-range="yearRange"
      :month-picker="monthPicker"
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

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
import { computed, ref, watch } from 'vue'
import MPickerTrigger from './_MPickerTrigger.vue'
import { usePickerField, type PickerFieldBaseProps } from '../composables/_usePickerField'
import type { PopupMode } from '../composables/_usePopupMode'
import MCalendarMonth from './_MCalendarMonth.vue'
import { useLocale } from '../composables/useLocale'
import { DROPDOWN_TRANSITION } from '../composables/_useDropdownPopup'

export interface DateRange {
  start: string | null
  end: string | null
}

const props = withDefaults(defineProps<PickerFieldBaseProps & {
  /** Selected date range (v-model); see `DateRange` */
  modelValue: DateRange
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
   * Split the month's title into a month button, which lays a grid of the twelve months over the days, and a year
   * button (the year grid), to jump to a month in one tap (the docked panel; the dialog's months scroll). Not in M3, whose pickers only jump by year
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
  /** Header text shown while picking the start date — defaults to the current locale's string */
  pickStartText?: string
  /** Header text shown while picking the end date — defaults to the current locale's string */
  pickEndText?: string
  /**
   * How it opens: a panel under the field (`docked`), the same picker as a dialog (`modal`, its `MDateRangePickerModal`), or
   * `auto`: the dialog in a compact window (under 600px wide, a phone), the panel otherwise
   */
  mode?: PopupMode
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
}>(), { tonal: () => globalDefault('MDateRangePicker', 'tonal', false), monthPicker: () => globalDefault('MDateRangePicker', 'monthPicker', false), displayMode: 'picker', showModeToggle: true, fullscreen: 'auto' })

const localeStrings = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? localeStrings.lang)

const emit = defineEmits<{ blur: []; 'update:modelValue': [DateRange]; 'update:displayMode': ['picker' | 'input'] }>()

const { validation, rootEl, open, modal, trigger, panelEl, dropPos, triggerProps, onFocusOut } = usePickerField(props, {
  setValue: (v) => emit('update:modelValue', v),
  onBlur: () => emit('blur'),
  isEmpty: (v) => !(v as DateRange | null)?.start || !(v as DateRange | null)?.end,
})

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
</script>

<template>
  <div ref="rootEl" class="flex flex-col gap-1" @focusout="onFocusOut">
    <MPickerTrigger
      ref="trigger"
      v-bind="triggerProps"
      :value="displayValue"
      :placeholder="label || placeholder || localeStrings.selectRange"
      icon="date_range"
      :clearable="!!(modelValue.start || modelValue.end)"
      @toggle="open = !open"
      @clear="clear"
    />

    <MPortal>
      <Transition v-bind="DROPDOWN_TRANSITION">
        <div
          v-if="open && !modal"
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
    <MDateRangePickerModal
      v-if="modal"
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

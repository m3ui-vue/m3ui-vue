<script setup lang="ts">
/**
 * The date picker laid out in the page, Compose's `DatePicker`: a header with the title, the picked date as the
 * headline and a toggle to typing it (`displayMode` `picker` / `input`, Compose's DateInput), over the month grid.
 * The value changes as soon as a day is picked or a whole valid date is typed; no OK button. For a field that opens
 * it, use MDatePicker; for a dialog with Cancel / OK, MDatePicker with `mode="modal"` (both share this picker's insides).
 *
 * @slot title The title over the headline ({ displayMode }); replaces the default "Select date"
 * @slot headline The headline ({ displayMode, start, end }): the picked date by default
 * @event update:modelValue The picked date (YYYY-MM-DD), or null while a typed date is incomplete or not allowed
 * @event update:displayMode The mode the toggle switched to — powers v-model:display-mode
 */
import { computed } from 'vue'
import MDatePickerContent, { type DatePickerDisplayMode } from './_MDatePickerContent.vue'
import { useLocale } from '../composables/useLocale'
import { globalDefault } from '../composables/_useDefaults'

const props = withDefaults(defineProps<{
  /** Selected date in YYYY-MM-DD format (v-model) */
  modelValue: string | null
  /** The month grid (`picker`) or the typed date (`input`); v-model:display-mode keeps the toggle's choice */
  displayMode?: DatePickerDisplayMode
  /** Show the toggle between picking and typing (Compose's showModeToggle) */
  showModeToggle?: boolean
  /** The title; `false` hides it (Compose's title = null). Default: the locale's "Select date" */
  title?: string | false
  /** Show the headline with the picked date */
  showHeadline?: boolean
  /** Minimum selectable date (YYYY-MM-DD) */
  min?: string
  /** Maximum selectable date (YYYY-MM-DD) */
  max?: string
  /**
   * Which days can be picked, on top of min/max (Compose's `SelectableDates.isSelectableDate`): called with each day
   * as YYYY-MM-DD; false shows it disabled and refuses it when typed
   */
  selectableDates?: (iso: string) => boolean
  /** Which years can be picked (`SelectableDates.isSelectableYear`): a year left out is disabled in the year grid, with all its days */
  selectableYears?: (year: number) => boolean
  /**
   * First and last year the year grid (opened from the month's title) offers and a typed date may fall in, as
   * `[from, to]`. Default 1900–2100, as Compose's DatePickerDefaults.YearRange
   */
  yearRange?: [number, number]
  /**
   * Split the month's title into a month button, which lays a grid of the twelve months over the days, and a year
   * button (the year grid), to jump to a month in one tap. Not in M3, whose pickers only jump by year
   */
  monthPicker?: boolean
  /** Locale for month/day names and the typed date's order. Falls back to the app's configured locale */
  locale?: string
  /** Aria label for the previous-month button — defaults to the current locale's string */
  prevMonthLabel?: string
  /** Aria label for the next-month button — defaults to the current locale's string */
  nextMonthLabel?: string
}>(), { modelValue: null, monthPicker: () => globalDefault('MDatePickerInline', 'monthPicker', false), displayMode: 'picker', showModeToggle: true, showHeadline: true, title: undefined })

const emit = defineEmits<{
  'update:modelValue': [string | null]
  'update:displayMode': [DatePickerDisplayMode]
}>()

const t = useLocale()
const resolvedLocale = computed(() => props.locale ?? t.lang)

function change(start: string | null) {
  if (start !== props.modelValue) emit('update:modelValue', start)
}
</script>

<template>
  <!-- DateEntryContainer: surface-container-high, at least 360dp wide (sizes on .m3-date-picker, so a class wins) -->
  <div class="m3-date-picker" role="group" :aria-label="title || t.selectDate">
    <MDatePickerContent
      :start="modelValue"
      :display-mode="displayMode"
      :show-mode-toggle="showModeToggle"
      :title="title"
      :show-headline="showHeadline"
      :min="min"
      :max="max"
      :year-range="yearRange"
      :month-picker="monthPicker"
      :selectable-dates="selectableDates"
      :selectable-years="selectableYears"
      :locale="resolvedLocale"
      :prev-label="prevMonthLabel"
      :next-label="nextMonthLabel"
      @change="change"
      @update:display-mode="emit('update:displayMode', $event)"
    >
      <template v-if="$slots.title" #title="s"><slot name="title" v-bind="s" /></template>
      <template v-if="$slots.headline" #headline="s"><slot name="headline" v-bind="s" /></template>
    </MDatePickerContent>
  </div>
</template>

<style>
@layer base {
  .m3-date-picker {
    width: 360px;
    max-width: 100%;
    background-color: var(--color-surface-container-high);
  }
}
</style>

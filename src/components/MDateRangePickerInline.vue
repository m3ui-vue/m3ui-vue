<script setup lang="ts">
/**
 * The date range picker laid out in the page, Compose's `DateRangePicker`: a header with the title, the range as the
 * headline and a toggle to typing the two dates (`displayMode` `picker` / `input`, Compose's DateRangeInput), over
 * the month grid. A click starts a range and the next one ends it (an earlier day starts it again); the value changes
 * at each step, with `end` null while it's half picked. For a field that opens it, use MDateRangePicker; for a dialog
 * with Cancel / OK, MDateRangePicker with `mode="modal"` (both share this picker's insides).
 *
 * @slot title The title over the headline ({ displayMode }); replaces the default "Select range" / "Enter dates"
 * @slot headline The headline ({ displayMode, start, end }): "start - end" by default
 * @event update:modelValue The range (`{ start, end }`) at each step
 * @event update:displayMode The mode the toggle switched to — powers v-model:display-mode
 */
import { computed, ref, watch } from 'vue'
import MDatePickerContent, { type DatePickerDisplayMode } from './_MDatePickerContent.vue'
import type { DateRange } from './MDateRangePicker.vue'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  /** Selected range (v-model) — see `DateRange` */
  modelValue: DateRange
  /** The month grid (`picker`) or the typed dates (`input`); v-model:display-mode keeps the toggle's choice */
  displayMode?: DatePickerDisplayMode
  /** Show the toggle between picking and typing (Compose's showModeToggle) */
  showModeToggle?: boolean
  /** The title; `false` hides it (Compose's title = null). Default: the locale's "Select range" ("Enter dates" typing) */
  title?: string | false
  /** Show the headline with the range */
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
  /** Locale for month/day names and the typed dates' order. Falls back to the app's configured locale */
  locale?: string
  /** Aria label for the previous-month button — defaults to the current locale's string */
  prevMonthLabel?: string
  /** Aria label for the next-month button — defaults to the current locale's string */
  nextMonthLabel?: string
}>(), { displayMode: 'picker', showModeToggle: true, showHeadline: true, title: undefined })

const emit = defineEmits<{
  'update:modelValue': [DateRange]
  'update:displayMode': [DatePickerDisplayMode]
}>()

const t = useLocale()
const resolvedLocale = computed(() => props.locale ?? t.lang)

function change(start: string | null, end: string | null) {
  emit('update:modelValue', { start, end })
}

// The mode on view: the list of months needs a height to scroll in, the typed dates take what they need
const mode = ref<DatePickerDisplayMode>(props.displayMode)
watch(() => props.displayMode, (m) => { mode.value = m })
function onMode(m: DatePickerDisplayMode) {
  mode.value = m
  emit('update:displayMode', m)
}
</script>

<template>
  <!-- DateEntryContainer: surface-container-high, at least 360dp wide (sizes on .m3-date-picker, so a class wins); while
       picking, 568dp tall (.m3-date-range-picker) for its list of months to scroll in -->
  <div class="m3-date-picker m3-date-range-picker" :data-mode="mode" role="group" :aria-label="title || t.selectRange">
    <MDatePickerContent
      range
      :start="modelValue?.start ?? null"
      :end="modelValue?.end ?? null"
      :display-mode="displayMode"
      :show-mode-toggle="showModeToggle"
      :title="title"
      :show-headline="showHeadline"
      :min="min"
      :max="max"
      :year-range="yearRange"
      :selectable-dates="selectableDates"
      :selectable-years="selectableYears"
      :locale="resolvedLocale"
      :prev-label="prevMonthLabel"
      :next-label="nextMonthLabel"
      @change="change"
      @update:display-mode="onMode"
    >
      <template v-if="$slots.title" #title="s"><slot name="title" v-bind="s" /></template>
      <template v-if="$slots.headline" #headline="s"><slot name="headline" v-bind="s" /></template>
    </MDatePickerContent>
  </div>
</template>

<style>
@layer base {
  /* Compose's DateRangePicker fills the height it's given (its months scroll): ContainerHeight (568dp) by default */
  .m3-date-range-picker {
    display: flex;
    flex-direction: column;
  }
  .m3-date-range-picker[data-mode='picker'] {
    height: 568px;
  }
}
</style>

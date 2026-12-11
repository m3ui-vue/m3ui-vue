<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the month grid of the date pickers (MDatePicker, MDateRangePicker and their
 * dialogs), Compose's DatePickerContent: the month's title as a menu button that lays the year grid over the days
 * (YearPicker), the month arrows, the weekdays and the days (_MCalendarDays). A single date is `start` alone; a range also has `end`,
 * and with `preview` the days up to the hovered one are marked while its end is being picked.
 */
import { nextTick, ref, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import MMonthYearButton from './_MMonthYearButton.vue'
import MYearGrid from './_MYearGrid.vue'
import MCalendarDays from './_MCalendarDays.vue'
import { useCalendarMonth } from '../composables/_useCalendarMonth'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  /** The selected date, or the range's start (YYYY-MM-DD) */
  start: string | null
  /** The range's end */
  end?: string | null
  /** Mark the days up to the hovered one (a range waiting for its end) */
  preview?: boolean
  min?: string
  max?: string
  yearRange?: [number, number]
  /** Days that can be picked (Compose's SelectableDates.isSelectableDate), on top of min/max */
  selectableDates?: (iso: string) => boolean
  /** Years that can be picked (SelectableDates.isSelectableYear): a year left out leaves out all its days */
  selectableYears?: (year: number) => boolean
  /** The resolved BCP 47 locale */
  locale: string
  prevLabel?: string
  nextLabel?: string
  /** Space under the title row */
  navClass?: string
  /** A range picker's: its days say whether they're the start, the end or in between */
  range?: boolean
}>(), { end: null, navClass: undefined, range: false })

const emit = defineEmits<{ pick: [iso: string] }>()

/** The month on view (v-model:view): the component moves it, the picker sets it when it opens on a value */
const view = defineModel<Date>('view', { required: true })
// A ref of its own, so two moves in one tick (a double click) both count before the picker's value comes back
const viewDate = ref(view.value)
watch(view, (v) => { if (v.getTime() !== viewDate.value.getTime()) viewDate.value = v })
watch(viewDate, (v) => { view.value = v })

const t = useLocale()
const { weekdays, weekdayNames, monthLabel, prevMonth, nextMonth, years, showYear } = useCalendarMonth(viewDate, {
  locale: () => props.locale,
  min: () => props.min,
  max: () => props.max,
  yearRange: () => props.yearRange,
  selectableDates: () => props.selectableDates,
  selectableYears: () => props.selectableYears,
})

// The arrows went past the month's first or last day: show that month (goToMonth), then focus the day
const daysEl = ref<HTMLElement | null>(null)
async function navigate(iso: string) {
  viewDate.value = new Date(`${iso.slice(0, 7)}-01T00:00:00`)
  await nextTick()
  daysEl.value?.querySelector<HTMLElement>(`[data-iso="${iso}"]`)?.focus()
}

const yearPicker = ref(false)
const yearToggle = ref<InstanceType<typeof MMonthYearButton>>()
function pickYear(year: number) {
  showYear(year)
  yearPicker.value = false
  yearToggle.value?.focus()
}
</script>

<template>
  <!-- MonthsNavigation: a 56dp row (MonthYearHeight) -->
  <div :class="navClass" class="flex h-14 items-center justify-between">
    <MMonthYearButton
      ref="yearToggle"
      :label="monthLabel"
      :expanded="yearPicker"
      :action="yearPicker ? t.dateSwitchToDay : t.dateSwitchToYear"
      @toggle="yearPicker = !yearPicker"
    />
    <!-- MonthsNavigation: two default IconButtons (40dp, in 48dp boxes) side by side, so the next arrow's container
         sits 4dp in from the row's end -->
    <div v-if="!yearPicker" class="flex">
      <MIconButton icon="chevron_left" :label="prevLabel ?? t.previousMonth" @click="prevMonth" />
      <MIconButton icon="chevron_right" :label="nextLabel ?? t.nextMonth" @click="nextMonth" />
    </div>
  </div>

  <div ref="daysEl" class="relative">
    <!-- WeekDays: a 48dp row of body-large on-surface narrow names (the full ones read), from the locale's first day -->
    <div class="grid h-12 grid-cols-7 items-center text-center">
      <span v-for="(wd, i) in weekdays" :key="i" class="text-body-large text-on-surface">
        <span aria-hidden="true">{{ wd }}</span><span class="sr-only">{{ weekdayNames[i] }}</span>
      </span>
    </div>

    <MCalendarDays
      :month="viewDate"
      :start="start"
      :end="end"
      :preview="preview"
      :min="min"
      :max="max"
      :selectable-dates="selectableDates"
      :selectable-years="selectableYears"
      :locale="locale"
      :range="range"
      @pick="emit('pick', $event)"
      @navigate="navigate"
    />

    <!-- Year grid, over the days and as tall as them -->
    <MYearGrid
      :open="yearPicker"
      :years="years"
      :view-year="viewDate.getFullYear()"
      :locale="locale"
      :label="t.dateSwitchToYear"
      @pick="pickYear"
    />
  </div>
</template>

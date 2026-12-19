<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the month grid of the date pickers (MDatePicker, MDateRangePicker and their
 * dialogs), Compose's DatePickerContent: the month's title as a menu button that lays the year grid over the days
 * (YearPicker), the month arrows, the weekdays and the days (_MCalendarDays). A single date is `start` alone; a range also has `end`,
 * and with `preview` the days up to the hovered one are marked while its end is being picked. With `monthPicker` (not
 * in M3, whose pickers only jump by year) the title splits into a month button and a year button, each with its grid,
 * and while the month grid is open the arrows step the year.
 */
import { computed, nextTick, ref, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import MMonthYearButton from './_MMonthYearButton.vue'
import MPickGrid from './_MPickGrid.vue'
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
  /** Split the title into a month button (a grid of the twelve months) and a year button (the year grid) */
  monthPicker?: boolean
}>(), { end: null, navClass: undefined, range: false, monthPicker: false })

const emit = defineEmits<{ pick: [iso: string] }>()

/** The month on view (v-model:view): the component moves it, the picker sets it when it opens on a value */
const view = defineModel<Date>('view', { required: true })
// A ref of its own, so two moves in one tick (a double click) both count before the picker's value comes back
const viewDate = ref(view.value)
watch(view, (v) => { if (v.getTime() !== viewDate.value.getTime()) viewDate.value = v })
watch(viewDate, (v) => { view.value = v })

const t = useLocale()
const { weekdays, weekdayNames, monthLabel, prevMonth, nextMonth, years, showYear, months, showMonth, monthName, yearName } = useCalendarMonth(viewDate, {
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

// The grid over the days: the years (Compose's YearPicker), the months (`monthPicker`), or none
const grid = ref<'year' | 'month' | null>(null)
const yearPicker = computed(() => grid.value === 'year')
const toggle = (which: 'year' | 'month') => { grid.value = grid.value === which ? null : which }
const yearToggle = ref<InstanceType<typeof MMonthYearButton>>()
const monthToggle = ref<InstanceType<typeof MMonthYearButton>>()
function pickYear(year: number) {
  showYear(year)
  grid.value = null
  yearToggle.value?.focus()
}
function pickMonth(month: number) {
  showMonth(month)
  grid.value = null
  monthToggle.value?.focus()
}

const now = new Date()
const yearItems = computed(() => {
  const f = new Intl.NumberFormat(props.locale, { useGrouping: false })
  return years.value.map((y) => ({ value: y.year, label: f.format(y.year), disabled: y.disabled }))
})
// The arrows over the month grid step the year (showYear keeps the month on view inside min/max). Off past the last
// year of yearRange or min/max that has a day to pick
const year = computed(() => viewDate.value.getFullYear())
const canPrevYear = computed(() => years.value.some((y) => y.year < year.value && !y.disabled))
const canNextYear = computed(() => years.value.some((y) => y.year > year.value && !y.disabled))
const stepYear = (by: number) => showYear(year.value + by)
const monthItems = computed(() => months.value.map((m) => ({ value: m.month, label: m.label, ariaLabel: m.name, disabled: m.disabled })))
</script>

<template>
  <!-- MonthsNavigation: a 56dp row (MonthYearHeight) -->
  <div :class="navClass" class="flex h-14 items-center justify-between">
    <div v-if="monthPicker" class="flex min-w-0">
      <MMonthYearButton
        ref="monthToggle"
        :label="monthName"
        :expanded="grid === 'month'"
        :action="grid === 'month' ? t.dateSwitchToDay : t.dateSwitchToMonth"
        @toggle="toggle('month')"
      />
      <MMonthYearButton
        ref="yearToggle"
        :label="yearName"
        :expanded="grid === 'year'"
        :action="grid === 'year' ? t.dateSwitchToDay : t.dateSwitchToYear"
        @toggle="toggle('year')"
      />
    </div>
    <MMonthYearButton
      v-else
      ref="yearToggle"
      :label="monthLabel"
      :expanded="yearPicker"
      :action="yearPicker ? t.dateSwitchToDay : t.dateSwitchToYear"
      @toggle="toggle('year')"
    />
    <!-- MonthsNavigation: two default IconButtons (40dp, in 48dp boxes) side by side, so the next arrow's container
         sits 4dp in from the row's end -->
    <div v-if="!grid" class="flex">
      <MIconButton icon="chevron_left" :label="prevLabel ?? t.previousMonth" @click="prevMonth" />
      <MIconButton icon="chevron_right" :label="nextLabel ?? t.nextMonth" @click="nextMonth" />
    </div>
    <div v-else-if="grid === 'month'" class="flex">
      <MIconButton icon="chevron_left" :label="t.previousYear" :disabled="!canPrevYear" @click="stepYear(-1)" />
      <MIconButton icon="chevron_right" :label="t.nextYear" :disabled="!canNextYear" @click="stepYear(1)" />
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
    <MPickGrid
      :open="yearPicker"
      :items="yearItems"
      :selected="viewDate.getFullYear()"
      :current="now.getFullYear()"
      :label="t.dateSwitchToYear"
      @pick="pickYear"
    />
    <!-- Month grid (`monthPicker`), the same pills: the month on view filled, this month outlined -->
    <MPickGrid
      :open="grid === 'month'"
      :items="monthItems"
      :selected="viewDate.getMonth()"
      :current="viewDate.getFullYear() === now.getFullYear() ? now.getMonth() : undefined"
      spread
      :label="t.dateSwitchToMonth"
      @pick="pickMonth"
    />
  </div>
</template>

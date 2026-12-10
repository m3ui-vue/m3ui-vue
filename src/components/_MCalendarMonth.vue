<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the month grid of the date pickers (MDatePicker, MDateRangePicker and their
 * dialogs), Compose's DatePickerContent: the month's title as a menu button that lays the year grid over the days
 * (YearPicker), the month arrows, the weekdays and the days. A single date is `start` alone; a range also has `end`,
 * and with `preview` the days up to the hovered one are marked while its end is being picked.
 */
import { ref, watch, computed } from 'vue'
import MIconButton from './MIconButton.vue'
import MMonthYearButton from './_MMonthYearButton.vue'
import MYearGrid from './_MYearGrid.vue'
import { useCalendarMonth, type CalendarDay } from '../composables/_useCalendarMonth'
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
}>(), { end: null, navClass: 'mb-2', range: false })

const emit = defineEmits<{ pick: [iso: string] }>()

/** The month on view (v-model:view): the component moves it, the picker sets it when it opens on a value */
const view = defineModel<Date>('view', { required: true })
// A ref of its own, so two moves in one tick (a double click) both count before the picker's value comes back
const viewDate = ref(view.value)
watch(view, (v) => { if (v.getTime() !== viewDate.value.getTime()) viewDate.value = v })
watch(viewDate, (v) => { view.value = v })

const t = useLocale()
const { weekdays, monthLabel, days, prevMonth, nextMonth, isToday, years, showYear } = useCalendarMonth(viewDate, {
  locale: () => props.locale,
  min: () => props.min,
  max: () => props.max,
  yearRange: () => props.yearRange,
  selectableDates: () => props.selectableDates,
  selectableYears: () => props.selectableYears,
})

const yearPicker = ref(false)
const yearToggle = ref<InstanceType<typeof MMonthYearButton>>()
function pickYear(year: number) {
  showYear(year)
  yearPicker.value = false
  yearToggle.value?.focus()
}

const isSelected = (day: CalendarDay) => day.iso === props.start || day.iso === props.end

const hovered = ref<string | null>(null)
// The range on view, ends sorted: the end being picked is the hovered day while previewing
const span = computed<[string, string] | null>(() => {
  const end = props.end ?? (props.preview ? hovered.value : null)
  if (!props.start || !end || end === props.start) return null
  return props.start < end ? [props.start, end] : [end, props.start]
})
function inRange(iso: string) {
  return !!span.value && iso > span.value[0] && iso < span.value[1]
}

// Compose's drawRangeBackground: one band of RangeSelectionActiveIndicatorContainerColor (secondary-container),
// RangeSelectionActiveIndicatorContainerHeight (40dp) tall, from the middle of the first day to the middle of the
// last, running edge to edge on the weeks in between. Drawn here a cell at a time (the columns have no gap, so the
// pieces join): the first day's piece covers its end half, the last day's its start half, every other day all of
// it. Logical insets, so it mirrors in RTL as Compose's isRtl branch does.
// While the end is still being picked (preview), the band stops at the edge of the hovered day instead of reaching
// into it: a half band under the pointer's circle looked cut off. Once picked, the end gets its half as Compose's.
function bandEdge(iso: string): 'first' | 'last' | 'middle' | null {
  if (!span.value) return null
  if (props.preview && !props.end && iso === hovered.value) return null
  if (iso === span.value[0]) return 'first'
  if (iso === span.value[1]) return 'last'
  return inRange(iso) ? 'middle' : null
}
const BAND = { first: 'start-1/2 end-0', last: 'start-0 end-1/2', middle: 'inset-x-0' } as const

// The day's indicator, Compose's Day: a DateContainerWidth × DateContainerHeight (40 × 40dp) CornerFull circle centered
// in the cell, which stays the hit area. Selected: primary / on-primary; today: 1dp primary outline (also in a range,
// as Compose draws it whenever the day isn't selected); in a range: on-secondary-container text over the band
// (SelectionDateInRangeRangeLabelTextColor); hover is the circle's state layer.
function dayClass(day: CalendarDay) {
  const selected = isSelected(day)
  const today = isToday(day.iso) && !selected ? 'border border-primary' : ''
  if (day.disabled) return `${today} text-on-surface/25`
  if (selected) return 'bg-primary text-on-primary'
  if (inRange(day.iso)) return `${today} text-on-secondary-container group-hover:bg-on-secondary-container/8`
  if (isToday(day.iso)) return `${today} text-primary group-hover:bg-primary/8`
  if (day.current) return 'text-on-surface group-hover:bg-on-surface/8'
  return 'text-on-surface-variant/50 group-hover:bg-on-surface/8'
}

// Each day reads as Compose's Day: a button, pressed when selected, named by its full date after its state
// (dayContentDescription: "Start date" / "End date" / "In range", then "Today"); today is also aria-current
const fullDate = computed(() => {
  try { return new Intl.DateTimeFormat(props.locale, { dateStyle: 'full' }) } catch { return new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }) }
})
function dayLabel(day: CalendarDay) {
  const state: string[] = []
  if (props.range) {
    if (day.iso === props.start) state.push(t.dateRangeStart)
    else if (day.iso === props.end) state.push(t.dateRangeEnd)
    else if (inRange(day.iso)) state.push(t.dateInRange)
  }
  if (isToday(day.iso)) state.push(t.today)
  const date = fullDate.value.format(new Date(`${day.iso}T00:00:00`))
  return state.length ? `${state.join(', ')}, ${date}` : date
}

function pick(day: CalendarDay) {
  if (!day.disabled) emit('pick', day.iso)
}
</script>

<template>
  <div :class="navClass" class="flex h-10 items-center justify-between">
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

  <div class="relative">
    <div class="mb-1 grid grid-cols-7 text-center">
      <span v-for="wd in weekdays" :key="wd" class="py-1 text-body-large font-medium text-on-surface">{{ wd }}</span>
    </div>

    <!-- No column gap: the range band's pieces must meet -->
    <div class="grid grid-cols-7 gap-y-0.5">
      <button
        v-for="(day, i) in days"
        :key="i"
        type="button"
        class="group relative flex h-10 w-full items-center justify-center text-body-medium outline-none"
        :class="day.disabled ? 'cursor-not-allowed' : 'cursor-pointer'"
        :aria-label="dayLabel(day)"
        :aria-pressed="isSelected(day)"
        :aria-current="isToday(day.iso) ? 'date' : undefined"
        :disabled="day.disabled"
        @mouseenter="preview && (hovered = day.iso)"
        @click="pick(day)"
      >
        <span
          v-if="range && bandEdge(day.iso)"
          data-range-band
          :data-edge="bandEdge(day.iso)"
          aria-hidden="true"
          class="absolute inset-y-0 bg-secondary-container"
          :class="BAND[bandEdge(day.iso)!]"
        />
        <span
          data-day-indicator
          class="relative flex size-10 items-center justify-center rounded-full transition-colors duration-100 group-focus-visible:outline-3 group-focus-visible:outline-solid group-focus-visible:outline-secondary group-focus-visible:outline-offset-2"
          :class="dayClass(day)"
        >{{ day.date }}</span>
      </button>
    </div>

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

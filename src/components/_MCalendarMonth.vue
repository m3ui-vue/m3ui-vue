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
})

const yearPicker = ref(false)
const yearToggle = ref<InstanceType<typeof MMonthYearButton>>()
function pickYear(year: number) {
  showYear(year)
  yearPicker.value = false
  yearToggle.value?.focus()
}

const hovered = ref<string | null>(null)
function inRange(iso: string) {
  const end = props.end ?? hovered.value
  if (!props.start || !end) return false
  const lo = props.start < end ? props.start : end
  const hi = props.start < end ? end : props.start
  return iso > lo && iso < hi
}

function dayClass(day: CalendarDay) {
  if (day.disabled) return 'cursor-not-allowed text-on-surface/25 rounded-full'
  if (day.iso === props.start || day.iso === props.end) return 'bg-primary text-on-primary rounded-full'
  if (inRange(day.iso)) return 'bg-primary/12 text-on-surface cursor-pointer'
  if (isToday(day.iso)) return 'border border-primary text-primary rounded-full cursor-pointer hover:bg-primary/8'
  if (day.current) return 'cursor-pointer text-on-surface rounded-full hover:bg-on-surface/8'
  return 'cursor-pointer text-on-surface-variant/50 rounded-full hover:bg-on-surface/8'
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
const isSelected = (day: CalendarDay) => day.iso === props.start || day.iso === props.end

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
    <div v-if="!yearPicker" class="flex">
      <MIconButton icon="chevron_left" :label="prevLabel ?? t.previousMonth" :size="36" @click="prevMonth" />
      <MIconButton icon="chevron_right" :label="nextLabel ?? t.nextMonth" :size="36" @click="nextMonth" />
    </div>
  </div>

  <div class="relative">
    <div class="mb-1 grid grid-cols-7 gap-0.5 text-center">
      <span v-for="wd in weekdays" :key="wd" class="py-1 text-body-large font-medium text-on-surface">{{ wd }}</span>
    </div>

    <div class="grid grid-cols-7 gap-0.5">
      <button
        v-for="(day, i) in days"
        :key="i"
        type="button"
        class="flex h-10 w-full items-center justify-center text-body-medium transition-colors duration-100"
        :class="dayClass(day)"
        :aria-label="dayLabel(day)"
        :aria-pressed="isSelected(day)"
        :aria-current="isToday(day.iso) ? 'date' : undefined"
        :disabled="day.disabled"
        @mouseenter="preview && (hovered = day.iso)"
        @click="pick(day)"
      >
        {{ day.date }}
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

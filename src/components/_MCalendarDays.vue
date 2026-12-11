<script setup lang="ts">
/*
 * Internal (not exported from index.ts): one month's days, Compose's Month: the day buttons with the selection, today's
 * outline and a range's band. The month grid (_MCalendarMonth, under its title and arrows) and the range picker's
 * vertical list of months (_MCalendarMonthList) both draw their days with it. `list` is the list's Month as Compose
 * draws it: 48dp rows (RecommendedSizeForAccessibility × MaxCalendarRows), body-large labels (DateLabelTextFont) and
 * empty cells for the days of the months around it, which the list shows in their own month.
 */
import { computed, toRef } from 'vue'
import { useCalendarMonth, type CalendarDay } from '../composables/_useCalendarMonth'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  /** The month whose days these are (any day in it) */
  month: Date
  /** The selected date, or the range's start (YYYY-MM-DD) */
  start: string | null
  /** The range's end */
  end?: string | null
  /** Mark the days up to the hovered one (a range waiting for its end) */
  preview?: boolean
  min?: string
  max?: string
  selectableDates?: (iso: string) => boolean
  selectableYears?: (year: number) => boolean
  /** The resolved BCP 47 locale */
  locale: string
  /** A range picker's: its days say whether they're the start, the end or in between */
  range?: boolean
  /** Compose's Month in the range picker's list: 48dp rows, body-large labels, no days of the months around it */
  list?: boolean
}>(), { end: null, range: false, list: false })

const emit = defineEmits<{ pick: [iso: string] }>()

/** The day under the pointer while a range's end is picked; shared by the months of a list (v-model:hovered) */
const hovered = defineModel<string | null>('hovered', { default: null })

const t = useLocale()
const { days, isToday } = useCalendarMonth(toRef(props, 'month'), {
  locale: () => props.locale,
  min: () => props.min,
  max: () => props.max,
  selectableDates: () => props.selectableDates,
  selectableYears: () => props.selectableYears,
})

const isSelected = (day: CalendarDay) => day.iso === props.start || day.iso === props.end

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
  <!-- No column gap: the range band's pieces must meet -->
  <div class="grid grid-cols-7" :class="list ? undefined : 'gap-y-0.5'">
    <template v-for="(day, i) in days" :key="i">
      <!-- Compose's empty cell: the list shows the days around the month in their own months -->
      <span v-if="list && !day.current" aria-hidden="true" class="h-12" />
      <button
        v-else
        type="button"
        class="group relative flex items-center justify-center outline-none"
        :class="[list ? 'h-12 w-full text-body-large' : 'h-10 w-full text-body-medium', day.disabled ? 'cursor-not-allowed' : 'cursor-pointer']"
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
          class="absolute bg-secondary-container"
          :class="[BAND[bandEdge(day.iso)!], list ? 'inset-y-1' : 'inset-y-0']"
        />
        <span
          data-day-indicator
          class="relative flex size-10 items-center justify-center rounded-full transition-colors duration-100 group-focus-visible:outline-3 group-focus-visible:outline-solid group-focus-visible:outline-secondary group-focus-visible:outline-offset-2"
          :class="dayClass(day)"
        >{{ day.date }}</span>
      </button>
    </template>
  </div>
</template>

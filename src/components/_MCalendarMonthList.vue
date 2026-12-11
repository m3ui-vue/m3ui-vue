<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the range picker's months, Compose's DateRangePickerContent: the weekdays
 * fixed on top (WeekDays, a 48dp row) over VerticalMonthsList, every month of yearRange one under another, each with
 * its month and year (RangeSelectionMonthSubheadFont, title-small in on-surface-variant, CalendarMonthSubheadPadding
 * 24dp start, 20dp over, 8dp under) over its Month (six 48dp rows). No month arrows and no year grid: the list
 * scrolls. The month on view (v-model:view) is the first one showing (updateDisplayedMonth); setting it to another
 * month scrolls there, as Compose's LaunchedEffect(monthIndex). Only the months on screen (and one each side) are
 * rendered, as LazyColumn composes only its visible items: every month has the same height.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import MCalendarDays from './_MCalendarDays.vue'
import { useCalendarMonth } from '../composables/_useCalendarMonth'

const props = withDefaults(defineProps<{
  start: string | null
  end?: string | null
  /** Mark the days up to the hovered one (a range waiting for its end) */
  preview?: boolean
  min?: string
  max?: string
  yearRange?: [number, number]
  selectableDates?: (iso: string) => boolean
  selectableYears?: (year: number) => boolean
  /** The resolved BCP 47 locale */
  locale: string
}>(), { end: null })

const emit = defineEmits<{ pick: [iso: string] }>()

/** The month on view: the first one showing */
const view = defineModel<Date>('view', { required: true })

/** One month's height: the 48dp subhead (20 + 20 + 8) and six 48dp weeks */
const MONTH_HEIGHT = 48 + 6 * 48

const range = computed<[number, number]>(() => props.yearRange ?? [1900, 2100])
const count = computed(() => (range.value[1] - range.value[0] + 1) * 12)
const monthAt = (i: number) => new Date(range.value[0] + Math.floor(i / 12), i % 12, 1)
const indexOf = (d: Date) => Math.min(Math.max((d.getFullYear() - range.value[0]) * 12 + d.getMonth(), 0), count.value - 1)

const { weekdays, weekdayNames } = useCalendarMonth(view, { locale: () => props.locale, min: () => props.min, max: () => props.max })

const monthYear = computed(() => {
  try { return new Intl.DateTimeFormat(props.locale, { month: 'long', year: 'numeric' }) } catch { return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }) }
})

const scroller = ref<HTMLElement | null>(null)
// From the start on the month on view, so the first render (and the server's) already shows it
const scrollTop = ref(indexOf(view.value) * MONTH_HEIGHT)
const viewport = ref(0)
const first = computed(() => Math.floor(scrollTop.value / MONTH_HEIGHT))
// The months on screen and one each side (at least three: a list with no layout yet still shows its first month)
const shown = computed(() => {
  const last = Math.floor((scrollTop.value + Math.max(viewport.value, MONTH_HEIGHT * 2)) / MONTH_HEIGHT)
  const out: number[] = []
  for (let i = Math.max(first.value - 1, 0); i <= Math.min(last + 1, count.value - 1); i++) out.push(i)
  return out
})

const hovered = ref<string | null>(null)

function scrollTo(index: number) {
  const el = scroller.value
  if (!el) return
  el.scrollTop = index * MONTH_HEIGHT
  scrollTop.value = index * MONTH_HEIGHT
}

function onScroll() {
  const el = scroller.value!
  scrollTop.value = el.scrollTop
  viewport.value = el.clientHeight
  const month = monthAt(first.value)
  if (indexOf(view.value) !== first.value) view.value = month
}

// The month on view changed from outside (not by this list's scroll): show it at the top
watch(view, (d) => {
  if (indexOf(d) !== first.value) scrollTo(indexOf(d))
})

// The arrows went to a day of the month before or after: brought in if it isn't rendered, then focused (the browser
// scrolls a focused day into view)
async function navigate(iso: string) {
  const index = indexOf(new Date(`${iso.slice(0, 7)}-01T00:00:00`))
  if (!shown.value.includes(index)) scrollTo(index)
  await nextTick()
  scroller.value?.querySelector<HTMLElement>(`[data-iso="${iso}"]`)?.focus()
}

onMounted(() => {
  viewport.value = scroller.value?.clientHeight ?? 0
  scrollTo(indexOf(view.value))
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- WeekDays: a 48dp row of body-large on-surface narrow names, read as the full ones -->
    <div class="grid h-12 shrink-0 grid-cols-7 items-center text-center">
      <span v-for="(wd, i) in weekdays" :key="i" class="text-body-large text-on-surface">
        <span aria-hidden="true">{{ wd }}</span><span class="sr-only">{{ weekdayNames[i] }}</span>
      </span>
    </div>
    <div ref="scroller" data-month-list class="relative min-h-0 flex-1 overflow-y-auto" @scroll.passive="onScroll">
      <div class="relative" :style="{ height: `${count * MONTH_HEIGHT}px` }">
        <div
          v-for="i in shown"
          :key="i"
          data-month-item
          class="absolute inset-x-0"
          :style="{ top: `${i * MONTH_HEIGHT}px`, height: `${MONTH_HEIGHT}px` }"
        >
          <div class="h-12 ps-6 pt-5 pb-2 text-title-small text-on-surface-variant">{{ monthYear.format(monthAt(i)) }}</div>
          <MCalendarDays
            v-model:hovered="hovered"
            range
            cross-weeks
            :month="monthAt(i)"
            :start="start"
            :end="end"
            :preview="preview"
            :min="min"
            :max="max"
            :selectable-dates="selectableDates"
            :selectable-years="selectableYears"
            :locale="locale"
            @pick="emit('pick', $event)"
            @navigate="navigate"
          />
        </div>
      </div>
    </div>
  </div>
</template>

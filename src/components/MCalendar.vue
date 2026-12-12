<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A calendar of events: a month grid with color-coded, clickable events, plus week and day views (events at
 * their times, overlapping ones side by side, through MScheduler) and an agenda list. `view="auto"` shows the
 * agenda when the calendar is narrow (a phone) and the month otherwise. `range-change` tells the app which days
 * are on screen, to fetch just those. Pick a day to open its detail (`#day-detail`): a side panel when there's
 * room, a bottom sheet on a phone. `variant="expressive"`: tonal day tiles, today in a filled primary shape,
 * the selected day morphing into its shape, and the month sliding in on a spring.
 *
 * @slot event An event's content (a month pill, a week/day block, an agenda row): `{ event, view }`
 * @slot count A day's content with `density="count"`: `{ date, events }` (the number of events by default)
 * @slot day-detail The selected day's detail: `{ date, events, close }`
 * @event dateClick Emitted when an empty part of a day cell is clicked
 * @event eventClick Emitted when an event is clicked
 * @event moreClick A day's "+N" (or a week/day group of overlapping events) was clicked: `(date, events)`
 * @event rangeChange The days on screen changed (on mount too): `{ start, end }`, inclusive `YYYY-MM-DD`
 * @event update:view The view changed (the view switcher, a day header in the week view)
 * @event update:date Navigation changed the date shown (`YYYY-MM-DD`)
 * @event update:selectedDate A day was picked, or its detail closed (`null`)
 */
import { computed, nextTick, ref, useSlots, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MButton from './MButton.vue'
import MSegmentedButton from './MSegmentedButton.vue'
import MScheduler, { type SchedulerEvent } from './MScheduler.vue'
import MBottomSheet from './MBottomSheet.vue'
import MCalendarDayMark from './_MCalendarDayMark.vue'
import { useLocale } from '../composables/useLocale'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { motionSprings, shouldReduceMotion } from '../composables/motion'
import { playSamples, sampleSpring } from '../composables/_springAnimation'
import { isRtl } from '../composables/_rtl'

export type CalendarView = 'month' | 'week' | 'day' | 'agenda'
export type CalendarEventColor = 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info' | 'neutral'

export interface CalendarEvent {
  id: string | number
  title: string
  /** Its day, `YYYY-MM-DD` */
  date: string
  /** Start time on its day (`21:00`), or a full datetime. Without one it's an all-day event */
  start?: string
  /** End time (`22:30`) or datetime, exclusive; an hour after the start by default */
  end?: string
  /** All day, even with a start time */
  allDay?: boolean
  /** Its tone: a status, a kind (confirmed, seated, cancelled…) */
  color?: CalendarEventColor
  icon?: string
}

export interface CalendarRange {
  start: string
  end: string
}

const props = withDefaults(defineProps<{
  /** Array of events to render on the grid (see `CalendarEvent`) */
  events?: CalendarEvent[]
  /**
   * Locale for month/weekday names, via Intl.DateTimeFormat. Falls back to the app's configured locale
   * (createM3UI({ locale })) — same pattern as MRelativeTime
   */
  locale?: string
  /** Label for the Today button — falls back to the locale's own string when unset */
  todayLabel?: string
  /** Aria label for the previous button — falls back to the locale's own string when unset */
  prevMonthLabel?: string
  /** Aria label for the next button — falls back to the locale's own string when unset */
  nextMonthLabel?: string
  /** `expressive`: tonal day tiles, today and the selected day as filled shapes, the month sliding in on a spring */
  variant?: 'standard' | 'expressive'
  /** The view; `auto` is the agenda when the calendar is compact (under 600px) and the month otherwise. v-model:view */
  view?: CalendarView | 'auto'
  /** Views offered in the header's switcher (none with one view) */
  views?: CalendarView[]
  /** A date in the period shown (`YYYY-MM-DD`), today by default. v-model:date follows navigation */
  date?: string
  /** The picked day (`YYYY-MM-DD`), whose `#day-detail` opens. v-model:selected-date */
  selectedDate?: string | null
  /** Events shown in a month cell before a "+N" pill */
  maxEvents?: number
  /** `count`: month cells show how many events a day has (`#count` to draw more, like "12 · 38 p.") instead of the pills */
  density?: 'events' | 'count'
  /** Tint each month cell by how many events it has against the busiest day shown, to spot loaded days */
  loadTone?: boolean
  /** First day of the week: 0 = Sunday, 1 = Monday */
  weekStartsOn?: 0 | 1
  /** Week/day views: first hour shown */
  startHour?: number
  /** Week/day views: hour the grid ends at */
  endHour?: number
  /** Week/day views: height of an hour, in px */
  hourHeight?: number
  /** Week/day views: more overlapping events than this become one group block ("4 events · 21:00") */
  maxColumns?: number
  /** Where the day detail opens: a side panel, a bottom sheet, or `auto` (side panel from 840px wide) */
  detail?: 'auto' | 'side' | 'sheet'
}>(), {
  events: () => [],
  variant: () => globalDefault('MCalendar', 'variant', 'standard'),
  view: 'month',
  views: () => ['month'],
  maxEvents: 2,
  density: 'events',
  loadTone: false,
  weekStartsOn: 1,
  startHour: 7,
  endHour: 22,
  hourHeight: 56,
  detail: 'auto',
})

const emit = defineEmits<{
  dateClick: [string]
  eventClick: [CalendarEvent]
  moreClick: [string, CalendarEvent[]]
  rangeChange: [CalendarRange]
  'update:view': [CalendarView]
  'update:date': [string]
  'update:selectedDate': [string | null]
}>()

defineSlots<{
  event?: (scope: { event: CalendarEvent; view: CalendarView }) => unknown
  count?: (scope: { date: string; events: CalendarEvent[] }) => unknown
  'day-detail'?: (scope: { date: string; events: CalendarEvent[]; close: () => void }) => unknown
}>()
const slots = useSlots()

const t = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? t.lang)
const x = computed(() => props.variant === 'expressive')

// ── Dates ────────────────────────────────────────────────────────────────────────────────────────
function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** A date-only string is local midnight (`new Date('2026-10-17')` alone would be UTC) */
const parse = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00`) : new Date(s))
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const startOfWeek = (d: Date) => addDays(d, -((d.getDay() - props.weekStartsOn + 7) % 7))

const todayIso = iso(new Date())

// ── State: the date shown, the view, the picked day ──────────────────────────────────────────────
const anchor = ref(props.date ? parse(props.date) : new Date())
watch(() => props.date, (d) => d && d !== iso(anchor.value) && (anchor.value = parse(d)))
const currentView = ref(props.view)
watch(() => props.view, (v) => (currentView.value = v))
const selected = ref<string | null>(props.selectedDate ?? null)
watch(() => props.selectedDate, (d) => (selected.value = d ?? null))
// Standard shows a selected day only when the app follows it (v-model:selected-date or #day-detail)
const showSelection = computed(() => x.value || props.selectedDate !== undefined || !!slots['day-detail'])

const rootEl = ref<HTMLElement>()
const { width, widthClass } = useWindowSizeClass(rootEl)
// Unmeasured (the server, before mount) counts as wide: the month, like the calendar always showed
const compact = computed(() => width.value > 0 && widthClass.value === 'compact')
const activeView = computed<CalendarView>(() =>
  currentView.value === 'auto' ? (compact.value ? 'agenda' : 'month') : currentView.value,
)

function setDate(d: Date) {
  anchor.value = d
  emit('update:date', iso(d))
}
function setView(v: CalendarView) {
  currentView.value = v
  emit('update:view', v)
}
function select(date: string | null) {
  selected.value = date
  emit('update:selectedDate', date)
}

// ── Events by day ────────────────────────────────────────────────────────────────────────────────
const timeOf = (ev: CalendarEvent) => (ev.allDay || !ev.start ? '' : ev.start.includes('T') ? ev.start.slice(11, 16) : ev.start)
const byDay = computed(() => {
  const map = new Map<string, CalendarEvent[]>()
  for (const ev of props.events) {
    if (!map.has(ev.date)) map.set(ev.date, [])
    map.get(ev.date)!.push(ev)
  }
  // All-day first, then by time
  for (const list of map.values()) list.sort((a, b) => timeOf(a).localeCompare(timeOf(b)))
  return map
})
const eventsOn = (date: string) => byDay.value.get(date) ?? []

// ── Month grid ───────────────────────────────────────────────────────────────────────────────────
interface CalendarDay {
  date: number
  iso: string
  current: boolean
  events: CalendarEvent[]
}

const monthStart = computed(() => new Date(anchor.value.getFullYear(), anchor.value.getMonth(), 1))
const calendarDays = computed<CalendarDay[]>(() => {
  const first = startOfWeek(monthStart.value)
  const m = monthStart.value.getMonth()
  return Array.from({ length: 42 }, (_, i) => {
    const d = addDays(first, i)
    const key = iso(d)
    return { date: d.getDate(), iso: key, current: d.getMonth() === m, events: eventsOn(key) }
  })
})

const WEEKDAYS = computed(() => {
  const f = new Intl.DateTimeFormat(resolvedLocale.value, { weekday: 'short' })
  // 2024-01-07 is a Sunday
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 7 + props.weekStartsOn + i)))
})

// The busiest day shown sets the top of the load tone
const busiest = computed(() => calendarDays.value.reduce((n, d) => (d.current ? Math.max(n, d.events.length) : n), 0))
/** 1–4, how loaded a day is against the busiest one (0 without loadTone or events) */
const loadLevel = (day: CalendarDay) =>
  props.loadTone && day.events.length && busiest.value ? Math.ceil((day.events.length / busiest.value) * 4) : 0
function loadStyle(day: CalendarDay) {
  const level = loadLevel(day)
  if (!level) return undefined
  // Four steps of primary-container over the cell's own color
  const base = x.value ? 'var(--color-surface-container)' : 'var(--color-surface)'
  return { backgroundColor: `color-mix(in srgb, var(--color-primary-container) ${level * (x.value ? 12 : 10)}%, ${base})` }
}

// ── The days on screen ───────────────────────────────────────────────────────────────────────────
const range = computed<CalendarRange>(() => {
  const v = activeView.value
  if (v === 'month') return { start: calendarDays.value[0]!.iso, end: calendarDays.value[41]!.iso }
  if (v === 'week') {
    const s = startOfWeek(anchor.value)
    return { start: iso(s), end: iso(addDays(s, 6)) }
  }
  if (v === 'day') return { start: iso(anchor.value), end: iso(anchor.value) }
  const s = monthStart.value
  return { start: iso(s), end: iso(new Date(s.getFullYear(), s.getMonth() + 1, 0)) }
})
watch(() => `${range.value.start}/${range.value.end}`, () => emit('rangeChange', { ...range.value }), { immediate: true })

// ── Header ───────────────────────────────────────────────────────────────────────────────────────
const headerLabel = computed(() => {
  const v = activeView.value
  if (v === 'week') {
    const s = startOfWeek(anchor.value)
    const e = addDays(s, 6)
    const f = new Intl.DateTimeFormat(resolvedLocale.value, { day: 'numeric', month: 'short' })
    return `${f.format(s)} – ${f.format(e)}, ${e.getFullYear()}`
  }
  if (v === 'day') {
    return new Intl.DateTimeFormat(resolvedLocale.value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(anchor.value)
  }
  return new Intl.DateTimeFormat(resolvedLocale.value, { month: 'long', year: 'numeric' }).format(anchor.value)
})

const viewOptions = computed(() => {
  const label: Record<CalendarView, string> = { month: t.monthView, week: t.weekView, day: t.dayView, agenda: t.agendaView }
  return props.views.map((v) => ({ value: v, label: label[v] }))
})

const viewEl = ref<HTMLElement>()
// Expressive: the new period slides in from the side it comes from, on the Expressive DefaultSpatial spring
async function slideIn(dir: number) {
  if (!x.value || shouldReduceMotion()) return
  await nextTick()
  const el = viewEl.value
  if (!el) return
  const sign = dir * (isRtl(el) ? -1 : 1)
  const samples = sampleSpring(1, 0, 0, motionSprings.expressive.defaultSpatial, 0.001)
  playSamples(el, samples, (v) => ({ transform: `translateX(${v * sign * 56}px)`, opacity: String(Math.min(1, 1 - v * 0.7)) }))
}

// From the 1st: setMonth() on the 31st overflows (31 February is 3 March) and skipped a month
function navigate(dir: number) {
  const v = activeView.value
  const a = anchor.value
  setDate(v === 'week' ? addDays(a, dir * 7) : v === 'day' ? addDays(a, dir) : new Date(a.getFullYear(), a.getMonth() + dir, 1))
  slideIn(dir)
}
function goToday() {
  const dir = Math.sign(iso(new Date()).localeCompare(iso(anchor.value)))
  setDate(new Date())
  if (dir) slideIn(dir)
}

// ── Clicks ───────────────────────────────────────────────────────────────────────────────────────
function onDay(day: CalendarDay) {
  emit('dateClick', day.iso)
  select(day.iso)
}
function onMore(date: string, events: CalendarEvent[]) {
  emit('moreClick', date, events)
  select(date)
}

// ── Week/day: MScheduler with the same events ────────────────────────────────────────────────────
const byId = computed(() => new Map(props.events.map((e) => [e.id, e])))
const schedulerEvents = computed<SchedulerEvent[]>(() =>
  props.events.map((ev) => {
    if (ev.allDay || !ev.start) return { id: ev.id, title: ev.title, start: ev.date, end: ev.date, allDay: true, color: ev.color }
    const start = ev.start.includes('T') ? ev.start : `${ev.date}T${ev.start}`
    let end = ev.end ? (ev.end.includes('T') ? ev.end : `${ev.date}T${ev.end}`) : ''
    if (!end) {
      const e = parse(start)
      e.setHours(e.getHours() + 1)
      end = `${iso(e)}T${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`
    }
    return { id: ev.id, title: ev.title, start, end, color: ev.color }
  }),
)
const original = (ev: SchedulerEvent) => byId.value.get(ev.id)!
function onSchedulerDate(d: string) {
  setDate(parse(d))
}
function onSchedulerView(v: 'week' | 'day') {
  setView(v)
}

// ── Agenda: the month's days that have events ────────────────────────────────────────────────────
const agendaDays = computed(() => {
  const out: { iso: string; date: Date; events: CalendarEvent[] }[] = []
  const s = monthStart.value
  const last = new Date(s.getFullYear(), s.getMonth() + 1, 0).getDate()
  for (let d = 1; d <= last; d++) {
    const date = new Date(s.getFullYear(), s.getMonth(), d)
    const events = eventsOn(iso(date))
    if (events.length) out.push({ iso: iso(date), date, events })
  }
  return out
})
const weekdayShort = computed(() => new Intl.DateTimeFormat(resolvedLocale.value, { weekday: 'short' }))
const timeFormat = computed(() => new Intl.DateTimeFormat(resolvedLocale.value, { hour: '2-digit', minute: '2-digit' }))
function timeLabel(ev: CalendarEvent) {
  const time = timeOf(ev)
  return time ? timeFormat.value.format(parse(`${ev.date}T${time}`)) : t.allDay
}

// ── Day detail ───────────────────────────────────────────────────────────────────────────────────
const hasDetail = computed(() => !!slots['day-detail'])
const detailSide = computed(() =>
  props.detail === 'side' || (props.detail === 'auto' && !['compact', 'medium'].includes(widthClass.value)),
)
const detailTitle = computed(() =>
  selected.value
    ? new Intl.DateTimeFormat(resolvedLocale.value, { weekday: 'long', day: 'numeric', month: 'long' }).format(parse(selected.value))
    : '',
)
const detailEvents = computed(() => (selected.value ? eventsOn(selected.value) : []))
const closeDetail = () => select(null)
const fullDate = computed(() => new Intl.DateTimeFormat(resolvedLocale.value, { dateStyle: 'full' }))

// ── Colors ───────────────────────────────────────────────────────────────────────────────────────
// Standard month pills are solid; expressive ones (and agenda rows) tonal
const solid: Record<CalendarEventColor, string> = {
  primary: 'bg-primary text-on-primary',
  secondary: 'bg-secondary text-on-secondary',
  tertiary: 'bg-tertiary text-on-tertiary',
  error: 'bg-error text-on-error',
  success: 'bg-success text-on-success',
  warning: 'bg-warning text-on-warning',
  info: 'bg-info text-on-info',
  neutral: 'bg-surface-container-highest text-on-surface-variant',
}
const tonal: Record<CalendarEventColor, string> = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  error: 'bg-error-container text-on-error-container',
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  info: 'bg-info-container text-on-info-container',
  neutral: 'bg-surface-container-highest text-on-surface-variant',
}
const dot: Record<CalendarEventColor, string> = {
  primary: 'bg-primary', secondary: 'bg-secondary', tertiary: 'bg-tertiary', error: 'bg-error',
  success: 'bg-success', warning: 'bg-warning', info: 'bg-info', neutral: 'bg-outline',
}
const pill = (ev: CalendarEvent) => (x.value ? tonal : solid)[ev.color ?? 'primary']
</script>

<template>
  <div
    ref="rootEl"
    class="flex overflow-hidden"
    :class="x ? 'rounded-3xl bg-surface-container-low' : 'rounded-lg border border-outline-variant'"
  >
    <div class="flex min-w-0 flex-1 flex-col">
      <!-- Header -->
      <div
        v-if="!x"
        class="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant bg-surface-container px-4 py-3"
      >
        <div class="flex items-center gap-1">
          <MIconButton icon="chevron_left" :label="prevMonthLabel ?? (activeView === 'month' || activeView === 'agenda' ? t.previousMonth : t.previous)" :size="36" @click="navigate(-1)" />
          <MIconButton icon="chevron_right" :label="nextMonthLabel ?? (activeView === 'month' || activeView === 'agenda' ? t.nextMonth : t.next)" :size="36" @click="navigate(1)" />
        </div>
        <h3 class="text-title-medium font-medium capitalize text-on-surface">{{ headerLabel }}</h3>
        <div class="flex items-center gap-2">
          <MSegmentedButton
            v-if="viewOptions.length > 1"
            :model-value="activeView"
            :options="viewOptions"
            density="compact"
            :aria-label="t.calendarViewLabel"
            @update:model-value="setView($event as CalendarView)"
          />
          <button
            type="button"
            class="cursor-pointer rounded-full border border-outline px-3 py-1 text-label-medium text-on-surface transition-colors hover:bg-on-surface/8"
            @click="goToday"
          >
            {{ todayLabel ?? t.today }}
          </button>
        </div>
      </div>
      <div v-else class="flex flex-col gap-3 px-4 pt-4 pb-2">
        <div class="flex items-center gap-2">
          <h3 class="min-w-0 flex-1 truncate capitalize text-on-surface" :class="compact ? 'text-title-large' : 'text-headline-small'">{{ headerLabel }}</h3>
          <MButton variant="tonal" size="sm" @click="goToday">{{ todayLabel ?? t.today }}</MButton>
          <MIconButton icon="chevron_left" variant="standard" :label="prevMonthLabel ?? (activeView === 'month' || activeView === 'agenda' ? t.previousMonth : t.previous)" @click="navigate(-1)" />
          <MIconButton icon="chevron_right" variant="standard" :label="nextMonthLabel ?? (activeView === 'month' || activeView === 'agenda' ? t.nextMonth : t.next)" @click="navigate(1)" />
        </div>
        <MSegmentedButton
          v-if="viewOptions.length > 1"
          :model-value="activeView"
          :options="viewOptions"
          density="compact"
          :aria-label="t.calendarViewLabel"
          @update:model-value="setView($event as CalendarView)"
        />
      </div>

      <!-- Scrolls when the calendar is given a height (week/day scroll inside MScheduler) -->
      <div ref="viewEl" class="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <!-- Month -->
        <template v-if="activeView === 'month'">
          <div class="grid grid-cols-7" :class="x ? 'px-2 pb-1' : 'border-b border-outline-variant bg-surface-container-high'">
            <div
              v-for="wd in WEEKDAYS"
              :key="wd"
              class="py-2 text-center text-on-surface-variant"
              :class="x ? 'text-label-medium' : 'text-label-small font-medium uppercase'"
            >
              {{ wd }}
            </div>
          </div>

          <div class="grid grid-cols-7" :class="x && 'gap-1 px-2 pb-2'">
            <div
              v-for="(day, i) in calendarDays"
              :key="day.iso"
              role="button"
              tabindex="0"
              :aria-label="fullDate.format(parse(day.iso))"
              :aria-pressed="showSelection ? selected === day.iso : undefined"
              class="flex min-w-0 cursor-pointer flex-col p-1.5 outline-offset-2 transition-colors"
              :class="[compact ? 'min-h-14' : 'min-h-[80px]', x
                ? [
                  'rounded-xl focus-visible:outline-2 focus-visible:outline-secondary',
                  day.current ? 'bg-surface-container hover:bg-[color-mix(in_srgb,var(--color-on-surface)_8%,var(--color-surface-container))]' : 'bg-surface-container/40 hover:bg-on-surface/5',
                ]
                : [
                  'border-b border-e border-outline-variant/50 hover:bg-on-surface/3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                  !day.current ? 'bg-surface-container-lowest/50' : 'bg-surface',
                  (i + 1) % 7 === 0 ? 'border-e-0' : '',
                  i >= 35 ? 'border-b-0' : '',
                ]]"
              :style="loadStyle(day)"
              :data-calendar-day="day.iso"
              :data-calendar-load="loadLevel(day) || undefined"
              @click="onDay(day)"
              @keydown.enter.self.prevent="onDay(day)"
              @keydown.space.self.prevent="onDay(day)"
            >
              <MCalendarDayMark
                :label="day.date"
                :today="day.iso === todayIso"
                :selected="showSelection && selected === day.iso"
                :expressive="x"
                :muted="!day.current"
                :size-class="x ? ['mb-1 size-8 text-label-large', compact ? 'self-center' : 'self-start'].join(' ') : 'mb-0.5 size-6 self-end text-label-medium'"
              />

              <!-- A count instead of the pills -->
              <div v-if="density === 'count'" class="flex flex-1 flex-col justify-end">
                <slot v-if="day.events.length" name="count" :date="day.iso" :events="day.events">
                  <span class="text-title-medium font-medium text-on-surface" data-calendar-count>{{ day.events.length }}</span>
                </slot>
              </div>

              <!-- Compact (a phone): a dot per event, in its tone, the pills don't fit -->
              <div v-else-if="compact && day.events.length" class="flex flex-wrap justify-center gap-0.5 pt-0.5" data-calendar-dots>
                <span v-for="ev in day.events.slice(0, 6)" :key="ev.id" class="size-1.5 rounded-full" :class="dot[ev.color ?? 'primary']" />
              </div>

              <!-- Events -->
              <div v-else-if="day.events.length" class="flex min-w-0 flex-col gap-0.5">
                <button
                  v-for="ev in day.events.slice(0, maxEvents)"
                  :key="ev.id"
                  type="button"
                  class="flex w-full min-w-0 cursor-pointer items-center gap-1 truncate px-1 py-0.5 text-start text-label-small transition-opacity hover:opacity-80"
                  :class="[pill(ev), x ? 'rounded-full px-2' : 'rounded']"
                  data-calendar-event
                  @click.stop="emit('eventClick', ev)"
                >
                  <slot name="event" :event="ev" view="month">
                    <MIcon v-if="ev.icon" :name="ev.icon" :size="12" />
                    <span class="truncate">{{ ev.title }}</span>
                  </slot>
                </button>
                <button
                  v-if="day.events.length > maxEvents"
                  type="button"
                  class="cursor-pointer self-start rounded-full px-1.5 text-label-small text-on-surface-variant transition-colors hover:bg-on-surface/8"
                  :class="x && 'bg-surface-container-highest px-2 font-medium'"
                  data-calendar-more
                  @click.stop="onMore(day.iso, day.events)"
                >
                  +{{ day.events.length - maxEvents }} {{ t.more }}
                </button>
              </div>
            </div>
          </div>
        </template>

        <!-- Week / day -->
        <MScheduler
          v-else-if="activeView === 'week' || activeView === 'day'"
          class="min-h-0 flex-1"
          :class="x && 'mx-2 mb-2 rounded-2xl bg-surface'"
          :toolbar="false"
          :variant="variant"
          :events="schedulerEvents"
          :view="activeView"
          :date="iso(anchor)"
          :start-hour="startHour"
          :end-hour="endHour"
          :hour-height="hourHeight"
          :week-starts-on="weekStartsOn"
          :max-columns="maxColumns"
          :locale="resolvedLocale"
          @update:date="onSchedulerDate"
          @update:view="onSchedulerView"
          @event-click="emit('eventClick', original($event))"
          @group-click="onMore($event.date, $event.events.map(original))"
        >
          <template v-if="$slots.event" #event="{ event }">
            <slot name="event" :event="original(event)" :view="activeView" />
          </template>
        </MScheduler>

        <!-- Agenda -->
        <div v-else class="flex flex-col" :class="x ? 'gap-1 px-2 pb-2' : ''" data-calendar-agenda>
          <p v-if="!agendaDays.length" class="px-4 py-10 text-center text-body-medium text-on-surface-variant">
            {{ t.calendarNoEvents }}
          </p>
          <section
            v-for="d in agendaDays"
            :key="d.iso"
            class="flex gap-3 p-3"
            :class="x ? 'rounded-2xl bg-surface-container' : 'border-b border-outline-variant/50 last:border-b-0'"
            :data-calendar-day="d.iso"
          >
            <button
              type="button"
              class="flex w-12 shrink-0 cursor-pointer flex-col items-center gap-0.5 self-start rounded-xl py-1 hover:bg-on-surface/8"
              :aria-label="fullDate.format(d.date)"
              :aria-pressed="showSelection ? selected === d.iso : undefined"
              @click="emit('dateClick', d.iso); select(d.iso)"
            >
              <span class="text-label-small uppercase text-on-surface-variant">{{ weekdayShort.format(d.date) }}</span>
              <MCalendarDayMark
                :label="d.date.getDate()"
                :today="d.iso === todayIso"
                :selected="showSelection && selected === d.iso"
                :expressive="x"
                size-class="size-9 text-title-medium"
              />
            </button>
            <div class="flex min-w-0 flex-1 flex-col gap-1">
              <button
                v-for="ev in d.events"
                :key="ev.id"
                type="button"
                class="flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-3 px-3 py-2 text-start transition-opacity hover:opacity-90"
                :class="x ? ['rounded-xl', tonal[ev.color ?? 'primary']] : 'rounded-lg hover:bg-on-surface/8'"
                data-calendar-event
                @click="emit('eventClick', ev)"
              >
                <slot name="event" :event="ev" view="agenda">
                  <span v-if="!x" class="size-2.5 shrink-0 rounded-full" :class="dot[ev.color ?? 'primary']" />
                  <span class="w-14 shrink-0 text-label-medium tabular-nums opacity-80">{{ timeLabel(ev) }}</span>
                  <MIcon v-if="ev.icon" :name="ev.icon" :size="18" />
                  <span class="truncate text-body-medium">{{ ev.title }}</span>
                </slot>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>

    <!-- Day detail beside the calendar -->
    <aside
      v-if="hasDetail && detailSide && selected"
      class="flex w-80 shrink-0 flex-col"
      :class="x ? 'my-2 me-2 rounded-2xl bg-surface-container' : 'border-s border-outline-variant bg-surface'"
      data-calendar-detail
    >
      <div class="flex items-center gap-2 py-2 ps-4 pe-2">
        <h4 class="min-w-0 flex-1 truncate text-title-medium capitalize text-on-surface">{{ detailTitle }}</h4>
        <MIconButton icon="close" :label="t.close" @click="closeDetail" />
      </div>
      <div class="min-h-0 flex-1 overflow-auto px-4 pb-4">
        <slot name="day-detail" :date="selected" :events="detailEvents" :close="closeDetail" />
      </div>
    </aside>

    <!-- …or in a bottom sheet on a phone -->
    <MBottomSheet
      v-if="hasDetail && !detailSide"
      :model-value="!!selected"
      :title="detailTitle"
      @update:model-value="(open: boolean) => !open && closeDetail()"
    >
      <div v-if="selected" class="px-4 pb-4" data-calendar-detail>
        <slot name="day-detail" :date="selected" :events="detailEvents" :close="closeDetail" />
      </div>
    </MBottomSheet>
  </div>
</template>

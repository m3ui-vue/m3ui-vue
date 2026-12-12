<script lang="ts">
export type { SlotInfo, SlotRange, SlotEntry, SlotAvailability } from '../composables/_slotPicker'

/** MSlotPicker's value: the day (`YYYY-MM-DD`) and the slot's start (`HH:mm`) */
export interface SlotValue {
  date: string
  time: string
}
</script>

<script setup lang="ts">
/**
 * An appointment picker in the manner of Calendly or a clinic's booking page: a calendar (a month, or a strip of
 * days) and the free times of the chosen day as a grid of buttons, with the slot length and the time zone the times
 * are in. Slots come from `availability`: a record by date, or a function of the date that can return a promise (a
 * loading state shows while it resolves; `loading` forces it). Booked slots stay visible struck through; past times
 * of today are left out. With a record, days without a free slot can't be picked; with a function, use
 * `selectableDates` for that. Below about 42rem of its own width (container query) the times stack under the
 * calendar, so it fits a phone or a narrow column.
 *
 * Not an M3 component: built from M3's date picker grid, toggle-button shapes (a picked time squares its corners)
 * and type scale.
 *
 * @slot timezone Replaces the time zone line (e.g. with an MTimezoneSelect). Slot props: `{ zone, label }`
 * @slot time Replaces a time button's content. Slot props: `{ item, selected, label, end }` (`item` is the SlotInfo)
 * @slot empty Replaces the "no times" message. Slot props: `{ date }`
 * @slot footer Under the times, e.g. a confirm button. Slot props: `{ date, time }`
 * @event update:modelValue `{ date, time }` when a time is picked — powers v-model
 * @event date-change The chosen day (`YYYY-MM-DD`), before any time is picked
 * @event month-change The month on view (`YYYY-MM`), to fetch its availability
 */
import { computed, nextTick, ref, watch } from 'vue'
import MCalendarMonth from './_MCalendarMonth.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import { vStateLayer } from '../directives/vStateLayer'
import { useLocale, formatMessage } from '../composables/useLocale'
import { isoDate } from '../composables/_useCalendarMonth'
import { logicalKey } from '../composables/_rtl'
import {
  deviceTimeZone, expandSlots, fromMinutes, isFreeSlot, nowInZone, timeZoneLabel, toMinutes,
  type SlotAvailability, type SlotEntry, type SlotInfo,
} from '../composables/_slotPicker'

const props = withDefaults(defineProps<{
  /** The picked slot (v-model) */
  modelValue?: SlotValue | null
  /** The slots of each day: a record by date or a function of the date (may return a promise) */
  availability?: SlotAvailability
  /** Slot length in minutes: splits ranges, shown beside the date and in `showEndTime` */
  duration?: number
  /** Minutes between slot starts when splitting a range. Defaults to `duration` */
  interval?: number
  /** IANA time zone the slot times are in, shown above the times. Defaults to the device's */
  timezone?: string
  /** Shows the time zone line */
  showTimezone?: boolean
  /** Shows each slot's end too ("9:00 – 9:30") */
  showEndTime?: boolean
  /** `month` (the date picker's month grid) or `strip` (a row of days, a week at a time) */
  calendar?: 'month' | 'strip'
  /** Days in the strip */
  stripDays?: number
  /** First bookable day (`YYYY-MM-DD`). Defaults to today in `timezone` */
  min?: string
  /** Last bookable day */
  max?: string
  /** Days that can be picked, on top of min/max (and of the record's days) */
  selectableDates?: (date: string) => boolean
  /** Hides today's slots that have already started */
  hidePast?: boolean
  /** Shows the loading state whatever `availability` does */
  loading?: boolean
  /** 12-hour clock; defaults to the locale's */
  hour12?: boolean
  disabled?: boolean
  /** BCP 47 language for dates and times; defaults to the app's locale */
  locale?: string
}>(), {
  modelValue: null,
  duration: 30,
  showTimezone: true,
  showEndTime: false,
  calendar: 'month',
  stripDays: 7,
  hidePast: true,
  loading: false,
  hour12: undefined,
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: SlotValue]
  'date-change': [date: string]
  'month-change': [month: string]
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const zone = computed(() => props.timezone ?? deviceTimeZone())
const zoneLabel = computed(() => timeZoneLabel(zone.value, lang.value))
const today = () => nowInZone(zone.value)
const minDate = computed(() => props.min ?? today().date)

const parse = (iso: string) => new Date(`${iso}T00:00:00`)

// --- Days ------------------------------------------------------------------------------------------------------

const date = ref<string | null>(props.modelValue?.date ?? null)
watch(() => props.modelValue?.date, (d) => { if (d) date.value = d })

const recordSlots = (iso: string) =>
  typeof props.availability === 'object' && props.availability ? expandSlots(props.availability[iso], props.duration, props.interval) : null

/** Today's slots that already started are hidden (hidePast) */
function visible(iso: string, slots: SlotInfo[]) {
  if (!props.hidePast) return slots
  const now = today()
  if (iso !== now.date) return iso < now.date ? [] : slots
  const m = toMinutes(now.time)
  return slots.filter((s) => toMinutes(s.time) > m)
}

function dayEnabled(iso: string) {
  if (props.disabled) return false
  if (iso < minDate.value || (props.max && iso > props.max)) return false
  if (props.selectableDates && !props.selectableDates(iso)) return false
  const slots = recordSlots(iso)
  return !slots || visible(iso, slots).some(isFreeSlot)
}

const view = ref(parse(date.value ?? minDate.value))
view.value.setDate(1)
watch(view, (v) => emit('month-change', `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}`))
watch(date, (d) => {
  if (!d) return
  const v = parse(d)
  if (v.getFullYear() !== view.value.getFullYear() || v.getMonth() !== view.value.getMonth()) view.value = new Date(v.getFullYear(), v.getMonth(), 1)
})

function pickDay(iso: string) {
  if (!dayEnabled(iso)) return
  date.value = iso
  emit('date-change', iso)
}

// The strip: `stripDays` days from `stripStart`, paged by the arrows
const stripStart = ref(date.value ?? minDate.value)
const stripDayList = computed(() => {
  const s = parse(stripStart.value)
  return Array.from({ length: props.stripDays }, (_, i) => isoDate(s.getFullYear(), s.getMonth(), s.getDate() + i))
})
function shiftStrip(by: number) {
  const s = parse(stripStart.value)
  stripStart.value = isoDate(s.getFullYear(), s.getMonth(), s.getDate() + by * props.stripDays)
}
const canStripBack = computed(() => stripStart.value > minDate.value)
const canStripForward = computed(() => !props.max || stripDayList.value[stripDayList.value.length - 1]! < props.max)
watch(date, (d) => {
  if (d && !stripDayList.value.includes(d)) stripStart.value = d
})
const weekdayFmt = computed(() => new Intl.DateTimeFormat(lang.value, { weekday: 'short' }))
const monthFmt = computed(() => new Intl.DateTimeFormat(lang.value, { month: 'short' }))
const fullFmt = computed(() => new Intl.DateTimeFormat(lang.value, { dateStyle: 'full' }))

const stripEl = ref<HTMLElement | null>(null)
async function onStripKey(e: KeyboardEvent, i: number) {
  const key = logicalKey(e, e.currentTarget as Element)
  const by = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0
  if (!by) return
  e.preventDefault()
  const days = stripDayList.value
  let j = i + by
  if (j < 0 || j >= days.length) {
    if (by < 0 ? !canStripBack.value : !canStripForward.value) return
    shiftStrip(by)
    j = by < 0 ? days.length - 1 : 0
    await nextTick()
  }
  stripEl.value?.querySelectorAll<HTMLElement>('[data-strip-day]')[j]?.focus()
}

// --- Slots -----------------------------------------------------------------------------------------------------

const daySlots = ref<SlotInfo[]>([])
const fetching = ref(false)
let token = 0
async function load() {
  const d = date.value
  const tok = ++token
  fetching.value = false
  if (!d) { daySlots.value = []; return }
  const av = props.availability
  let entries: SlotEntry[] | undefined
  if (typeof av === 'function') {
    const r = av(d)
    if (r && typeof (r as Promise<SlotEntry[]>).then === 'function') {
      fetching.value = true
      daySlots.value = []
      try { entries = await r } catch { entries = [] }
      if (tok !== token) return
      fetching.value = false
    } else entries = r as SlotEntry[]
  } else entries = av?.[d]
  daySlots.value = expandSlots(entries, props.duration, props.interval)
}
watch([date, () => props.availability, () => props.duration, () => props.interval], load, { immediate: true })

const busy = computed(() => props.loading || fetching.value)
const shownSlots = computed(() => (date.value ? visible(date.value, daySlots.value) : []))

const timeFmt = computed(() =>
  new Intl.DateTimeFormat(lang.value, { hour: 'numeric', minute: '2-digit', hour12: props.hour12, timeZone: 'UTC' }),
)
function fmtTime(hm: string) {
  const m = toMinutes(hm)
  return timeFmt.value.format(Date.UTC(2000, 0, 1, Math.floor(m / 60), m % 60))
}
const endOf = (s: SlotInfo) => fromMinutes((toMinutes(s.time) + props.duration) % 1440)
const slotLabel = (s: SlotInfo) => s.label ?? (props.showEndTime ? `${fmtTime(s.time)} – ${fmtTime(endOf(s))}` : fmtTime(s.time))
const isSelected = (s: SlotInfo) => props.modelValue?.date === date.value && props.modelValue?.time === s.time

function pickSlot(s: SlotInfo) {
  if (!date.value || !isFreeSlot(s) || props.disabled) return
  emit('update:modelValue', { date: date.value, time: s.time })
}

const durationText = computed(() => {
  const d = props.duration
  const hours = d >= 60 && d % 60 === 0
  try {
    return new Intl.NumberFormat(lang.value, { style: 'unit', unit: hours ? 'hour' : 'minute', unitDisplay: 'short' }).format(hours ? d / 60 : d)
  } catch { return `${d} min` }
})
const dateHeading = computed(() =>
  date.value ? new Intl.DateTimeFormat(lang.value, { weekday: 'long', month: 'long', day: 'numeric' }).format(parse(date.value)) : '',
)
const gridLabel = computed(() => (date.value ? formatMessage(t.slotTimesFor, { date: fullFmt.value.format(parse(date.value)) }, lang.value) : ''))

// Roving focus: one tab stop (the picked time, else the first free one); the arrows move between free times, up
// and down by a row of the grid
const gridEl = ref<HTMLElement | null>(null)
const tabStop = computed(() => {
  const list = shownSlots.value
  const sel = list.findIndex(isSelected)
  return sel >= 0 ? sel : list.findIndex(isFreeSlot)
})
function onSlotKey(e: KeyboardEvent, i: number) {
  const btns = [...(gridEl.value?.querySelectorAll<HTMLButtonElement>('[data-slot]') ?? [])]
  const key = logicalKey(e, e.currentTarget as Element)
  const n = btns.length
  const first = btns[0]?.offsetTop ?? 0
  let cols = btns.filter((b) => b.offsetTop === first).length || 1
  if (cols >= n) cols = 1
  const free = (j: number) => !!btns[j] && !btns[j]!.disabled
  let target = -1
  if (key === 'Home' || key === 'End') {
    const order = key === 'Home' ? btns.keys() : [...btns.keys()].reverse()
    for (const j of order) if (free(j)) { target = j; break }
  } else {
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols } as Record<string, number>)[key]
    if (!by) return
    // Up / down land a row away; a booked time there passes on to the next free one the same way
    for (let j = i + by; j >= 0 && j < n; j += by > 0 ? 1 : -1) if (free(j)) { target = j; break }
  }
  e.preventDefault()
  if (target >= 0) btns[target]!.focus()
}
</script>

<template>
  <div class="m3-slot-picker @container" :aria-disabled="disabled || undefined">
    <div class="flex flex-col gap-6" :class="calendar === 'month' && '@2xl:flex-row @2xl:items-start'">
      <!-- The calendar -->
      <div class="w-full shrink-0" :class="calendar === 'month' && '@2xl:w-[22rem]'">
        <MCalendarMonth
          v-if="calendar === 'month'"
          v-model:view="view"
          :start="date"
          :min="minDate"
          :max="max"
          :selectable-dates="dayEnabled"
          :locale="lang"
          nav-class="ps-1"
          @pick="pickDay"
        />
        <div v-else class="flex items-center gap-1">
          <MIconButton icon="chevron_left" :label="t.slotPrevDays" :disabled="!canStripBack" @click="shiftStrip(-1)" />
          <div ref="stripEl" class="grid min-w-0 flex-1 gap-1" :style="{ gridTemplateColumns: `repeat(${stripDays}, minmax(0, 1fr))` }">
            <button
              v-for="(iso, i) in stripDayList"
              :key="iso"
              v-state-layer
              type="button"
              data-strip-day
              :data-iso="iso"
              :disabled="!dayEnabled(iso)"
              :tabindex="(date && stripDayList.includes(date) ? iso === date : i === 0) ? 0 : -1"
              :aria-pressed="iso === date"
              :aria-label="fullFmt.format(parse(iso))"
              :aria-current="iso === today().date ? 'date' : undefined"
              class="relative flex h-18 min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-full transition-[border-radius,background-color,color] duration-200 outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2 disabled:cursor-not-allowed"
              :class="iso === date
                ? 'rounded-[16px] bg-primary text-on-primary'
                : !dayEnabled(iso)
                  ? 'text-on-surface/38'
                  : iso === today().date
                    ? 'cursor-pointer text-primary ring-1 ring-primary ring-inset'
                    : 'cursor-pointer text-on-surface'"
              @click="pickDay(iso)"
              @keydown="onStripKey($event, i)"
            >
              <span class="text-label-small uppercase" :class="iso === date ? '' : 'opacity-80'">{{ weekdayFmt.format(parse(iso)) }}</span>
              <span class="text-title-medium font-medium tabular-nums">{{ parse(iso).getDate() }}</span>
              <span class="text-label-small" :class="iso === date ? '' : 'opacity-80'">{{ monthFmt.format(parse(iso)) }}</span>
            </button>
          </div>
          <MIconButton icon="chevron_right" :label="t.slotNextDays" :disabled="!canStripForward" @click="shiftStrip(1)" />
        </div>
      </div>

      <!-- The day's times -->
      <div class="flex min-w-0 flex-1 flex-col gap-4">
        <div class="flex flex-col gap-1">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 v-if="date" class="text-title-medium font-medium text-on-surface first-letter:uppercase">{{ dateHeading }}</h3>
            <span class="inline-flex items-center gap-1 text-label-large text-on-surface-variant">
              <MIcon name="schedule" :size="18" />{{ durationText }}
            </span>
          </div>
          <slot v-if="showTimezone" name="timezone" :zone="zone" :label="zoneLabel">
            <p class="inline-flex items-center gap-1 text-body-medium text-on-surface-variant">
              <MIcon name="public" :size="18" />{{ formatMessage(t.slotTimezone, { zone: zoneLabel }, lang) }}
            </p>
          </slot>
        </div>

        <p v-if="!date" class="text-body-large text-on-surface-variant">{{ t.slotPickDay }}</p>

        <div v-else-if="busy" class="m3-slot-grid grid gap-2" aria-busy="true" role="status">
          <span class="sr-only">{{ t.slotLoading }}</span>
          <span v-for="i in 8" :key="i" aria-hidden="true" class="h-10 rounded-full bg-surface-container-highest motion-safe:animate-pulse" />
        </div>

        <div v-else-if="!shownSlots.length" class="flex items-center gap-2 text-body-large text-on-surface-variant">
          <slot name="empty" :date="date">
            <MIcon name="event_busy" :size="20" />{{ t.slotNoTimes }}
          </slot>
        </div>

        <div v-else ref="gridEl" :class="showEndTime && 'm3-slot-grid--wide'" class="m3-slot-grid grid gap-2" role="group" :aria-label="gridLabel">
          <button
            v-for="(s, i) in shownSlots"
            :key="s.time"
            v-state-layer="isFreeSlot(s) && !disabled"
            type="button"
            data-slot
            :data-time="s.time"
            :disabled="!isFreeSlot(s) || disabled"
            :tabindex="i === tabStop ? 0 : -1"
            :aria-pressed="isSelected(s)"
            :aria-label="s.booked ? `${slotLabel(s)}, ${t.slotBooked}` : undefined"
            class="relative flex h-10 min-w-0 items-center justify-center overflow-hidden border px-3 text-label-large tabular-nums transition-[border-radius,background-color,color,border-color] duration-200 outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2"
            :class="isSelected(s)
              ? 'rounded-[12px] border-primary bg-primary text-on-primary'
              : isFreeSlot(s) && !disabled
                ? 'cursor-pointer rounded-full border-outline-variant text-primary'
                : ['cursor-not-allowed rounded-full border-on-surface/12 text-on-surface/38', s.booked && 'line-through']"
            @click="pickSlot(s)"
            @keydown="onSlotKey($event, i)"
          >
            <slot name="time" :item="s" :selected="isSelected(s)" :label="slotLabel(s)" :end="endOf(s)">
              <MIcon v-if="isSelected(s)" name="check" :size="18" class="me-1 shrink-0" />
              <span class="truncate">{{ slotLabel(s) }}</span>
            </slot>
          </button>
        </div>

        <slot name="footer" :date="date" :time="modelValue?.date === date ? modelValue?.time ?? null : null" />
      </div>
    </div>
  </div>
</template>

<style>
/* The times: as many columns as fit, wider with end times; a phone-width column still gets two or three */
.m3-slot-grid {
  grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
}
.m3-slot-grid--wide {
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
}
</style>

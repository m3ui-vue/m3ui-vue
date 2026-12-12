<script lang="ts">
/** An hour of the hourly strip */
export interface WeatherHour {
  /** When; formatted as an hour in the app's language (Intl). Ignored when `label` is set */
  time?: Date | number | string
  /** Text instead of the formatted time */
  label?: string
  /** Material Symbols icon of the condition */
  icon: string
  /** The condition in words, read out instead of the icon ("Sunny") */
  condition?: string
  /** Temperature, in `unit` */
  temp: number
  /** Chance of precipitation, 0–100 */
  precip?: number
}

/** A day of the daily list */
export interface WeatherDay {
  /** The day; formatted as a short weekday in the app's language (the first one reads "Today"). Ignored when `label` is set */
  date?: Date | number | string
  /** Text instead of the formatted day */
  label?: string
  /** Material Symbols icon of the condition */
  icon: string
  /** The condition in words, read out instead of the icon */
  condition?: string
  /** Low, in `unit` */
  min: number
  /** High, in `unit` */
  max: number
  /** Chance of precipitation, 0–100 */
  precip?: number
}
</script>

<script setup lang="ts">
/**
 * MWeatherStrip — a forecast as weather apps show it: an hourly strip that scrolls sideways (time, icon, temperature,
 * chance of precipitation) and a daily list whose low–high bars share one scale across the days, so a warm day sits to
 * the end of a cold one (the colors follow the temperature, not each bar). Not an M3 component (a plus): M3 roles,
 * type scale and shapes. Give `hours`, `days` or both. Times, weekdays and numbers are formatted with Intl in the app's
 * language; `displayUnit` converts between °C and °F. With `selectable`, the hours are a listbox: tapping one (or the
 * arrow keys) picks it (v-model:selected), for apps that show the picked hour elsewhere.
 *
 * @event update:selected The index of the hour picked (with `selectable`)
 */
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { isRtl, logicalKey, useDocumentRtl } from '../composables/_rtl'
import { colorOf } from '../composables/_colorRole'
import MIcon from './MIcon.vue'

const props = withDefaults(
  defineProps<{
    /** The hourly strip's hours */
    hours?: WeatherHour[]
    /** The daily list's days */
    days?: WeatherDay[]
    /** The unit the temperatures are given in */
    unit?: 'celsius' | 'fahrenheit'
    /** The unit to show them in (converted); defaults to `unit` */
    displayUnit?: 'celsius' | 'fahrenheit'
    /** The temperature now, in `unit`: a dot on the first day's bar */
    current?: number | null
    /** The first hour reads "Now" instead of its time (unless it has a `label`) */
    startsNow?: boolean
    /** Chances of precipitation below this (%) are left out; 0 shows them all */
    precipThreshold?: number
    /** The hours can be picked (a listbox; v-model:selected) */
    selectable?: boolean
    /** The picked hour's index (v-model:selected) */
    selected?: number
    /** The bars' colors, cold to warm: M3 roles or CSS colors */
    barColors?: [string, string]
    /** Time zone for the times and weekdays (Intl); defaults to the browser's */
    timeZone?: string
    /** BCP-47 tag for times and numbers; defaults to the app's locale */
    locale?: string
    /** Accessible name of the hourly strip; defaults to the locale's "Hourly forecast" */
    hoursLabel?: string
    /** Accessible name of the daily list; defaults to the locale's "Daily forecast" */
    daysLabel?: string
  }>(),
  {
    unit: 'celsius',
    current: null,
    startsNow: true,
    precipThreshold: 30,
    selectable: false,
    selected: 0,
    barColors: () => ['tertiary', 'primary'],
  },
)

const emit = defineEmits<{ 'update:selected': [index: number] }>()

const t = useLocale()
const uid = `m3-weather-${useId()}`
const lang = computed(() => props.locale ?? t.lang)
// The page's direction, measured on the element once mounted (a closer `dir` counts too) and again when the page's changes
const docRtl = useDocumentRtl()
const root = ref<HTMLElement>()
const measuredRtl = ref<boolean | null>(null)
const measureDir = () => { if (root.value) measuredRtl.value = isRtl(root.value) }
onMounted(measureDir)
watch(docRtl, () => nextTick(measureDir))
const rtl = computed(() => measuredRtl.value ?? docRtl.value)

const toDisplay = (v: number) => {
  const to = props.displayUnit ?? props.unit
  if (to === props.unit) return v
  return to === 'fahrenheit' ? (v * 9) / 5 + 32 : ((v - 32) * 5) / 9
}
const intFmt = computed(() => new Intl.NumberFormat(lang.value, { maximumFractionDigits: 0 }))
const deg = (v: number) => `${intFmt.value.format(Math.round(toDisplay(v)))}°`
const pctFmt = computed(() => new Intl.NumberFormat(lang.value, { style: 'percent' }))
const pct = (p: number) => pctFmt.value.format(p / 100)
const showPrecip = (p?: number) => p != null && p > 0 && p >= props.precipThreshold

const toDate = (d: Date | number | string) => (d instanceof Date ? d : new Date(d))
const hourFmt = computed(() => new Intl.DateTimeFormat(lang.value, { hour: 'numeric', timeZone: props.timeZone }))
const dayFmt = computed(() => new Intl.DateTimeFormat(lang.value, { weekday: 'short', timeZone: props.timeZone }))
function hourLabel(h: WeatherHour, i: number) {
  if (h.label) return h.label
  if (i === 0 && props.startsNow) return t.weatherNow
  return h.time != null ? hourFmt.value.format(toDate(h.time)) : ''
}
function dayLabel(d: WeatherDay, i: number) {
  if (d.label) return d.label
  if (i === 0) return t.today
  return d.date != null ? dayFmt.value.format(toDate(d.date)) : ''
}
const precipText = (p: number) => t.weatherPrecip.replace('{value}', pct(p))
const hourAria = (h: WeatherHour, i: number) =>
  [hourLabel(h, i), h.condition, deg(h.temp), showPrecip(h.precip) ? precipText(h.precip!) : ''].filter(Boolean).join(', ')
const dayAria = (d: WeatherDay, i: number) =>
  [dayLabel(d, i), d.condition, t.weatherRange.replace('{min}', deg(d.min)).replace('{max}', deg(d.max)), showPrecip(d.precip) ? precipText(d.precip!) : '']
    .filter(Boolean).join(', ')

// ---- Daily bars on one shared scale ----
const scale = computed(() => {
  const ds = props.days ?? []
  const vals = ds.flatMap((d) => [d.min, d.max])
  if (props.current != null && ds.length) vals.push(props.current)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  return { lo, size: Math.max(1e-6, hi - lo) }
})
const at = (v: number) => ((v - scale.value.lo) / scale.value.size) * 100
function barClip(d: WeatherDay) {
  const start = at(Math.min(d.min, d.max))
  const end = 100 - at(Math.max(d.min, d.max))
  // clip-path is physical: the start side is the right one in a right-to-left page
  const [l, r] = rtl.value ? [end, start] : [start, end]
  return `inset(0 ${r.toFixed(2)}% 0 ${l.toFixed(2)}% round 9999px)`
}
const gradient = computed(() =>
  `linear-gradient(to ${rtl.value ? 'left' : 'right'}, ${colorOf(props.barColors[0])}, ${colorOf(props.barColors[1])})`)

// ---- Picking an hour ----
const strip = ref<HTMLElement>()
function pick(i: number) {
  if (!props.selectable) return
  emit('update:selected', i)
}
function onKey(e: KeyboardEvent) {
  if (!props.selectable || !props.hours?.length) return
  const n = props.hours.length
  const key = logicalKey(e, strip.value)
  let i: number | undefined
  if (key === 'ArrowRight') i = Math.min(n - 1, props.selected + 1)
  else if (key === 'ArrowLeft') i = Math.max(0, props.selected - 1)
  else if (key === 'Home') i = 0
  else if (key === 'End') i = n - 1
  if (i === undefined) return
  e.preventDefault()
  pick(i)
}
// Keep the picked hour in view (scrollTo on the strip itself: scrollIntoView would also scroll the page)
watch(() => props.selected, async (i) => {
  if (!props.selectable) return
  await nextTick()
  const el = strip.value
  const item = el?.children[i] as HTMLElement | undefined
  if (!el || !item) return
  const a = el.getBoundingClientRect()
  const b = item.getBoundingClientRect()
  el.scrollBy?.({ left: b.left + b.width / 2 - (a.left + a.width / 2), behavior: 'smooth' })
})
</script>

<template>
  <div ref="root" class="m3-weather-strip">
    <div
      v-if="hours?.length"
      ref="strip"
      class="m3-weather-hours rounded-[20px] focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
      :role="selectable ? 'listbox' : 'list'"
      :aria-label="hoursLabel ?? t.weatherHourly"
      :aria-orientation="selectable ? 'horizontal' : undefined"
      :aria-activedescendant="selectable ? `${uid}-h${selected}` : undefined"
      :tabindex="selectable ? 0 : undefined"
      @keydown="onKey"
    >
      <div
        v-for="(h, i) in hours"
        :id="`${uid}-h${i}`"
        :key="i"
        :role="selectable ? 'option' : 'listitem'"
        :aria-selected="selectable ? i === selected : undefined"
        :aria-label="hourAria(h, i)"
        class="m3-weather-hour"
        :class="{ 'm3-weather-hour-selectable': selectable, 'm3-weather-hour-selected': selectable && i === selected }"
        @click="pick(i)"
      >
        <span class="text-label-medium whitespace-nowrap" aria-hidden="true">{{ hourLabel(h, i) }}</span>
        <MIcon :name="h.icon" :size="24" :filled="selectable && i === selected" aria-hidden="true" />
        <span class="text-title-medium tabular-nums" aria-hidden="true">{{ deg(h.temp) }}</span>
        <span class="m3-weather-precip text-label-small" :class="{ invisible: !showPrecip(h.precip) }" aria-hidden="true">
          {{ h.precip != null ? pct(h.precip) : '' }}
        </span>
      </div>
    </div>

    <ul v-if="days?.length" class="m3-weather-days" :aria-label="daysLabel ?? t.weatherDaily">
      <li v-for="(d, i) in days" :key="i" class="m3-weather-day" :aria-label="dayAria(d, i)">
        <span class="text-title-small truncate" aria-hidden="true">{{ dayLabel(d, i) }}</span>
        <MIcon :name="d.icon" :size="22" class="text-on-surface-variant" aria-hidden="true" />
        <span class="m3-weather-precip text-label-medium" aria-hidden="true">{{ showPrecip(d.precip) ? pct(d.precip!) : '' }}</span>
        <span class="text-body-medium text-end tabular-nums text-on-surface-variant" aria-hidden="true">{{ deg(d.min) }}</span>
        <span class="m3-weather-track" aria-hidden="true">
          <span class="m3-weather-range" data-weather-range :style="{ clipPath: barClip(d), backgroundImage: gradient }" />
          <span
            v-if="i === 0 && current != null"
            class="m3-weather-now"
            data-weather-now
            :style="{ insetInlineStart: `${at(current).toFixed(2)}%` }"
          />
        </span>
        <span class="text-body-medium tabular-nums" aria-hidden="true">{{ deg(d.max) }}</span>
      </li>
    </ul>
  </div>
</template>

<style>
@layer base {
  .m3-weather-strip {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 8px;
  }
}
.m3-weather-hours {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
  outline: none;
  overscroll-behavior-x: contain;
}
.m3-weather-hours::-webkit-scrollbar { display: none; }
.m3-weather-hour {
  display: flex;
  width: 4rem;
  flex-shrink: 0;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  border-radius: 9999px;
  padding: 12px 0;
  transition: background-color 300ms cubic-bezier(0.2, 0, 0, 1), color 300ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-weather-hour-selectable { cursor: pointer; }
.m3-weather-hour-selectable:not(.m3-weather-hour-selected):hover {
  background: color-mix(in srgb, var(--color-on-surface) 8%, transparent);
}
.m3-weather-hour-selected {
  background: var(--color-primary);
  color: var(--color-on-primary);
}
.m3-weather-precip { color: var(--color-primary); }
.m3-weather-hour-selected .m3-weather-precip { color: inherit; }
.m3-weather-days {
  display: flex;
  flex-direction: column;
}
.m3-weather-day {
  display: grid;
  grid-template-columns: minmax(3.5rem, 5.5rem) 1.75rem 2.75rem 2.25rem minmax(2rem, 1fr) 2.25rem;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
}
.m3-weather-track {
  position: relative;
  height: 8px;
  border-radius: 9999px;
  background: var(--color-surface-container-highest);
}
.m3-weather-range {
  position: absolute;
  inset: 0;
  border-radius: 9999px;
}
.m3-weather-now {
  position: absolute;
  top: 50%;
  width: 12px;
  height: 12px;
  margin-top: -6px;
  margin-inline-start: -6px;
  border-radius: 9999px;
  border: 2px solid var(--color-surface-container);
  background: var(--color-on-surface);
}
@media (prefers-reduced-motion: reduce) {
  .m3-weather-hour { transition: none; }
}
</style>

<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the time picker itself, M3's TimePicker (clock dial, or MTimeScroll's
 * wheels with mode="scroll") and TimeInput (typed hour and minute), with its title and the Cancel / OK row. Shared
 * by MTimePickerModal (in MDialog's bare box, as Compose's TimePickerDialog), MTimePicker's dropdown panel and, with
 * `inline` (no title, no actions, every change emitted as `change`), MTimePickerInline.
 * Mounted each time its dialog or panel opens: it loads modelValue then, and emits the picked time on OK.
 *
 * Semantics follow TimePicker.kt: the hour / minute selectors are radios in one group ("Select hour, 3 o'clock"),
 * the clock face is a radio group whose numbers are reached with the arrow keys (only the selected one is in the tab
 * order; arrows move the focus round the face, and in 24-hour mode across both rings), and Enter / Space picks
 * without moving on to the minutes (Compose only auto-switches for touch: not for keyboards or screen readers).
 */
import { computed, ref, watch, nextTick } from 'vue'
import MButton from './MButton.vue'
import MIconButton from './MIconButton.vue'
import MTimeScroll from './MTimeScroll.vue'
import MPeriodToggle from './_MPeriodToggle.vue'
import { useLocale } from '../composables/useLocale'
import { landscapeDialSize, useTimePickerLayout, type TimePickerLayout } from '../composables/_useTimePickerLayout'

const props = withDefaults(defineProps<{
  /** The time it starts on (HH:MM) */
  modelValue: string | null
  use24h?: boolean
  minuteStep?: number
  /** The headline (the locale's "Select time", or "Enter time" while typing, by default) */
  title?: string
  mode?: 'dial' | 'scroll'
  /** Shows the picker (`mode`) or the keyboard input (Compose's TimePickerDisplayMode Picker / Input) */
  displayMode?: 'picker' | 'input'
  /** The dial's layout: fields over the dial, the dial beside them (TimePickerLayoutType.Horizontal), or by the viewport's orientation */
  layout?: TimePickerLayout
  /**
   * M3 Expressive's vibrant picker (Compose's VibrantTimePickerDialog with TimePicker(shapes) / vibrantColors()):
   * no headline and 12dp around, the dial and time fields on surface-container-lowest, the fields 16dp round with
   * the selected one's digits in primary
   */
  vibrant?: boolean
  /** Inline (MTimePickerInline): no headline, no actions, no padding; every change is emitted as `change` */
  inline?: boolean
  /** Inline: a button switching to keyboard input and back (beside the fields in scroll and input, under the dial) */
  toggle?: boolean
}>(), { use24h: false, minuteStep: 5, mode: 'dial', displayMode: 'picker', layout: 'vertical', vibrant: false, inline: false, toggle: false })

const locale = useLocale()
const emit = defineEmits<{
  confirm: [time: string]
  cancel: []
  change: [time: string]
  'update:displayMode': [mode: 'picker' | 'input']
}>()

const step = ref<'hour' | 'minute'>('hour')
const showInput = ref(false)
const view = computed<'dial' | 'scroll' | 'input'>(() => (showInput.value ? 'input' : props.mode))
const period = ref<'AM' | 'PM'>('AM')
const selectedHour = ref(12)
const selectedMinute = ref(0)
const dialEl = ref<HTMLElement | null>(null)
const inputHourEl = ref<HTMLInputElement | null>(null)
const inputMinuteEl = ref<HTMLInputElement | null>(null)
const uid = Math.random().toString(36).slice(2, 8)

function pad(n: number) { return String(n).padStart(2, '0') }

function parseTime(t: string | null | undefined) {
  if (!t) return { h: 12, m: 0 }
  const [hh, mm] = t.split(':').map(Number)
  return { h: hh ?? 12, m: mm ?? 0 }
}

function loadValue() {
  const { h, m } = parseTime(props.modelValue)
  if (props.use24h) {
    selectedHour.value = h
  } else {
    period.value = h >= 12 ? 'PM' : 'AM'
    selectedHour.value = h % 12 || 12
  }
  // The minute wheel only has multiples of minuteStep: start on the one it shows
  selectedMinute.value = props.mode === 'scroll' ? Math.floor(m / props.minuteStep) * props.minuteStep : m
}
// Loads the value: the content is mounted each time its dialog or panel opens
function load() {
  loadValue()
  step.value = 'hour'
  showInput.value = props.displayMode === 'input'
}
load()

watch(() => props.displayMode, (m) => { showInput.value = m === 'input' })
function toggleDisplay() {
  showInput.value = !showInput.value
  emit('update:displayMode', showInput.value ? 'input' : 'picker')
}

/** The picked time as 24-hour HH:MM */
const currentTime = computed(() => {
  let h = selectedHour.value
  if (!props.use24h) {
    if (period.value === 'AM') h = h === 12 ? 0 : h
    else h = h === 12 ? 12 : h + 12
  }
  return `${pad(h)}:${pad(selectedMinute.value)}`
})
// Inline, the value follows every change (Compose's TimePickerState), and a new modelValue is shown as it comes
watch(currentTime, (t) => { if (props.inline && t !== props.modelValue) emit('change', t) })
watch(() => props.modelValue, (v) => {
  if (!props.inline || !v || v === currentTime.value) return
  loadValue()
  if (view.value === 'input') {
    inputHour.value = pad(selectedHour.value)
    inputMinute.value = pad(selectedMinute.value)
  }
})

// ── Layout ─────────────────────────────────────────────────────────
const { horizontal: layoutHorizontal, viewportHeight } = useTimePickerLayout(() => props.layout)
// TimePickerLayoutType only applies to the dial (TimeInput and TimeScroll have no landscape form)
const horizontal = computed(() => layoutHorizontal.value && view.value === 'dial')
// The space between the content and the actions row (TimePickerCustomLayout / VibrantTimePickerCustomLayout)
const actionsGap = computed(() => (props.vibrant ? (horizontal.value ? 'mt-6' : 'mt-3') : horizontal.value ? 'mt-1' : undefined))
// A vibrant landscape dial keeps 256dp; the standard one shrinks with the height (ClockFaceSizeModifier)
const SIZE = computed(() => (horizontal.value && !props.vibrant ? landscapeDialSize(viewportHeight.value) : 256))
const CX = computed(() => SIZE.value / 2)
// CircularLayout: the outer ring at 101/256 of the dial, the 24-hour inner ring at 69/256
const OUTER_R = computed(() => (SIZE.value * 101) / 256)
const INNER_R = computed(() => (SIZE.value * 69) / 256)
const NUM_R = 24
// Selector sizes (TimePickerTokens TimeSelectorContainer 96 × 80; vibrant 100 × 120, 132 wide for a portrait 24-hour
// clock: ClockDisplayNumbers' vibrantSelectorWidth)
const selectorW = computed(() => (props.vibrant ? (!horizontal.value && props.use24h ? 132 : 100) : 96))
const selectorH = computed(() => (props.vibrant ? 120 : 80))

// ── Dial geometry ──────────────────────────────────────────────────
function posAt(idx: number, of: number, r: number) {
  const a = (idx / of) * Math.PI * 2 - Math.PI / 2
  return { x: CX.value + Math.cos(a) * r, y: CX.value + Math.sin(a) * r }
}

const hourItems = computed(() => {
  const items: { value: number; label: string; x: number; y: number }[] = []
  for (let i = 0; i < 12; i++) {
    const h = i === 0 ? 12 : i
    const p = posAt(i, 12, OUTER_R.value)
    items.push({ value: h, label: String(h), ...p })
  }
  if (props.use24h) {
    for (let i = 0; i < 12; i++) {
      const h = i === 0 ? 0 : i + 12
      const p = posAt(i, 12, INNER_R.value)
      items.push({ value: h, label: pad(h), ...p })
    }
  }
  return items
})

const minuteItems = computed(() =>
  Array.from({ length: 12 }, (_, i) => {
    const m = i * 5
    const p = posAt(i, 12, OUTER_R.value)
    return { value: m, label: pad(m), ...p }
  }),
)

const dialItems = computed(() => (step.value === 'hour' ? hourItems.value : minuteItems.value))
// ClockText's isTheSelectedValue: the hour, or the minute rounded to the nearest number on the face
const dialSelected = computed(() =>
  step.value === 'hour' ? selectedHour.value : (Math.round(selectedMinute.value / 5) * 5) % 60,
)

const handEnd = computed(() => {
  if (step.value === 'hour') {
    const h = selectedHour.value
    const isInner = props.use24h && (h === 0 || h > 12)
    const r = isInner ? INNER_R.value : OUTER_R.value
    const a = ((h % 12) / 12) * Math.PI * 2 - Math.PI / 2
    return { x: CX.value + Math.cos(a) * r, y: CX.value + Math.sin(a) * r }
  }
  const m = selectedMinute.value
  const a = (m / 60) * Math.PI * 2 - Math.PI / 2
  return { x: CX.value + Math.cos(a) * OUTER_R.value, y: CX.value + Math.sin(a) * OUTER_R.value }
})

// ── Semantics ──────────────────────────────────────────────────────
// numberContentDescription: "3 o'clock" (12-hour), "15 hours" (24-hour), "45 minutes"
function valueText(sel: 'hour' | 'minute', n: number) {
  const t = sel === 'minute' ? locale.timeMinuteValue : props.use24h ? locale.timeHour24Value : locale.timeHourValue
  return t.replace('{n}', String(n))
}

// ── Dial pointer interaction ───────────────────────────────────────
function getDialAngle(e: MouseEvent | Touch) {
  if (!dialEl.value) return null
  const rect = dialEl.value.getBoundingClientRect()
  const x = e.clientX - rect.left - rect.width / 2
  const y = e.clientY - rect.top - rect.height / 2
  let deg = Math.atan2(x, -y) * (180 / Math.PI)
  if (deg < 0) deg += 360
  const dist = Math.sqrt(x * x + y * y) / (rect.width / 2)
  return { deg, dist }
}

function applyAngle(deg: number, dist: number) {
  if (step.value === 'hour') {
    let h = Math.round(deg / 30) % 12
    if (props.use24h) {
      const isInner = dist < 0.6
      h = isInner ? (h === 0 ? 0 : h + 12) : (h === 0 ? 12 : h)
    } else {
      h = h === 0 ? 12 : h
    }
    selectedHour.value = h
  } else {
    let m = Math.round(deg / 6) % 60
    m = Math.round(m / props.minuteStep) * props.minuteStep
    if (m >= 60) m = 0
    selectedMinute.value = m
  }
}

function onDialDown(e: MouseEvent) {
  e.preventDefault()
  const info = getDialAngle(e)
  if (!info) return
  applyAngle(info.deg, info.dist)

  const onMove = (ev: MouseEvent) => {
    const i = getDialAngle(ev)
    if (i) applyAngle(i.deg, i.dist)
  }
  const onUp = () => {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    if (step.value === 'hour') step.value = 'minute'
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

function onDialTouch(e: TouchEvent) {
  const touch = e.touches[0]
  if (!touch) return
  const info = getDialAngle(touch)
  if (!info) return
  applyAngle(info.deg, info.dist)

  const svg = e.currentTarget as Element
  const onMove = (ev: TouchEvent) => {
    const t = ev.touches[0]
    if (!t) return
    const i = getDialAngle(t)
    if (i) applyAngle(i.deg, i.dist)
  }
  const onEnd = () => {
    svg.removeEventListener('touchmove', onMove as EventListener)
    svg.removeEventListener('touchend', onEnd)
    if (step.value === 'hour') step.value = 'minute'
  }
  svg.addEventListener('touchmove', onMove as EventListener, { passive: true })
  svg.addEventListener('touchend', onEnd)
}

// A click with no pointer behind it (detail 0: Enter / Space, a screen reader) picks without moving on to the
// minutes, as Compose's autoSwitchToMinute = !a11yServicesEnabled && !isKeyboardMode
function onDialItem(value: number, e: MouseEvent) {
  if (step.value === 'hour') {
    selectedHour.value = value
    if (e.detail > 0) step.value = 'minute'
  } else {
    selectedMinute.value = value
  }
}

// Arrow keys move the focus round the face (ClockText's onKeyEvent: Down / Right next, Up / Left previous, looping;
// in 24-hour mode the outer ring's last number leads to the inner ring's first and back)
function onDialKey(e: KeyboardEvent, index: number) {
  const next = e.key === 'ArrowDown' || e.key === 'ArrowRight'
  const prev = e.key === 'ArrowUp' || e.key === 'ArrowLeft'
  if (!next && !prev) return
  e.preventDefault()
  const n = dialItems.value.length
  const to = (index + (next ? 1 : -1) + n) % n
  dialEl.value?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus()
}

// ── Scroll mode ────────────────────────────────────────────────────
// MTimeScroll speaks 24-hour HH:MM; the dialog keeps a 1–12 hour plus period in 12-hour mode
const scrollTime = computed({
  get: () => currentTime.value,
  set(t: string) {
    const { h, m } = parseTime(t)
    if (props.use24h) {
      selectedHour.value = h
    } else {
      period.value = h >= 12 ? 'PM' : 'AM'
      selectedHour.value = h % 12 || 12
    }
    selectedMinute.value = m
  },
})

const toggleIcon = computed(() =>
  view.value !== 'input' ? 'keyboard' : props.mode === 'scroll' ? 'swipe_vertical' : 'schedule',
)
// AM/PM in the app's language, from Intl, as MTimeScroll (the values stay 'AM'/'PM')
const periods = computed(() => {
  const label = (h: number) => {
    try {
      return new Intl.DateTimeFormat(locale.lang, { hour: 'numeric', hour12: true })
        .formatToParts(new Date(2000, 0, 1, h))
        .find((p) => p.type === 'dayPeriod')?.value ?? (h < 12 ? 'AM' : 'PM')
    } catch {
      return h < 12 ? 'AM' : 'PM'
    }
  }
  return [label(9), label(21)] as const
})

const toggleLabel = computed(() =>
  view.value !== 'input'
    ? locale.timeToggleKeyboard
    : props.mode === 'scroll' ? locale.timeToggleScroll : locale.timeToggleDial,
)
// TimePickerDialogDefaults.Title(displayMode): "Select time", or "Enter time" for the keyboard input
const headline = computed(() => props.title || (view.value === 'input' ? locale.enterTime : locale.selectTime))
// The uncontained form with the toggle in a side column (Compose's TimeScroll / TimeInput(toggle = …))
const sideToggle = computed(() => props.inline && props.toggle && view.value !== 'dial')

// ── Input mode ─────────────────────────────────────────────────────
const inputHour = ref('')
const inputMinute = ref('')

watch(view, (v) => {
  if (v === 'input') {
    inputHour.value = pad(selectedHour.value)
    inputMinute.value = pad(selectedMinute.value)
  }
}, { immediate: true })

function clampInput() {
  let h = parseInt(inputHour.value) || 0
  let m = parseInt(inputMinute.value) || 0
  if (props.use24h) {
    h = Math.max(0, Math.min(23, h))
  } else {
    h = Math.max(1, Math.min(12, h))
  }
  m = Math.max(0, Math.min(59, m))
  m = Math.round(m / props.minuteStep) * props.minuteStep
  if (m >= 60) m = 0
  selectedHour.value = h
  selectedMinute.value = m
  inputHour.value = pad(h)
  inputMinute.value = pad(m)
}

// TimeInputTransformation: digits only, at most 2 (MaxValueForTextField 99); typing into a full field with the
// caret in it keeps just the new digit. A valid typed value takes effect as it's typed; blur or OK clamp the rest
function transformInput(e: Event, field: typeof inputHour): { text: string; inserted: boolean } | null {
  const el = e.target as HTMLInputElement
  const last = field.value
  let text = el.value
  const inserted = text.length > last.length
  if (text !== '' && !/^\d+$/.test(text)) {
    field.value = last
    el.value = last
    return null
  }
  if (last.length === 2 && text.length === 3) {
    // The digit just typed, wherever the caret was (Compose's isReplacingTwoDigits)
    const at = (el.selectionStart ?? 3) - 1
    text = text[at] ?? text.slice(-1)
  }
  if (text.length > 2) {
    field.value = last
    el.value = last
    return null
  }
  field.value = text
  if (el.value !== text) el.value = text
  return { text, inserted }
}
function onTypedHour(e: Event) {
  const r = transformInput(e, inputHour)
  if (!r || r.text === '') return
  const h = Number(r.text)
  const valid = props.use24h ? h >= 0 && h <= 23 : h >= 1 && h <= 12
  if (!valid) return
  selectedHour.value = h
  // Two digits, or a 12-hour first digit that no second one could follow (2–9), move on to the minute
  if (r.text.length === 2 || (r.inserted && !props.use24h && h >= 2 && h <= 9)) nextTick(() => inputMinuteEl.value?.focus())
}
function onTypedMinute(e: Event) {
  const r = transformInput(e, inputMinute)
  if (!r || r.text === '') return
  const m = Number(r.text)
  if (m >= 0 && m <= 59) selectedMinute.value = m
}
// ImeAction.Next on the hour field
function hourEnter() {
  nextTick(() => inputMinuteEl.value?.focus())
}

// TimeInputTokens: 96 × 72 fields in display-medium beside a 52 × 72 toggle; vibrant 100 × 120 in display-large
// (136 tall in the uncontained form) beside a 56 × 120 toggle
const inputW = computed(() => (props.vibrant ? 100 : 96))
const inputH = computed(() => (props.vibrant ? (sideToggle.value ? 136 : 120) : 72))

// ── Colors and shapes (TimePickerDefaults.colors() / vibrantColors(), shapes()) ──
// The hour / minute selectors: TimeSelector{Selected,Unselected}ContainerColor (primary-container, surface-container-
// highest) and 8dp corners; vibrant: both surface-container-lowest, the selected digits primary with a 2dp primary
// border (TimeSelector's vibrant BorderStroke), 16dp (CornerLarge)
function selectorClass(active: boolean) {
  if (props.vibrant) {
    return ['rounded-lg bg-surface-container-lowest', active ? 'text-primary border-2 border-primary' : 'text-on-surface cursor-pointer hover:bg-on-surface/8']
  }
  return ['rounded-sm', active ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-highest text-on-surface cursor-pointer hover:bg-on-surface/8']
}
// The typed fields (TimeInputDefaults): an outlined field on the selector colors, primary-container while focused
// with its outline kept; vibrant: surface-container-lowest with no outline, primary digits and outline when focused
const inputClass = computed(() =>
  props.vibrant
    ? 'text-display-large rounded-lg border border-transparent bg-surface-container-lowest text-on-surface focus:border-2 focus:border-primary focus:text-primary'
    : 'text-display-medium rounded-sm border border-outline bg-surface-container-highest text-on-surface focus:border-2 focus:bg-primary-container focus:text-on-primary-container',
)
const pm = computed({
  get: () => period.value === 'PM',
  set: (v: boolean) => { period.value = v ? 'PM' : 'AM' },
})

// ── Actions ────────────────────────────────────────────────────────
function confirm() {
  if (view.value === 'input') clampInput()
  emit('confirm', currentTime.value)
}
</script>

<template>
  <!-- TimePickerCustomLayout: 24dp at the sides and over the title; the actions right under the content, 24dp under
       them (landscape: 4dp after the content, 8dp under). VibrantTimePickerCustomLayout: 12dp around, the actions 12dp
       after the content (landscape: 24dp beside, 24dp after the content) -->
  <div :class="inline ? undefined : vibrant ? (horizontal ? 'px-6 py-3' : 'p-3') : horizontal ? 'px-6 pt-6 pb-2' : 'p-6'">
    <!-- Title (a vibrant picker has none: VibrantTimePickerCustomLayout) -->
    <p v-if="!vibrant && !inline" class="mb-5 text-label-medium text-on-surface-variant">
      {{ headline }}
    </p>

    <!-- ── Dial mode ───────────────────────────────────── -->
    <div v-if="view === 'dial'" :class="horizontal ? 'flex items-center justify-center' : undefined">
      <!-- Time display + AM/PM: a row over the dial, or (landscape) a column beside it with the AM/PM row under it -->
      <div :class="horizontal ? 'flex flex-col' : 'mb-5 flex items-center justify-center'">
        <!-- The selectors are one group of radios, always left to right -->
        <div class="flex items-center" dir="ltr" role="radiogroup">
          <button
            type="button"
            role="radio"
            :aria-checked="step === 'hour'"
            :aria-label="`${locale.timeHourSelection}, ${valueText('hour', selectedHour)}`"
            class="flex items-center justify-center text-display-large transition-colors"
            :class="selectorClass(step === 'hour')"
            :style="{ width: `${selectorW}px`, height: `${selectorH}px` }"
            @click="step = 'hour'"
          >
            {{ pad(selectedHour) }}
          </button>

          <span aria-hidden="true" class="flex items-center justify-center text-display-large text-on-surface" :class="vibrant ? 'w-4' : 'w-6'">:</span>

          <button
            type="button"
            role="radio"
            :aria-checked="step === 'minute'"
            :aria-label="`${locale.timeMinuteSelection}, ${valueText('minute', selectedMinute)}`"
            class="flex items-center justify-center text-display-large transition-colors"
            :class="selectorClass(step === 'minute')"
            :style="{ width: `${selectorW}px`, height: `${selectorH}px` }"
            @click="step = 'minute'"
          >
            {{ pad(selectedMinute) }}
          </button>
        </div>

        <!-- AM / PM toggle: beside the fields 4dp away (16 vibrant), or the landscape row 16dp under them -->
        <MPeriodToggle
          v-if="!use24h"
          v-model:pm="pm"
          :layout="horizontal ? 'row' : 'stack'"
          :class="horizontal ? 'mt-4' : vibrant ? 'ms-4' : 'ms-1'"
          :height="selectorH"
          :periods="periods"
          :vibrant="vibrant"
        />
      </div>

      <!-- Clock dial: 36dp from the fields in landscape (52 vibrant) -->
      <div
        ref="dialEl"
        role="radiogroup"
        :aria-label="step === 'hour' ? locale.timeHourSelection : locale.timeMinuteSelection"
        class="relative shrink-0 select-none"
        :class="horizontal ? undefined : 'mx-auto'"
        :style="{ width: `${SIZE}px`, height: `${SIZE}px`, marginInlineStart: horizontal ? `${vibrant ? 52 : 36}px` : undefined }"
        @mousedown="onDialDown"
        @touchstart.prevent="onDialTouch"
      >
        <!-- ClockDialColor; vibrant: surface-container-lowest -->
        <div class="absolute inset-0 rounded-full" :class="vibrant ? 'bg-surface-container-lowest' : 'bg-surface-container-highest'" />

        <svg class="pointer-events-none absolute inset-0" :viewBox="`0 0 ${SIZE} ${SIZE}`">
          <line
            :x1="CX" :y1="CX"
            :x2="handEnd.x" :y2="handEnd.y"
            stroke="var(--color-primary)" stroke-width="2"
          />
          <circle :cx="CX" :cy="CX" r="4" fill="var(--color-primary)" />
          <circle :cx="handEnd.x" :cy="handEnd.y" :r="NUM_R" fill="var(--color-primary)" />
        </svg>

        <button
          v-for="(item, index) in dialItems"
          :key="`${step}-${item.value}`"
          type="button"
          role="radio"
          :aria-checked="item.value === dialSelected"
          :aria-label="valueText(step, item.value)"
          :tabindex="item.value === dialSelected ? 0 : -1"
          class="pointer-events-auto absolute flex h-10 w-10 items-center justify-center rounded-full text-body-large transition-colors outline-none focus-visible:ring-2 focus-visible:ring-secondary"
          :class="
            (step === 'hour' ? item.value === selectedHour : item.value === selectedMinute)
              ? 'text-on-primary font-medium'
              : 'text-on-surface cursor-pointer'
          "
          :style="{
            left: `${item.x}px`,
            top: `${item.y}px`,
            transform: 'translate(-50%, -50%)',
          }"
          @click.stop="onDialItem(item.value, $event)"
          @keydown="onDialKey($event, index)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <!-- ── Scroll mode ─────────────────────────────────── -->
    <div v-else-if="view === 'scroll'" class="flex justify-center" :class="inline ? undefined : 'pb-4'">
      <MTimeScroll v-model="scrollTime" :use24h="use24h" :minute-step="minuteStep" :vibrant="vibrant">
        <template v-if="sideToggle" #toggle>
          <MIconButton :icon="toggleIcon" :label="toggleLabel" @click="toggleDisplay" />
        </template>
      </MTimeScroll>
    </div>

    <!-- ── Input mode ──────────────────────────────────── -->
    <div v-else class="mx-auto flex items-start justify-center" :class="inline ? undefined : 'py-6'">
      <!-- The fields stay left to right; each has its "Hour" / "Minute" supporting text (TimeInput's SupportingText) -->
      <div class="flex items-start" dir="ltr">
        <div class="flex flex-col" :style="{ width: `${inputW}px` }">
          <input
            ref="inputHourEl"
            :value="inputHour"
            type="text"
            inputmode="numeric"
            :aria-labelledby="`${uid}-h`"
            class="w-full text-center outline-none transition-colors"
            :class="inputClass"
            :style="{ height: `${inputH}px` }"
            @input="onTypedHour"
            @blur="clampInput"
            @keydown.enter.prevent="hourEnter"
          />
          <span :id="`${uid}-h`" class="min-h-8 pt-[7px] text-body-small text-on-surface-variant">{{ locale.timeHourLabel }}</span>
        </div>
        <span
          aria-hidden="true"
          class="flex items-center justify-center text-display-large text-on-surface"
          :class="vibrant ? 'w-4' : 'w-6'"
          :style="{ height: `${inputH}px` }"
        >:</span>
        <div class="flex flex-col" :style="{ width: `${inputW}px` }">
          <input
            ref="inputMinuteEl"
            :value="inputMinute"
            type="text"
            inputmode="numeric"
            :aria-labelledby="`${uid}-m`"
            class="w-full text-center outline-none transition-colors"
            :class="inputClass"
            :style="{ height: `${inputH}px` }"
            @input="onTypedMinute"
            @blur="clampInput"
          />
          <span :id="`${uid}-m`" class="min-h-8 pt-[7px] text-body-small text-on-surface-variant">{{ locale.timeMinuteLabel }}</span>
        </div>
      </div>
      <!-- The uncontained side column (AM / PM pills, then the toggle), or the AM / PM stack -->
      <div v-if="sideToggle" class="ms-1 flex h-[140px] min-w-12 flex-col items-center">
        <MPeriodToggle v-if="!use24h" v-model:pm="pm" layout="side" :periods="periods" />
        <div class="flex size-12 items-center justify-center" :class="use24h ? 'mt-[84px]' : 'mt-1'">
          <MIconButton :icon="toggleIcon" :label="toggleLabel" @click="toggleDisplay" />
        </div>
      </div>
      <MPeriodToggle
        v-else-if="!use24h"
        v-model:pm="pm"
        :class="vibrant ? 'ms-2' : 'ms-1'"
        :height="vibrant ? 120 : 72"
        :periods="periods"
        :vibrant="vibrant"
      />
    </div>

    <!-- Footer (inline: only the toggle under the dial, when asked for) -->
    <div v-if="!inline" data-time-actions class="flex items-center justify-between gap-2" :class="actionsGap">
      <MIconButton
        :icon="toggleIcon"
        :label="toggleLabel"
        @click="toggleDisplay"
      />
      <div class="flex gap-2">
        <MButton variant="text" @click="emit('cancel')">{{ locale.cancel }}</MButton>
        <MButton variant="text" @click="confirm">{{ locale.ok }}</MButton>
      </div>
    </div>
    <div v-else-if="toggle && view === 'dial'" class="mt-2 flex">
      <MIconButton :icon="toggleIcon" :label="toggleLabel" @click="toggleDisplay" />
    </div>
  </div>
</template>

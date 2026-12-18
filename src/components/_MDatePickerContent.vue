<script setup lang="ts">
/*
 * Internal (not exported from index.ts): the date picker itself, Compose's DatePicker / DateRangePicker
 * (DateEntryContainer + SwitchableDateEntryContent): the header (title, headline with the picked date or range, the
 * mode toggle, a divider) over either the month grid (_MCalendarMonth, DisplayMode.Picker) or the typed dates
 * (_MDateInputField, DisplayMode.Input: DateInput / DateRangeInput). Shared by MDatePickerInline /
 * MDateRangePickerInline and the MDatePickerModal / MDateRangePickerModal dialogs (Compose's DatePickerDialog wraps
 * the same DatePicker). It holds no selection of its own: it shows `start`/`end` and emits `change` with the new pair.
 *
 * @slot title The title over the headline ({ displayMode })
 * @slot headline The headline ({ displayMode, start, end })
 */
import { computed, nextTick, ref, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import MCalendarMonth from './_MCalendarMonth.vue'
import MCalendarMonthList from './_MCalendarMonthList.vue'
import MDateInputField from './_MDateInputField.vue'
import { useLocale } from '../composables/useLocale'
import { dateInputFormat, formatHeadlineDate } from '../composables/_dateInput'

export type DatePickerDisplayMode = 'picker' | 'input'

const props = withDefaults(defineProps<{
  /** A range picker (start and end) instead of a single date */
  range?: boolean
  /** The picked date, or the range's start (YYYY-MM-DD) */
  start: string | null
  /** The range's end */
  end?: string | null
  /** The month grid (`picker`) or the typed date (`input`); the toggle changes it and emits update:displayMode */
  displayMode?: DatePickerDisplayMode
  /** Show the toggle between the two modes (Compose's showModeToggle) */
  showModeToggle?: boolean
  /** The title; `false` drops it (Compose's title = null) */
  title?: string | false
  /** Show the headline (the picked date, or the range) */
  showHeadline?: boolean
  min?: string
  max?: string
  yearRange?: [number, number]
  /** The month grid next to the year grid (_MCalendarMonth's monthPicker) */
  monthPicker?: boolean
  selectableDates?: (iso: string) => boolean
  selectableYears?: (year: number) => boolean
  /** The resolved BCP 47 locale */
  locale: string
  prevLabel?: string
  nextLabel?: string
}>(), { range: false, end: null, displayMode: 'picker', showModeToggle: true, showHeadline: true, title: undefined })

const emit = defineEmits<{
  change: [start: string | null, end: string | null]
  'update:displayMode': [mode: DatePickerDisplayMode]
}>()

const t = useLocale()

const mode = ref<DatePickerDisplayMode>(props.displayMode)
watch(() => props.displayMode, (m) => { mode.value = m })

const startField = ref<InstanceType<typeof MDateInputField> | null>(null)
function toggleMode() {
  mode.value = mode.value === 'picker' ? 'input' : 'picker'
  emit('update:displayMode', mode.value)
  // Compose's focusRequester: the (first) date field takes the focus when the input mode comes in
  if (mode.value === 'input') nextTick(() => startField.value?.focus())
}

// The month on view: the picked date's (or the range start's), today's without one. A single date's follows the
// value; a range's stays where the list was scrolled, as DateRangePickerState's displayedMonth (a pick doesn't move it)
const monthOf = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00`) : new Date())
const viewDate = ref(monthOf(props.start))
watch(() => props.start, (iso) => { if (iso && !props.range) viewDate.value = monthOf(iso) })

// ── Picker mode ───────────────────────────────────────────────────
// A range follows Compose's updateDateSelection: nothing or a whole range picked → the day starts a new one; a start
// alone → the day ends it (the same day too), or starts it again when it's earlier
function pick(iso: string) {
  if (!props.range) return emit('change', iso, null)
  const { start, end } = props
  if ((!start && !end) || (start && end)) emit('change', iso, null)
  else if (start && iso >= start) emit('change', start, iso)
  else emit('change', iso, null)
}

// ── Input mode ────────────────────────────────────────────────────
const format = computed(() => dateInputFormat(props.locale))
const rules = computed(() => ({
  yearRange: props.yearRange,
  min: props.min,
  max: props.max,
  selectableDates: props.selectableDates,
  selectableYears: props.selectableYears,
  start: props.start,
  end: props.end,
}))

// DateRangePickerState.setSelection refuses an end without a start or before it; the picker leaves the range as it was
function typed(start: string | null, end: string | null) {
  if (end && (!start || end < start)) return
  if (start === props.start && end === (props.end ?? null)) return
  emit('change', start, end)
}

// ── Header ────────────────────────────────────────────────────────
const titleText = computed(() => {
  if (props.title) return props.title
  if (!props.range) return t.selectDate
  return mode.value === 'input' ? t.dateRangeInputTitle : t.selectRange
})
const hasTitle = computed(() => props.title !== false)
const hasHeader = computed(() => hasTitle.value || props.showHeadline || props.showModeToggle)

const placeholder = computed(() => (mode.value === 'input' ? t.dateInputHeadline : t.datePickerHeadline))
const fmt = (iso: string | null) => (iso ? formatHeadlineDate(iso, props.locale) : null)
const startText = computed(() => fmt(props.start))
const endText = computed(() => fmt(props.end))
</script>

<template>
  <div class="flex min-h-0 flex-col">
    <!-- Header (DatePickerHeader): at least 120dp with a title (a range's 128 − 60 for the buttons it doesn't draw) -->
    <div
      v-if="hasHeader"
      class="flex shrink-0 flex-col justify-between"
      :class="hasTitle ? (range ? 'min-h-[68px]' : 'min-h-[120px]') : undefined"
    >
      <div
        v-if="hasTitle"
        class="pe-3 text-label-large text-on-surface-variant"
        :class="range ? 'ps-16' : 'ps-6 pt-4'"
      >
        <slot name="title" :display-mode="mode">{{ titleText }}</slot>
      </div>
      <div>
        <div class="flex items-center" :class="showHeadline ? 'justify-between' : 'justify-end'">
          <div
            v-if="showHeadline"
            data-date-headline
            class="min-w-0 flex-1 pe-3 pb-3 text-on-surface-variant"
            :class="range ? 'ps-16 text-title-large' : 'overflow-hidden ps-6 text-headline-large whitespace-nowrap'"
            aria-live="polite"
          >
            <!-- DateRangePickerHeadline: a Row (4dp apart, centered) of Texts with no maxLines, measured in order, so a
                 date that doesn't fit wraps in the room the ones before it leave. DatePickerHeadline is one line,
                 clipped (maxLines = 1) -->
            <slot name="headline" :display-mode="mode" :start="start" :end="end">
              <span v-if="range" class="flex items-center gap-1">
                <span data-headline-start class="max-w-full shrink-0">{{ startText ?? t.dateRangeStart }}</span>
                <span aria-hidden="true" class="shrink-0">-</span>
                <span data-headline-end class="min-w-0">{{ endText ?? t.dateRangeEnd }}</span>
              </span>
              <template v-else>{{ startText ?? placeholder }}</template>
            </slot>
          </div>
          <!-- DisplayModeToggleButton: Icons.Filled.Edit / Icons.Filled.DateRange, with DatePickerModeTogglePadding
               (12dp end and bottom) around its 48dp box: 16px margins past its 40px container -->
          <MIconButton
            v-if="showModeToggle"
            class="me-4 mb-4 text-on-surface-variant"
            :icon="mode === 'picker' ? 'edit' : 'date_range'"
            :label="mode === 'picker' ? t.dateToggleInput : t.dateToggleCalendar"
            @click="toggleMode"
          />
        </div>
        <div class="h-px bg-outline-variant" />
      </div>
    </div>

    <!-- DisplayMode.Picker, a range: DateRangePickerContent, 12dp at the sides (DatePickerHorizontalPadding), the
         weekdays over the vertical list of months, filling the height it's given -->
    <div v-if="mode === 'picker' && range" class="flex min-h-0 flex-1 flex-col px-3" data-date-mode="picker">
      <MCalendarMonthList
        v-model:view="viewDate"
        :start="start"
        :end="end"
        :preview="!!start && !end"
        :min="min"
        :max="max"
        :year-range="yearRange"
        :selectable-dates="selectableDates"
        :selectable-years="selectableYears"
        :locale="locale"
        @pick="pick"
      />
    </div>

    <!-- DisplayMode.Picker: DatePickerContent, 12dp at the sides and nothing over or under it -->
    <div v-else-if="mode === 'picker'" class="px-3" data-date-mode="picker">
      <MCalendarMonth
        v-model:view="viewDate"
        :range="range"
        :start="start"
        :end="range ? end : null"
        :preview="range && !!start && !end"
        :min="min"
        :max="max"
        :year-range="yearRange"
        :month-picker="monthPicker"
        :selectable-dates="selectableDates"
        :selectable-years="selectableYears"
        :locale="locale"
        :prev-label="prevLabel"
        :next-label="nextLabel"
        @pick="pick"
      />
    </div>

    <!-- DisplayMode.Input: DateInputContent / DateRangeInputContent (InputTextFieldPadding: 24dp sides, 10dp top,
         16dp under; the range's two fields 8dp apart) -->
    <div v-else class="flex gap-2 px-6 pt-2.5 pb-4" data-date-mode="input">
      <MDateInputField
        ref="startField"
        class="min-w-0 flex-1"
        :model-value="start"
        :label="range ? t.dateRangeStart : t.dateInputLabel"
        :format="format"
        :rules="{ ...rules, role: range ? 'start' : 'single' }"
        :locale="locale"
        @update:model-value="range ? typed($event, end) : emit('change', $event, null)"
      />
      <MDateInputField
        v-if="range"
        class="min-w-0 flex-1"
        :model-value="end"
        :label="t.dateRangeEnd"
        :format="format"
        :rules="{ ...rules, role: 'end' }"
        :locale="locale"
        @update:model-value="typed(start, $event)"
      />
    </div>
  </div>
</template>

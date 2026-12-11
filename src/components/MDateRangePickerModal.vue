<script setup lang="ts">
/**
 * **Deprecated since 2.0.0: use MDateRangePicker with `mode="modal"`, or MDateRangePickerInline inside an MDialog. Kept working until it is removed in a later major.**
 *
 * A modal date range picker, Compose's `DateRangePicker` in a dialog as its DateRangePickerSample lays it out: a row
 * with close and Save over the picker (the header leaves its 60dp to that row), then the month grid with the range
 * highlighted or, with the header's toggle (or `displayMode="input"`), the two dates typed in the locale's order.
 * Adaptive by default (`fullscreen="auto"`): full screen on a phone-sized window, as the sample's `fillMaxSize` (M3's
 * full-screen range picker), and a centered dialog 360px wide and at most 568dp tall (DatePickerModalTokens.ContainerHeight)
 * while picking on a wider one. The rule is MDC-Android's MaterialDatePicker (RangeDateSelector.getDefaultThemeResId):
 * full screen while the window's shorter side is at most 480dp (`mtrl_calendar_maximum_default_fullscreen_minor_axis`),
 * switching live as the window is resized. `:fullscreen="true"`/`"false"` force one. For a field that opens it, use MDateRangePicker; for the picker laid out in the page,
 * MDateRangePickerInline (the same insides).
 *
 * @event update:modelValue Emitted when the range is confirmed — powers v-model
 * @event update:show Emitted when the dialog opens or closes — powers v-model:show
 * @event update:displayMode The mode the toggle switched to — powers v-model:display-mode
 */
import { computed, ref, watch } from 'vue'
import MButton from './MButton.vue'
import MIconButton from './MIconButton.vue'
import MDialog from './MDialog.vue'
import MDatePickerContent, { type DatePickerDisplayMode } from './_MDatePickerContent.vue'
import { useLocale } from '../composables/useLocale'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'

export interface DateRange {
  start: string | null
  end: string | null
}

const props = withDefaults(defineProps<{
  /** Selected date range (v-model) — see `DateRange` */
  modelValue: DateRange
  /** Controls dialog visibility (v-model:show) */
  show?: boolean
  /** Minimum selectable date (YYYY-MM-DD) */
  min?: string
  /** Maximum selectable date (YYYY-MM-DD) */
  max?: string
  /**
   * Which days can be picked, on top of min/max (Compose's `SelectableDates.isSelectableDate`): called with each day
   * as YYYY-MM-DD; false shows it disabled and refuses it when typed
   */
  selectableDates?: (iso: string) => boolean
  /** Which years can be picked (`SelectableDates.isSelectableYear`): a year left out is disabled in the year grid, with all its days */
  selectableYears?: (year: number) => boolean
  /**
   * First and last year the year grid (opened from the month's title) offers and a typed date may fall in, as
   * `[from, to]`; the years min/max leave no day in are disabled. Default 1900–2100, as Compose's
   * DatePickerDefaults.YearRange
   */
  yearRange?: [number, number]
  /**
   * Locale for month/day names and the typed dates' order. Falls back to the app's configured locale
   * (createM3UI({ locale })) — same pattern as MRelativeTime
   */
  locale?: string
  /** Dialog title */
  title?: string
  /**
   * The mode it opens in: the month grid (`picker`) or the typed dates (`input`, Compose's
   * `initialDisplayMode = DisplayMode.Input`); v-model:display-mode keeps the toggle's choice for the next time
   */
  displayMode?: DatePickerDisplayMode
  /** Show the header's toggle between picking and typing (Compose's showModeToggle) */
  showModeToggle?: boolean
  /**
   * `true` fills the screen (Compose's DateRangePickerSample, `fillMaxSize`); `false`: a centered 360px dialog;
   * `'auto'`: full screen while the window's shorter side is at most 480px (MDC-Android's MaterialDatePicker rule
   * for range pickers), the dialog otherwise, switching live on resize
   */
  fullscreen?: boolean | 'auto'
  /** The confirm button's text — defaults to the current locale's "Save" */
  confirmText?: string
}>(), {
  show: false,
  fullscreen: 'auto',
  displayMode: 'picker',
  showModeToggle: true,
})

const locale = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? locale.lang)

const emit = defineEmits<{
  'update:modelValue': [DateRange]
  'update:show': [boolean]
  'update:displayMode': [DatePickerDisplayMode]
}>()

const start = ref<string | null>(null)
const end = ref<string | null>(null)

// Loads the value each time it opens, and on mount when it's mounted already open
function load() {
  start.value = props.modelValue?.start ?? null
  end.value = props.modelValue?.end ?? null
}
watch(() => props.show, (open) => { if (open) load() })
// In setup, not onBeforeMount: the server renders it too, so a dialog mounted open hydrates with its value
if (props.show) load()

function change(s: string | null, e: string | null) {
  start.value = s
  end.value = e
}

// ── Actions ────────────────────────────────────────────────────────
function cancel() { emit('update:show', false) }

function confirm() {
  if (start.value && end.value) {
    emit('update:modelValue', { start: start.value, end: end.value })
    emit('update:show', false)
  }
}

// The mode on view: the picker's list fills a fixed height, the typed dates take what they need
const mode = ref<DatePickerDisplayMode>(props.displayMode)
watch(() => props.show, (open) => { if (open) mode.value = props.displayMode })
watch(() => props.displayMode, (m) => { mode.value = m })
function onMode(m: DatePickerDisplayMode) {
  mode.value = m
  emit('update:displayMode', m)
}

// MDC-Android's range picker (RangeDateSelector.getDefaultThemeResId): the full-screen theme while the shorter side
// is at most mtrl_calendar_maximum_default_fullscreen_minor_axis (480dp), the dialog theme otherwise. The window's
// size here, tracked live, so a resize swaps the layout while it's open (the range and the mode live in this
// component, so they survive the swap)
const win = useWindowSizeClass()
const MAX_FULLSCREEN_MINOR_AXIS = 480
const isFullscreen = computed(() =>
  props.fullscreen === 'auto' ? Math.min(win.width.value, win.height.value) <= MAX_FULLSCREEN_MINOR_AXIS : props.fullscreen,
)

// Escape or the scrim (MDialog) cancel, like the close button
function onDialog(open: boolean) {
  if (!open) cancel()
}
</script>

<template>
  <!-- MDialog's bare box: scrim, Escape, scroll lock, the open/close animation and dialog semantics -->
  <MDialog
    :model-value="show"
    bare
    :fullscreen="isFullscreen"
    max-width="360px"
    :title="title || locale.selectRange"
    @update:model-value="onDialog"
  >
    <!-- The months list fills the height: the screen, or a centered dialog at most ContainerHeight (568dp) + the row -->
    <div
      class="flex flex-col bg-surface-container-high"
      :class="isFullscreen ? 'h-full pt-(--m3-safe-top) pb-(--m3-safe-bottom)' : mode === 'picker' ? 'h-[min(616px,calc(100dvh-2rem))]' : undefined"
    >
      <!-- DateRangePickerSample's row over the picker: 12dp at the sides, a close IconButton (in its 48dp box) and a
           Save TextButton enabled once the range has an end, space between them -->
      <div data-date-range-actions class="flex items-center justify-between px-3">
        <MIconButton icon="close" :label="locale.close" @click="cancel" />
        <MButton variant="text" :disabled="!start || !end" @click="confirm">{{ confirmText ?? locale.dateRangeSave }}</MButton>
      </div>
      <MDatePickerContent
        range
        :start="start"
        :end="end"
        :title="title || undefined"
        :display-mode="mode"
        :show-mode-toggle="showModeToggle"
        :min="min"
        :max="max"
        :year-range="yearRange"
        :selectable-dates="selectableDates"
        :selectable-years="selectableYears"
        :locale="resolvedLocale"
        @change="change"
        @update:display-mode="onMode"
      />
    </div>
  </MDialog>
</template>

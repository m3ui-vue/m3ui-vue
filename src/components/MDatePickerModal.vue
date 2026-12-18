<script setup lang="ts">
/**
 * **Deprecated since 2.0.0: use MDatePicker with `mode="modal"` (a field that opens this dialog), or MDatePickerInline inside an MDialog. Kept working until it is removed in a later major.**
 *
 * A modal, centered date picker, Compose's `DatePickerDialog` around a `DatePicker`: the month grid or, with the
 * header's toggle (or `displayMode="input"`), the date typed in the locale's order, then Cancel / OK. For a field
 * that opens a dropdown calendar, use MDatePicker; for the picker laid out in the page, MDatePickerInline (the same
 * insides).
 *
 * @event update:modelValue Emitted when a date is confirmed — powers v-model
 * @event update:show Emitted when the dialog opens or closes — powers v-model:show
 * @event update:displayMode The mode the toggle switched to — powers v-model:display-mode
 */
import { computed, ref, watch } from 'vue'
import MButton from './MButton.vue'
import MDialog from './MDialog.vue'
import { globalDefault } from '../composables/_useDefaults'
import MDatePickerContent, { type DatePickerDisplayMode } from './_MDatePickerContent.vue'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  /** Selected date in YYYY-MM-DD format (v-model) */
  modelValue: string | null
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
   * Locale for month/day names and the typed date's order. Falls back to the app's configured locale
   * (createM3UI({ locale })) — same pattern as MRelativeTime
   */
  locale?: string
  /** Dialog title */
  title?: string
  /**
   * First and last year the year grid (opened from the month's title) offers and a typed date may fall in, as
   * `[from, to]`; the years min/max leave no day in are disabled. Default 1900–2100, as Compose's
   * DatePickerDefaults.YearRange
   */
  yearRange?: [number, number]
  /**
   * Split the month's title into a month button, which lays a grid of the twelve months over the days, and a year
   * button (the year grid), to jump to a month in one tap. Not in M3, whose pickers only jump by year
   */
  monthPicker?: boolean
  /**
   * The mode it opens in: the month grid (`picker`) or the typed date (`input`, Compose's
   * `initialDisplayMode = DisplayMode.Input`); v-model:display-mode keeps the toggle's choice for the next time
   */
  displayMode?: DatePickerDisplayMode
  /** Show the header's toggle between picking and typing (Compose's showModeToggle) */
  showModeToggle?: boolean
}>(), {
  modelValue: null,
  show: false,
  monthPicker: () => globalDefault('MDatePickerModal', 'monthPicker', false),
  displayMode: 'picker',
  showModeToggle: true,
})

const locale = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? locale.lang)

const emit = defineEmits<{
  'update:modelValue': [string | null]
  'update:show': [boolean]
  'update:displayMode': [DatePickerDisplayMode]
}>()

const selected = ref<string | null>(null)

// Loads the value each time it opens, and on mount when it's mounted already open. The picker's content mounts with
// the dialog, so it opens in `displayMode` each time
function load() {
  selected.value = props.modelValue ?? null
}
watch(() => props.show, (open) => { if (open) load() })
// In setup, not onBeforeMount: the server renders it too, so a dialog mounted open hydrates with its value
if (props.show) load()

// ── Actions ────────────────────────────────────────────────────────
function cancel() { emit('update:show', false) }

function confirm() {
  if (selected.value) {
    emit('update:modelValue', selected.value)
    emit('update:show', false)
  }
}

// Escape or the scrim (MDialog) cancel, like the Cancel button
function onDialog(open: boolean) {
  if (!open) cancel()
}
</script>

<template>
  <!-- MDialog's bare box: scrim, Escape, scroll lock, the open/close animation and dialog semantics -->
  <MDialog :model-value="show" bare max-width="360px" :title="title || locale.selectDate" @update:model-value="onDialog">
    <MDatePickerContent
      :start="selected"
      :title="title || undefined"
      :display-mode="displayMode"
      :show-mode-toggle="showModeToggle"
      :min="min"
      :max="max"
      :year-range="yearRange"
      :month-picker="monthPicker"
      :selectable-dates="selectableDates"
      :selectable-years="selectableYears"
      :locale="resolvedLocale"
      @change="(start) => (selected = start)"
      @update:display-mode="emit('update:displayMode', $event)"
    />

    <!-- DatePickerDialog's buttons: DialogButtonsPadding (6dp end, 8dp under their 48dp boxes), 8dp apart -->
    <div class="flex justify-end gap-2 pe-1.5 pb-2">
      <MButton variant="text" @click="cancel">{{ locale.cancel }}</MButton>
      <MButton variant="text" :disabled="!selected" @click="confirm">{{ locale.ok }}</MButton>
    </div>
  </MDialog>
</template>

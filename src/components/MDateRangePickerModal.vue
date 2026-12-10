<script setup lang="ts">
/**
 * A modal, centered date range picker with range highlighting — the sibling of MDateRangePicker, a fully
 * separate component rather than a shared internal.
 *
 * @event update:modelValue Emitted when the end date is confirmed — powers v-model
 * @event update:show Emitted when the dialog opens or closes — powers v-model:show
 */
import { computed, ref, watch, onBeforeMount } from 'vue'
import MButton from './MButton.vue'
import MDialog from './MDialog.vue'
import MCalendarMonth from './_MCalendarMonth.vue'
import { useLocale } from '../composables/useLocale'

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
   * First and last year the year grid (opened from the month's title) offers, as `[from, to]`; the years min/max
   * leave no day in are disabled. Default 1900–2100, as Compose's DatePickerDefaults.YearRange
   */
  yearRange?: [number, number]
  /**
   * Locale for month/day names. Falls back to the app's configured locale (createM3UI({ locale })) — same
   * pattern as MRelativeTime
   */
  locale?: string
  /** Dialog title */
  title?: string
}>(), {
  show: false,
})

const locale = useLocale()

// Falls back to the app's own configured locale (via createM3UI/useLocale) rather than a
// fixed default, matching the pattern MRelativeTime already uses — previously this defaulted
// to a hardcoded 'es-ES' regardless of what locale the app actually provided.
const resolvedLocale = computed(() => props.locale ?? locale.lang)

const emit = defineEmits<{
  'update:modelValue': [DateRange]
  'update:show': [boolean]
}>()

const picking = ref<'start' | 'end'>('start')
const start = ref<string | null>(null)
const end = ref<string | null>(null)
const viewDate = ref(new Date())

// Loads the value each time it opens, and on mount when it's mounted already open (after setup: load() reads
// computeds declared further down)
function load() {
  start.value = props.modelValue?.start ?? null
  end.value = props.modelValue?.end ?? null
  picking.value = start.value && !end.value ? 'end' : 'start'
  viewDate.value = props.modelValue?.start
    ? new Date(props.modelValue.start + 'T00:00:00')
    : new Date()
}
watch(() => props.show, (open) => { if (open) load() })
onBeforeMount(() => { if (props.show) load() })

function selectDay(iso: string) {
  if (picking.value === 'start') {
    start.value = iso
    end.value = null
    picking.value = 'end'
  } else {
    if (iso < start.value!) {
      start.value = iso
      end.value = null
    } else {
      end.value = iso
      picking.value = 'start'
    }
  }
}

// ── Display ────────────────────────────────────────────────────────
const fmtDisplay = (iso: string | null) => {
  if (!iso) return '—'
  const d = new Date(iso + 'T00:00:00')
  return new Intl.DateTimeFormat(resolvedLocale.value, { month: 'short', day: 'numeric' }).format(d)
}

// ── Actions ────────────────────────────────────────────────────────
function cancel() { emit('update:show', false) }

function confirm() {
  if (start.value && end.value) {
    emit('update:modelValue', { start: start.value, end: end.value })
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
  <MDialog :model-value="show" bare max-width="360px" :title="title || locale.selectRange" @update:model-value="onDialog">
    <!-- Header -->
    <div class="px-6 pt-6 pb-4">
      <p class="mb-3 text-label-large text-on-surface-variant">
        {{ title || locale.selectRange }}
      </p>
      <div class="flex items-center gap-3">
        <div
          class="flex-1 rounded-lg px-3 py-2 text-center transition-colors"
          :class="picking === 'start' ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-highest text-on-surface'"
          @click="picking = 'start'"
        >
          <p class="text-label-small text-on-surface-variant">{{ locale.pickStart }}</p>
          <p class="text-title-medium font-medium capitalize">{{ fmtDisplay(start) }}</p>
        </div>
        <span class="text-on-surface-variant">→</span>
        <div
          class="flex-1 rounded-lg px-3 py-2 text-center transition-colors"
          :class="picking === 'end' ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-highest text-on-surface'"
          @click="start && (picking = 'end')"
        >
          <p class="text-label-small text-on-surface-variant">{{ locale.pickEnd }}</p>
          <p class="text-title-medium font-medium capitalize">{{ fmtDisplay(end) }}</p>
        </div>
      </div>
    </div>

    <div class="h-px bg-outline-variant" />

    <!-- Calendar -->
    <div class="px-4 pt-3 pb-2">
      <MCalendarMonth
        range
        v-model:view="viewDate"
        :start="start"
        :end="end"
        :preview="picking === 'end'"
        :min="min"
        :max="max"
        :year-range="yearRange"
        :locale="resolvedLocale"
        @pick="selectDay"
      />
    </div>

    <!-- Footer -->
    <div class="flex justify-end gap-2 px-6 py-4">
      <MButton variant="text" @click="cancel">{{ locale.cancel }}</MButton>
      <MButton variant="text" :disabled="!start || !end" @click="confirm">{{ locale.ok }}</MButton>
    </div>
  </MDialog>
</template>

<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * M3 Expressive's time scroll picker (a port of Compose's `TimeScroll`): an hour wheel and a minute wheel
 * side by side, plus an AM/PM toggle in 12-hour mode. It updates as the wheels turn; put it in a dialog or a
 * form for the confirm step.
 *
 * With a `#toggle` slot it's Compose's uncontained `TimeScroll(toggle = …)`: taller wheels (136dp, items 60dp
 * apart) and a side column beside them with the AM/PM pills and the slot (e.g. a button switching to keyboard
 * input) under them, instead of the AM/PM stack.
 *
 * @event update:modelValue Emitted with the time as HH:MM (24-hour) whenever a wheel or AM/PM changes
 * @slot toggle The uncontained side column's control under AM/PM (Compose's `toggle`, e.g. a mode-switch icon button)
 */
import { computed, ref, useSlots, watch } from 'vue'
import MScrollField from './MScrollField.vue'
import MPeriodToggle from './_MPeriodToggle.vue'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  /** Selected time in HH:MM, 24-hour (v-model); null shows 12:00 AM (00:00 in 24-hour mode) */
  modelValue: string | null
  /** 24-hour wheel (00–23) instead of 1–12 with AM/PM */
  use24h?: boolean
  /** Minute increment step; the minute wheel shows only multiples of it */
  minuteStep?: number
  /** Disables the wheels and the AM/PM toggle */
  disabled?: boolean
  /** M3 Expressive's vibrant shapes (Compose's `TimeScroll(shapes = …)`): a 16dp separator and a 56 × 120dp AM/PM stack 8dp away (standard: 24dp, 52 × 72dp, 4dp) */
  vibrant?: boolean
}>(), {
  modelValue: null,
  use24h: false,
  minuteStep: 1,
  disabled: false,
  vibrant: () => globalDefault('MTimeScroll', 'vibrant', false),
})

const slots = useSlots()
// TimeScrollImpl: UncontainedTimeFieldHeight 136 / UncontainedScrollFieldItemHeight 60 with a side column, else
// VibrantTimeFieldHeight 120 / ScrollFieldDefaults.ItemHeight 52
const uncontained = computed(() => !!slots.toggle)
const fieldH = computed(() => (uncontained.value ? 136 : 120))
const itemH = computed(() => (uncontained.value ? 60 : 52))

const emit = defineEmits<{ 'update:modelValue': [string] }>()
const locale = useLocale()

function parse(t: string | null) {
  const [h, m] = (t ?? '').split(':').map(Number)
  return { h: Number.isFinite(h) ? Math.min(23, Math.max(0, h!)) : 0, m: Number.isFinite(m) ? Math.min(59, Math.max(0, m!)) : 0 }
}

const step = computed(() => Math.min(30, Math.max(1, Math.floor(props.minuteStep))))
const hour = ref(0)
const minute = ref(0)

function sync() {
  const { h, m } = parse(props.modelValue)
  hour.value = h
  minute.value = Math.floor(m / step.value) * step.value
}
sync()
watch(() => [props.modelValue, step.value], sync)

const isPm = computed(() => hour.value >= 12)

// TimeScrollImpl's mapping: in 12-hour mode index 0..11 shows 1..12, and 12 o'clock is the last item
const hourCount = computed(() => (props.use24h ? 24 : 12))
const hourIndex = computed(() => (props.use24h ? hour.value : (hour.value % 12 || 12) - 1))
const minuteIndex = computed(() => Math.round(minute.value / step.value))

function commit(h: number, m: number) {
  hour.value = h
  minute.value = m
  const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  if (value !== props.modelValue) emit('update:modelValue', value)
}

function onHour(index: number) {
  const h = props.use24h ? index : ((index + 1) % 12) + (isPm.value ? 12 : 0)
  commit(h, minute.value)
}
function onMinute(index: number) {
  commit(hour.value, index * step.value)
}
function setPm(pm: boolean) {
  if (props.disabled || pm === isPm.value) return
  commit(hour.value + (pm ? 12 : -12), minute.value)
}

const pad = (n: number) => String(n).padStart(2, '0')
const formatHour = (i: number) => pad(props.use24h ? i : i + 1)
const formatMinute = (i: number) => pad(i * step.value)

// AM/PM in the app language, from Intl (no locale keys: every language already has them there)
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

</script>

<template>
  <div class="inline-flex items-start select-none" :aria-disabled="disabled || undefined">
    <!-- Compose keeps the wheels left to right in any layout direction -->
    <div class="flex items-start" dir="ltr">
      <MScrollField
        :model-value="hourIndex"
        :count="hourCount"
        :height="fieldH"
        :item-height="itemH"
        :format="formatHour"
        :label="locale.timeHourSelection"
        :disabled="disabled"
        class="w-[100px]"
        @update:model-value="onHour"
      />
      <span
        aria-hidden="true"
        class="flex items-center justify-center pb-2 text-display-large text-on-surface"
        :class="disabled ? 'opacity-38' : ''"
        :style="{ height: `${fieldH}px`, width: vibrant ? '16px' : '24px' }"
      >:</span>
      <MScrollField
        :model-value="minuteIndex"
        :count="Math.ceil(60 / step)"
        :height="fieldH"
        :item-height="itemH"
        :format="formatMinute"
        :label="locale.timeMinuteSelection"
        :disabled="disabled"
        class="w-[100px]"
        @update:model-value="onMinute"
      />
    </div>
    <!-- SideControlColumn (140dp tall, 4dp away): AM and PM 8dp apart from the fields' top, the toggle 16dp under
         them; alone (24-hour) its bottom meets the wheels' 120dp line -->
    <div v-if="uncontained" class="ms-1 flex h-[140px] min-w-12 flex-col items-center">
      <MPeriodToggle
        v-if="!use24h"
        layout="side"
        :pm="isPm"
        :periods="periods"
        :disabled="disabled"
        @update:pm="setPm"
      />
      <div class="flex size-12 items-center justify-center" :class="use24h ? 'mt-[84px]' : 'mt-1'">
        <slot name="toggle" />
      </div>
    </div>
    <MPeriodToggle
      v-else-if="!use24h"
      :class="vibrant ? 'ms-2' : 'ms-1'"
      :height="vibrant ? 120 : 72"
      :vibrant="vibrant"
      :pm="isPm"
      :periods="periods"
      :disabled="disabled"
      @update:pm="setPm"
    />
  </div>
</template>

<script lang="ts">
import type { FigureColor } from '../composables/_mathFigure'

/** A fixed point on the line */
export interface NumberLinePoint {
  value: number
  /** Text above it (defaults to nothing) */
  label?: string
  /** A hollow circle (an excluded endpoint) instead of a filled one */
  open?: boolean
  color?: FigureColor
}

/** A stretch of the line: an interval, or a ray when one end is ±Infinity */
export interface NumberLineInterval {
  from: number
  to: number
  /** Excludes the start (a hollow circle) */
  openStart?: boolean
  /** Excludes the end (a hollow circle) */
  openEnd?: boolean
  color?: FigureColor
  /** Text over its middle */
  label?: string
}
</script>

<script setup lang="ts">
/**
 * A number line for teaching and for picking values: ticks labeled in the app's language (Intl), fixed points,
 * open and closed intervals and rays (`intervals`), and points you drag along it (v-model: a number, or an array
 * for several), snapping to the ticks or to `snap`. With two points and `range` the stretch between them is drawn as
 * an interval and the points can't cross. Each draggable point is a slider for keyboards and screen readers: arrows
 * step by `snap`, Page Up/Down by a major tick, Home/End to the ends.
 *
 * Always left to right, also in right-to-left pages, as number lines are drawn in Arabic and Hebrew math too.
 * From the `/math` entry point. Not an M3 spec component.
 *
 * @slot label Replaces a tick label: `{ value, text }`
 * @event update:modelValue The draggable points' values (a number when the model is one)
 * @event change The values once a drag or a key press ends
 */
import { computed, ref } from 'vue'
import { useLocale } from '../composables/useLocale'
import { clamp, clean, snapTo, FIGURE_COLORS } from '../composables/_mathFigure'

defineOptions({ name: 'MNumberLine' })

const props = withDefaults(
  defineProps<{
    /** Draggable points: a number, or an array for several (v-model) */
    modelValue?: number | number[]
    /** Left end */
    min?: number
    /** Right end */
    max?: number
    /** Distance between labeled (major) ticks */
    step?: number
    /** Unlabeled ticks between two major ones */
    minorTicks?: number
    /** Labels every nth major tick (1 = all, 0 = none) */
    labelEvery?: number
    /** What dragged points snap to; defaults to the smallest tick, 0 for no snapping */
    snap?: number
    /** Fixed points */
    points?: NumberLinePoint[]
    /** Intervals and rays drawn on the line */
    intervals?: NumberLineInterval[]
    /** With two draggable points: draws the stretch between them and keeps them in order */
    range?: boolean
    /** Which draggable points are hollow (excluded ends), by index */
    open?: boolean[]
    /** Color of the draggable points and the range */
    color?: FigureColor
    /** Shows each draggable point's value above it */
    showValues?: boolean
    /** Arrowheads at both ends (the line goes on) */
    arrows?: boolean
    /** Intl options for the labels and values: `{ style: 'percent' }`, `{ maximumFractionDigits: 1 }` */
    format?: Intl.NumberFormatOptions
    /** BCP-47 language for the labels; defaults to the app's locale */
    locale?: string
    /** Your own label text: `(v) => v + '°'` */
    formatLabel?: (value: number) => string
    /** Draggable points can't be moved */
    disabled?: boolean
    /** Accessible name of the figure */
    label?: string
  }>(),
  { min: -5, max: 5, step: 1, minorTicks: 0, labelEvery: 1, color: 'primary', showValues: true, arrows: true },
)

const emit = defineEmits<{ 'update:modelValue': [number | number[]]; change: [number | number[]] }>()

const t = useLocale()
const nf = computed(() => new Intl.NumberFormat(props.locale ?? t.lang, props.format ?? { maximumFractionDigits: 3 }))
const text = (v: number) => (props.formatLabel ? props.formatLabel(v) : nf.value.format(clean(v)))

const span = computed(() => (props.max > props.min ? props.max - props.min : 1))
/** Horizontal position as a CSS length, inside the 20px end insets */
const at = (v: number) => {
  const f = clamp((v - props.min) / span.value, 0, 1)
  return `calc(20px + ${f} * (100% - 40px))`
}
const fraction = (v: number) => clamp((v - props.min) / span.value, 0, 1)

const minorStep = computed(() => props.step / (props.minorTicks + 1))
const snapStep = computed(() => props.snap ?? minorStep.value)

const ticks = computed(() => {
  const out: { value: number; major: boolean; labeled: boolean }[] = []
  const s = minorStep.value
  if (!(s > 0) || span.value / s > 2000) return out
  const first = Math.ceil(clean(props.min / s))
  const last = Math.floor(clean(props.max / s))
  for (let i = first; i <= last; i++) {
    const value = clean(i * s)
    const major = i % (props.minorTicks + 1) === 0
    const majorIndex = Math.round(value / props.step)
    out.push({ value, major, labeled: major && props.labelEvery > 0 && majorIndex % props.labelEvery === 0 })
  }
  return out
})

const values = computed<number[]>(() => (props.modelValue == null ? [] : Array.isArray(props.modelValue) ? props.modelValue : [props.modelValue]))

const rangeSegment = computed(() => {
  if (!props.range || values.value.length !== 2) return null
  const [a, b] = values.value as [number, number]
  return { from: Math.min(a, b), to: Math.max(a, b) }
})

function emitValues(next: number[], kind: 'update:modelValue' | 'change') {
  const out = Array.isArray(props.modelValue) ? next : next[0]!
  if (kind === 'change') emit('change', out)
  else emit('update:modelValue', out)
}

function setValue(index: number, v: number) {
  let nv = clean(clamp(snapTo(v, snapStep.value, props.min), props.min, props.max))
  if (props.range && values.value.length === 2) {
    const other = values.value[1 - index]!
    nv = index === 0 ? Math.min(nv, other) : Math.max(nv, other)
  }
  if (nv === values.value[index]) return
  const next = [...values.value]
  next[index] = nv
  emitValues(next, 'update:modelValue')
}

// ─── Dragging ────────────────────────────────────────────────────────────────────────────────────────────────────
const track = ref<HTMLElement | null>(null)
const handles = ref<HTMLElement[]>([])
const dragging = ref<number | null>(null)

function valueAt(clientX: number): number {
  const r = track.value!.getBoundingClientRect()
  const inner = r.width - 40
  const f = inner > 0 ? (clientX - r.left - 20) / inner : 0
  return props.min + clamp(f, 0, 1) * span.value
}

function onPointerDown(e: PointerEvent, index?: number) {
  if (props.disabled || !values.value.length || e.button > 0) return
  const v = valueAt(e.clientX)
  // The point pressed, or the nearest one to where the track was pressed
  const i = index ?? values.value.reduce((best, x, k) => (Math.abs(x - v) < Math.abs(values.value[best]! - v) ? k : best), 0)
  dragging.value = i
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  if (index == null) setValue(i, v)
  handles.value[i]?.focus({ preventScroll: true })
  e.preventDefault()
}
function onPointerMove(e: PointerEvent) {
  if (dragging.value == null) return
  setValue(dragging.value, valueAt(e.clientX))
}
function onPointerUp() {
  if (dragging.value == null) return
  dragging.value = null
  emitValues(values.value, 'change')
}

function onKey(e: KeyboardEvent, index: number) {
  if (props.disabled) return
  const v = values.value[index]!
  const small = snapStep.value || span.value / 100
  const map: Record<string, number> = {
    ArrowRight: v + small, ArrowUp: v + small, ArrowLeft: v - small, ArrowDown: v - small,
    PageUp: v + props.step, PageDown: v - props.step, Home: props.min, End: props.max,
  }
  if (!(e.key in map)) return
  e.preventDefault()
  setValue(index, map[e.key]!)
  emitValues(values.value, 'change')
}

const colors = computed(() => FIGURE_COLORS[props.color])
const ariaPoint = (i: number) => t.numberLinePoint.replace('{n}', String(i + 1))
</script>

<template>
  <div class="m3-number-line select-none" dir="ltr" role="group" :aria-label="label ?? t.numberLine" :data-disabled="disabled ? '' : undefined">
    <div
      ref="track"
      class="relative h-24 touch-pan-y"
      :class="disabled || !values.length ? '' : 'cursor-pointer'"
      @pointerdown="onPointerDown($event)"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <!-- Axis -->
      <div class="absolute inset-x-2 top-12 h-0.5 -translate-y-1/2 bg-on-surface-variant" />
      <template v-if="arrows">
        <span class="absolute start-0 top-12 size-0 -translate-y-1/2 border-y-[6px] border-e-[10px] border-y-transparent border-e-on-surface-variant" aria-hidden="true" />
        <span class="absolute end-0 top-12 size-0 -translate-y-1/2 border-y-[6px] border-s-[10px] border-y-transparent border-s-on-surface-variant" aria-hidden="true" />
      </template>

      <!-- Ticks and labels -->
      <template v-for="tk in ticks" :key="tk.value">
        <div
          class="absolute w-px -translate-x-1/2 bg-on-surface-variant"
          :class="tk.major ? 'top-[40px] h-4' : 'top-[44px] h-2 opacity-60'"
          :style="{ left: at(tk.value) }"
        />
        <span
          v-if="tk.labeled"
          class="absolute top-[60px] -translate-x-1/2 whitespace-nowrap text-body-medium tabular-nums text-on-surface-variant"
          :style="{ left: at(tk.value) }"
        >
          <slot name="label" :value="tk.value" :text="text(tk.value)">{{ text(tk.value) }}</slot>
        </span>
      </template>

      <!-- Intervals and rays -->
      <template v-for="(iv, k) in intervals" :key="'iv' + k">
        <div
          class="absolute top-12 h-1.5 -translate-y-1/2 rounded-full opacity-80"
          :class="FIGURE_COLORS[iv.color ?? 'secondary'].bg"
          :style="{ left: Number.isFinite(iv.from) ? at(iv.from) : '0px', right: Number.isFinite(iv.to) ? `calc(100% - ${at(iv.to)})` : '0px' }"
          data-interval
        />
        <span
          v-if="iv.label"
          class="absolute top-[18px] -translate-x-1/2 whitespace-nowrap text-label-large"
          :class="FIGURE_COLORS[iv.color ?? 'secondary'].text"
          :style="{ left: at(((Number.isFinite(iv.from) ? iv.from : min) + (Number.isFinite(iv.to) ? iv.to : max)) / 2) }"
        >{{ iv.label }}</span>
        <template v-for="end in [{ v: iv.from, open: iv.openStart }, { v: iv.to, open: iv.openEnd }]" :key="String(end.v)">
          <span
            v-if="Number.isFinite(end.v)"
            class="absolute top-12 size-3.5 -translate-1/2 rounded-full border-[2.5px]"
            :class="[FIGURE_COLORS[iv.color ?? 'secondary'].border, end.open ? 'bg-surface' : FIGURE_COLORS[iv.color ?? 'secondary'].bg]"
            :style="{ left: at(end.v) }"
            :data-open="end.open ? '' : undefined"
          />
        </template>
      </template>

      <!-- The model's range -->
      <div
        v-if="rangeSegment"
        class="absolute top-12 h-1.5 -translate-y-1/2 rounded-full"
        :class="colors.bg"
        :style="{ left: at(rangeSegment.from), right: `calc(100% - ${at(rangeSegment.to)})` }"
        data-range
      />

      <!-- Fixed points -->
      <template v-for="(p, k) in points" :key="'p' + k">
        <span
          class="absolute top-12 size-3.5 -translate-1/2 rounded-full border-[2.5px]"
          :class="[FIGURE_COLORS[p.color ?? 'tertiary'].border, p.open ? 'bg-surface' : FIGURE_COLORS[p.color ?? 'tertiary'].bg]"
          :style="{ left: at(p.value) }"
          data-point
        />
        <span
          v-if="p.label"
          class="absolute top-[18px] -translate-x-1/2 whitespace-nowrap text-label-large"
          :class="FIGURE_COLORS[p.color ?? 'tertiary'].text"
          :style="{ left: at(p.value) }"
        >{{ p.label }}</span>
      </template>

      <!-- Draggable points -->
      <div
        v-for="(v, i) in values"
        :key="'h' + i"
        :ref="(el) => { if (el) handles[i] = el as HTMLElement }"
        role="slider"
        :tabindex="disabled ? -1 : 0"
        :aria-label="ariaPoint(i)"
        :aria-valuemin="min"
        :aria-valuemax="max"
        :aria-valuenow="v"
        :aria-valuetext="text(v)"
        :aria-disabled="disabled || undefined"
        class="group absolute top-12 flex size-12 -translate-1/2 touch-none items-center justify-center rounded-full outline-none"
        :class="disabled ? 'opacity-[0.38]' : 'cursor-grab active:cursor-grabbing'"
        :style="{ left: at(v), zIndex: dragging === i ? 2 : 1 }"
        :data-fraction="fraction(v)"
        @pointerdown.stop="onPointerDown($event, i)"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @keydown="onKey($event, i)"
      >
        <span
          class="absolute inset-0 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-[0.08] group-focus-visible:opacity-[0.10]"
          :class="[colors.bg, dragging === i ? 'opacity-[0.10]!' : '']"
          aria-hidden="true"
        />
        <span
          class="size-[18px] rounded-full border-[3px] shadow-elevation-1 transition-transform duration-150 group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary"
          :class="[colors.border, open?.[i] ? 'bg-surface' : colors.bg, dragging === i ? 'scale-125' : '']"
          :data-open="open?.[i] ? '' : undefined"
        />
        <span
          v-if="showValues"
          class="pointer-events-none absolute bottom-[34px] whitespace-nowrap rounded-full px-2 py-0.5 text-label-large tabular-nums transition-colors duration-150"
          :class="dragging === i ? 'bg-inverse-surface text-inverse-on-surface' : colors.text"
          aria-hidden="true"
        >{{ text(v) }}</span>
      </div>
    </div>
  </div>
</template>

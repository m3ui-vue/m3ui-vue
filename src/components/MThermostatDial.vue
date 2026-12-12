<script setup lang="ts">
/**
 * MThermostatDial — a smart thermostat's dial: drag around the ring, turn the wheel over it or use the arrow keys to
 * set the target temperature; the current temperature sits on the ring as a dot and under the target. Not an M3
 * component (a plus), built from M3 pieces: the ring is a circular slider with M3 Expressive's wavy active track, the
 * slider's narrow handle and the 6dp gaps around it, and an `MShape` behind the number that morphs with the mode
 * (heat, cool, auto, off), each with its own color role. Values snap to `step`; the shown position springs to it
 * (FastSpatial of the app's motion scheme; reduced motion jumps). Numbers and the unit are formatted with Intl in
 * the app's language. The dial is physical in right-to-left pages (clockwise is warmer, like a real knob).
 *
 * @slot center Replaces the text in the middle; receives `{ value, formatted, mode, activeMode, current }`
 * @event update:modelValue The new target, while dragging and on every key or wheel step
 * @event change The target once a drag ends, or after a key or wheel step
 */
import { computed, ref, useId } from 'vue'
import { useLocale } from '../composables/useLocale'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { arcPath, polar, wavyArcPath } from '../composables/_gauge'
import { activeMode, angleToValue, DIAL_START, DIAL_SWEEP, pointerAngle, snapToStep } from '../composables/_thermostat'
import MShape, { type ShapeName } from './MShape.vue'

export type ThermostatMode = 'heat' | 'cool' | 'auto' | 'off'

const props = withDefaults(
  defineProps<{
    /** The target temperature (v-model), in `unit` */
    modelValue: number
    /** The current (measured) temperature: a dot on the ring and a line under the target */
    current?: number | null
    /** `heat`, `cool`, `auto` (heats or cools toward the target from `current`) or `off` (the dial still turns, greyed) */
    mode?: ThermostatMode
    /** Lowest target */
    min?: number
    /** Highest target */
    max?: number
    /** Step the target snaps to */
    step?: number
    /** The unit the values are in, formatted with Intl (`°C` / `°F` in the app's language) */
    unit?: 'celsius' | 'fahrenheit'
    /** Diameter in px */
    size?: number
    /** `wavy` (M3 Expressive's wavy active track) or `flat` */
    variant?: 'wavy' | 'flat'
    /** Color role while heating */
    heatColor?: 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info'
    /** Color role while cooling */
    coolColor?: 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info'
    /** Color role in auto when neither heating nor cooling */
    autoColor?: 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info'
    /** Read-only, greyed */
    disabled?: boolean
    /** Accessible name; defaults to the locale's "Target temperature" */
    label?: string
    /** BCP-47 tag for the numbers; defaults to the app's locale */
    locale?: string
  }>(),
  {
    current: null,
    mode: 'heat',
    min: 10,
    max: 32,
    step: 0.5,
    unit: 'celsius',
    size: 280,
    variant: 'wavy',
    heatColor: 'warning',
    coolColor: 'info',
    autoColor: 'primary',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
  change: [value: number]
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const labelId = `m3-thermostat-${useId()}`

// ---- Geometry (viewBox 0–200) ----
const C = 100
const R = 84
const STROKE = 8
const HANDLE = 15
// The slider's 6dp gap on each side of the 4dp handle, as an angle on the ring
const GAP_DEG = ((6 + 2 + STROKE / 2) / R) * (180 / Math.PI)

const span = computed(() => Math.max(1e-6, props.max - props.min))
const clampFrac = (v: number) => Math.min(1, Math.max(0, (v - props.min) / span.value))
const targetFrac = computed(() => clampFrac(props.modelValue))

// The shown position springs to the value (one ref per frame)
const shown = ref(targetFrac.value)
useSpring(() => [targetFrac.value], ([f]) => { shown.value = f! }, FAST_SPATIAL)

const angle = computed(() => DIAL_START + shown.value * DIAL_SWEEP)
const END = DIAL_START + DIAL_SWEEP
const activePath = computed(() => {
  const a1 = angle.value - GAP_DEG
  if (a1 <= DIAL_START + 0.5) return ''
  return props.variant === 'wavy' ? wavyArcPath(C, C, R, DIAL_START, a1, 22, 2.5) : arcPath(C, C, R, DIAL_START, a1)
})
const trackPath = computed(() => {
  const a0 = angle.value + GAP_DEG
  return a0 >= END - 0.5 ? '' : arcPath(C, C, R, a0, END)
})
const handle = computed(() => {
  const a = polar(C, C, R - HANDLE, angle.value)
  const b = polar(C, C, R + HANDLE, angle.value)
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
})
const currentDot = computed(() => {
  if (props.current == null || !Number.isFinite(props.current)) return null
  return polar(C, C, R, DIAL_START + clampFrac(props.current) * DIAL_SWEEP)
})

// ---- Mode, colors, shape ----
const working = computed(() => activeMode(props.mode, props.modelValue, props.current))
const role = computed(() =>
  working.value === 'heat' ? props.heatColor : working.value === 'cool' ? props.coolColor : working.value === 'auto' ? props.autoColor : null)
const colorVar = computed(() => (role.value ? `var(--color-${role.value})` : 'var(--color-outline)'))
const containerVar = computed(() => (role.value ? `var(--color-${role.value}-container)` : 'var(--color-surface-container-highest)'))
const onContainerVar = computed(() => (role.value ? `var(--color-on-${role.value}-container)` : 'var(--color-on-surface-variant)'))
const SHAPES: Record<ThermostatMode, ShapeName> = { heat: 'Sunny', cool: 'Flower', auto: 'Cookie9Sided', off: 'Circle' }
const shape = computed(() => SHAPES[working.value])
const modeLabel = computed(() => {
  if (props.mode === 'off') return t.thermostatOff
  if (working.value === 'heat') return t.thermostatHeating
  if (working.value === 'cool') return t.thermostatCooling
  return t.thermostatAuto
})

// ---- Formatting ----
const decimals = computed(() => (String(props.step).split('.')[1] ?? '').length)
const numberFmt = computed(() => new Intl.NumberFormat(lang.value, { minimumFractionDigits: decimals.value, maximumFractionDigits: decimals.value }))
const unitFmt = computed(() => new Intl.NumberFormat(lang.value, { style: 'unit', unit: props.unit, maximumFractionDigits: Math.max(1, decimals.value) }))
const formatted = computed(() => numberFmt.value.format(props.modelValue))
const currentText = computed(() =>
  props.current == null ? '' : t.thermostatCurrent.replace('{value}', unitFmt.value.format(props.current)))
const valueText = computed(() => `${unitFmt.value.format(props.modelValue)}, ${modeLabel.value}`)

// ---- Input ----
function set(v: number, commit: boolean) {
  const next = snapToStep(v, props.min, props.max, props.step)
  if (next !== props.modelValue) emit('update:modelValue', next)
  if (commit) emit('change', next)
}

const root = ref<HTMLElement>()
let dragging = false
function valueAt(e: PointerEvent): number | null {
  const r = root.value?.getBoundingClientRect()
  if (!r || !r.width) return null
  const x = ((e.clientX - r.left) / r.width) * 200
  const y = ((e.clientY - r.top) / r.height) * 200
  return angleToValue(pointerAngle(x, y, C, C), props.min, props.max, props.step)
}
function onDown(e: PointerEvent) {
  if (props.disabled || e.button > 0) return
  const r = root.value!.getBoundingClientRect()
  // Only the ring starts a drag: the middle stays free for the content there
  const dx = ((e.clientX - r.left) / r.width) * 200 - C
  const dy = ((e.clientY - r.top) / r.height) * 200 - C
  if (Math.hypot(dx, dy) < R * 0.6) return
  dragging = true
  root.value!.setPointerCapture?.(e.pointerId)
  root.value!.focus({ preventScroll: true })
  e.preventDefault()
  const v = valueAt(e)
  if (v != null) set(v, false)
}
function onMove(e: PointerEvent) {
  if (!dragging) return
  const v = valueAt(e)
  if (v != null) set(v, false)
}
function onUp() {
  if (!dragging) return
  dragging = false
  emit('change', props.modelValue)
}
function onWheel(e: WheelEvent) {
  if (props.disabled || !e.deltaY) return
  e.preventDefault()
  set(props.modelValue + (e.deltaY < 0 ? props.step : -props.step), true)
}
function onKey(e: KeyboardEvent) {
  if (props.disabled) return
  const big = props.step * 4
  const moves: Record<string, number> = {
    ArrowUp: props.step, ArrowRight: props.step, ArrowDown: -props.step, ArrowLeft: -props.step, PageUp: big, PageDown: -big,
  }
  let next: number | undefined
  if (e.key in moves) next = props.modelValue + moves[e.key]!
  else if (e.key === 'Home') next = props.min
  else if (e.key === 'End') next = props.max
  if (next === undefined) return
  e.preventDefault()
  set(next, true)
}
</script>

<template>
  <div
    ref="root"
    class="m3-thermostat-dial focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2"
    :class="{ 'm3-thermostat-disabled': disabled }"
    :style="{ width: `${size}px`, height: `${size}px`, '--m3-dial-color': colorVar, '--m3-dial-container': containerVar, '--m3-dial-on-container': onContainerVar }"
    role="slider"
    :tabindex="disabled ? -1 : 0"
    :aria-label="label ?? t.thermostatLabel"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="modelValue"
    :aria-valuetext="valueText"
    :aria-disabled="disabled || undefined"
    :aria-describedby="labelId"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @lostpointercapture="onUp"
    @wheel="onWheel"
    @keydown="onKey"
  >
    <MShape :shape="shape" class="m3-thermostat-shape" />
    <svg viewBox="0 0 200 200" class="m3-thermostat-svg" aria-hidden="true">
      <path v-if="trackPath" :d="trackPath" fill="none" style="stroke: var(--color-surface-container-highest)" :stroke-width="STROKE" stroke-linecap="round" />
      <path v-if="activePath" :d="activePath" fill="none" :stroke-width="STROKE" stroke-linecap="round" stroke-linejoin="round" class="m3-thermostat-active" style="stroke: var(--m3-dial-color)" />
      <circle v-if="currentDot" data-thermostat-current :cx="currentDot.x" :cy="currentDot.y" r="3.5" stroke-width="1.5" style="fill: var(--color-on-surface); stroke: var(--color-surface)" />
      <line v-bind="handle" style="stroke: var(--m3-dial-color)" stroke-width="4" stroke-linecap="round" class="m3-thermostat-handle" />
    </svg>
    <div :id="labelId" class="m3-thermostat-center">
      <slot name="center" :value="modelValue" :formatted="formatted" :mode="mode" :active-mode="working" :current="current">
        <span class="text-label-large">{{ modeLabel }}</span>
        <span class="m3-thermostat-value tabular-nums" :style="{ fontSize: `${Math.round(size * 0.19)}px` }">{{ formatted }}<span class="m3-thermostat-degree">°</span></span>
        <span v-if="currentText" class="text-body-medium opacity-80">{{ currentText }}</span>
      </slot>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-thermostat-dial {
    position: relative;
    display: inline-block;
    border-radius: 9999px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    outline: none;
    cursor: grab;
  }
}
.m3-thermostat-dial:active { cursor: grabbing; }
.m3-thermostat-disabled {
  opacity: 0.38;
  cursor: default;
}
.m3-thermostat-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.m3-thermostat-active,
.m3-thermostat-handle {
  transition: stroke 300ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-thermostat-shape {
  position: absolute;
  inset: 21%;
  width: 58%;
  height: 58%;
  color: var(--m3-dial-container);
  transition: color 300ms;
}
.m3-thermostat-center {
  position: absolute;
  inset: 21%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--m3-dial-on-container);
  pointer-events: none;
}
.m3-thermostat-value {
  line-height: 1;
  font-weight: 400;
  letter-spacing: -0.02em;
}
.m3-thermostat-degree {
  font-size: 0.5em;
  vertical-align: top;
}
@media (prefers-reduced-motion: reduce) {
  .m3-thermostat-active, .m3-thermostat-handle { transition: none; }
}
</style>

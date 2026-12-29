<script lang="ts">
/** A mark around an MKnob */
export interface KnobTick {
  value: number
  /** Written next to the mark; also what the knob reads and shows at that value, unless `format` says otherwise */
  label?: string
}

/** Which way a drag turns an MKnob */
export type KnobDragMode = 'both' | 'vertical' | 'horizontal' | 'circular'

/** Where an MKnob writes its value */
export type KnobValueDisplay = 'auto' | 'center' | 'below' | 'drag' | 'none'
</script>

<script setup lang="ts">
/**
 * A rotary knob for a number, as on a mixer or an amplifier. Drag up or right to raise it (or `drag="circular"` to turn
 * it with the finger), Shift to move finely, double-click to go back to `defaultValue`. The ring fills from the minimum
 * or from any `origin` (a pan or a gain fills from the middle), ticks can carry labels, detents hold the drag, and
 * `endless` knobs loop or never stop. Keyboard: arrows, Page Up / Page Down (a tenth of the scale), Home / End, Delete
 * for the default value, Escape to undo a drag in progress. Not an M3 component, but built from M3 pieces: the ring is a
 * progress track with its gaps, the body a tonal surface with elevation and state layers. It stays physical in
 * right-to-left pages (clockwise raises it, like a real knob).
 *
 * @slot center What the middle shows, in place of the value: `{ value, formatted, fraction, dragging }`. Not
 *   interactive: a press there turns the knob
 * @slot label The label under the knob
 * @event update:modelValue The new value, while dragging and on every key or wheel step
 * @event change The value once the user is done: a drag released, a key let go, the wheel at rest, a reset
 * @event dragging Whether it's being dragged (an audio app records automation between the two)
 */
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, useId, watch } from 'vue'
import { arcPath, minorTickValues, polar, tickValues, trackColorFor } from '../composables/_gauge'
import { angleToFraction, pointerAngle } from '../composables/_thermostat'
import { decimalsOf, detentAt, knobAngle, knobKeySteps, knobRing, snapKnob, wrap180, type KnobEndless, type KnobScale } from '../composables/_knob'
import { labelWidth } from '../composables/_chartAxis'
import { colorOf } from '../composables/_colorRole'
import { TOUCH_TARGET } from '../composables/_touchTarget'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { intlNumber } from '../composables/_intl'
import { haptic } from '../composables/haptics'
import { useLocale } from '../composables/useLocale'
import MShape, { type ShapeName } from './MShape.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** The value (v-model) */
    modelValue?: number
    /** Lowest value */
    min?: number
    /** Highest value. Looping (`endless`), it's the same position as `min`, which is the value emitted there */
    max?: number
    /** Step the value snaps to, floats included; 0 for a continuous value */
    step?: number
    /** Diameter: xs 40, sm 56, md 80, lg 120, xl 168, or any number of px. Ticks and labels go outside it */
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number
    /** Label under the knob, and its accessible name (or pass `aria-label`) */
    label?: string
    /** Degrees the scale covers, 10 to 360 */
    sweep?: number
    /** Where the scale starts, in degrees clockwise from 12 o'clock. By default the scale is centered at the top (an endless one starts there) */
    startAngle?: number
    /** Where the fill starts: a value (`:origin="0"` for a gain) or `center`, the middle of the scale. Defaults to `min` */
    origin?: number | 'center'
    /** No ends: `true` loops from `max` back to `min` (a hue, a heading), `free` keeps counting, one turn being `max - min` */
    endless?: KnobEndless
    /** Marks around the knob: how many equal parts, or the values to mark, each with an optional `label` */
    ticks?: number | (number | KnobTick)[]
    /** Small marks between each two ticks */
    minorTicks?: number
    /** Values that hold the knob for a moment while dragging past them (Shift goes through); `true` for its ticks */
    detents?: boolean | number[]
    /** How a drag turns it: `both` (up or right raises it), one axis only, or `circular` (it points where the finger is) */
    drag?: KnobDragMode
    /** Pixels of a straight drag that cover the whole scale */
    dragDistance?: number
    /**
     * The mouse wheel: `focus` turns it only once it has the focus, so scrolling the page over it doesn't; `hover` also
     * without it, unless the page is being scrolled; `none` never. At an end of the scale the page scrolls on
     */
    wheel?: 'focus' | 'hover' | 'none'
    /** The value a double click, a double tap or Delete goes back to */
    defaultValue?: number
    /** Writes the value: Intl.NumberFormat options (`{ style: 'percent' }`) or a function */
    format?: Intl.NumberFormatOptions | ((value: number) => string)
    /** Where the value shows: in the `center` or `below`; `drag` puts it in the label's place while turning. `auto` picks the center from 72px up */
    valueDisplay?: KnobValueDisplay
    /** The fill and the pointer: an M3 color role or any CSS color */
    color?: string
    /** The rest of the ring: an M3 color role or any CSS color. Defaults to `color`'s container */
    trackColor?: string
    /** One of `MShape`'s shapes for the body (`Cookie12Sided`), turning with the value. A circle without it */
    shape?: ShapeName
    /** Greyed out, no input */
    disabled?: boolean
    /** Keeps its look and the focus, but can't be changed */
    readonly?: boolean
    /** BCP-47 language for the number; defaults to the app's locale */
    locale?: string
  }>(),
  {
    min: 0,
    max: 100,
    step: 1,
    size: 'md',
    sweep: 270,
    endless: false,
    minorTicks: 0,
    drag: 'both',
    dragDistance: 200,
    wheel: 'focus',
    valueDisplay: 'auto',
    color: 'primary',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
  change: [value: number]
  dragging: [active: boolean]
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const labelId = `m3-knob-${useId()}`

// ---- Attributes: aria-* and tabindex go on the dial (the slider), everything else on the root ----
const attrs = useAttrs()
const isDialAttr = (k: string) => k.startsWith('aria-') || k === 'tabindex'
const pick = (dial: boolean) => Object.fromEntries(Object.entries(attrs).filter(([k]) => isDialAttr(k) === dial))
const rootAttrs = computed(() => pick(false))
const dialAttrs = computed(() => pick(true))

// ---- Value ----
const scale = computed<KnobScale>(() => ({ min: props.min, max: props.max, step: props.step, endless: props.endless }))
const span = computed(() => Math.max(0, props.max - props.min))
const value = computed(() => {
  const v = props.modelValue
  return typeof v === 'number' && Number.isFinite(v) ? v : (props.defaultValue ?? props.min)
})
const editable = computed(() => !props.disabled && !props.readonly && span.value > 0)

const majorTicks = computed<KnobTick[]>(() => {
  const list: KnobTick[] = Array.isArray(props.ticks)
    ? props.ticks.map((x) => (typeof x === 'number' ? { value: x } : x)).filter((x) => x.value >= props.min && x.value <= props.max)
    : tickValues(props.ticks || undefined, props.min, props.max).map((v) => ({ value: v }))
  // Looping, the first and last marks are the same place
  return props.endless ? list.filter((x) => x.value !== props.max || !list.some((o) => o.value === props.min)) : list
})
const minors = computed(() => {
  const majors = majorTicks.value.map((x) => x.value).sort((a, b) => a - b)
  if (props.endless && majors.length) majors.push(majors[0]! + span.value)
  return minorTickValues(majors, props.minorTicks)
})
const detentValues = computed(() =>
  props.detents === true ? majorTicks.value.map((x) => x.value) : Array.isArray(props.detents) ? props.detents : [])

const formatted = computed(() => {
  const v = value.value
  if (typeof props.format === 'function') return props.format(v)
  if (props.format) return intlNumber(lang.value, props.format).format(v)
  const named = majorTicks.value.find((x) => x.value === v && x.label)
  if (named) return named.label!
  const digits = props.step > 0 ? Math.min(12, decimalsOf(props.step)) : Math.max(0, 2 - Math.floor(Math.log10(span.value || 1)))
  return intlNumber(lang.value, { minimumFractionDigits: Math.min(20, digits), maximumFractionDigits: Math.min(20, digits) }).format(v)
})

// ---- Geometry, in px ----
const SIZES = { xs: 40, sm: 56, md: 80, lg: 120, xl: 168 }
const D = computed(() => (typeof props.size === 'number' ? Math.max(24, props.size) : (SIZES[props.size] ?? SIZES.md)))
const sweepDeg = computed(() => (props.endless ? 360 : Math.min(360, Math.max(10, props.sweep))))
const startDeg = computed(() => props.startAngle ?? (props.endless ? 0 : -sweepDeg.value / 2))
const stroke = computed(() => Math.round(Math.min(10, Math.max(3, D.value * 0.075)) * 2) / 2)
const ringR = computed(() => D.value / 2 - stroke.value / 2)
const bodyR = computed(() => D.value / 2 - stroke.value - Math.max(3, D.value * 0.05))
// Room for the ticks and their labels, only on the sides that have any (most scales leave the bottom free)
const tickAngle = (v: number) => knobAngle(v, { ...scale.value, endless: props.endless ? 'free' : false }, startDeg.value, sweepDeg.value)
const pad = computed(() => {
  let x = 0, top = 0, bottom = 0
  const r = D.value / 2
  for (const m of majorTicks.value) {
    const { x: px, y: py } = polar(0, 0, m.label ? r + 13 : r + 9, tickAngle(m.value))
    const w = m.label ? labelWidth(m.label) : 0
    x = Math.max(x, Math.abs(px) + (isMiddle(px, r) ? w / 2 : w) - r)
    top = Math.max(top, -py + (m.label ? 12 : 0) - r)
    bottom = Math.max(bottom, py + (m.label ? 10 : 0) - r)
  }
  return { x: Math.ceil(x), top: Math.ceil(top), bottom: Math.ceil(bottom) }
})
/** A label right above or below the knob is centered on its tick instead of starting beside it */
const isMiddle = (dx: number, r: number) => Math.abs(dx) < r * 0.2
const W = computed(() => D.value + pad.value.x * 2)
const H = computed(() => D.value + pad.value.top + pad.value.bottom)
const cx = computed(() => W.value / 2)
const cy = computed(() => pad.value.top + D.value / 2)

const angleOf = (v: number) => knobAngle(v, scale.value, startDeg.value, sweepDeg.value)
// A looping knob keeps turning the short way (359 → 0 is one degree, not a turn back), so its angle isn't wrapped
const target = ref(angleOf(value.value))
watch(() => angleOf(value.value), (a) => {
  target.value = props.endless === true ? target.value + wrap180(a - target.value) : a
})
// The shown angle springs to the value; one ref a frame
const shown = ref(target.value)
useSpring(() => [target.value], ([a]) => { shown.value = a! }, FAST_SPATIAL)
const angle = computed(() =>
  props.endless ? shown.value : Math.min(startDeg.value + sweepDeg.value, Math.max(startDeg.value, shown.value)))

// ProgressIndicatorTokens.TrackActiveSpace (4dp) plus both round caps, as an angle
const gapDeg = computed(() => ((Math.min(4, stroke.value) + stroke.value) / ringR.value) * (180 / Math.PI))
const originDeg = computed(() => {
  const o = props.origin === 'center' ? (props.min + props.max) / 2 : (props.origin ?? props.min)
  return knobAngle(o, { ...scale.value, endless: false }, startDeg.value, sweepDeg.value)
})
const arc = ([a, b]: [number, number]) => arcPath(cx.value, cy.value, ringR.value, a, b)
const ring = computed(() => {
  // Without ends there's nothing to fill: a dot runs around the track
  if (props.endless) {
    const a = angle.value
    return { active: arc([a, a]), tracks: [arc([a + gapDeg.value, a + 360 - gapDeg.value])] }
  }
  const r = knobRing(startDeg.value, sweepDeg.value, originDeg.value, angle.value, gapDeg.value)
  return { active: r.active ? arc(r.active) : '', tracks: r.tracks.map(arc) }
})

const centered = computed(() => props.valueDisplay === 'center' || (props.valueDisplay === 'auto' && D.value >= 72))
const below = computed(() => props.valueDisplay === 'below' || (props.valueDisplay === 'auto' && D.value < 72))
const pointerLine = computed(() => ({
  y1: cy.value - bodyR.value * 0.9 + stroke.value * 0.2,
  y2: cy.value - bodyR.value * (centered.value ? 0.76 : 0.45),
}))
const tickMark = (v: number, major: boolean) => {
  const a = tickAngle(v)
  const p = polar(cx.value, cy.value, D.value / 2 + 3, a)
  const q = polar(cx.value, cy.value, D.value / 2 + (major ? 8 : 6), a)
  const l = polar(cx.value, cy.value, D.value / 2 + 13, a)
  return {
    x1: p.x, y1: p.y, x2: q.x, y2: q.y,
    lx: l.x,
    // The text's baseline: under the point at the bottom of the scale, on it at the top
    ly: l.y + 4 + ((l.y - cy.value) / (D.value / 2 + 13)) * 4,
    anchor: (isMiddle(l.x - cx.value, D.value / 2) ? 'middle' : l.x > cx.value ? 'start' : 'end') as 'middle' | 'start' | 'end',
  }
}
const marks = computed(() => majorTicks.value.map((x) => ({ ...tickMark(x.value, true), label: x.label, on: x.value === value.value })))
const minorMarks = computed(() => minors.value.map((v) => tickMark(v, false)))
// The value shrinks to fit inside the pointer's circle
const valueFont = computed(() =>
  Math.max(10, Math.min(D.value * 0.21, (bodyR.value * 1.45) / Math.max(1, formatted.value.length * 0.58))))

// ---- Colors ----
const DIM = (pct: number) => `color-mix(in srgb, var(--color-on-surface) ${pct}%, transparent)`
const colors = computed(() => ({
  '--m3-knob-color': props.disabled ? DIM(38) : (colorOf(props.color) ?? 'var(--color-primary)'),
  '--m3-knob-track': props.disabled ? DIM(12) : (colorOf(props.trackColor) ?? trackColorFor(props.color)),
}))

// ---- Setting it ----
let last: number | undefined
let pending = false
let wheelTimer: ReturnType<typeof setTimeout> | undefined

function set(v: number): boolean {
  const next = snapKnob(v, scale.value)
  if (next === value.value) return false
  last = next
  emit('update:modelValue', next)
  return true
}
/** Keys and the wheel come in bursts: `change` waits for the end of one */
function commit() {
  clearTimeout(wheelTimer)
  if (!pending) return
  pending = false
  emit('change', last ?? value.value)
}
function reset() {
  if (!editable.value || props.defaultValue === undefined) return
  if (!set(props.defaultValue)) return
  pending = true
  commit()
}

// ---- Drag ----
interface Press {
  id: number
  touch: boolean
  startX: number
  startY: number
  x: number
  y: number
  from: number
  /** The value it's at now: the parent's may not have come back yet */
  now: number
  /** The value before snapping, so slow drags add up */
  raw: number
  /** Circular: the finger's last angle, and how far the pointer is from it (a fine drag leaves them apart) */
  finger: number | null
  offset: number
  active: boolean
}
const THRESHOLD = 3
const FINE = 0.1
/** How far from a detent the drag still holds on it, as a part of the scale */
const DETENT_ZONE = 0.025

const dial = ref<HTMLElement>()
const isDragging = ref(false)
let press: Press | null = null
let held: number | null = null
let lastTap = 0

function onPointerDown(e: PointerEvent) {
  if (!editable.value || press || (e.pointerType === 'mouse' && e.button !== 0)) return
  commit()
  press = {
    id: e.pointerId, touch: e.pointerType === 'touch', startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
    from: value.value, now: value.value, raw: value.value, finger: null, offset: 0, active: false,
  }
  held = null
  try { dial.value?.setPointerCapture?.(e.pointerId) } catch { /* a synthetic pointer */ }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerCancel)
  window.addEventListener('keydown', onDragKey, true)
}

function onPointerMove(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return
  if (!press.active) {
    if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < THRESHOLD) return
    press.active = true
    isDragging.value = true
    emit('dragging', true)
  }
  if (props.drag === 'circular') turn(e)
  else {
    const dx = e.clientX - press.x
    const dy = press.y - e.clientY
    const px = props.drag === 'vertical' ? dy : props.drag === 'horizontal' ? dx : dx + dy
    push((px / Math.max(1, props.dragDistance)) * span.value * (e.shiftKey ? FINE : 1))
  }
  press.x = e.clientX
  press.y = e.clientY
  let v = press.raw
  const d = e.shiftKey ? null : detentAt(v, detentValues.value, span.value * DETENT_ZONE, scale.value)
  if (d !== null) v = d
  if (d !== held && d !== null && press.touch) haptic('segmentTick')
  held = d
  press.now = snapKnob(v, scale.value)
  set(v)
}

function push(delta: number) {
  const raw = press!.raw + delta
  // Held at the ends, so turning back answers at once
  press!.raw = props.endless ? raw : Math.min(props.max, Math.max(props.min, raw))
}

function turn(e: PointerEvent) {
  const p = press!
  const r = dial.value!.getBoundingClientRect()
  const x = e.clientX - (r.left + r.width / 2)
  const y = e.clientY - (r.top + r.height / 2)
  // Too close to the center the angle means nothing
  if (Math.hypot(x, y) < D.value * 0.12) return
  const a = pointerAngle(x, y, 0, 0)
  const first = p.finger === null
  const delta = first ? 0 : wrap180(a - p.finger!)
  p.finger = a
  const at = () => knobAngle(p.raw, { ...scale.value, endless: 'free' }, startDeg.value, sweepDeg.value)
  if (e.shiftKey) {
    push((delta / sweepDeg.value) * span.value * FINE)
    p.offset = at() - a
  } else if (props.endless) {
    push(((first ? wrap180(a - at()) : delta) / 360) * span.value)
  } else {
    const now = (p.raw - props.min) / span.value
    const f = angleToFraction(a + p.offset, startDeg.value, sweepDeg.value)
    // Going on past an end stays there instead of jumping across the gap to the other one
    if (first || Math.abs(f - now) <= 0.5) p.raw = props.min + f * span.value
  }
}

function endPress(): Press | null {
  const p = press
  press = null
  held = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerCancel)
  window.removeEventListener('keydown', onDragKey, true)
  if (isDragging.value) {
    isDragging.value = false
    emit('dragging', false)
  }
  return p
}
function onPointerUp(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return
  const p = endPress()!
  if (p.active) {
    lastTap = 0
    if (p.now !== p.from) {
      pending = true
      commit()
    }
    return
  }
  // Two taps in a row: a dblclick event doesn't come from a finger on every browser
  const now = e.timeStamp || Date.now()
  if (lastTap && now - lastTap < 400) {
    lastTap = 0
    reset()
  } else lastTap = now
}
function cancelDrag() {
  const p = endPress()
  if (p?.active && p.now !== p.from) {
    last = p.from
    emit('update:modelValue', p.from)
  }
}
function onPointerCancel(e: PointerEvent) {
  if (press && e.pointerId === press.id) cancelDrag()
}
function onDragKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !press?.active) return
  // Only the drag: a dialog around it stays open
  e.preventDefault()
  e.stopPropagation()
  cancelDrag()
}

// ---- Keyboard ----
function onKeydown(e: KeyboardEvent) {
  if (!editable.value || press || e.ctrlKey || e.metaKey || e.altKey) return
  const { small, large } = knobKeySteps(scale.value)
  const v = value.value
  let next: number | undefined
  if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = v + small
  else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = v - small
  else if (e.key === 'PageUp') next = v + large
  else if (e.key === 'PageDown') next = v - large
  else if (e.key === 'Home' && props.endless !== 'free') next = props.min
  // Looping, the maximum is the minimum again: the last step before it
  else if (e.key === 'End' && props.endless !== 'free') next = props.endless ? props.max - small : props.max
  else if ((e.key === 'Delete' || e.key === 'Backspace') && props.defaultValue !== undefined) next = props.defaultValue
  if (next === undefined) return
  e.preventDefault()
  if (set(next)) pending = true
}

// ---- Wheel ----
let lastScroll = -Infinity
let wheelSum = 0
const onPageScroll = () => { lastScroll = performance.now() }
function onWheel(e: WheelEvent) {
  if (!editable.value || press || props.wheel === 'none' || e.ctrlKey) return
  const focused = document.activeElement === dial.value
  if (props.wheel === 'focus' && !focused) return
  // The page was scrolling and the knob came under the pointer: that scroll goes on
  if (!focused && performance.now() - lastScroll < 300) return
  // Shift turns a wheel sideways
  const delta = (e.deltaY || (e.shiftKey ? e.deltaX : 0)) * (e.deltaMode === 1 ? 33 : 1)
  if (!delta) return
  const dir = delta < 0 ? 1 : -1
  if (!props.endless && (dir > 0 ? value.value >= props.max : value.value <= props.min)) return
  e.preventDefault()
  // A notch is one step; a trackpad's small deltas add up to one
  wheelSum = Math.sign(wheelSum) === Math.sign(delta) ? wheelSum + delta : delta
  if (Math.abs(wheelSum) < 40) return
  wheelSum = 0
  const { small } = knobKeySteps(scale.value)
  // About fifty notches for the whole scale, however fine the step; Shift for one step at a time
  const notch = e.shiftKey ? small : Math.max(1, Math.round(span.value / 50 / small)) * small
  if (!set(value.value + dir * notch)) return
  pending = true
  clearTimeout(wheelTimer)
  wheelTimer = setTimeout(commit, 300)
}

watch(() => props.wheel, (w, was) => {
  if (typeof window === 'undefined') return
  if (was === 'hover') window.removeEventListener('scroll', onPageScroll, true)
  if (w === 'hover') window.addEventListener('scroll', onPageScroll, { capture: true, passive: true })
})
onMounted(() => {
  if (props.wheel === 'hover') window.addEventListener('scroll', onPageScroll, { capture: true, passive: true })
})
// Disabled in the middle of a drag: let go of it where it is
watch(editable, (on) => { if (!on) endPress() })
onBeforeUnmount(() => {
  clearTimeout(wheelTimer)
  window.removeEventListener('scroll', onPageScroll, true)
  if (press) endPress()
})

// The axis a drag doesn't use still scrolls the page
const touchAction = computed(() =>
  !editable.value ? undefined : props.drag === 'horizontal' ? 'pan-y' : props.drag === 'vertical' ? 'pan-x' : 'none')

const fraction = computed(() => (span.value ? (value.value - props.min) / span.value : 0))
const showInLabel = computed(() => props.valueDisplay === 'drag' && isDragging.value)

defineExpose({
  /** Focuses the knob */
  focus: (options?: FocusOptions) => dial.value?.focus(options),
  /** Goes back to `defaultValue` */
  reset,
})
</script>

<template>
  <div v-bind="rootAttrs" class="m3-knob" :class="{ 'm3-knob-disabled': disabled }" :style="colors">
    <div
      ref="dial"
      class="m3-knob-dial group"
      :class="[TOUCH_TARGET, { 'm3-knob-editable': editable, 'm3-knob-dragging': isDragging }]"
      :style="{ width: `${W}px`, height: `${H}px`, touchAction }"
      :role="endless === 'free' ? 'spinbutton' : 'slider'"
      :tabindex="disabled ? -1 : 0"
      :aria-labelledby="(label || $slots.label) && !dialAttrs['aria-label'] ? labelId : undefined"
      :aria-valuemin="endless === 'free' ? undefined : min"
      :aria-valuemax="endless === 'free' ? undefined : max"
      :aria-valuenow="value"
      :aria-valuetext="formatted"
      :aria-disabled="disabled || undefined"
      :aria-readonly="readonly || undefined"
      v-bind="dialAttrs"
      @pointerdown="onPointerDown"
      @keydown="onKeydown"
      @keyup="commit"
      @blur="commit"
      @wheel="onWheel"
    >
      <div
        class="m3-knob-body"
        :class="{ 'm3-knob-round': !shape }"
        :style="{ width: `${bodyR * 2}px`, height: `${bodyR * 2}px`, left: `${cx - bodyR}px`, top: `${cy - bodyR}px`, transform: shape ? `rotate(${angle}deg)` : undefined }"
      >
        <MShape v-if="shape" :shape="shape" class="m3-knob-shape" />
      </div>
      <svg :viewBox="`0 0 ${W} ${H}`" class="m3-knob-svg" aria-hidden="true">
        <path v-for="(d, i) in ring.tracks" :key="i" data-knob-track :d="d" class="m3-knob-track" :stroke-width="stroke" />
        <path v-if="ring.active" data-knob-active :d="ring.active" class="m3-knob-active" :stroke-width="stroke" />
        <line v-for="(m, i) in minorMarks" :key="`m${i}`" data-knob-minor :x1="m.x1" :y1="m.y1" :x2="m.x2" :y2="m.y2" class="m3-knob-tick opacity-50" />
        <template v-for="(m, i) in marks" :key="`t${i}`">
          <line data-knob-tick :x1="m.x1" :y1="m.y1" :x2="m.x2" :y2="m.y2" class="m3-knob-tick" :class="{ 'm3-knob-tick-on': m.on }" />
          <text v-if="m.label" :x="m.lx" :y="m.ly" :text-anchor="m.anchor" class="m3-knob-tick-label text-label-small" :class="{ 'm3-knob-tick-label-on': m.on }">{{ m.label }}</text>
        </template>
        <line
          data-knob-pointer
          class="m3-knob-pointer"
          :x1="cx" :x2="cx" :y1="pointerLine.y1" :y2="pointerLine.y2"
          :stroke-width="Math.max(2, stroke * 0.7)"
          :transform="`rotate(${angle.toFixed(2)} ${cx} ${cy})`"
        />
      </svg>
      <div v-if="$slots.center || centered" class="m3-knob-center" aria-hidden="true">
        <slot name="center" :value="value" :formatted="formatted" :fraction="fraction" :dragging="isDragging">
          <span class="tabular-nums" :style="{ fontSize: `${valueFont.toFixed(1)}px` }"><bdi>{{ formatted }}</bdi></span>
        </slot>
      </div>
      <!-- The focus ring, hugging the knob rather than its labels -->
      <div
        class="m3-knob-face group-focus-visible:outline-3 group-focus-visible:outline-solid group-focus-visible:outline-secondary group-focus-visible:outline-offset-2"
        :style="{ inset: `${pad.top}px ${pad.x}px ${pad.bottom}px` }"
      />
    </div>
    <div v-if="label || $slots.label || valueDisplay === 'drag'" class="m3-knob-label" :class="D < 72 ? 'text-label-medium' : 'text-label-large'">
      <!-- Hidden, not gone, while the value takes its place: it still names the knob -->
      <span :id="labelId" :class="{ invisible: showInLabel }"><slot name="label">{{ label }}</slot></span>
      <span v-if="showInLabel" class="m3-knob-label-value tabular-nums" aria-hidden="true"><bdi>{{ formatted }}</bdi></span>
    </div>
    <span v-if="below" class="m3-knob-below text-body-small tabular-nums" aria-hidden="true"><bdi>{{ formatted }}</bdi></span>
  </div>
</template>

<style>
@layer base {
  .m3-knob {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  .m3-knob-dial {
    position: relative;
    flex: none;
    outline: none;
  }
}
.m3-knob-editable { cursor: grab; }
.m3-knob-dragging { cursor: grabbing; }
.m3-knob-face {
  position: absolute;
  border-radius: 9999px;
  pointer-events: none;
}
.m3-knob-body {
  position: absolute;
  color: var(--color-surface-container-highest);
  transition: color 150ms, background-color 150ms, box-shadow 150ms;
}
.m3-knob-round {
  border-radius: 9999px;
  background-color: currentColor;
  box-shadow: var(--shadow-elevation-1);
}
.m3-knob-shape {
  width: 100%;
  height: 100%;
}
/* State layers, mixed into the body's color so they follow its shape */
@media (hover: hover) {
  .m3-knob-editable:hover .m3-knob-body { color: color-mix(in srgb, var(--color-on-surface) 8%, var(--color-surface-container-highest)); }
}
.m3-knob-editable.m3-knob-dragging .m3-knob-body { color: color-mix(in srgb, var(--color-on-surface) 16%, var(--color-surface-container-highest)); }
.m3-knob-dragging .m3-knob-round { box-shadow: var(--shadow-elevation-2); }
.m3-knob-disabled .m3-knob-body {
  color: color-mix(in srgb, var(--color-on-surface) 12%, transparent);
  box-shadow: none;
}
.m3-knob-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.m3-knob-track,
.m3-knob-active {
  fill: none;
  stroke-linecap: round;
}
.m3-knob-track { stroke: var(--m3-knob-track); }
.m3-knob-active,
.m3-knob-pointer { stroke: var(--m3-knob-color); }
.m3-knob-pointer { stroke-linecap: round; }
.m3-knob-tick {
  stroke: var(--color-outline);
  stroke-width: 1.5;
  stroke-linecap: round;
}
.m3-knob-tick-on { stroke: var(--m3-knob-color); }
/* The anchor is physical (the dial doesn't mirror); each label still reads in its own direction */
.m3-knob-tick-label { fill: var(--color-on-surface-variant); direction: ltr; unicode-bidi: plaintext; }
.m3-knob-tick-label-on { fill: var(--m3-knob-color); }
.m3-knob-disabled .m3-knob-tick { stroke: color-mix(in srgb, var(--color-on-surface) 12%, transparent); }
.m3-knob-disabled .m3-knob-tick-label { fill: color-mix(in srgb, var(--color-on-surface) 38%, transparent); }
.m3-knob-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  line-height: 1.1;
  color: var(--color-on-surface);
  pointer-events: none;
}
.m3-knob-label {
  position: relative;
  max-width: 100%;
  min-height: 1lh;
  text-align: center;
  color: var(--color-on-surface);
}
.m3-knob-label-value {
  position: absolute;
  inset-block: 0;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
}
.m3-knob-below { color: var(--color-on-surface-variant); }
.m3-knob-disabled :is(.m3-knob-center, .m3-knob-label, .m3-knob-below) {
  color: color-mix(in srgb, var(--color-on-surface) 38%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .m3-knob-body { transition: none; }
}
</style>

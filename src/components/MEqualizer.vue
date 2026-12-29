<script lang="ts">
import type { EqualizerBand } from '../composables/equalizer'

/** What MEqualizer needs of an AnalyserNode */
export interface EqualizerAnalyser {
  readonly frequencyBinCount: number
  getByteFrequencyData(array: Uint8Array<ArrayBuffer>): void
  readonly context?: { readonly sampleRate: number }
}

/** An MEqualizer's whole state, to save or send at once */
export interface EqualizerState {
  bands: EqualizerBand[]
  preamp: number
  bypass: boolean
  /** The preset the bands match, or null */
  preset: string | null
}
</script>

<script setup lang="ts">
/**
 * A graphic equalizer: one slider per band on a shared dB scale with the curve they draw, presets, a preamp, bypass and
 * reset, and the live spectrum behind it. Drag a band, or across them to paint a curve; double-click one for 0 dB.
 * Keyboard: Left and Right move between bands, Up and Down (Page Up / Page Down for more) change the gain, Home / End
 * take the lowest and highest, Delete goes back to 0 dB, Escape undoes a drag in progress. It only edits numbers:
 * `createEqualizerNode` applies them to a Web Audio graph. Works with or without `v-model`. Not an M3 component, but
 * built from M3 pieces (the slider's handle and gaps, `MSelect`, `MSwitch`). Frequencies run left to right in
 * right-to-left pages too, like charts.
 *
 * @slot header Replaces the row above the bands: `{ preset, presets, applyPreset, reset, bypass, setBypass }`
 * @slot actions Your own buttons in that row, next to reset
 * @slot band-label The text under a band: `{ band, index, label }`
 * @event update:modelValue The bands, on every change
 * @event update:preamp The preamp, on every change
 * @event update:bypass The equalizer was switched on or off
 * @event preset A preset was picked
 * @event change The whole state once the user is done: a drag released, a key let go, a preset, a reset, a bypass
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, toRaw, useId, watch } from 'vue'
import { equalizerResponse, createEqualizerBands, presetGains, EQUALIZER_PRESETS, type EqualizerPreset } from '../composables/equalizer'
import { bandAt, bandX, barsPath, frequencyAt, paintGains, snapGain, spectrumBars } from '../composables/_equalizerScale'
import { monotonePath } from '../composables/_monotonePath'
import { labelWidth } from '../composables/_chartAxis'
import { colorOf } from '../composables/_colorRole'
import { useContentBox } from '../composables/_useContentBox'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'
import { intlNumber } from '../composables/_intl'
import { useLocale, type M3Locale } from '../composables/useLocale'
import MIconButton from './MIconButton.vue'
import MSelect from './MSelect.vue'
import MSwitch from './MSwitch.vue'
import EqBand from './_MEqualizerBand.vue'

const props = withDefaults(
  defineProps<{
    /** The bands (v-model), low to high; `createEqualizerBands(10)` makes a standard set, which is also what it starts with alone */
    modelValue?: EqualizerBand[]
    /** Preamp in dB (`v-model:preamp`). Its slider shows when this is passed, and presets then set it too */
    preamp?: number
    /** Switched off (`v-model:bypass`): greyed, still editable */
    bypass?: boolean
    /** Lowest gain, dB */
    min?: number
    /** Highest gain, dB */
    max?: number
    /** Step the gains snap to, dB */
    step?: number
    /** The presets offered: yours, `[...EQUALIZER_PRESETS, mine]`, or `false` for none. Defaults to the built-in ones */
    presets?: readonly EqualizerPreset[] | false
    /** Title, and the accessible name of the group */
    label?: string
    /** Dragging sideways goes on to the next bands; `false` keeps to the one pressed */
    paint?: boolean
    /** The curve: `smooth` goes through the handles, `response` is what the filters really do (neighbors add up), `none` */
    curve?: 'smooth' | 'response' | 'none'
    /**
     * The spectrum drawn behind the bands: an AnalyserNode, read while it's on screen, or levels from 0 to 1 spread
     * across it (pass a new array for each frame)
     */
    spectrum?: EqualizerAnalyser | number[] | Float32Array | Uint8Array | null
    /** Height of the bands, px */
    height?: number
    /** Show the on/off switch */
    showBypass?: boolean
    /** Show the reset button */
    showReset?: boolean
    /** The bands and the curve: an M3 color role or any CSS color */
    color?: string
    /** The spectrum's color */
    spectrumColor?: string
    /** Greyed out, no input */
    disabled?: boolean
    /** Can be looked at and focused, not changed */
    readonly?: boolean
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
  }>(),
  {
    min: -12,
    max: 12,
    step: 0.5,
    paint: true,
    curve: 'smooth',
    height: 200,
    showBypass: true,
    showReset: true,
    color: 'primary',
    spectrumColor: 'tertiary',
    // An absent Boolean prop would be `false`: no presets
    presets: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [bands: EqualizerBand[]]
  'update:preamp': [db: number]
  'update:bypass': [bypass: boolean]
  preset: [preset: EqualizerPreset]
  change: [state: EqualizerState]
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const hintId = `m3-eq-${useId()}`
const editable = computed(() => !props.disabled && !props.readonly)

// ---- State: what was last emitted, until the parent's own value comes back (or for good, without v-model) ----
const bands = shallowRef<readonly EqualizerBand[]>(props.modelValue ?? createEqualizerBands(10))
const preampDb = ref(props.preamp ?? 0)
const bypassed = ref(props.bypass)
watch(() => props.modelValue, (v) => { if (v) bands.value = v })
watch(() => props.preamp, (v) => { if (v !== undefined) preampDb.value = v })
watch(() => props.bypass, (v) => { bypassed.value = v })

const hasPreamp = computed(() => props.preamp !== undefined)
const snap = (v: number) => snapGain(v, props.min, props.max, props.step)

function setBands(next: EqualizerBand[]) {
  bands.value = next
  emit('update:modelValue', next)
  // A parent that turned the change down keeps its own
  void nextTick(() => { if (props.modelValue) bands.value = props.modelValue })
}
function setGains(changes: readonly (readonly [number, number])[]) {
  let changed = false
  const next = bands.value.map((b) => ({ ...b }))
  for (const [i, gain] of changes) {
    const g = snap(gain)
    if (!next[i] || next[i]!.gain === g) continue
    next[i]!.gain = g
    changed = true
  }
  if (changed) setBands(next)
  return changed
}
function setPreamp(v: number) {
  const g = snap(v)
  if (g === preampDb.value) return false
  preampDb.value = g
  emit('update:preamp', g)
  void nextTick(() => { if (props.preamp !== undefined) preampDb.value = props.preamp })
  return true
}
function setBypass(on: boolean) {
  if (props.disabled || props.readonly || on === bypassed.value) return
  bypassed.value = on
  emit('update:bypass', on)
  finish()
}

// ---- Presets ----
const presetList = computed(() => (props.presets === false ? [] : (props.presets ?? EQUALIZER_PRESETS)))
const BUILT_IN: Record<string, keyof M3Locale> = {
  flat: 'equalizerFlat', 'bass-boost': 'equalizerBassBoost', 'treble-boost': 'equalizerTrebleBoost', vocal: 'equalizerVocal',
  rock: 'equalizerRock', pop: 'equalizerPop', jazz: 'equalizerJazz', classical: 'equalizerClassical',
  electronic: 'equalizerElectronic', acoustic: 'equalizerAcoustic', spoken: 'equalizerSpoken',
}
const presetLabel = (p: EqualizerPreset) => p.label ?? (BUILT_IN[p.id] ? String(t[BUILT_IN[p.id]!]) : p.id)
const activePreset = computed(() => {
  const hit = presetList.value.find((p) => {
    const gains = presetGains(p, bands.value)
    return bands.value.length > 0 && bands.value.every((b, i) => Math.abs(b.gain - snap(gains[i]!)) < 1e-6)
  })
  return hit?.id ?? null
})
const CUSTOM = '__custom'
const presetOptions = computed(() => [
  ...(activePreset.value ? [] : [{ value: CUSTOM, label: t.equalizerCustom, disabled: true }]),
  ...presetList.value.map((p) => ({ value: p.id, label: presetLabel(p) })),
])
function applyPreset(id: string) {
  const preset = presetList.value.find((p) => p.id === id)
  if (!preset || !editable.value) return
  setGains(presetGains(preset, bands.value).map((g, i) => [i, g] as const))
  if (hasPreamp.value && preset.preamp !== undefined) setPreamp(preset.preamp)
  emit('preset', preset)
  finish()
}
const isFlat = computed(() => bands.value.every((b) => b.gain === snap(0)) && (!hasPreamp.value || preampDb.value === snap(0)))
function reset() {
  if (!editable.value) return
  const a = setGains(bands.value.map((_, i) => [i, 0] as const))
  const b = hasPreamp.value && setPreamp(0)
  if (a || b) finish()
}

let pending = false
function finish() {
  pending = false
  emit('change', { bands: bands.value.map((b) => ({ ...b })), preamp: preampDb.value, bypass: bypassed.value, preset: activePreset.value })
}
const commit = () => { if (pending) finish() }

// ---- Scale ----
const range = computed(() => Math.max(1e-6, props.max - props.min))
const topOf = (db: number) => (1 - (Math.min(props.max, Math.max(props.min, db)) - props.min) / range.value) * 100
const zero = computed(() => topOf(0))
const grid = computed(() => {
  const lines = [props.max, props.max / 2, 0, props.min / 2, props.min].filter((v) => v >= props.min && v <= props.max)
  return [...new Set(lines)].map((v) => ({ v, top: topOf(v), label: v === props.max || v === 0 || v === props.min }))
})
const db = (v: number) => intlNumber(lang.value, { signDisplay: 'exceptZero', maximumFractionDigits: 2 }).format(v)
const num = (v: number) => intlNumber(lang.value, { maximumFractionDigits: 2 }).format(v)
const shortFrequency = (f: number) => (f >= 1000 ? `${num(f / 1000)}k` : num(f))
const bandLabel = (b: EqualizerBand) => b.label ?? shortFrequency(b.frequency)
const bandName = (b: EqualizerBand) => {
  const f = b.frequency >= 1000 ? `${num(b.frequency / 1000)} kHz` : `${num(b.frequency)} Hz`
  return b.label ? `${b.label}, ${f}` : f
}

// Gains spring to a preset; a drag is followed closely enough by the same spring. One ref a frame
const shown = ref<number[]>([preampDb.value, ...bands.value.map((b) => b.gain)])
useSpring(() => [preampDb.value, ...bands.value.map((b) => b.gain)], (v) => { shown.value = [...v] }, FAST_SPATIAL)
const gainShown = (i: number) => shown.value[i + 1] ?? bands.value[i]?.gain ?? 0

// ---- Curve, in a stretched 1000 × 1000 box, so it needs no measuring ----
const BOX = 1000
const curvePath = computed(() => {
  const n = bands.value.length
  if (props.curve === 'none' || !n) return ''
  const y = (g: number) => topOf(g) * (BOX / 100)
  if (props.curve === 'response') {
    const xs = Array.from({ length: 121 }, (_, i) => i / 120)
    const now = bands.value.map((b, i) => ({ ...b, gain: gainShown(i) }))
    const out = equalizerResponse(now, xs.map((x) => frequencyAt(x, now)))
    return monotonePath(xs.map((x, i) => [x * BOX, y(out[i]!)] as const))
  }
  return monotonePath([
    [0, y(gainShown(0))],
    ...bands.value.map((_, i) => [bandX(i, n) * BOX, y(gainShown(i))] as const),
    [BOX, y(gainShown(n - 1))],
  ])
})
const areaPath = computed(() => (curvePath.value ? `${curvePath.value}V${zero.value * (BOX / 100)}H0Z` : ''))

// ---- Labels that fit ----
const plot = ref<HTMLElement>()
const { width } = useContentBox(plot, { width: 480, height: 200 })
const labelEvery = computed(() => {
  const n = bands.value.length
  if (!n) return 1
  const widest = Math.max(...bands.value.map((b) => labelWidth(bandLabel(b)))) + 4
  return Math.max(1, Math.ceil(widest / (width.value / n)))
})

// ---- Pointer: the plot follows it, so a stroke can go across bands ----
interface Stroke {
  id: number
  preamp: boolean
  area: DOMRect
  startX: number
  startY: number
  /** Pressing a handle doesn't move it: how far from its middle it was taken, dB */
  offset: number
  last: { index: number; gain: number } | null
  index: number
  moved: boolean
  bandsBefore: readonly EqualizerBand[]
  preampBefore: number
  changed: boolean
}
let stroke: Stroke | null = null
let lastTap = { time: 0, index: NaN }
/** The band whose value shows: under the pointer, or being dragged. -1 is the preamp */
const hovered = ref<number | null>(null)
const dragging = ref(false)
const focusedBand = ref<number | null>(null)
const showsValue = (i: number) => (dragging.value || hovered.value !== null ? hovered.value === i : focusedBand.value === i)

const gainAt = (y: number, area: DOMRect) => props.max - ((y - area.top) / Math.max(1, area.height)) * range.value

function onDown(e: PointerEvent, preamp: boolean) {
  if (!editable.value || stroke || (e.pointerType === 'mouse' && e.button !== 0)) return
  if (!preamp && !bands.value.length) return
  commit()
  const area = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const index = preamp ? -1 : bandAt((e.clientX - area.left) / Math.max(1, area.width), bands.value.length)
  const now = preamp ? preampDb.value : bands.value[index]!.gain
  const at = gainAt(e.clientY, area)
  const onHandle = Math.abs(at - now) <= (14 / Math.max(1, area.height)) * range.value
  stroke = {
    id: e.pointerId, preamp, area, startX: e.clientX, startY: e.clientY, offset: onHandle ? now - at : 0, last: null, index,
    moved: false, bandsBefore: bands.value.map((b) => ({ ...b })), preampBefore: preampDb.value, changed: false,
  }
  hovered.value = index
  dragging.value = true
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  window.addEventListener('keydown', onStrokeKey, true)
  if (!onHandle) follow(e)
  else stroke.last = { index, gain: now }
}
function follow(e: PointerEvent) {
  const s = stroke!
  const gain = Math.min(props.max, Math.max(props.min, gainAt(e.clientY, s.area) + s.offset))
  if (s.preamp) {
    if (setPreamp(gain)) s.changed = true
    return
  }
  const index = props.paint ? bandAt((e.clientX - s.area.left) / Math.max(1, s.area.width), bands.value.length) : s.index
  if (setGains(paintGains(s.last, index, gain))) s.changed = true
  s.last = { index, gain }
  hovered.value = index
}
function onMove(e: PointerEvent) {
  if (!stroke || e.pointerId !== stroke.id) return
  if (!stroke.moved && Math.hypot(e.clientX - stroke.startX, e.clientY - stroke.startY) < 3) return
  stroke.moved = true
  follow(e)
}
function endStroke(): Stroke | null {
  const s = stroke
  stroke = null
  dragging.value = false
  hovered.value = null
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  window.removeEventListener('keydown', onStrokeKey, true)
  return s
}
function onUp(e: PointerEvent) {
  if (!stroke || e.pointerId !== stroke.id) return
  const s = endStroke()!
  const time = e.timeStamp || Date.now()
  if (!s.moved && lastTap.time && lastTap.index === s.index && time - lastTap.time < 400) {
    lastTap = { time: 0, index: NaN }
    if (setOne(s.index, 0)) s.changed = true
  } else lastTap = s.moved ? { time: 0, index: NaN } : { time, index: s.index }
  if (s.changed) finish()
}
function cancelStroke() {
  const s = endStroke()
  if (!s?.changed) return
  if (s.preamp) setPreamp(s.preampBefore)
  else setBands(s.bandsBefore.map((b) => ({ ...b })))
}
function onCancel(e: PointerEvent) {
  if (stroke && e.pointerId === stroke.id) cancelStroke()
}
function onStrokeKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  // Only the drag: a dialog around it stays open
  e.preventDefault()
  e.stopPropagation()
  cancelStroke()
}
function onHover(e: PointerEvent, preamp: boolean) {
  if (stroke || e.pointerType === 'touch') return
  const area = (e.currentTarget as HTMLElement).getBoundingClientRect()
  hovered.value = preamp ? -1 : bandAt((e.clientX - area.left) / Math.max(1, area.width), bands.value.length)
}
const onLeave = () => { if (!stroke) hovered.value = null }

// ---- Keyboard: one Tab stop, the arrows go between bands ----
const root = ref<HTMLElement>()
const current = ref(0)
const first = computed(() => (hasPreamp.value ? -1 : 0))
const tabStop = computed(() => Math.min(bands.value.length - 1, Math.max(first.value, current.value)))
const tabindexOf = (i: number) => (props.disabled || i !== tabStop.value ? -1 : 0)
const setOne = (i: number, gain: number) => (i < 0 ? setPreamp(gain) : setGains([[i, gain]]))

function focusBand(i: number, options?: FocusOptions) {
  root.value?.querySelector<HTMLElement>(`[data-eq-index="${i}"]`)?.focus(options)
}
function onBandFocus(i: number) {
  current.value = i
  focusedBand.value = i
}
function onBandBlur() {
  focusedBand.value = null
  commit()
}
function onKeydown(e: KeyboardEvent, i: number) {
  if (props.disabled || stroke || e.ctrlKey || e.metaKey || e.altKey) return
  // The bands run left to right whatever the page's direction, and so do the keys
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    const to = i + (e.key === 'ArrowRight' ? 1 : -1)
    if (to >= first.value && to < bands.value.length) focusBand(to)
    return
  }
  if (!editable.value) return
  const gain = i < 0 ? preampDb.value : bands.value[i]!.gain
  const small = props.step > 0 ? props.step : 0.1
  const large = Math.max(small, range.value / 8)
  const keys: Record<string, number> = {
    ArrowUp: gain + small, ArrowDown: gain - small, PageUp: gain + large, PageDown: gain - large,
    Home: props.min, End: props.max, Delete: 0, Backspace: 0,
  }
  const next = keys[e.key]
  if (next === undefined) return
  e.preventDefault()
  if (setOne(i, next)) pending = true
}

// ---- Spectrum: one path, written straight to the DOM ----
const spectrumEl = ref<SVGPathElement>()
let frame = 0
let lastRead = 0
let bins: Uint8Array<ArrayBuffer> | undefined
let onScreen = true
let observer: IntersectionObserver | undefined
const isAnalyser = (s: unknown): s is EqualizerAnalyser => typeof (s as EqualizerAnalyser | null)?.getByteFrequencyData === 'function'
const draw = (d: string) => spectrumEl.value?.setAttribute('d', d)

function read(now: number) {
  // toRaw: a native node behind a reactive proxy refuses to be called
  const analyser = toRaw(props.spectrum)
  if (!isAnalyser(analyser) || !onScreen) {
    frame = 0
    return
  }
  frame = requestAnimationFrame(read)
  // Reduced motion: still live, but as a few still pictures a second
  if (shouldReduceMotion() && now - lastRead < 400) return
  lastRead = now
  if (bins?.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount)
  analyser.getByteFrequencyData(bins)
  const bars = Math.max(8, Math.min(72, Math.floor(width.value / 7)))
  draw(barsPath(spectrumBars(bins, bars, bands.value, analyser.context?.sampleRate ?? 48000), BOX))
}
function startSpectrum() {
  cancelAnimationFrame(frame)
  frame = 0
  const s = toRaw(props.spectrum)
  if (isAnalyser(s)) frame = requestAnimationFrame(read)
  else draw(s ? barsPath(s, BOX) : '')
}
watch(() => props.spectrum, startSpectrum, { flush: 'post' })
onMounted(() => {
  startSpectrum()
  if (typeof IntersectionObserver === 'undefined' || !root.value) return
  observer = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1]!.isIntersecting
    if (onScreen && !frame) startSpectrum()
  })
  observer.observe(root.value)
})
// Disabled in the middle of a drag: let go of it where it is
watch(editable, (on) => { if (!on) endStroke() })
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  endStroke()
})

const colors = computed(() => ({
  '--m3-eq-color': colorOf(props.color) ?? 'var(--color-primary)',
  '--m3-eq-spectrum': colorOf(props.spectrumColor) ?? 'var(--color-tertiary)',
}))
const hasHeader = computed(() => !!props.label || presetList.value.length > 0 || props.showBypass || props.showReset)

defineExpose({
  /** Every gain (and the preamp) back to 0 dB */
  reset,
  /** Applies one of the presets offered, by id */
  applyPreset,
  /** Focuses a band (the current one without an index; -1 is the preamp) */
  focus: (index?: number) => focusBand(index ?? tabStop.value),
})
</script>

<template>
  <div
    ref="root"
    class="m3-eq"
    :class="{ 'm3-eq-off': bypassed, 'm3-eq-disabled': disabled }"
    :style="colors"
    role="group"
    :aria-label="label ?? t.equalizerLabel"
    :aria-describedby="hintId"
    :aria-disabled="disabled || undefined"
  >
    <slot
      name="header"
      :preset="activePreset"
      :presets="presetList"
      :apply-preset="applyPreset"
      :reset="reset"
      :bypass="bypassed"
      :set-bypass="setBypass"
    >
      <div v-if="hasHeader || $slots.actions" class="m3-eq-header">
        <span v-if="label" class="m3-eq-title text-title-medium">{{ label }}</span>
        <MSelect
          v-if="presetList.length"
          class="m3-eq-presets"
          variant="outlined"
          :label="t.equalizerPreset"
          :model-value="activePreset ?? CUSTOM"
          :options="presetOptions"
          :disabled="!editable"
          @update:model-value="applyPreset($event as string)"
        />
        <div class="m3-eq-actions">
          <slot name="actions" />
          <MIconButton v-if="showReset" icon="restart_alt" :label="t.equalizerReset" :disabled="!editable || isFlat" @click="reset" />
          <MSwitch v-if="showBypass" :model-value="!bypassed" :aria-label="t.equalizerLabel" :disabled="!editable" @update:model-value="setBypass(!$event)" />
        </div>
      </div>
    </slot>

    <div class="m3-eq-board" dir="ltr">
      <div class="m3-eq-scale text-label-small tabular-nums" aria-hidden="true" :style="{ height: `${height}px` }">
        <template v-for="g in grid" :key="g.v">
          <span v-if="g.label" :style="{ top: `calc(12px + (100% - 24px) * ${g.top / 100})` }">{{ db(g.v) }}</span>
        </template>
      </div>

      <div v-if="hasPreamp" class="m3-eq-preamp">
        <div class="m3-eq-plot" :style="{ height: `${height}px` }">
          <div
            class="m3-eq-area"
            :class="{ 'm3-eq-editable': editable }"
            @pointerdown="onDown($event, true)"
            @pointermove="onHover($event, true)"
            @pointerleave="onLeave"
          >
            <EqBand
              data-eq-index="-1"
              :at="topOf(shown[0] ?? 0)" :zero="zero" :name="t.equalizerPreamp" :min="min" :max="max" :value="preampDb" :value-text="`${db(preampDb)} dB`"
              :tabindex="tabindexOf(-1)" :active="showsValue(-1)" :disabled="disabled" :readonly="readonly"
              @focus="onBandFocus(-1)" @blur="onBandBlur" @keydown="onKeydown($event, -1)" @keyup="commit"
            />
          </div>
        </div>
        <span class="m3-eq-label text-label-small" aria-hidden="true">{{ t.equalizerPreampShort }}</span>
      </div>

      <div class="m3-eq-bands">
        <div class="m3-eq-plot m3-eq-screen" :style="{ height: `${height}px` }">
          <div
            ref="plot"
            class="m3-eq-area"
            :class="{ 'm3-eq-editable': editable && bands.length }"
            @pointerdown="onDown($event, false)"
            @pointermove="onHover($event, false)"
            @pointerleave="onLeave"
          >
            <svg class="m3-eq-svg" :viewBox="`0 0 ${BOX} ${BOX}`" preserveAspectRatio="none" aria-hidden="true">
              <path ref="spectrumEl" data-eq-spectrum class="m3-eq-spectrum" />
              <line v-for="g in grid" :key="g.v" x1="0" :x2="BOX" :y1="g.top * (BOX / 100)" :y2="g.top * (BOX / 100)" class="m3-eq-grid" :class="{ 'm3-eq-zero': g.v === 0 }" />
              <path v-if="areaPath" :d="areaPath" class="m3-eq-fill-area" />
              <path v-if="curvePath" data-eq-curve :d="curvePath" class="m3-eq-curve" />
            </svg>
            <EqBand
              v-for="(b, i) in bands"
              :key="i"
              :data-eq-index="i"
              :at="topOf(gainShown(i))" :zero="zero" :name="bandName(b)" :min="min" :max="max" :value="b.gain" :value-text="`${db(b.gain)} dB`"
              :tabindex="tabindexOf(i)" :active="showsValue(i)" :disabled="disabled" :readonly="readonly"
              @focus="onBandFocus(i)" @blur="onBandBlur" @keydown="onKeydown($event, i)" @keyup="commit"
            />
          </div>
        </div>
        <div class="m3-eq-labels" aria-hidden="true">
          <span v-for="(b, i) in bands" :key="i" class="m3-eq-label text-label-small">
            <span v-if="i % labelEvery === 0"><slot name="band-label" :band="b" :index="i" :label="bandLabel(b)">{{ bandLabel(b) }}</slot></span>
          </span>
        </div>
      </div>
    </div>
    <span :id="hintId" class="sr-only">{{ t.equalizerHint }}</span>
  </div>
</template>

<style>
@layer base {
  .m3-eq {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
    min-width: 0;
    color: var(--color-on-surface);
  }
}
.m3-eq-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}
.m3-eq-title { flex-basis: 100%; }
.m3-eq-presets {
  flex: 1 1 160px;
  min-width: 0;
  max-width: 320px;
}
.m3-eq-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-inline-start: auto;
}
.m3-eq-board {
  display: flex;
  gap: 8px;
  min-width: 0;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.m3-eq-scale {
  position: relative;
  flex: none;
  width: 26px;
  color: var(--color-on-surface-variant);
}
.m3-eq-scale > span {
  position: absolute;
  right: 0;
  transform: translateY(-50%);
}
.m3-eq-preamp {
  flex: none;
  width: 44px;
}
.m3-eq-bands {
  flex: 1;
  min-width: 0;
}
.m3-eq-plot {
  position: relative;
  border-radius: 12px;
}
.m3-eq-screen { background-color: color-mix(in srgb, var(--color-on-surface) 4%, transparent); }
/* 12px above and below: room for a handle at either end of the scale */
.m3-eq-area {
  position: absolute;
  inset: 12px 0;
  display: flex;
}
.m3-eq-area::before {
  content: '';
  position: absolute;
  inset: -12px 0;
}
.m3-eq-editable {
  cursor: pointer;
  touch-action: none;
}
.m3-eq-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.m3-eq-svg :is(line, path) { vector-effect: non-scaling-stroke; }
.m3-eq-grid { stroke: color-mix(in srgb, var(--color-outline-variant) 60%, transparent); }
.m3-eq-zero { stroke: var(--color-outline); }
.m3-eq-spectrum { fill: color-mix(in srgb, var(--m3-eq-spectrum) 26%, transparent); }
.m3-eq-fill-area { fill: color-mix(in srgb, var(--m3-eq-color) 14%, transparent); }
.m3-eq-curve {
  fill: none;
  stroke: color-mix(in srgb, var(--m3-eq-color) 70%, transparent);
  stroke-width: 2;
}
.m3-eq-band {
  position: relative;
  flex: 1;
  min-width: 0;
  outline: none;
}
.m3-eq-track {
  position: absolute;
  left: 50%;
  width: min(6px, 36%);
  transform: translateX(-50%);
  border-radius: 3px;
  background-color: color-mix(in srgb, var(--m3-eq-color) 22%, transparent);
}
.m3-eq-fill { background-color: var(--m3-eq-color); }
.m3-eq-handle {
  position: absolute;
  left: 50%;
  width: min(32px, 76%);
  height: 4px;
  transform: translate(-50%, -50%);
  border-radius: 2px;
  background-color: var(--m3-eq-color);
  transition: height 100ms;
}
/* SliderTokens.PressedHandleWidth: half as thick while in use */
.m3-eq-area:active .m3-eq-handle-active { height: 2px; }
.m3-eq-bubble {
  position: absolute;
  z-index: 1;
  left: 50%;
  transform: translate(-50%, calc(-100% - 10px));
  padding: 4px 8px;
  border-radius: 9999px;
  white-space: nowrap;
  pointer-events: none;
  color: var(--color-inverse-on-surface);
  background-color: var(--color-inverse-surface);
}
.m3-eq-labels {
  display: flex;
  margin-top: 6px;
}
.m3-eq-label {
  display: flex;
  justify-content: center;
  color: var(--color-on-surface-variant);
}
.m3-eq-labels > .m3-eq-label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}
.m3-eq-preamp > .m3-eq-label { margin-top: 6px; }
.m3-eq-off { --m3-eq-color: var(--color-outline) !important; }
.m3-eq-disabled .m3-eq-board { opacity: 0.38; }
@media (prefers-reduced-motion: reduce) {
  .m3-eq-handle { transition: none; }
}
</style>

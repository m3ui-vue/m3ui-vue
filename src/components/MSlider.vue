<script setup lang="ts">
/**
 * The M3 slider — vertical bar thumb, rounded track with gap, standard/centered/range variants, horizontal or
 * vertical.
 *
 * @event update:modelValue Emitted while dragging and on key presses, with the new value (a `[low, high]` pair
 *   for the range variant).
 * @event change Emitted once the user finishes changing the value, with it: on releasing a drag or a tap, and after
 *   each key press (on key up), like Compose's `onValueChangeFinished`. Use it to save or seek once instead of on
 *   every step.
 * @event blur Emitted when focus leaves the slider (both thumbs, for a range)
 * @slot thumb Replaces the thumb (each of the two for a range), centered on the thumb's position, like Compose's
 *   `thumb` lambda. Scope: `{ value, index, dragging, focused, disabled }` (`index` 0/1 for a range's start/end
 *   thumb, 0 otherwise).
 * @slot track Replaces what is drawn in the track (pieces, stop indicators, ticks, inset icons), like Compose's
 *   `track` lambda. It fills the track's box (the tier's thickness, full length), drawn from the minimum's end
 *   (mirrored right to left, and top to bottom for a vertical `topToBottom` slider). Scope: `{ value, percent,
 *   startPercent, endPercent, vertical, dragging, disabled }` (`percent` = where the thumb is, 0–100;
 *   `startPercent`/`endPercent` = the active piece's ends).
 */
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, useId } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import { isRtl } from '../composables/_rtl'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /** Current value — a tuple when variant is range */
    modelValue: number | [number, number]
    /** Minimum value */
    min?: number
    /** Maximum value */
    max?: number
    /** Step increment: the values emitted snap to it; while dragging (without stops) the thumb still follows the pointer smoothly and settles on its step when released */
    step?: number
    /** Disables the slider */
    disabled?: boolean
    /** Label text */
    label?: string
    /** Error state. A string is also the message */
    error?: boolean | string
    /** Error message shown when `error` is true */
    errorLabel?: string
    /** Marks it as required (asterisk); a slider always has a value, so use `rules` (e.g. `min(1)`) for limits */
    required?: boolean
    /** Validation rules (functions or a Standard Schema); see `MForm` */
    rules?: ValidationRule | ValidationRule[]
    /** When the rules are checked and shown: on leaving it (default), on change, or only on submit */
    validateOn?: ValidateOn
    /** Wait this long (ms) after the value stops changing before re-checking (one request for an async rule, not one per key). Defaults to its `MForm`'s */
    validateDebounce?: number
    /** The key of this field in its `MForm` */
    name?: string
    /** Show current value beside label */
    showValue?: boolean
    /** Show value tooltip while dragging */
    showTooltip?: boolean
    /** Slider orientation */
    orientation?: 'horizontal' | 'vertical'
    /** Vertical only: the minimum at the top, growing downward (Compose's `VerticalSlider(topToBottom = true)` default). `false` puts the minimum at the bottom */
    topToBottom?: boolean
    /** M3 size tier: track height, corner and handle height (xs 16/44, sm 24/44, md 40/44, lg 56/68, xl 96/108) */
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    /** Standard, centered (from middle), or range (two thumbs) */
    variant?: 'standard' | 'centered' | 'range'
    /** Show stop dots at each step (max 30 visible), and make a dragged thumb snap from step to step instead of following the pointer smoothly (a discrete slider) */
    stops?: boolean
    /** Inset icon (Material Symbol) 10px in from the track's start, on the active piece; when the thumb gets too close it moves to just after the thumb, on the inactive piece, and back (sized per tier) */
    icon?: string
    /** Inset icon (Material Symbol) 10px in from the track's end, on the inactive piece; when the thumb gets too close it moves to just before the thumb, on the active piece, and back. Takes the place of the end stop indicator */
    endIcon?: string
    /** Base color — used for the fill and thumb unless overridden by fillColor/thumbColor */
    color?: 'primary' | 'secondary' | 'tertiary' | 'error'
    /** Custom color (hex, rgb(), a CSS var, etc.) for the filled/active portion of the track and the corner dot. Defaults to `color`'s M3 token. */
    fillColor?: string
    /** Replaces the draggable bar thumb with an icon. */
    thumbIcon?: string
    /** Custom color (hex, rgb(), a CSS var, etc.) for the thumb (bar or icon). Defaults to `color`'s M3 token. */
    thumbColor?: string
  }>(),
  {
    min: 0,
    max: 100,
    step: 1,
    disabled: false,
    showValue: false,
    showTooltip: false,
    orientation: 'horizontal',
    topToBottom: true,
    size: 'xs',
    variant: 'standard',
    stops: false,
    color: 'primary',
  },
)

const emit = defineEmits<{ 'update:modelValue': [number | [number, number]]; change: [number | [number, number]]; blur: [] }>()

// The last value emitted, for `change` (the parent's v-model may not have come back yet)
let lastValue: number | [number, number] | undefined
function setValue(v: number | [number, number]) {
  lastValue = v
  emit('update:modelValue', v)
}
/** Compose's onValueChangeFinished: after a drag or tap ends, and on each key up */
function finishChange() {
  emit('change', lastValue ?? props.modelValue)
  lastValue = undefined
}

const t = useLocale()
const trackEl = ref<HTMLElement>()
const thumbEls = ref<HTMLElement[]>([])
const rootEl = ref<HTMLElement | null>(null)

const validation = useFieldValidation({
  value: () => props.modelValue,
  rules: () => props.rules,
  required: () => props.required,
  error: () => props.error,
  errorLabel: () => props.errorLabel,
  name: () => props.name,
  validateOn: () => props.validateOn,
  validateDebounce: () => props.validateDebounce,
  disabled: () => props.disabled,
  focus: () => { (isRange.value ? thumbEls.value[0] : trackEl.value)?.focus() },
  el: () => rootEl.value,
  setValue: (v) => emit('update:modelValue', v as number | [number, number]),
})
/** Its own `disabled` or its MForm's */
const isDisabled = validation.disabled
const { hasError, message: errorMessage, messageId } = validation

// The accessible name goes on the element with the slider role (the group of a range), not the root: a consumer's
// aria-label / aria-labelledby moves there, and `label` names it through aria-labelledby. A consumer's aria-label
// wins over `label` (aria-labelledby would override it otherwise)
defineOptions({ inheritAttrs: false })
const attrs = useAttrs()
const labelId = `${useId()}-label`
const rootAttrs = computed(() => {
  const { 'aria-label': _l, 'aria-labelledby': _lb, ...rest } = attrs
  return rest
})
const nameAttrs = computed(() => {
  const ariaLabel = attrs['aria-label'] as string | undefined
  const labelledBy = (attrs['aria-labelledby'] as string | undefined) ?? (props.label && !ariaLabel ? labelId : undefined)
  return { 'aria-label': ariaLabel, 'aria-labelledby': labelledBy }
})
const onFocusOut = useFocusLeave(() => rootEl.value, () => {
  validation.onBlur()
  emit('blur')
})
// Range: 0 = the start (low) thumb, 1 = the end (high) one
const dragging = ref<false | 'single' | 0 | 1>(false)
const focused = ref(false)
const focusedThumb = ref<0 | 1 | null>(null)
// Range: a press focuses the thumb it moves (so the arrows move that one next), from script, which browsers take as
// :focus-visible. The ring is ours instead: only for focus from the keyboard, or once the keys are used after a press
const keyboardThumb = ref<0 | 1 | null>(null)
let focusingFromPointer = false
function focusThumb(idx: 0 | 1) {
  focusingFromPointer = true
  thumbEls.value[idx]?.focus({ preventScroll: true })
  focusingFromPointer = false
}
function onThumbFocus(idx: 0 | 1) {
  focusedThumb.value = idx
  keyboardThumb.value = focusingFromPointer ? null : idx
}
function onThumbBlur() {
  focusedThumb.value = null
  keyboardThumb.value = null
}
const isVertical = computed(() => props.orientation === 'vertical')
// Top to bottom, the vertical track runs from its top edge (Compose flips its track canvas, scale(1, -1)). We
// position from `top` instead of mirroring the element: Chrome left stray pixels behind the value indicator inside
// a scaleY(-1) box while dragging. `fv` turns a bottom-up vertical style into the top-down one.
const flipY = computed(() => isVertical.value && props.topToBottom)
function fv<T extends Record<string, unknown>>(style: T): T {
  if (!flipY.value) return style
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(style)) {
    if (k === 'top') out.bottom = v
    else if (k === 'bottom') out.top = v
    else if (k === 'transform' && typeof v === 'string') out.transform = v.replace(/translateY\((-?)50%\)/, (_m, neg) => `translateY(${neg ? '' : '-'}50%)`)
    else if (k === 'transition' && typeof v === 'string') out.transition = v.replace(/\bbottom\b/g, 'top')
    else if (k === 'borderRadius' && typeof v === 'string' && v.trim().split(/\s+/).length === 4) {
      const [a, b, c, d] = v.trim().split(/\s+/)
      out.borderRadius = `${d} ${c} ${b} ${a}`
    } else out[k] = v
  }
  return out as T
}
const isRange = computed(() => props.variant === 'range')
const isCentered = computed(() => props.variant === 'centered')

const val = computed(() => {
  if (isRange.value) {
    const v = props.modelValue as [number, number]
    return { lo: Math.min(v[0], v[1]), hi: Math.max(v[0], v[1]) }
  }
  return { lo: props.modelValue as number, hi: props.modelValue as number }
})

function toPct(v: number) {
  const range = props.max - props.min
  return range === 0 ? 0 : ((v - props.min) / range) * 100
}

// Where the pointer is along the track (0–1) while dragging. Without stops the dragged thumb follows it smoothly
// instead of jumping from step to step (the value emitted still snaps to `step`) and settles on its step when
// released; with stops it snaps as it goes, like Compose's discrete slider
const pointerRatio = ref<number | null>(null)
const freePct = computed(() => (!props.stops && dragging.value !== false && pointerRatio.value !== null ? pointerRatio.value * 100 : null))
const pctLo = computed(() => {
  const f = freePct.value
  if (f !== null && (dragging.value === 'single' || dragging.value === 0)) return isRange.value ? Math.min(f, toPct(val.value.hi)) : f
  return toPct(val.value.lo)
})
const pctHi = computed(() => {
  const f = freePct.value
  if (f !== null && dragging.value === 1) return Math.max(f, toPct(val.value.lo))
  return toPct(val.value.hi)
})
const centerPct = computed(() => toPct(0))

// The size tiers are M3's (md.comp.slider.xsmall … xlarge, as generated into MDC-Android's slider tokens.xml and
// its Widget.Material3Expressive.Slider.* styles): track height, its outer corner, the handle's height and, from
// medium up, the inset icon size. The handle is 4dp wide in every tier, 6dp from the track on each side, and the
// corners facing it are 2dp (SliderTokens / Slider.kt's TrackInsideCornerSize). xs/sm have no icon size token: our
// 14/16px are a plus, like `thumbIcon` and its sizes.
const sizeMap = {
  xs: { track: 16, corner: 8, thumbH: 44, iconSize: 14, thumbIconSize: 22, iconThumbInset: 5 },
  sm: { track: 24, corner: 8, thumbH: 44, iconSize: 16, thumbIconSize: 28, iconThumbInset: 6 },
  md: { track: 40, corner: 12, thumbH: 44, iconSize: 24, thumbIconSize: 42, iconThumbInset: 7 },
  lg: { track: 56, corner: 16, thumbH: 68, iconSize: 24, thumbIconSize: 52, iconThumbInset: 8 },
  xl: { track: 96, corner: 28, thumbH: 108, iconSize: 32, thumbIconSize: 66, iconThumbInset: 9 },
}
/** SliderTokens.HandleWidth */
const THUMB_W = 4
/** SliderTokens.ActiveHandleLeadingSpace: between the handle's edge and the track */
const THUMB_GAP = 6
/** Slider.kt's TrackInsideCornerSize: the track's corners facing a handle */
const INSIDE_CORNER = 2
/** SliderTokens.StopIndicatorSize, for the end stop indicators and the ticks */
const DOT = 4
/** m3_slider_track_icon_padding (MDC) / SliderWithTrackIconsSample: from the icon to its segment's end */
const ICON_PADDING = 10
/** SliderTokens.ValueIndicatorActiveBottomSpace: between the value indicator and the handle */
const LABEL_SPACE = 12

const s = computed(() => sizeMap[props.size] ?? sizeMap.xs)
const hitArea = computed(() => Math.max(48, s.value.thumbH, props.thumbIcon ? s.value.thumbIconSize : 0))

// How far a thumb's center stays from the track's ends. Compose lets the handle reach them (its center at the
// track's end, its edge at the slider's); an icon thumb keeps its own margin.
const thumbInset = computed(() => props.thumbIcon ? s.value.iconThumbInset : THUMB_W / 2)

// From a thumb's center to the track piece next to it: half the handle plus the 6dp gap (Compose measures the gap
// from the handle's resting width, so it stays put while a press narrows the handle). A thumbIcon is much wider
// along the track, so the gap clears the icon's half instead.
const gap = computed(() => {
  const bar = THUMB_W / 2 + THUMB_GAP
  return props.thumbIcon ? Math.max(bar, s.value.thumbIconSize / 2 + 4) : bar
})

// A discrete slider (`stops`) places its steps between the track's two end corners, like Compose's (only the first
// and last step sit at the very ends), so the ticks keep clear of the rounded ends.
const isDiscrete = computed(() => props.stops)

/** A position along the track as CSS, from the start: where the thumb for `pct` is */
function clampedPos(pct: number) {
  const inset = thumbInset.value
  const c = s.value.corner
  const at = isDiscrete.value && pct > 0 && pct < 100 ? `calc(${c}px + (100% - ${2 * c}px) * ${pct / 100})` : `${pct}%`
  return `clamp(${inset}px, ${at}, calc(100% - ${inset}px))`
}

// The track's length in px, measured: the pieces, stop indicators, ticks and inset icons that must fit in a
// piece need it. Before that (server render) everything is drawn as if it fit.
const trackLen = ref(0)
let resizeObserver: ResizeObserver | undefined
const measureTrack = () => {
  const el = trackEl.value
  if (el) trackLen.value = isVertical.value ? el.offsetHeight : el.offsetWidth
}
onMounted(() => {
  measureTrack()
  if (typeof ResizeObserver === 'undefined' || !trackEl.value) return
  resizeObserver = new ResizeObserver(measureTrack)
  resizeObserver.observe(trackEl.value)
})
onBeforeUnmount(() => resizeObserver?.disconnect())

/** clampedPos in px */
function posPx(pct: number) {
  const L = trackLen.value
  const c = s.value.corner
  const raw = isDiscrete.value && pct > 0 && pct < 100 ? c + (L - 2 * c) * (pct / 100) : L * (pct / 100)
  return Math.min(Math.max(raw, thumbInset.value), L - thumbInset.value)
}
/** Where the tick for a step fraction is, in px and as CSS (Compose: lerp(corner, end - corner, fraction)) */
const tickPx = (f: number) => s.value.corner + (trackLen.value - 2 * s.value.corner) * f
const tickCss = (f: number) => `calc(${s.value.corner}px + (100% - ${2 * s.value.corner}px) * ${f})`

interface Segment {
  start: number
  end: number
  active: boolean
  /** Starts at a thumb's gap */
  afterThumb: boolean
  /** Ends at a thumb's gap */
  beforeThumb: boolean
}
// The track's pieces in px from its start, as Compose's drawTrack cuts them. Centered: the inactive piece on the
// far side of the center from the thumb stops 6dp short of it (a gap with no handle in it), the active one starts
// right at it.
const segments = computed<Segment[] | null>(() => {
  const L = trackLen.value
  if (!L) return null
  const g = gap.value
  const lo = posPx(pctLo.value)
  if (props.variant === 'range') {
    const hi = posPx(pctHi.value)
    return [
      { start: 0, end: lo - g, active: false, afterThumb: false, beforeThumb: true },
      { start: lo + g, end: hi - g, active: true, afterThumb: true, beforeThumb: true },
      { start: hi + g, end: L, active: false, afterThumb: true, beforeThumb: false },
    ]
  }
  if (props.variant === 'centered') {
    const c = L * (centerPct.value / 100)
    if (pctLo.value >= centerPct.value) {
      return [
        { start: 0, end: c - THUMB_GAP, active: false, afterThumb: false, beforeThumb: false },
        { start: c, end: lo - g, active: true, afterThumb: false, beforeThumb: true },
        { start: lo + g, end: L, active: false, afterThumb: true, beforeThumb: false },
      ]
    }
    return [
      { start: 0, end: lo - g, active: false, afterThumb: false, beforeThumb: true },
      { start: lo + g, end: c, active: true, afterThumb: true, beforeThumb: false },
      { start: c + THUMB_GAP, end: L, active: false, afterThumb: false, beforeThumb: false },
    ]
  }
  return [
    { start: 0, end: lo - g, active: true, afterThumb: false, beforeThumb: true },
    { start: lo + g, end: L, active: false, afterThumb: true, beforeThumb: false },
  ]
})
const segLen = (seg: Segment | undefined) => (seg ? seg.end - seg.start : Infinity)

// Compose draws a piece only while it is longer than its corner: the inactive pieces and the standard active one
// (rounded at the track's end) than the outer corner, the active piece between two gaps than the 2dp inside one.
// Template order: standard [active, inactive]; centered [active, far inactive, near inactive]; range [inactive,
// active, inactive].
function pieceHidden(i: number) {
  const segs = segments.value
  if (!segs) return false
  const seg = segs[i]!
  return segLen(seg) <= (seg.active && props.variant !== 'standard' ? INSIDE_CORNER : s.value.corner)
}

// The stop indicators, at the track's ends (their centers a corner in, Compose's drawStopIndicator), drawn with
// the inactive piece they sit on: the end one always (the start one too for centered and range), unless an inset
// icon takes that end (SliderWithTrackIconsSample draws none). It goes once the piece is too short to hold it,
// instead of floating in the thumb's gap.
const dotFits = (seg: Segment | undefined) => !seg || (!seg.active && segLen(seg) >= s.value.corner + DOT / 2)
const startDotHidden = computed(() => {
  if (props.variant === 'standard' || props.icon) return true
  if (pctLo.value <= 0) return true
  return !dotFits(segments.value?.[0])
})
const endDotHidden = computed(() => {
  if (props.endIcon) return true
  if ((isRange.value ? pctHi.value : pctLo.value) >= 100) return true
  return !dotFits(segments.value?.at(-1))
})

const activeColorMap: Record<string, string> = {
  primary: 'var(--color-primary)',
  secondary: 'var(--color-secondary)',
  tertiary: 'var(--color-tertiary)',
  error: 'var(--color-error)',
}
// `fillColor`/`thumbColor` accept a custom CSS color (hex, rgb(), a var, …) —
// not just an M3 role — that's the point of a "custom color" prop, otherwise
// it'd just duplicate `color`. A known role name still works as a shortcut.
function resolveActive(custom: string | undefined, base: 'primary' | 'secondary' | 'tertiary' | 'error') {
  const value = custom ?? base
  return activeColorMap[value] ?? value
}

// M3's SliderTokens fix the inactive track/stop-indicator color to
// secondary-container regardless of the active track's color (Inactive/Focus/
// Pressed TrackColor are all SecondaryContainer) — never derived from the
// active hue the way MCheckbox/MChip's containers are. Disabled state also
// isn't a single blanket opacity: DisabledActiveTrackOpacity/DisabledHandleOpacity
// = 38% on-surface, DisabledInactiveTrackOpacity = 12% on-surface.
const DISABLED_ACTIVE = 'color-mix(in srgb, var(--color-on-surface) 38%, transparent)'
const DISABLED_INACTIVE = 'color-mix(in srgb, var(--color-on-surface) 12%, transparent)'

// `ct` (track) and `thumbCt` (thumb bar/icon) each fall back to the base `color` prop, but can be overridden
// independently via `fillColor`/`thumbColor`. Ticks, stop indicators and inset icons take the other piece's color,
// like SliderDefaults.colors(): activeTickColor = the inactive track's, inactiveTickColor = the active track's (and
// disabled, the disabled inactive/active track's).
const ct = computed(() => isDisabled.value
  ? { active: DISABLED_ACTIVE, inactive: DISABLED_INACTIVE }
  : { active: resolveActive(props.fillColor, props.color), inactive: 'var(--color-secondary-container)' })
const thumbCt = computed(() => isDisabled.value
  ? { active: DISABLED_ACTIVE, inactive: DISABLED_INACTIVE }
  : { active: resolveActive(props.thumbColor, props.color), inactive: 'var(--color-secondary-container)' })
const tickColor = (onActive: boolean) => (onActive ? ct.value.inactive : ct.value.active)

// Inset icons, as SliderWithTrackIconsSample and MDC's track icons draw them: `icon` 10dp in from the start of the
// piece at the track's start, `endIcon` 10dp in from the end of the piece at its end, each tinted for the piece it
// is on. A piece holds an icon only while it is at least the icon plus 10dp on each side long; when the thumb gets
// too close, the icon moves past it to the piece on its other side (`icon` to just after the thumb, `endIcon` to
// just before it), recolored, and comes back when there is room again. Instant, as both draw it every frame.
interface TrackIcon { key: 'start' | 'end'; name: string; /** CSS, from the track's start */ at: string; onActive: boolean }
const trackIcons = computed<TrackIcon[]>(() => {
  const size = s.value.iconSize
  const room = size + 2 * ICON_PADDING
  const segs = segments.value
  const out: TrackIcon[] = []
  if (!segs) {
    // Not measured yet: each in the piece at its end
    const firstActive = props.variant === 'standard'
    if (props.icon) out.push({ key: 'start', name: props.icon, at: `${ICON_PADDING}px`, onActive: firstActive })
    if (props.endIcon) out.push({ key: 'end', name: props.endIcon, at: `calc(100% - ${ICON_PADDING + size}px)`, onActive: false })
    return out
  }
  const used = new Map<Segment, number>()
  const place = (candidates: (Segment | undefined)[]) => {
    for (const seg of candidates) {
      if (!seg) continue
      // Two icons in one piece need room for both
      if (segLen(seg) >= room * ((used.get(seg) ?? 0) + 1)) {
        used.set(seg, (used.get(seg) ?? 0) + 1)
        return seg
      }
    }
    return undefined
  }
  const endSeg = props.endIcon ? place([segs.at(-1), [...segs].reverse().find((x) => x.beforeThumb)]) : undefined
  const startSeg = props.icon ? place([segs[0], segs.find((x) => x.afterThumb)]) : undefined
  if (startSeg && props.icon) out.push({ key: 'start', name: props.icon, at: `${startSeg.start + ICON_PADDING}px`, onActive: startSeg.active })
  if (endSeg && props.endIcon) out.push({ key: 'end', name: props.endIcon, at: `${endSeg.end - ICON_PADDING - size}px`, onActive: endSeg.active })
  return out
})
function iconStyle(ic: TrackIcon) {
  const across = `${(s.value.track - s.value.iconSize) / 2}px`
  return {
    color: tickColor(ic.onActive),
    ...(isVertical.value ? fv({ left: across, bottom: ic.at }) : { top: across, left: ic.at }),
  }
}

function clamp(v: number) {
  const stepped = Math.round((v - props.min) / props.step) * props.step + props.min
  return Math.max(props.min, Math.min(props.max, +stepped.toFixed(10)))
}

function ratioFromEvent(e: PointerEvent) {
  if (!trackEl.value) return 0
  const rect = trackEl.value.getBoundingClientRect()
  if (isVertical.value) {
    const fromTop = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    return flipY.value ? fromTop : 1 - fromTop
  }
  // Right to left, the horizontal track is drawn mirrored (m3-rtl:-scale-x-100), so its minimum is at the right
  const x = isRtl(trackEl.value) ? rect.right - e.clientX : e.clientX - rect.left
  return Math.max(0, Math.min(1, x / rect.width))
}

function valueFromEvent(e: PointerEvent) {
  return clamp(props.min + ratioFromEvent(e) * (props.max - props.min))
}

// Range: like Compose's RangeSlider, a thumb never passes the other (start ∈ [min, end], end ∈ [start, max]), so
// the emitted pair is always [low, high]. A press takes the thumb on its side; on two overlapping thumbs, the
// first move's direction picks one (Compose's fix for taps and drags when thumbs overlap).
let overlapPress = false
function rangeValue(idx: 0 | 1, v: number): [number, number] {
  const { lo, hi } = val.value
  return idx === 0 ? [Math.min(v, hi), hi] : [lo, Math.max(v, lo)]
}

function onPointerDown(e: PointerEvent) {
  if (isDisabled.value) return
  e.preventDefault()
  lastValue = undefined
  const v = valueFromEvent(e)
  if (isRange.value) {
    const { lo, hi } = val.value
    overlapPress = false
    let idx: 0 | 1
    if (v <= lo && v < hi) idx = 0
    else if (v >= hi && v > lo) idx = 1
    else if (lo === hi) {
      // Right on two overlapping thumbs: wait for the drag's direction
      idx = 0
      overlapPress = true
    } else idx = Math.abs(v - lo) <= Math.abs(v - hi) ? 0 : 1
    dragging.value = idx
    focusThumb(idx)
    if (!overlapPress) setValue(rangeValue(idx, v))
  } else {
    dragging.value = 'single'
    setValue(v)
  }
  // Two overlapping thumbs follow the pointer only once its direction has picked one
  pointerRatio.value = overlapPress ? null : ratioFromEvent(e)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(e: PointerEvent) {
  if (dragging.value === false) return
  const v = valueFromEvent(e)
  if (isRange.value) {
    if (overlapPress) {
      if (v === val.value.lo) return
      overlapPress = false
      dragging.value = v > val.value.lo ? 1 : 0
      focusThumb(dragging.value)
    }
    pointerRatio.value = ratioFromEvent(e)
    setValue(rangeValue(dragging.value as 0 | 1, v))
  } else {
    pointerRatio.value = ratioFromEvent(e)
    setValue(v)
  }
}

function onPointerUp() {
  const wasDragging = dragging.value !== false
  dragging.value = false
  pointerRatio.value = null
  overlapPress = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  if (wasDragging) finishChange()
}

const KEY_DELTA: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }

/**
 * Step for a key: left and right swap on a mirrored (right-to-left) horizontal track, and up and down on a
 * top-to-bottom vertical one (up moves the thumb up, toward the minimum), as in Compose's Slider
 */
function keyDelta(e: KeyboardEvent): number | undefined {
  if (e.key === 'PageUp' || e.key === 'PageDown') {
    // Compose: a tenth of the steps, 1 to 10 of them; up raises the value, except on a top-to-bottom vertical
    // slider, where it moves the thumb up like the arrow (slideOnKeyEvents: -page * sign vertically, +page
    // horizontally, whatever the direction)
    const n = props.step > 0 ? Math.round((props.max - props.min) / props.step) : 0
    const page = Math.min(10, Math.max(1, Math.floor(n / 10)))
    const up = e.key === 'PageUp' ? page : -page
    return flipY.value ? -up : up
  }
  const d = KEY_DELTA[e.key]
  if (d === undefined) return undefined
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') return !isVertical.value && isRtl(trackEl.value) ? -d : d
  return flipY.value ? -d : d
}
const FINISH_KEYS = new Set(['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])
function onKeyUp(e: KeyboardEvent) {
  if (isDisabled.value || !FINISH_KEYS.has(e.key)) return
  finishChange()
}

function onKeyDown(e: KeyboardEvent) {
  if (isDisabled.value) return
  const delta = keyDelta(e)
  if (delta !== undefined) {
    e.preventDefault()
    setValue(clamp((props.modelValue as number) + delta * props.step))
  }
  if (e.key === 'Home') { e.preventDefault(); setValue(props.min) }
  if (e.key === 'End') { e.preventDefault(); setValue(props.max) }
}

// Range: each thumb is a slider of its own, moved by its keys within the other thumb
function onThumbKeyDown(idx: 0 | 1, e: KeyboardEvent) {
  if (isDisabled.value) return
  const { lo, hi } = val.value
  const cur = idx === 0 ? lo : hi
  const delta = keyDelta(e)
  let next: number | undefined
  if (delta !== undefined) next = clamp(cur + delta * props.step)
  else if (e.key === 'Home') next = idx === 0 ? props.min : lo
  else if (e.key === 'End') next = idx === 0 ? hi : props.max
  if (next === undefined) return
  e.preventDefault()
  keyboardThumb.value = idx
  setValue(rangeValue(idx, next))
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
})

// Ticks of a discrete slider (`stops`), like Compose's: one per step between the track's corners (the first one too
// for standard), except the last (and, for centered and range, the first), where the stop indicators are; none in
// a thumb's gap or in the center's, nor under an inset icon. A tick on the active piece takes activeTickColor, one
// on the inactive pieces inactiveTickColor. More than 28 steps draw none.
interface Tick { pos: string; color: string }
const ticks = computed<Tick[]>(() => {
  if (!props.stops) return []
  const range = props.max - props.min
  if (range <= 0 || props.step <= 0) return []
  const fractions: number[] = [0]
  for (let v = props.min + props.step; v < props.max - 1e-9; v += props.step) fractions.push((v - props.min) / range)
  if (fractions.length - 1 > 28) return []
  const out: Tick[] = []
  const segs = segments.value
  const g = gap.value
  const iconSize = s.value.iconSize
  const iconBoxes = segs ? trackIcons.value.map((ic) => parseFloat(ic.at)) : []
  fractions.forEach((f, i) => {
    if (i === 0 && props.variant !== 'standard') return
    const pct = f * 100
    if (segs) {
      const px = tickPx(f)
      const near = (at: number, half: number) => px >= at - half && px <= at + half
      if (near(posPx(pctLo.value), g) || (isRange.value && near(posPx(pctHi.value), g))) return
      if (isCentered.value && near(trackLen.value * (centerPct.value / 100), THUMB_GAP)) return
      if (iconBoxes.some((at) => px >= at - DOT && px <= at + iconSize + DOT)) return
      const active = segs.find((x) => x.active)!
      out.push({ pos: tickCss(f), color: tickColor(px >= active.start && px <= active.end) })
    } else {
      // Not measured: by value
      const lo = Math.min(pctLo.value, isCentered.value ? centerPct.value : isRange.value ? pctLo.value : 0)
      const hi = isRange.value ? pctHi.value : Math.max(pctLo.value, isCentered.value ? centerPct.value : 0)
      if (Math.abs(pct - pctLo.value) < 0.01 || (isRange.value && Math.abs(pct - pctHi.value) < 0.01)) return
      out.push({ pos: tickCss(f), color: tickColor(pct > lo && pct < hi) })
    }
  })
  return out
})

// Each piece's length along the track as CSS, ending a gap short of the thumb it faces (the thumb's clamped
// position), or '0px' while Compose wouldn't draw it.
const sized = (i: number, css: string) => (pieceHidden(i) ? '0px' : css)
function fillActiveSize(pct: number) {
  return sized(0, `calc(${clampedPos(pct)} - ${gap.value}px)`)
}
function fillInactiveSize(pct: number) {
  return sized(1, `calc(100% - ${clampedPos(pct)} - ${gap.value}px)`)
}

// Range: both pctLo and pctHi are thumbs.
function rangeInactiveBeforeSize() {
  return sized(0, `calc(${clampedPos(pctLo.value)} - ${gap.value}px)`)
}
function rangeActiveStart() {
  return `calc(${clampedPos(pctLo.value)} + ${gap.value}px)`
}
function rangeActiveSize() {
  return sized(1, `calc(${clampedPos(pctHi.value)} - ${clampedPos(pctLo.value)} - ${gap.value * 2}px)`)
}
function rangeInactiveAfterSize() {
  return sized(2, `calc(100% - ${clampedPos(pctHi.value)} - ${gap.value}px)`)
}

// Centered: only pctLo is a thumb; the center is a fixed point the active piece starts from, and the inactive
// piece on its other side stops THUMB_GAP short of it.
function centeredActiveStart() {
  return pctLo.value >= centerPct.value
    ? `${centerPct.value}%`
    : `calc(${clampedPos(pctLo.value)} + ${gap.value}px)`
}
function centeredActiveSize() {
  return sized(1, pctLo.value >= centerPct.value
    ? `calc(${clampedPos(pctLo.value)} - ${centerPct.value}% - ${gap.value}px)`
    : `calc(${centerPct.value}% - ${clampedPos(pctLo.value)} - ${gap.value}px)`)
}
function centeredFarInactiveSize() {
  return sized(2, pctLo.value >= centerPct.value
    ? `calc(100% - ${clampedPos(pctLo.value)} - ${gap.value}px)`
    : `calc(100% - ${centerPct.value}% - ${THUMB_GAP}px)`)
}
function centeredNearInactiveSize() {
  return sized(0, pctLo.value <= centerPct.value
    ? `calc(${clampedPos(pctLo.value)} - ${gap.value}px)`
    : `calc(${centerPct.value}% - ${THUMB_GAP}px)`)
}

// The corners: the tier's outer corner at the track's ends, 2dp facing a gap.
function pillRadiusSquareBoth() {
  return `${INSIDE_CORNER}px`
}
function pillRadiusOuterStart() {
  const r = s.value.corner
  // Vertical, the start is the bottom (the top, top to bottom)
  return isVertical.value
    ? (flipY.value ? `${r}px ${r}px ${INSIDE_CORNER}px ${INSIDE_CORNER}px` : `${INSIDE_CORNER}px ${INSIDE_CORNER}px ${r}px ${r}px`)
    : `${r}px ${INSIDE_CORNER}px ${INSIDE_CORNER}px ${r}px`
}
function pillRadiusOuterEnd() {
  const r = s.value.corner
  return isVertical.value
    ? (flipY.value ? `${INSIDE_CORNER}px ${INSIDE_CORNER}px ${r}px ${r}px` : `${r}px ${r}px ${INSIDE_CORNER}px ${INSIDE_CORNER}px`)
    : `${INSIDE_CORNER}px ${r}px ${r}px ${INSIDE_CORNER}px`
}
const nd = computed(() => dragging.value === false)
const tr = computed(() => nd.value ? '75ms ease' : '0s')

function thumbPos(pct: number, idx: 0 | 1 = 0) {
  const tw = isVertical.value ? s.value.thumbH : THUMB_W
  const th = isVertical.value ? THUMB_W : s.value.thumbH
  const br = Math.min(tw, th) / 2
  const isDragging = dragging.value !== false
  const base: Record<string, string> = {
    position: 'absolute',
    width: `${tw}px`,
    height: `${th}px`,
    borderRadius: `${br}px`,
    backgroundColor: thumbCt.value.active,
    // The keyboard focus ring takes the thumb's color (color, thumbColor), not a fixed primary
    '--tw-ring-color': thumbCt.value.active,
    zIndex: '2',
    // Its own compositor layer: moving it (left/bottom at fractional pixels, narrowed with a scale) then never
    // repaints the slider's layer, where Chrome left stray pixels of the handle's end behind it during a drag
    willChange: 'transform',
    transition: nd.value ? 'left 75ms ease, bottom 75ms ease, transform 80ms ease' : 'transform 80ms ease',
  }
  // Pressed, dragged or focused, the handle is half as wide along the track (ThumbContent: thumbSize.width / 2,
  // SliderTokens.PressedHandleWidth/FocusHandleWidth = 2dp); its height doesn't change.
  const isNarrowed = isRange.value ? dragging.value === idx || focusedThumb.value === idx : isDragging || focused.value
  const narrow = isNarrowed ? 0.5 : 1
  if (isVertical.value) {
    base.left = '50%'
    base.bottom = clampedPos(pct)
    base.transform = `translateX(-50%) translateY(50%) scaleY(${narrow})`
  } else {
    base.left = clampedPos(pct)
    base.top = '50%'
    base.transform = `translateX(-50%) translateY(-50%) scaleX(${narrow})`
  }
  return isVertical.value ? fv(base) : base
}

// Icon-thumb variant: same clamped position, but grows slightly on press
// instead of pinching thin (an icon can't sensibly narrow).
function thumbIconPos(pct: number) {
  const isDragging = dragging.value !== false
  const scale = isDragging ? 1.15 : 1
  const base: Record<string, string> = {
    position: 'absolute',
    color: thumbCt.value.active,
    '--tw-ring-color': thumbCt.value.active,
    zIndex: '2',
    willChange: 'transform',
    transition: nd.value ? 'left 75ms ease, bottom 75ms ease, transform 80ms ease' : 'transform 80ms ease',
  }
  if (isVertical.value) {
    base.left = '50%'
    base.bottom = clampedPos(pct)
    base.transform = `translateX(-50%) translateY(50%) scale(${scale})`
  } else {
    base.left = clampedPos(pct)
    base.top = '50%'
    base.transform = `translateX(-50%) translateY(-50%) scale(${scale})`
  }
  return isVertical.value ? fv(base) : base
}

// A `#thumb` slot: centered on the thumb's position, its own size
function slotThumbPos(pct: number) {
  const base: Record<string, string> = {
    position: 'absolute',
    '--tw-ring-color': thumbCt.value.active,
    zIndex: '2',
    willChange: 'transform',
    transition: nd.value ? 'left 75ms ease, bottom 75ms ease' : 'none',
  }
  if (isVertical.value) {
    base.left = '50%'
    base.bottom = clampedPos(pct)
    base.transform = 'translateX(-50%) translateY(50%)'
  } else {
    base.left = clampedPos(pct)
    base.top = '50%'
    base.transform = 'translateX(-50%) translateY(-50%)'
  }
  return isVertical.value ? fv(base) : base
}
const slotThumbScope = (idx: 0 | 1) => ({
  value: isRange.value ? (idx === 0 ? val.value.lo : val.value.hi) : (props.modelValue as number),
  index: idx,
  dragging: isRange.value ? dragging.value === idx : dragging.value !== false,
  focused: isRange.value ? focusedThumb.value === idx : focused.value,
  disabled: isDisabled.value,
})
const trackScope = computed(() => {
  const start = isRange.value ? pctLo.value : isCentered.value ? Math.min(pctLo.value, centerPct.value) : 0
  const end = isRange.value ? pctHi.value : isCentered.value ? Math.max(pctLo.value, centerPct.value) : pctLo.value
  return {
    value: props.modelValue,
    percent: pctLo.value,
    startPercent: start,
    endPercent: end,
    vertical: isVertical.value,
    dragging: dragging.value !== false,
    disabled: isDisabled.value,
  }
})

// The value indicator sits 12dp (ValueIndicatorActiveBottomSpace) beyond the handle's end: above it, or for a
// vertical slider, before it.
function tooltipPos(pct: number) {
  const handle = props.thumbIcon ? s.value.thumbIconSize : s.value.thumbH
  const away = `calc(50% + ${handle / 2 + LABEL_SPACE}px)`
  if (isVertical.value) {
    return fv({ right: away, bottom: clampedPos(pct), transform: 'translateY(50%)', willChange: 'transform', transition: nd.value ? 'bottom ' + tr.value : 'none' })
  }
  return { left: clampedPos(pct), bottom: away, transform: 'translateX(-50%)', willChange: 'transform', transition: nd.value ? 'left ' + tr.value : 'none' }
}

const displayValue = computed(() => {
  if (isRange.value) return `${val.value.lo} – ${val.value.hi}`
  return String(props.modelValue)
})

const tooltipValue = computed(() => {
  if (isRange.value && typeof dragging.value === 'number')
    return dragging.value === 0 ? val.value.lo : val.value.hi
  return props.modelValue
})

const tooltipPct = computed(() => {
  if (isRange.value && typeof dragging.value === 'number')
    return dragging.value === 0 ? pctLo.value : pctHi.value
  return pctLo.value
})

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})
</script>

<template>
  <div ref="rootEl" v-bind="rootAttrs" class="flex select-none" :class="isVertical ? 'h-full flex-col items-center' : 'flex-col gap-1'" @focusout="onFocusOut">
    <div v-if="label || showValue" class="flex items-center justify-between">
      <span v-if="label" :id="labelId" class="text-label-large" :class="hasError ? 'text-error' : 'text-on-surface'">{{ label }}<span v-if="required" class="text-error">&nbsp;*</span></span>
      <span v-if="showValue" class="tabular-nums text-label-large text-on-surface-variant">{{ displayValue }}</span>
    </div>

    <div class="flex items-center" :class="isVertical ? 'min-h-0 flex-1 flex-col' : ''">
      <!-- Track area -->
      <div
        ref="trackEl"
        :role="isRange ? 'group' : 'slider'"
        :tabindex="isRange ? undefined : isDisabled ? -1 : 0"
        v-bind="nameAttrs"
        :aria-valuenow="isRange ? undefined : (modelValue as number)"
        :aria-valuemin="isRange ? undefined : min"
        :aria-valuemax="isRange ? undefined : max"
        :aria-disabled="isDisabled || undefined"
        :aria-invalid="hasError || undefined"
        :aria-describedby="errorMessage ? messageId : undefined"
        :aria-orientation="isRange ? undefined : orientation"
        class="group relative touch-none cursor-pointer outline-none"
        :class="[isDisabled && 'cursor-not-allowed', !isVertical && 'm3-rtl:-scale-x-100']"
        :style="isVertical
          ? { width: `${hitArea}px`, flex: '1 1 160px', minHeight: '0' }
          : { height: `${hitArea}px`, width: '100%' }
        "
        @pointerdown="onPointerDown"
        @keydown="!isRange && onKeyDown($event)"
        @keyup="!isRange && onKeyUp($event)"
        @focus="focused = !isRange"
        @blur="focused = false"
      >
        <!-- Track container -->
        <div
          class="absolute"
          :style="isVertical
            ? { left: `calc(50% - ${s.track / 2}px)`, top: '0', bottom: '0', width: `${s.track}px`, borderRadius: `${s.corner}px` }
            : { top: `calc(50% - ${s.track / 2}px)`, left: '0', right: '0', height: `${s.track}px`, borderRadius: `${s.corner}px` }
          "
        >
          <!-- A custom track gets bottom-up percentages; top to bottom it is mirrored, as Compose's canvas -->
          <div v-if="$slots.track" class="absolute inset-0" :style="flipY ? { transform: 'scaleY(-1)' } : undefined"><slot name="track" v-bind="trackScope" /></div>
          <!-- Each piece of the track is its own layer (willChange): they change size at fractional pixels while
               dragging, and repainted in the slider's layer, Chrome left their antialiased top edge behind along
               the path (a dotted row of pixels above the track, worst with page zoom) -->
          <!-- Standard: active from left/bottom -->
          <template v-else-if="variant === 'standard'">
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, bottom: 0, height: fillActiveSize(pctLo) })
                : { top: 0, bottom: 0, left: 0, width: fillActiveSize(pctLo) }
              ),
              borderRadius: pillRadiusOuterStart(), backgroundColor: ct.active, transition: `all ${tr}`, willChange: 'transform',
            }" />
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, top: 0, height: fillInactiveSize(pctLo) })
                : { top: 0, bottom: 0, right: 0, width: fillInactiveSize(pctLo) }
              ),
              borderRadius: pillRadiusOuterEnd(), backgroundColor: ct.inactive, transition: `all ${tr}`, willChange: 'transform',
            }" />
          </template>

          <!-- Centered: active from center -->
          <template v-else-if="variant === 'centered'">
            <!-- Active: from center to thumb (thumb edge uses its clamped position) -->
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, bottom: centeredActiveStart(), height: centeredActiveSize() })
                : { top: 0, bottom: 0, left: centeredActiveStart(), width: centeredActiveSize() }
              ),
              borderRadius: pillRadiusSquareBoth(), backgroundColor: ct.active, transition: `all ${tr}`, willChange: 'transform',
            }" />
            <!-- Inactive: above/right of thumb -->
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, top: 0, height: centeredFarInactiveSize() })
                : { top: 0, bottom: 0, right: 0, width: centeredFarInactiveSize() }
              ),
              borderRadius: pillRadiusOuterEnd(), backgroundColor: ct.inactive, transition: `all ${tr}`, willChange: 'transform',
            }" />
            <!-- Inactive: below/left of thumb -->
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, bottom: 0, height: centeredNearInactiveSize() })
                : { top: 0, bottom: 0, left: 0, width: centeredNearInactiveSize() }
              ),
              borderRadius: pillRadiusOuterStart(), backgroundColor: ct.inactive, transition: `all ${tr}`, willChange: 'transform',
            }" />
          </template>

          <!-- Range: active between thumbs (both edges use their clamped position) -->
          <template v-else-if="variant === 'range'">
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, bottom: 0, height: rangeInactiveBeforeSize() })
                : { top: 0, bottom: 0, left: 0, width: rangeInactiveBeforeSize() }
              ),
              borderRadius: pillRadiusOuterStart(), backgroundColor: ct.inactive, transition: `all ${tr}`, willChange: 'transform',
            }" />
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, bottom: rangeActiveStart(), height: rangeActiveSize() })
                : { top: 0, bottom: 0, left: rangeActiveStart(), width: rangeActiveSize() }
              ),
              borderRadius: pillRadiusSquareBoth(), backgroundColor: ct.active, transition: `all ${tr}`, willChange: 'transform',
            }" />
            <div class="absolute" :style="{
              ...(isVertical
                ? fv({ left: 0, right: 0, top: 0, height: rangeInactiveAfterSize() })
                : { top: 0, bottom: 0, right: 0, width: rangeInactiveAfterSize() }
              ),
              borderRadius: pillRadiusOuterEnd(), backgroundColor: ct.inactive, transition: `all ${tr}`, willChange: 'transform',
            }" />
          </template>

          <template v-if="!$slots.track">
          <!-- Inset icons (the glyph un-mirrored again inside the mirrored right-to-left track) -->
          <span
            v-for="ic in trackIcons"
            :key="ic.key"
            :data-slider-icon="ic.key"
            class="pointer-events-none absolute z-[1] flex"
            :class="!isVertical && 'm3-rtl:-scale-x-100'"
            :style="iconStyle(ic)"
          >
            <MIcon :name="ic.name" :size="s.iconSize" />
          </span>
          <!-- Stop indicators at the start (centered, range) and the end -->
          <div
            class="absolute rounded-full"
            :style="{
              width: `${DOT}px`, height: `${DOT}px`,
              backgroundColor: tickColor(false),
              opacity: startDotHidden ? 0 : 1,
              ...(isVertical
                ? fv({ left: '50%', bottom: `${s.corner - DOT / 2}px`, transform: 'translateX(-50%)' })
                : { top: '50%', left: `${s.corner - DOT / 2}px`, transform: 'translateY(-50%)' }
              ),
              transition: 'opacity 150ms ease',
            }"
          />
          <div
            class="absolute rounded-full"
            :style="{
              width: `${DOT}px`, height: `${DOT}px`,
              backgroundColor: tickColor(false),
              opacity: endDotHidden ? 0 : 1,
              ...(isVertical
                ? fv({ left: '50%', top: `${s.corner - DOT / 2}px`, transform: 'translateX(-50%)' })
                : { top: '50%', right: `${s.corner - DOT / 2}px`, transform: 'translateY(-50%)' }
              ),
              transition: 'opacity 150ms ease',
            }"
          />

          <!-- Ticks of a discrete slider -->
          <div
            v-for="(tick, i) in ticks"
            :key="i"
            data-slider-tick
            class="absolute rounded-full"
            :style="{
              width: `${DOT}px`, height: `${DOT}px`,
              backgroundColor: tick.color,
              ...(isVertical
                ? fv({ left: '50%', bottom: tick.pos, transform: 'translateX(-50%) translateY(50%)' })
                : { top: '50%', left: tick.pos, transform: 'translateX(-50%) translateY(-50%)' }
              ),
            }"
          />
          </template>
        </div>

        <!-- Thumb(s). Standard/centered: the track is the slider and its focus rings the thumb. Range: each thumb
             is a slider of its own (Compose's two semantics nodes), focusable, with its own keys and ring. -->
        <template v-if="!isRange">
          <div v-if="$slots.thumb" data-slider-thumb class="pointer-events-none flex items-center justify-center group-focus-visible:outline-3 group-focus-visible:outline-solid group-focus-visible:outline-secondary group-focus-visible:outline-offset-2" :style="slotThumbPos(pctLo)">
            <div class="flex" :class="!isVertical && 'm3-rtl:-scale-x-100'"><slot name="thumb" v-bind="slotThumbScope(0)" /></div>
          </div>
          <MIcon v-else-if="thumbIcon" :name="thumbIcon" :size="s.thumbIconSize" class="pointer-events-none rounded-full group-focus-visible:outline-3 group-focus-visible:outline-solid group-focus-visible:outline-secondary group-focus-visible:outline-offset-2" :style="thumbIconPos(pctLo)" />
          <div v-else class="pointer-events-none group-focus-visible:outline-3 group-focus-visible:outline-solid group-focus-visible:outline-secondary group-focus-visible:outline-offset-2" :style="thumbPos(pctLo)" />
        </template>
        <template v-else>
          <div
            v-for="idx in ([0, 1] as const)"
            :key="idx"
            :ref="(el) => { if (el) thumbEls[idx] = el as HTMLElement }"
            role="slider"
            :tabindex="isDisabled ? -1 : 0"
            :aria-label="idx === 0 ? t.sliderRangeStart : t.sliderRangeEnd"
            :aria-valuenow="idx === 0 ? val.lo : val.hi"
            :aria-valuemin="idx === 0 ? min : val.lo"
            :aria-valuemax="idx === 0 ? val.hi : max"
            :aria-disabled="isDisabled || undefined"
            :aria-orientation="orientation"
            class="pointer-events-none flex items-center justify-center rounded-full outline-none"
            :class="keyboardThumb === idx && 'ring-2 ring-offset-2 ring-offset-surface'"
            :style="$slots.thumb ? slotThumbPos(idx === 0 ? pctLo : pctHi) : thumbIcon ? thumbIconPos(idx === 0 ? pctLo : pctHi) : thumbPos(idx === 0 ? pctLo : pctHi, idx)"
            @keydown="onThumbKeyDown(idx, $event)"
            @keyup="onKeyUp"
            @focus="onThumbFocus(idx)"
            @blur="onThumbBlur"
          >
            <div v-if="$slots.thumb" class="flex" :class="!isVertical && 'm3-rtl:-scale-x-100'"><slot name="thumb" v-bind="slotThumbScope(idx)" /></div>
            <MIcon v-else-if="thumbIcon" :name="thumbIcon" :size="s.thumbIconSize" />
          </div>
        </template>

        <!-- Value indicator (SliderTokens.ValueIndicator*: inverse-surface, label large) -->
        <Transition
          enter-active-class="transition-opacity duration-100"
          enter-from-class="opacity-0"
          leave-active-class="transition-opacity duration-75"
          leave-to-class="opacity-0"
        >
          <div
            v-if="showTooltip && dragging !== false"
            data-slider-value-indicator
            class="pointer-events-none absolute z-10 flex items-center justify-center whitespace-nowrap rounded-full bg-inverse-surface px-2.5 py-3 text-label-large tabular-nums text-inverse-on-surface"
            :style="tooltipPos(tooltipPct)"
          >
            <span class="inline-block" :class="!isVertical && 'm3-rtl:-scale-x-100'" >{{ tooltipValue }}</span>
          </div>
        </Transition>
      </div>
    </div>
    <!-- M3's slider has no error state: only the message says so -->
    <p v-if="errorMessage" :id="messageId" role="alert" class="text-body-small text-error">{{ errorMessage }}</p>
  </div>
</template>

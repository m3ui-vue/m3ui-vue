<script lang="ts">
import type { BezierPoints, CurvePoint } from '../composables/curves'
import type { SpringSpec } from '../composables/motion'

/** What an `MCurveEditor` edits: an easing's two handles, a spring, or a curve through points */
export type CurveMode = 'bezier' | 'spring' | 'points'

/** The value of each mode */
export interface CurveValues {
  /** `[x1, y1, x2, y2]`, as in CSS `cubic-bezier()` */
  bezier: BezierPoints
  /** `{ dampingRatio, stiffness }`, as the library's `useSpring` takes it */
  spring: SpringSpec
  /** `{ x, y }[]` in the units of `xDomain` and `yDomain`, sorted by x */
  points: CurvePoint[]
}

export interface CurvePreset<M extends CurveMode = CurveMode> {
  label: string
  value: CurveValues[M]
}
</script>

<script setup lang="ts" generic="M extends CurveMode = 'bezier'">
/**
 * Edits a curve by hand, in one of three modes: a CSS easing (`bezier`: two handles that may overshoot), a spring
 * (`spring`: damping ratio and stiffness, drawn with the library's own spring) or a curve through points (`points`: a
 * tone curve, volume or filter automation, a falloff; add, drag and delete points). With presets, exact values in
 * fields, snapping, a preview that plays the motion, and the result as CSS. The value is plain data: `parseCubicBezier`,
 * `formatCubicBezier`, `springToLinear`, `curveValueAt` and `sampleCurve` (exported next to it) use it without the
 * component. The plot stays left to right in right-to-left pages, like the charts. Not an M3 component.
 *
 * Keyboard: Tab goes through the handles; the arrow keys move one (Shift: ten steps), Page Up / Page Down move it ten
 * steps up or down, Home / End as far left or right as it goes, Delete removes a point, and Escape cancels a drag. Alt
 * while dragging ignores `snap`.
 *
 * @slot backdrop Drawn behind the curve, filling the plot area: a photo's histogram, a waveform, a frequency response.
 *   Gets `{ width, height }` in px
 * @slot preview What moves in the preview, instead of the dot on a track: `{ value, progress, playing }` (`value` is the
 *   eased position, 0 to 1 and past it; `progress` the time, 0 to 1)
 * @event update:modelValue The new value, while dragging and on every key or field edit (v-model)
 * @event change The value once an edit is done: a drag released, a key pressed, a field, a preset. The one to save or
 *   to put in an undo history
 * @event select The handle or point that got selected (its index), or null
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, useSlots, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import MNumberField from './MNumberField.vue'
import MSlider from './MSlider.vue'
import MCssField from './_MCssField.vue'
import { vTooltip } from '../directives/vTooltip'
import { colorOf } from '../composables/_colorRole'
import { labelWidth, linearAxis } from '../composables/_chartAxis'
import { useContentBox } from '../composables/_useContentBox'
import { useDragPress } from '../composables/_useDragPress'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { DEFAULT_SPATIAL, useSpring } from '../composables/_useSpring'
import { cubicBezier, motionEasings, motionSprings, shouldReduceMotion } from '../composables/motion'
import {
  createCurve, curvePath, easingToLinear, formatCubicBezier, parseCubicBezier, roundTo, sampledAt, sortCurvePoints, springCurve,
  springToLinear, type CurveInterpolation,
} from '../composables/curves'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /**
     * The curve (v-model): `[x1, y1, x2, y2]` in `bezier` mode, `{ dampingRatio, stiffness }` in `spring`, `{ x, y }[]`
     * in `points`. Without it the editor starts from a default and keeps its own
     */
    modelValue?: CurveValues[M]
    /** What it edits: `bezier`, `spring` or `points` */
    mode?: M
    /** Accessible name; defaults to the locale's "Curve editor" */
    label?: string
    /** Starting shapes to pick from (`{ label, value }`); by default a set for the mode (M3's easings and springs). `false` hides them */
    presets?: CurvePreset<M>[] | false
    /** The fields and sliders for exact values */
    inputs?: boolean
    /** The motion preview with its play button. By default on for `bezier` and `spring` */
    preview?: boolean
    /** Play the preview once after each change (not while the user asks for reduced motion) */
    playOnChange?: boolean
    /** Repeat the preview until stopped */
    loop?: boolean
    /** How long the preview takes, in ms (a spring takes its own time) */
    duration?: number
    /** The value as CSS, with a copy button; in `bezier` mode it can also be typed or pasted. By default on for `bezier` and `spring` */
    showCss?: boolean
    /** Height of the plot in px */
    height?: number
    /** Color of the curve and its handles: an M3 role or any CSS color */
    color?: string
    /** Another value of the same mode drawn dashed behind the curve, to compare with (the one before the edit) */
    reference?: CurveValues[M]
    /** Divisions of the grid; 0 for none */
    grid?: number
    /** Numbers at the ends of the axes */
    axes?: boolean
    /** Snap to multiples of this while dragging and with the arrow keys, in the value's units: one step for both axes, or `[x, y]` */
    snap?: number | [number, number]
    /** `bezier`: how far under 0 and over 1 the plot goes, so a handle can overshoot. 0 keeps y inside 0–1 */
    overshoot?: number
    /** `points`: how the curve goes from point to point; `monotone` is smooth and never passes the points' heights */
    interpolation?: CurveInterpolation
    /** `points`: the range of x (`[0, 255]` for a tone curve, `[0, 8]` for seconds) */
    xDomain?: [number, number]
    /** `points`: the range of y */
    yDomain?: [number, number]
    /** `points`: the first and last points stay at the ends of `xDomain` (they only move up and down) and can't be removed */
    fixedEnds?: boolean
    /** `points`: the most points it takes */
    maxPoints?: number
    /** Decimals the values are rounded to; by default enough for about a hundred steps across the range */
    decimals?: number
    /** Name of the x axis (`points`: also its field's label); defaults to the locale's "Input" */
    xLabel?: string
    /** Name of the y axis; defaults to the locale's "Output" */
    yLabel?: string
    /** Writes an x value on the axis and for screen readers (`(v) => v + ' s'`) */
    formatX?: (value: number) => string
    /** Writes a y value */
    formatY?: (value: number) => string
    /** Shows the curve without letting it change; the preview still plays */
    readonly?: boolean
    /** Disables everything */
    disabled?: boolean
  }>(),
  {
    presets: undefined,
    inputs: true,
    preview: undefined,
    playOnChange: true,
    duration: 600,
    showCss: undefined,
    height: 240,
    color: 'primary',
    grid: 4,
    axes: true,
    overshoot: 0.4,
    interpolation: 'monotone',
    xDomain: () => [0, 1],
    yDomain: () => [0, 1],
    fixedEnds: true,
    maxPoints: 16,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: CurveValues[M]]
  change: [value: CurveValues[M]]
  select: [index: number | null]
}>()
const slots = useSlots()

const t = useLocale()
const id = useId()
const mode = computed<CurveMode>(() => props.mode ?? 'bezier')
const locked = computed(() => props.disabled || props.readonly)

type Value = CurveValues[CurveMode]
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// ─── Value ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Kept here too, so the editor works without a v-model, and while the parent takes its time to write it back

const xRange = computed(() => orderedDomain(props.xDomain))
const yRange = computed(() => orderedDomain(props.yDomain))
function orderedDomain([a, b]: [number, number]): [number, number] {
  return finite(a) && finite(b) && a !== b ? [Math.min(a, b), Math.max(a, b)] : [0, 1]
}

/** A value of `m` with its broken parts replaced: what's shown while a parent switches mode and value one by one */
function normalize(m: CurveMode, v: unknown): Value {
  if (m === 'bezier') {
    const b = Array.isArray(v) && v.length === 4 && v.every(finite) ? (v as BezierPoints) : ([...motionEasings.standard] as BezierPoints)
    return [clamp(b[0], 0, 1), b[1], clamp(b[2], 0, 1), b[3]]
  }
  if (m === 'spring') {
    const s = v as Partial<SpringSpec> | undefined
    const fallback = motionSprings.standard.defaultSpatial
    return {
      dampingRatio: finite(s?.dampingRatio) ? s.dampingRatio : fallback.dampingRatio,
      stiffness: finite(s?.stiffness) ? s.stiffness : fallback.stiffness,
    }
  }
  const points = Array.isArray(v) ? sortCurvePoints(v as CurvePoint[]) : []
  if (points.length) return points
  return [{ x: xRange.value[0], y: yRange.value[0] }, { x: xRange.value[1], y: yRange.value[1] }]
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const value = shallowRef<Value>(normalize(mode.value, props.modelValue))
const bezier = computed(() => value.value as BezierPoints)
const spring = computed(() => value.value as SpringSpec)
const points = computed(() => (mode.value === 'points' ? (value.value as CurvePoint[]) : []))

watch(
  [mode, () => props.modelValue],
  ([m, v], [before]) => {
    // Without a v-model a mode switch starts over; otherwise nothing came in
    if (v === undefined && m === before) return
    const next = normalize(m, v)
    if (m === before && same(next, value.value)) return
    value.value = next
    if (m !== before || (selected.value ?? 0) >= handles.value.length) select(null)
  },
  { deep: true, flush: 'sync' },
)

function set(next: Value, done: boolean) {
  if (!same(next, value.value)) {
    value.value = next
    emit('update:modelValue', next as CurveValues[M])
  }
  if (done) finish()
}
function finish() {
  emit('change', value.value as CurveValues[M])
  if (props.playOnChange && showPreview.value && !shouldReduceMotion()) play()
}

// ─── Motion of the curve itself ─────────────────────────────────────────────────────────────────────────────────
// A preset, a key or a typed value springs the curve to its new shape; a drag is followed as it is. In thousandths of
// the range, so the spring's rest threshold suits any units

function toUnits(v: Value): number[] {
  if (mode.value === 'bezier') return (v as BezierPoints).map((n) => n * 1000)
  if (mode.value === 'spring') return [(v as SpringSpec).dampingRatio * 1000, (v as SpringSpec).stiffness]
  const [x0, x1] = xRange.value
  const [y0, y1] = yRange.value
  return (v as CurvePoint[]).flatMap((p) => [((p.x - x0) / (x1 - x0)) * 1000, ((p.y - y0) / (y1 - y0)) * 1000])
}
function fromUnits(n: readonly number[]): Value {
  if (mode.value === 'bezier') return n.map((v) => v / 1000) as BezierPoints
  if (mode.value === 'spring') return { dampingRatio: n[0]! / 1000, stiffness: n[1]! }
  const [x0, x1] = xRange.value
  const [y0, y1] = yRange.value
  return Array.from({ length: n.length / 2 }, (_, i) => ({ x: x0 + (n[i * 2]! / 1000) * (x1 - x0), y: y0 + (n[i * 2 + 1]! / 1000) * (y1 - y0) }))
}

const shown = shallowRef<Value>(value.value)
const { snap: jump } = useSpring(() => toUnits(value.value), (n) => { shown.value = fromUnits(n) }, DEFAULT_SPATIAL)
let shownMode = mode.value
watch([value, xRange, yRange], ([v], [before]) => {
  const jumps = !!drag.value || shownMode !== mode.value || toUnits(v).length !== toUnits(before).length
  shownMode = mode.value
  if (jumps) jump()
}, { flush: 'sync' })

// ─── Geometry ───────────────────────────────────────────────────────────────────────────────────────────────────
const plotEl = ref<HTMLElement>()
const { width: W, height: H } = useContentBox(plotEl, { width: 320, height: props.height })

const springNow = computed(() => (mode.value === 'spring' ? springCurve(shown.value as SpringSpec) : null))
const timeAxis = computed(() => linearAxis(0, springNow.value?.duration ?? 1, 4))

const domainX = computed<[number, number]>(() =>
  mode.value === 'bezier' ? [0, 1] : mode.value === 'spring' ? [0, timeAxis.value.hi] : xRange.value)
const domainY = computed<[number, number]>(() => {
  if (mode.value === 'points') return yRange.value
  if (mode.value === 'spring') return [0, Math.max(1.2, 1.05 + springNow.value!.overshoot)]
  const over = Math.max(0, props.overshoot)
  // A typed value may go further than a drag can: make room for it
  const [, y1, , y2] = bezier.value
  return [Math.min(-over, Math.floor(Math.min(y1, y2) * 10) / 10), Math.max(1 + over, Math.ceil(Math.max(y1, y2) * 10) / 10)]
})

const number = computed(() => new Intl.NumberFormat(t.lang, { maximumFractionDigits: 3 }))
const fmtX = (v: number) => props.formatX?.(v) ?? (mode.value === 'spring' ? `${number.value.format(v)} ms` : number.value.format(v))
const fmtY = (v: number) => props.formatY?.(v) ?? number.value.format(v)

const xTicks = computed(() => (mode.value === 'spring' ? [0, timeAxis.value.hi] : domainX.value))
const yTicks = computed(() => (mode.value === 'points' ? yRange.value : [0, 1]))

// Room for a handle at the very edge, and for the numbers
const PAD = 14
const box = computed(() => {
  const start = props.axes ? Math.max(PAD, Math.min(W.value / 4, Math.max(...yTicks.value.map((v) => labelWidth(fmtY(v)))) + 12)) : PAD
  const bottom = props.axes ? 26 : PAD
  return { left: start, top: PAD, width: Math.max(1, W.value - start - PAD), height: Math.max(1, H.value - PAD - bottom) }
})
const px = (x: number) => box.value.left + ((x - domainX.value[0]) / (domainX.value[1] - domainX.value[0])) * box.value.width
const py = (y: number) => box.value.top + (1 - (y - domainY.value[0]) / (domainY.value[1] - domainY.value[0])) * box.value.height

const gridLines = computed(() => {
  const n = Math.min(50, Math.max(0, Math.floor(props.grid)))
  if (!n) return { x: [], y: [] }
  const even = ([a, b]: [number, number]) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
  const x = mode.value === 'spring' ? timeAxis.value.ticks : even(domainX.value)
  if (mode.value === 'points') return { x, y: even(domainY.value) }
  // Every 1/n of the way from 0 to 1, and on into the overshoot
  const [lo, hi] = domainY.value
  const y: number[] = []
  for (let i = Math.ceil(lo * n - 1e-9); i <= hi * n + 1e-9 && y.length < 200; i++) y.push(i / n)
  return { x, y }
})
const strong = (y: number) => mode.value !== 'points' && (y === 0 || y === 1)

/** The path of a value of the current mode, through any pair of scales */
function pathOf(v: Value, x: (n: number) => number, y: (n: number) => number): string {
  if (mode.value === 'bezier') {
    const [x1, y1, x2, y2] = v as BezierPoints
    return `M${x(0)},${y(0)}C${x(x1)},${y(y1)} ${x(x2)},${y(y2)} ${x(1)},${y(1)}`
  }
  if (mode.value === 'spring') {
    const { values, duration } = springCurve(v as SpringSpec)
    const end = domainX.value[1]
    const d = values.map((s, i) => `${roundTo(x((duration * i) / (values.length - 1)), 2)},${roundTo(y(s), 2)}`).join('L')
    // At rest until the end of the axis (a reference may outlast it: the plot clips it)
    return `M${d}${duration < end ? `L${x(end)},${y(1)}` : ''}`
  }
  const p = sortCurvePoints(v as CurvePoint[])
  if (!p.length) return ''
  const [from, to] = domainX.value
  const before = p[0]!.x > from ? `M${x(from)},${y(p[0]!.y)}L` : 'M'
  const after = p[p.length - 1]!.x < to ? `L${x(to)},${y(p[p.length - 1]!.y)}` : ''
  return before + curvePath(p, props.interpolation, x, y).slice(1) + after
}
const path = computed(() => pathOf(shown.value, px, py))
const referencePath = computed(() => (props.reference ? pathOf(normalize(mode.value, props.reference), px, py) : ''))

// ─── Handles ────────────────────────────────────────────────────────────────────────────────────────────────────
function handlesOf(v: Value): CurvePoint[] {
  if (mode.value === 'bezier') {
    const b = v as BezierPoints
    return [{ x: b[0], y: b[1] }, { x: b[2], y: b[3] }]
  }
  return mode.value === 'points' ? (v as CurvePoint[]) : []
}
const handles = computed(() => handlesOf(value.value))
const shownHandles = computed(() => {
  const s = handlesOf(shown.value)
  // The mode or the number of points changed and the shown ones haven't caught up yet
  return s.length === handles.value.length ? s : handles.value
})

const decimalsOf = (range: number) => props.decimals ?? clamp(2 - Math.floor(Math.log10(range) + 1e-9), 0, 10)
const digits = computed<[number, number]>(() =>
  mode.value === 'points'
    ? [decimalsOf(xRange.value[1] - xRange.value[0]), decimalsOf(yRange.value[1] - yRange.value[0])]
    : [props.decimals ?? 2, props.decimals ?? 2])
const units = computed<[number, number]>(() => [10 ** -digits.value[0], 10 ** -digits.value[1]])
const snaps = computed<[number, number]>(() => {
  const s = props.snap
  const [x, y] = Array.isArray(s) ? s : [s ?? 0, s ?? 0]
  return [x > 0 ? x : 0, y > 0 ? y : 0]
})
const steps = computed<[number, number]>(() => [snaps.value[0] || units.value[0], snaps.value[1] || units.value[1]])

const isEnd = (i: number) => mode.value === 'points' && props.fixedEnds && (i === 0 || i === handles.value.length - 1)

/** The x a handle may take: 0–1 for an easing, between its neighbors for a point */
function xLimits(i: number): [number, number] {
  if (mode.value === 'bezier') return [0, 1]
  const p = points.value
  if (isEnd(i)) return [p[i]!.x, p[i]!.x]
  const gap = units.value[0]
  const lo = i > 0 ? p[i - 1]!.x + gap : xRange.value[0]
  const hi = i < p.length - 1 ? p[i + 1]!.x - gap : xRange.value[1]
  return lo <= hi ? [lo, hi] : [p[i]!.x, p[i]!.x]
}

function withHandle(i: number, p: CurvePoint): Value {
  if (mode.value === 'bezier') {
    const b = [...bezier.value] as BezierPoints
    b[i * 2] = p.x
    b[i * 2 + 1] = p.y
    return b
  }
  return points.value.map((q, j) => (j === i ? p : q))
}

/** Moves a handle, snapped, rounded and kept inside its limits */
function moveHandle(i: number, x: number, y: number, done: boolean, snapping = true) {
  const [x0, x1] = xLimits(i)
  const [y0, y1] = domainY.value
  // Clamped last: at a limit it takes the limit itself, not a rounded or snapped value past it
  const next = { x: roundTo(clamp(quantize(x, 0, snapping), x0, x1), 10), y: clamp(quantize(y, 1, snapping), y0, y1) }
  set(withHandle(i, next), done)
}

/** Snapped to `snap` (counting from the start of the domain), or else rounded to the decimals in use */
function quantize(v: number, axis: 0 | 1, snapping = true): number {
  const s = snapping ? snaps.value[axis] : 0
  if (!s) return roundTo(v, digits.value[axis])
  const origin = mode.value === 'points' ? (axis ? yRange : xRange).value[0] : 0
  return roundTo(origin + Math.round((v - origin) / s) * s, 10)
}

const selected = ref<number | null>(null)
function select(i: number | null) {
  if (selected.value === i) return
  selected.value = i
  emit('select', i)
}

// Focus from a press shouldn't draw the ring (browsers take focus from script as :focus-visible)
const ring = ref(false)
let pressing = false
const handleEls: (HTMLElement | null)[] = []
function focusHandle(i: number, fromPress = false) {
  pressing = fromPress
  handleEls[i]?.focus({ preventScroll: true })
  pressing = false
}
function onHandleFocus(i: number) {
  select(i)
  ring.value = !pressing
}

const canAdd = computed(() => mode.value === 'points' && !locked.value && points.value.length < props.maxPoints)
const canRemove = (i: number | null) =>
  i !== null && mode.value === 'points' && !locked.value && points.value.length > 2 && !!points.value[i] && !isEnd(i)

/** Puts a point on the curve (at its height there when `y` is left out); its index, or null when there's no room */
function insertPoint(x: number, y: number | undefined, done: boolean): number | null {
  if (!canAdd.value) return null
  const p = points.value
  const gap = units.value[0]
  const at = roundTo(clamp(x, ...xRange.value), 10)
  const i = p.findIndex((q) => q.x > at)
  const index = i < 0 ? p.length : i
  if ((props.fixedEnds && (index === 0 || index === p.length)) || p.some((q) => Math.abs(q.x - at) < gap - 1e-9)) return null
  const height = clamp(y ?? createCurve(p, props.interpolation)(at), ...yRange.value)
  set([...p.slice(0, index), { x: at, y: y === undefined ? roundTo(height, digits.value[1]) : height }, ...p.slice(index)], done)
  select(index)
  return index
}

/** The add button: in the middle of the widest gap */
function addPoint(x?: number, y?: number): number | null {
  const p = points.value
  let at = x
  if (at === undefined) {
    let widest = 0
    for (let i = 1; i < p.length; i++) if (p[i]!.x - p[i - 1]!.x > p[widest + 1]!.x - p[widest]!.x) widest = i - 1
    at = p.length > 1 ? (p[widest]!.x + p[widest + 1]!.x) / 2 : (xRange.value[0] + xRange.value[1]) / 2
  }
  const i = insertPoint(roundTo(at, digits.value[0]), y, true)
  if (i !== null && x === undefined) nextTick(() => focusHandle(i))
  return i
}

function removePoint(i: number) {
  if (!canRemove(i)) return
  const refocus = handleEls.some((el) => !!el && el === document.activeElement)
  set(points.value.filter((_, j) => j !== i), true)
  const next = Math.min(i, points.value.length - 1)
  select(next)
  if (refocus) nextTick(() => focusHandle(next))
}

/** The delete button: it may just have disabled itself, which would drop the focus */
function removeSelected() {
  if (selected.value === null) return
  removePoint(selected.value)
  if (!canRemove(selected.value)) nextTick(() => focusHandle(selected.value ?? 0))
}

// ─── Pointer ────────────────────────────────────────────────────────────────────────────────────────────────────
interface Drag { index: number; dx: number; dy: number; before: Value; selectedBefore: number | null }
const drag = shallowRef<Drag | null>(null)

const local = (e: { clientX: number; clientY: number }) => {
  const r = plotEl.value!.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}
const toX = (p: number) => domainX.value[0] + ((p - box.value.left) / box.value.width) * (domainX.value[1] - domainX.value[0])
const toY = (p: number) => domainY.value[0] + (1 - (p - box.value.top) / box.value.height) * (domainY.value[1] - domainY.value[0])

const press = useDragPress<Drag>(plotEl, {
  activate: (p) => { drag.value = p.data },
  move: (p, e) => {
    const at = local(e)
    moveHandle(p.data.index, toX(at.x - p.data.dx), toY(at.y - p.data.dy), false, !e.altKey)
  },
  end: (p, commit) => {
    drag.value = null
    if (commit) {
      if (!same(p.data.before, value.value)) finish()
      return
    }
    select(p.data.selectedBefore)
    set(p.data.before, false)
  },
})
useEscapeStack(() => !!drag.value, () => press.cancel())
watch([locked, mode], () => press.cancel(), { flush: 'sync' })

/** The handle under the pointer: the nearest one, since close points' touch targets overlap */
function handleAt(x: number, y: number, reach: number): number | null {
  let best: number | null = null
  let distance = reach
  handles.value.forEach((h, i) => {
    const d = Math.hypot(px(h.x) - x, py(h.y) - y)
    if (d <= distance) {
      distance = d
      best = i
    }
  })
  return best
}

let tapToAdd = false
function onPlotDown(e: PointerEvent) {
  tapToAdd = false
  if (locked.value || e.button !== 0 || drag.value || mode.value === 'spring') return
  const at = local(e)
  const before = value.value
  const selectedBefore = selected.value
  const touch = e.pointerType === 'touch'
  let index = handleAt(at.x, at.y, touch ? 24 : 16)
  let dx = 0
  let dy = 0
  if (index !== null) {
    const h = handles.value[index]!
    dx = at.x - px(h.x)
    dy = at.y - py(h.y)
  } else if (touch) {
    // A finger may be scrolling the page: only a tap adds a point
    tapToAdd = mode.value === 'points'
    return
  } else if (mode.value === 'points') {
    index = insertPoint(quantize(toX(at.x), 0, !e.altKey), quantize(toY(at.y), 1, !e.altKey), false)
    // No room for another: take the nearest instead of ignoring the press
    index ??= handleAt(at.x, at.y, 40)
  } else {
    index = handleAt(at.x, at.y, Infinity)
  }
  if (index === null) return
  const i = index
  select(i)
  ring.value = false
  nextTick(() => focusHandle(i, true))
  press.start(e, { index: i, dx, dy, before, selectedBefore }, { now: true })
}
function onPlotClick(e: MouseEvent) {
  if (!tapToAdd || locked.value) return
  tapToAdd = false
  const at = local(e)
  const i = insertPoint(quantize(toX(at.x), 0), quantize(toY(at.y), 1), true)
  if (i !== null) nextTick(() => focusHandle(i, true))
}

// ─── Keyboard ───────────────────────────────────────────────────────────────────────────────────────────────────
function onKeydown(i: number, e: KeyboardEvent) {
  if (locked.value || drag.value || e.ctrlKey || e.metaKey) return
  const h = handles.value[i]!
  const [sx, sy] = steps.value
  const n = e.shiftKey ? 10 : 1
  const [x0, x1] = xLimits(i)
  let { x, y } = h
  switch (e.key) {
    case 'ArrowLeft': x -= sx * n; break
    case 'ArrowRight': x += sx * n; break
    case 'ArrowUp': y += sy * n; break
    case 'ArrowDown': y -= sy * n; break
    case 'PageUp': y += sy * 10; break
    case 'PageDown': y -= sy * 10; break
    case 'Home': x = x0; break
    case 'End': x = x1; break
    case 'Delete':
    case 'Backspace':
      if (mode.value !== 'points') return
      e.preventDefault()
      removePoint(i)
      return
    default: return
  }
  e.preventDefault()
  ring.value = true
  moveHandle(i, x, y, true)
}

const handleName = (i: number) =>
  (mode.value === 'bezier' ? t.curveEditorHandle : t.curveEditorPoint).replace('{n}', String(i + 1))
const xName = computed(() => props.xLabel ?? (mode.value === 'bezier' ? 'x' : t.curveEditorInput))
const yName = computed(() => props.yLabel ?? (mode.value === 'bezier' ? 'y' : t.curveEditorOutput))
const handleText = (h: CurvePoint) => `${xName.value} ${fmtX(h.x)}, ${yName.value} ${fmtY(h.y)}`

// ─── Fields ─────────────────────────────────────────────────────────────────────────────────────────────────────
const BEZIER_FIELDS = ['X1', 'Y1', 'X2', 'Y2']
function setBezier(i: number, v: number | null) {
  if (v === null || locked.value) return
  const next = [...bezier.value] as BezierPoints
  next[i] = i % 2 ? v : clamp(v, 0, 1)
  set(next, true)
}

const DAMPING: [number, number] = [0.1, 1.5]
const STIFFNESS: [number, number] = [50, 4000]
function setSpring(patch: Partial<SpringSpec>, done: boolean) {
  if (!locked.value) set({ ...spring.value, ...patch }, done)
}

const selectedPoint = computed(() => (selected.value === null ? null : (points.value[selected.value] ?? null)))
function setPoint(patch: Partial<CurvePoint>) {
  const i = selected.value
  if (i === null || !selectedPoint.value || locked.value) return
  const p = { ...selectedPoint.value, ...patch }
  set(withHandle(i, { x: clamp(p.x, ...xLimits(i)), y: clamp(p.y, ...yRange.value) }), true)
}

// ─── As an easing: the preview, the thumbnails, CSS ─────────────────────────────────────────────────────────────
/** Progress (0–1) to position (0–1, and past it when it overshoots) */
function easingOf(m: CurveMode, v: Value): (progress: number) => number {
  if (m === 'bezier') return cubicBezier(...(v as BezierPoints))
  if (m === 'spring') {
    const { values } = springCurve(v as SpringSpec)
    return (p) => sampledAt(values, p)
  }
  const f = createCurve(v as CurvePoint[], props.interpolation)
  const [x0, x1] = xRange.value
  const [y0, y1] = yRange.value
  return (p) => (f(x0 + p * (x1 - x0)) - y0) / (y1 - y0)
}
const easing = computed(() => easingOf(mode.value, value.value))
const springInfo = computed(() => (mode.value === 'spring' ? springCurve(spring.value) : null))
const playDuration = computed(() => Math.max(1, springInfo.value?.duration ?? props.duration))

/** The value as a CSS easing: `cubic-bezier()`, or `linear()` for a spring and for points */
function toCss(): string {
  if (mode.value === 'bezier') return formatCubicBezier(bezier.value)
  if (mode.value === 'spring') return springToLinear(spring.value).easing
  return easingToLinear(easing.value)
}
const showCssField = computed(() => props.showCss ?? mode.value !== 'points')
const css = computed(() => (showCssField.value ? toCss() : ''))

const springText = computed(() => {
  const s = springInfo.value
  if (!s) return ''
  const percent = new Intl.NumberFormat(t.lang, { style: 'percent', maximumFractionDigits: 1 })
  return t.curveEditorSpringInfo.replace('{ms}', number.value.format(Math.round(s.duration))).replace('{overshoot}', percent.format(s.overshoot))
})

// ─── Presets ────────────────────────────────────────────────────────────────────────────────────────────────────
const presetList = computed<{ label: string; value: Value }[]>(() => {
  if (props.presets === false) return []
  if (props.presets) return props.presets
  if (mode.value === 'bezier') {
    const e = motionEasings
    return [
      { label: t.curveEditorStandard, value: [...e.standard] },
      { label: t.curveEditorStandardDecelerate, value: [...e.standardDecelerate] },
      { label: t.curveEditorStandardAccelerate, value: [...e.standardAccelerate] },
      { label: t.curveEditorEmphasizedDecelerate, value: [...e.emphasizedDecelerate] },
      { label: t.curveEditorEmphasizedAccelerate, value: [...e.emphasizedAccelerate] },
      { label: t.curveEditorOvershoot, value: [0.34, 1.36, 0.64, 1] },
      { label: t.curveEditorLinear, value: [...e.linear] },
    ]
  }
  if (mode.value === 'spring') {
    const { standard: s, expressive: x } = motionSprings
    return [
      { label: t.curveEditorFastSpatial, value: { ...s.fastSpatial } },
      { label: t.curveEditorDefaultSpatial, value: { ...s.defaultSpatial } },
      { label: t.curveEditorSlowSpatial, value: { ...s.slowSpatial } },
      { label: t.curveEditorExpressiveFast, value: { ...x.fastSpatial } },
      { label: t.curveEditorExpressiveDefault, value: { ...x.defaultSpatial } },
      { label: t.curveEditorExpressiveSlow, value: { ...x.slowSpatial } },
      { label: t.curveEditorFastEffects, value: { ...s.fastEffects } },
      { label: t.curveEditorDefaultEffects, value: { ...s.defaultEffects } },
    ]
  }
  const [x0, x1] = xRange.value
  const [y0, y1] = yRange.value
  const of = (...p: [number, number][]) =>
    p.map(([x, y]) => ({ x: roundTo(x0 + x * (x1 - x0), digits.value[0]), y: roundTo(y0 + y * (y1 - y0), digits.value[1]) }))
  return [
    { label: t.curveEditorLinear, value: of([0, 0], [1, 1]) },
    { label: t.curveEditorSCurve, value: of([0, 0], [0.25, 0.15], [0.75, 0.85], [1, 1]) },
    { label: t.curveEditorRaise, value: of([0, 0], [0.4, 0.6], [1, 1]) },
    { label: t.curveEditorLower, value: of([0, 0], [0.6, 0.4], [1, 1]) },
    { label: t.curveEditorInvert, value: of([0, 1], [1, 0]) },
  ]
})

const THUMB = { width: 32, height: 24, samples: 24 }
const presetItems = computed(() =>
  presetList.value.map(({ label, value: raw }) => {
    const v = normalize(mode.value, raw)
    const f = easingOf(mode.value, v)
    const ys = Array.from({ length: THUMB.samples + 1 }, (_, i) => f(i / THUMB.samples))
    const lo = Math.min(0, ...ys)
    const hi = Math.max(1, ...ys)
    const d = ys.map((y, i) => `${roundTo(2 + (i / THUMB.samples) * (THUMB.width - 4), 1)},${roundTo(2 + (1 - (y - lo) / (hi - lo)) * (THUMB.height - 4), 1)}`)
    return { label, value: v, d: `M${d.join('L')}`, active: same(v, value.value) }
  }))
function applyPreset(v: Value) {
  if (locked.value) return
  // A copy: the preset itself is never handed to v-model
  set(normalize(mode.value, JSON.parse(JSON.stringify(v))), true)
  if (mode.value === 'points' && (selected.value ?? 0) >= points.value.length) select(null)
}

// ─── Preview ────────────────────────────────────────────────────────────────────────────────────────────────────
// A rAF loop that writes the dot and the marker on the curve directly; it reads the curve every frame, so it can be
// edited while it loops

const showPreview = computed(() => props.preview ?? mode.value !== 'points')
const playing = ref(false)
const moverEl = ref<HTMLElement>()
const markerEl = ref<SVGCircleElement>()
const frame = shallowRef({ value: 0, progress: 0 })
let raf = 0
let startedAt = 0
let progress = 0
const REST = 500

/** How far past each end the curve goes: the track leaves that much room */
const margin = computed(() => {
  let over = 0
  for (let i = 0; i <= 60; i++) {
    const v = easing.value(i / 60)
    over = Math.max(over, v - 1, -v)
  }
  return Math.min(over, 1.5)
})

function draw() {
  const v = easing.value(progress)
  if (moverEl.value) moverEl.value.style.transform = `translateX(${(((margin.value + v) / (1 + 2 * margin.value)) * 100).toFixed(3)}%)`
  const m = markerEl.value
  if (m) {
    const [x0, x1] = domainX.value
    const [y0, y1] = domainY.value
    const x = mode.value === 'spring' ? progress * playDuration.value : x0 + progress * (x1 - x0)
    m.setAttribute('cx', String(px(x)))
    m.setAttribute('cy', String(py(mode.value === 'points' ? y0 + v * (y1 - y0) : v)))
  }
  if (slots.preview) frame.value = { value: v, progress }
}

function step(now: number) {
  const elapsed = Math.max(0, now - startedAt)
  progress = Math.min(1, elapsed / playDuration.value)
  draw()
  if (progress >= 1 && !props.loop) return stop()
  if (elapsed >= playDuration.value + REST) startedAt = now
  raf = requestAnimationFrame(step)
}
/** Plays the preview from the start */
function play() {
  if (typeof window === 'undefined' || props.disabled) return
  cancelAnimationFrame(raf)
  playing.value = true
  startedAt = performance.now()
  progress = 0
  draw()
  raf = requestAnimationFrame(step)
}
/** Stops it where it is */
function stop() {
  cancelAnimationFrame(raf)
  playing.value = false
}
watch([mode, showPreview, () => props.disabled], () => { stop(); progress = 0 })
// At rest it still follows the curve
watch([easing, playDuration, box, domainX, domainY, showPreview], () => { if (!playing.value) draw() }, { flush: 'post' })
onMounted(draw)
onBeforeUnmount(stop)

const curveColor = computed(() => (props.disabled ? 'color-mix(in srgb, var(--color-on-surface) 38%, transparent)' : colorOf(props.color)))

defineExpose({
  /** Plays the preview from the start */
  play,
  /** Stops the preview */
  stop,
  /** The value as a CSS easing: `cubic-bezier()`, or `linear()` for a spring or points (scaled to 0–1) */
  toCss,
  /** The curve's height at `x`: progress 0–1 for an easing or a spring, `xDomain` units for points */
  valueAt: (x: number): number =>
    mode.value === 'points' ? createCurve(points.value, props.interpolation)(x) : easing.value(x),
  /** `points`: adds one at `x` (on the curve unless `y` says otherwise), or in the widest gap; returns its index, or null when it can't */
  addPoint,
  /** `points`: removes one by index */
  removePoint,
})
</script>

<template>
  <div class="m3-curve-editor @container" role="group" :aria-label="label ?? t.curveEditorLabel" :aria-disabled="disabled || undefined">
    <div
      ref="plotEl"
      class="relative w-full shrink-0 select-none rounded-md bg-surface-container-low"
      :class="locked || mode === 'spring' ? '' : mode === 'points' && canAdd ? 'cursor-crosshair' : 'cursor-default'"
      :style="{ height: `${height}px`, '--m3-curve-color': curveColor }"
      dir="ltr"
      data-curve-plot
      @pointerdown="onPlotDown"
      @mousedown="!locked && mode !== 'spring' && $event.preventDefault()"
      @click="onPlotClick"
    >
      <div
        v-if="$slots.backdrop"
        class="pointer-events-none absolute overflow-hidden"
        aria-hidden="true"
        :style="{ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` }"
      >
        <slot name="backdrop" :width="box.width" :height="box.height" />
      </div>

      <svg class="pointer-events-none absolute inset-0 overflow-visible" :width="W" :height="H" aria-hidden="true">
        <defs>
          <clipPath :id="`${id}-clip`"><rect :x="box.left - 2" y="0" :width="box.width + 4" :height="box.top + box.height + 2" /></clipPath>
        </defs>
        <g data-curve-grid>
          <line
            v-for="(x, i) in gridLines.x" :key="`x${i}`"
            :x1="px(x)" :x2="px(x)" :y1="box.top" :y2="box.top + box.height" stroke="var(--color-outline-variant)" stroke-opacity="0.6"
          />
          <line
            v-for="(y, i) in gridLines.y" :key="`y${i}`"
            :x1="box.left" :x2="box.left + box.width" :y1="py(y)" :y2="py(y)"
            :stroke="strong(y) ? 'var(--color-outline)' : 'var(--color-outline-variant)'" :stroke-opacity="strong(y) ? 0.7 : 0.6"
          />
        </g>
        <g v-if="axes" class="fill-on-surface-variant text-label-small">
          <text
            v-for="(x, i) in xTicks" :key="`tx${i}`"
            :x="px(x)" :y="box.top + box.height + 18" :text-anchor="i ? 'end' : 'start'"
          >{{ fmtX(x) }}</text>
          <text
            v-for="(y, i) in yTicks" :key="`ty${i}`"
            :x="box.left - 8" :y="py(y)" text-anchor="end" dominant-baseline="central"
          >{{ fmtY(y) }}</text>
        </g>
        <g fill="none" stroke-linecap="round" stroke-linejoin="round" :clip-path="`url(#${id}-clip)`">
          <path v-if="referencePath" :d="referencePath" stroke="var(--color-outline)" stroke-width="2" stroke-dasharray="4 5" data-curve-reference />
          <template v-if="mode === 'bezier'">
            <line :x1="px(0)" :y1="py(0)" :x2="px(shownHandles[0]!.x)" :y2="py(shownHandles[0]!.y)" stroke="var(--color-outline)" stroke-width="2" />
            <line :x1="px(1)" :y1="py(1)" :x2="px(shownHandles[1]!.x)" :y2="py(shownHandles[1]!.y)" stroke="var(--color-outline)" stroke-width="2" />
          </template>
          <path :d="path" stroke="var(--m3-curve-color)" stroke-width="3" data-curve-path />
        </g>
        <circle v-if="showPreview" v-show="playing" ref="markerEl" r="6" fill="var(--color-tertiary)" stroke="var(--color-surface-container-low)" stroke-width="2" />
      </svg>

      <div
        v-for="(h, i) in handles"
        :key="i"
        :ref="(el) => { handleEls[i] = el as HTMLElement | null }"
        role="slider"
        :tabindex="disabled ? -1 : 0"
        :aria-label="handleName(i)"
        :aria-valuenow="h.x"
        :aria-valuemin="domainX[0]"
        :aria-valuemax="domainX[1]"
        :aria-valuetext="handleText(h)"
        :aria-disabled="disabled || undefined"
        :aria-readonly="readonly || undefined"
        class="m3-curve-handle group absolute flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none"
        :class="[
          locked ? '' : drag?.index === i ? 'cursor-grabbing' : 'cursor-grab',
          selected === i || drag?.index === i ? 'z-[1]' : '',
        ]"
        :style="{ left: `${px(shownHandles[i]!.x)}px`, top: `${py(shownHandles[i]!.y)}px` }"
        :data-selected="selected === i || undefined"
        @focus="onHandleFocus(i)"
        @blur="ring = false"
        @keydown="onKeydown(i, $event)"
      >
        <span
          v-if="!locked"
          class="absolute inset-0 rounded-full bg-(--m3-curve-color) opacity-0 transition-opacity duration-150"
          :class="drag?.index === i ? 'opacity-16!' : 'group-hover:opacity-8'"
        />
        <span
          class="relative size-4 rounded-full border-3 border-(--m3-curve-color) transition-[background-color,scale] duration-150"
          :class="[
            selected === i && mode === 'points' ? 'bg-(--m3-curve-color)' : 'bg-surface-container-low',
            drag?.index === i ? 'scale-125' : '',
            ring && selected === i ? 'outline-solid outline-3 outline-offset-2 outline-secondary' : '',
          ]"
        />
      </div>
    </div>

    <div v-if="showPreview" class="flex items-center gap-3" data-curve-preview>
      <MIconButton
        :icon="playing ? 'stop' : 'play_arrow'"
        :label="playing ? t.curveEditorStop : t.curveEditorPlay"
        variant="tonal"
        :disabled="disabled"
        @click="playing ? stop() : play()"
      />
      <div class="min-w-0 flex-1">
        <slot name="preview" :value="frame.value" :progress="frame.progress" :playing="playing">
          <div class="relative h-10 overflow-hidden rounded-full bg-surface-container-high px-2" dir="ltr" aria-hidden="true">
            <!-- As wide as the dot's way, so moving it by a percentage of itself never needs measuring -->
            <div class="relative h-full" style="width: calc(100% - 24px)">
              <span
                v-for="end in [0, 1]" :key="end"
                class="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-outline-variant"
                :style="{ left: `calc(${((margin + end) / (1 + 2 * margin)) * 100}% + 11px)` }"
              />
              <div ref="moverEl" class="absolute inset-0">
                <span class="absolute start-0 top-1/2 size-6 -translate-y-1/2 rounded-full" :style="{ background: curveColor }" />
              </div>
            </div>
          </div>
        </slot>
      </div>
    </div>

    <div v-if="inputs && mode === 'bezier'" class="grid grid-cols-2 gap-3 @md:grid-cols-4">
      <MNumberField
        v-for="(name, i) in BEZIER_FIELDS"
        :key="name"
        variant="outlined"
        localized
        :stepper="false"
        :label="name"
        :model-value="roundTo(bezier[i]!, 4)"
        :min="i % 2 ? undefined : 0"
        :max="i % 2 ? undefined : 1"
        :step="steps[(i % 2) as 0 | 1]"
        :disabled="locked"
        @update:model-value="setBezier(i, $event === null ? null : roundTo($event, 4))"
      />
    </div>

    <div v-else-if="inputs && mode === 'spring'" class="flex flex-col gap-4">
      <div class="flex items-end gap-4">
        <MSlider
          class="min-w-0 flex-1"
          :label="t.curveEditorDamping"
          :model-value="clamp(spring.dampingRatio, ...DAMPING)"
          :min="DAMPING[0]"
          :max="DAMPING[1]"
          :step="0.05"
          :disabled="locked"
          @update:model-value="setSpring({ dampingRatio: $event as number }, false)"
          @change="finish"
        />
        <MNumberField
          class="w-24 shrink-0"
          variant="outlined"
          label-position="inside"
          localized
          :stepper="false"
          label="ζ"
          :aria-label="t.curveEditorDamping"
          :model-value="roundTo(spring.dampingRatio, 4)"
          :min="0.05"
          :max="2"
          :step="0.05"
          :disabled="locked"
          @update:model-value="$event !== null && setSpring({ dampingRatio: roundTo($event, 4) }, true)"
        />
      </div>
      <div class="flex items-end gap-4">
        <MSlider
          class="min-w-0 flex-1"
          :label="t.curveEditorStiffness"
          :model-value="clamp(spring.stiffness, ...STIFFNESS)"
          :min="STIFFNESS[0]"
          :max="STIFFNESS[1]"
          :step="10"
          :disabled="locked"
          @update:model-value="setSpring({ stiffness: $event as number }, false)"
          @change="finish"
        />
        <MNumberField
          class="w-24 shrink-0"
          variant="outlined"
          label-position="inside"
          localized
          :stepper="false"
          label="k"
          :aria-label="t.curveEditorStiffness"
          :model-value="roundTo(spring.stiffness, 2)"
          :min="1"
          :max="10000"
          :step="10"
          :disabled="locked"
          @update:model-value="$event !== null && setSpring({ stiffness: roundTo($event, 2) }, true)"
        />
      </div>
    </div>

    <div v-else-if="inputs" class="flex items-center gap-2">
      <MNumberField
        class="min-w-0 flex-1"
        variant="outlined"
        localized
        :stepper="false"
        :label="xName"
        :model-value="selectedPoint ? roundTo(selectedPoint.x, 6) : null"
        :step="steps[0]"
        :disabled="locked || !selectedPoint || isEnd(selected!)"
        @update:model-value="$event !== null && setPoint({ x: $event })"
      />
      <MNumberField
        class="min-w-0 flex-1"
        variant="outlined"
        localized
        :stepper="false"
        :label="yName"
        :model-value="selectedPoint ? roundTo(selectedPoint.y, 6) : null"
        :step="steps[1]"
        :disabled="locked || !selectedPoint"
        @update:model-value="$event !== null && setPoint({ y: $event })"
      />
      <MIconButton v-tooltip="t.curveEditorAddPoint" icon="add" :label="t.curveEditorAddPoint" :disabled="!canAdd" @click="addPoint()" />
      <MIconButton v-tooltip="t.curveEditorRemovePoint" icon="delete" :label="t.curveEditorRemovePoint" :disabled="!canRemove(selected)" @click="removeSelected" />
    </div>

    <MCssField
      v-if="showCssField"
      :label="mode === 'bezier' ? 'CSS' : 'CSS linear()'"
      :css="css"
      :parse="mode === 'bezier' && !readonly ? parseCubicBezier : undefined"
      :invalid="t.curveEditorInvalidCss"
      :hint="springText || undefined"
      :disabled="disabled"
      @apply="set($event, true)"
    />

    <div v-if="presetItems.length" role="group" :aria-label="t.curveEditorPresets" class="-m-1 flex gap-2 overflow-x-auto p-1 scrollbar-none @md:flex-wrap">
      <button
        v-for="(p, i) in presetItems"
        :key="i"
        type="button"
        class="flex h-10 shrink-0 items-center gap-2 rounded-sm border pe-3 ps-2 text-label-large outline-none transition-colors duration-150 focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-secondary"
        :class="[
          p.active ? 'border-transparent bg-secondary-container text-on-secondary-container' : 'border-outline-variant text-on-surface-variant',
          locked ? 'cursor-not-allowed opacity-38' : 'cursor-pointer',
          !locked && !p.active ? 'hover:bg-on-surface/8' : '',
        ]"
        :aria-pressed="p.active"
        :disabled="locked"
        @click="applyPreset(p.value)"
      >
        <svg :width="THUMB.width" :height="THUMB.height" class="shrink-0" fill="none" aria-hidden="true">
          <path :d="p.d" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        {{ p.label }}
      </button>
    </div>
  </div>
</template>

<style>
/* Defaults in the base layer so a size or display class on the component wins (see MShape). */
@layer base {
  .m3-curve-editor {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    width: 100%;
    min-width: 0;
  }
}
/* Dragging a handle never scrolls the page; the plot around it still does */
.m3-curve-handle {
  touch-action: none;
}
/* 48px for a finger */
@media (pointer: coarse) {
  .m3-curve-handle::after {
    content: '';
    position: absolute;
    inset: -4px;
  }
}
</style>

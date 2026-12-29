<script lang="ts">
import type { Gradient, GradientStop, GradientType } from '../composables/gradients'

export interface GradientPreset {
  /** Its accessible name and tooltip; without one, "Gradient 1", "Gradient 2"… */
  label?: string
  /** The gradient, or a CSS gradient string */
  value: Gradient | string
}
</script>

<script setup lang="ts">
/**
 * Edits a gradient: color stops on a bar (click to add one, drag to move it past the others, drag it away or press
 * Delete to remove it), each with its color, opacity and exact position; linear, radial or conic, with the angle and
 * the center dragged on a live preview; reverse, even spacing, presets, and the result as CSS, which can be pasted back.
 * The value is a plain `Gradient` object; `gradientToCss`, `parseGradient` and `gradientColorAt` (exported next to it)
 * use it without the component. Its colors are the user's data, so they're the same in every theme and palette. The bar
 * and the preview stay left to right in right-to-left pages, as CSS gradients do. Not an M3 component.
 *
 * Keyboard: Tab goes through the stops; the arrow keys move one (Shift: ten steps), Home / End to the ends, Delete
 * removes it, Enter opens its color. On the preview the arrow keys turn the angle (Shift: 15°) and move the center.
 * Escape cancels a drag.
 *
 * @slot preview Drawn over the preview (a sample heading or button on the gradient): `{ gradient, css }`
 * @slot actions More buttons after the built-in ones: `{ gradient, css }`
 * @event update:modelValue The new gradient, while dragging or picking a color and on every other edit (v-model)
 * @event change The gradient once an edit is done: a drag released, a key pressed, a color settled, a preset. The one to
 *   save or to put in an undo history
 * @event select The stop that got selected (its index in the sorted stops)
 */
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import MColorPicker from './MColorPicker.vue'
import MIconButton from './MIconButton.vue'
import MNumberField from './MNumberField.vue'
import MSegmentedButton from './MSegmentedButton.vue'
import MCssField from './_MCssField.vue'
import { vTooltip } from '../directives/vTooltip'
import { cssColorToHex } from '../composables/_cssColors'
import { defaultColorPresets } from '../composables/_colorUtils'
import { roundTo } from '../composables/curves'
import { distributeGradientStops, gradientAngle, gradientColorAt, gradientToCss, parseGradient, reverseGradient } from '../composables/gradients'
import { useDragPress } from '../composables/_useDragPress'
import { useContentBox } from '../composables/_useContentBox'
import { useEscapeStack } from '../composables/_useEscapeStack'
import type { PopupMode } from '../composables/_usePopupMode'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /** The gradient (v-model): `{ type, angle?, center?, shape?, stops: { color, position }[] }`. Without it the editor keeps its own */
    modelValue?: Gradient
    /** Accessible name; defaults to the locale's "Gradient editor" */
    label?: string
    /** The kinds of gradient to choose from; with one, there's no choice to show */
    types?: GradientType[]
    /** Colors can be see-through (an opacity slider in the color picker) */
    alpha?: boolean
    /** Swatches in the color picker (a brand's colors) */
    colorPresets?: string[]
    /** How the color picker opens: `docked`, `modal`, or `auto` (a dialog on phones) */
    pickerMode?: PopupMode
    /** Ready-made gradients to start from; `false` hides them */
    presets?: GradientPreset[] | false
    /** The live preview, where the angle and the center are dragged */
    preview?: boolean
    /** Height of the preview in px */
    previewHeight?: number
    /** The fields for the angle, the center and the shape */
    inputs?: boolean
    /** The gradient as CSS, to copy, type or paste */
    showCss?: boolean
    /** Percent the stops move by, dragging and with the arrow keys; the position field takes anything */
    step?: number
    /** Fewest stops: at this many none can be removed */
    minStops?: number
    /** Most stops */
    maxStops?: number
    /** Shows the gradient without letting it change */
    readonly?: boolean
    /** Disables everything */
    disabled?: boolean
  }>(),
  {
    types: () => ['linear', 'radial', 'conic'],
    alpha: true,
    colorPresets: () => defaultColorPresets,
    pickerMode: 'auto',
    presets: undefined,
    preview: true,
    previewHeight: 160,
    inputs: true,
    showCss: true,
    step: 1,
    minStops: 2,
    maxStops: 12,
  },
)

const emit = defineEmits<{
  'update:modelValue': [gradient: Gradient]
  change: [gradient: Gradient]
  select: [index: number]
}>()

const t = useLocale()
const locked = computed(() => props.disabled || props.readonly)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// ─── Value ──────────────────────────────────────────────────────────────────────────────────────────────────────
// The stops get an id here, so one keeps its element, focus and selection while it moves past the others. Always
// sorted by position; kept here too, so the editor works without a v-model

interface Item { id: number; stop: GradientStop }
type Base = Omit<Gradient, 'stops'>

let nextId = 0
const toItems = (stops: readonly GradientStop[]): Item[] => stops.map((stop) => ({ id: nextId++, stop: { ...stop } }))
const sortItems = (list: Item[]) => [...list].sort((a, b) => a.stop.position - b.stop.position)

const DEFAULT: Gradient = {
  type: 'linear', angle: 90, stops: [{ color: '#6750a4', position: 0 }, { color: '#ff8a65', position: 100 }],
}

/** A usable gradient whatever came in */
function normalize(g: Gradient | undefined | null): Gradient {
  if (!g || typeof g !== 'object') return DEFAULT
  const stops = (Array.isArray(g.stops) ? g.stops : [])
    .filter((s) => s && typeof s.color === 'string' && Number.isFinite(s.position))
    .sort((a, b) => a.position - b.position)
  return { ...g, type: ['linear', 'radial', 'conic'].includes(g.type) ? g.type : 'linear', stops: stops.length ? stops : DEFAULT.stops }
}
/** What two equal gradients share, whatever order their keys are in */
const signature = (g: Gradient) =>
  JSON.stringify([g.type, g.angle, g.center?.x, g.center?.y, g.shape, g.extent, !!g.repeating, g.stops.map((s) => [s.color, s.position])])

const initial = normalize(props.modelValue)
const { stops: initialStops, ...initialBase } = initial
const base = shallowRef<Base>(initialBase)
const items = shallowRef<Item[]>(toItems(initialStops))

/** Being dragged off the bar: still here in case it comes back, already gone from the value */
const leaving = ref<number | null>(null)
const gradient = computed<Gradient>(() => ({
  ...base.value, stops: items.value.filter((i) => i.id !== leaving.value).map((i) => i.stop),
}))
const css = computed(() => gradientToCss(gradient.value))

const selectedId = ref(items.value[0]!.id)
const selectedIndex = computed(() => items.value.findIndex((i) => i.id === selectedId.value))
const selected = computed(() => items.value[selectedIndex.value])
function select(id: number) {
  if (selectedId.value === id) return
  selectedId.value = id
  emit('select', selectedIndex.value)
}

function load(g: Gradient) {
  const { stops, ...rest } = g
  base.value = rest
  const old = items.value
  // The same number of stops: the same ones, changed from outside
  items.value = stops.length === old.length ? stops.map((stop, i) => ({ id: old[i]!.id, stop: { ...stop } })) : toItems(stops)
  if (selectedIndex.value < 0) selectedId.value = items.value[0]!.id
}

watch(() => props.modelValue, (v) => {
  if (v === undefined) return
  const next = normalize(v)
  if (signature(next) === signature(gradient.value)) return
  load(next)
  published = signature(gradient.value)
}, { deep: true, flush: 'sync' })

/** Plain copies go out, so a consumer that edits what it got can't change what's here */
const snapshot = (): Gradient => {
  const g = gradient.value
  return { ...g, ...(g.center ? { center: { ...g.center } } : {}), stops: g.stops.map((s) => ({ ...s })) }
}
/** What the consumer last got from here, or gave */
let published = signature(gradient.value)
function publish(done: boolean) {
  const now = signature(gradient.value)
  if (now !== published) emit('update:modelValue', snapshot())
  published = now
  if (done) {
    clearTimeout(colorTimer)
    colorTimer = undefined
    emit('change', snapshot())
  }
}

// The color picker says nothing about being done, so a color counts as chosen once it rests
const COLOR_REST = 400
let colorTimer: ReturnType<typeof setTimeout> | undefined
function setColor(color: string) {
  if (locked.value || !selected.value) return
  const id = selected.value.id
  items.value = items.value.map((i) => (i.id === id ? { id, stop: { ...i.stop, color } } : i))
  publish(false)
  clearTimeout(colorTimer)
  colorTimer = setTimeout(() => publish(true), COLOR_REST)
}
onBeforeUnmount(() => { if (colorTimer !== undefined) publish(true) })

function patch(next: Partial<Base>, done = true) {
  if (locked.value) return
  base.value = { ...base.value, ...next }
  publish(done)
}
/** Replaces the whole gradient (a preset, pasted CSS, reverse) */
function replace(g: Gradient) {
  if (locked.value) return
  load(normalize(g))
  publish(true)
}

// ─── Stops ──────────────────────────────────────────────────────────────────────────────────────────────────────
const canAdd = computed(() => !locked.value && items.value.length < props.maxStops)
const canRemove = computed(() => !locked.value && items.value.length > Math.max(1, props.minStops))

function moveStop(id: number, position: number, done: boolean) {
  items.value = sortItems(items.value.map((i) => (i.id === id ? { id, stop: { ...i.stop, position } } : i)))
  publish(done)
}

function insert(position: number, color: string | undefined, done: boolean): number | null {
  if (!canAdd.value) return null
  const at = roundTo(clamp(position, 0, 100), 3)
  const item: Item = { id: nextId++, stop: { color: color ?? gradientColorAt(gradient.value, at), position: at } }
  items.value = sortItems([...items.value, item])
  publish(done)
  select(item.id)
  return item.id
}

/** In the middle of the widest gap */
function widestGap(): number {
  const p = items.value.map((i) => clamp(i.stop.position, 0, 100))
  if (p.length < 2) return p[0] === undefined || p[0] > 50 ? 0 : 100
  let at = 1
  for (let i = 2; i < p.length; i++) if (p[i]! - p[i - 1]! > p[at]! - p[at - 1]!) at = i
  return Math.round((p[at]! + p[at - 1]!) / 2)
}
function addStop(position?: number, color?: string): number | null {
  const id = insert(position ?? widestGap(), color, true)
  return id === null ? null : items.value.findIndex((i) => i.id === id)
}

function remove(id: number): boolean {
  if (!canRemove.value) return false
  const index = items.value.findIndex((i) => i.id === id)
  if (index < 0) return false
  items.value = items.value.filter((i) => i.id !== id)
  if (selectedId.value === id) select(items.value[Math.min(index, items.value.length - 1)]!.id)
  publish(true)
  return true
}

/** The delete button: it may just have disabled itself, which would drop the focus */
function removeSelected() {
  if (remove(selectedId.value) && !canRemove.value) focusStop(selectedId.value)
}

const reverse = () => replace(reverseGradient(gradient.value))
const distribute = () => replace(distributeGradientStops(gradient.value))

// ─── Bar ────────────────────────────────────────────────────────────────────────────────────────────────────────
// The stops travel between the centers of the bar's round ends
const INSET = 20
const along = (position: number) => `calc(${INSET}px + ${roundTo(clamp(position, 0, 100) / 100, 5)} * (100% - ${INSET * 2}px))`
const CHECKER = 'repeating-conic-gradient(#d4d4d4 0 25%, #fff 0 50%) 0 0 / 12px 12px'
const barFill = computed(() => {
  const { stops } = gradient.value
  const list = stops.map((s) => `${s.color} ${along(s.position)}`)
  return `linear-gradient(to right, ${[...list, ...(list.length === 1 ? list : [])].join(', ')}), ${CHECKER}`
})
const swatch = (color: string) => `linear-gradient(${color}, ${color}), repeating-conic-gradient(#d4d4d4 0 25%, #fff 0 50%) 0 0 / 8px 8px`

const rootEl = ref<HTMLElement>()
const barEl = ref<HTMLElement>()
const previewEl = ref<HTMLElement>()
const stopEls = new Map<number, HTMLElement>()

// Elements keep their place in the DOM while one of them has the focus or is dragged (moving an element drops its
// focus); once the focus leaves the bar they go back in order, so Tab follows the gradient
const domOrder = shallowRef<number[]>(items.value.map((i) => i.id))
const inBar = () => !!drag.value || !!barEl.value?.contains(document.activeElement)
watch(items, (list) => {
  const ids = list.map((i) => i.id)
  if (typeof document === 'undefined' || !inBar()) domOrder.value = ids
  else domOrder.value = [...domOrder.value.filter((id) => ids.includes(id)), ...ids.filter((id) => !domOrder.value.includes(id))]
}, { flush: 'sync' })
function onBarFocusOut(e: FocusEvent) {
  if (!drag.value && !barEl.value?.contains(e.relatedTarget as Node | null)) domOrder.value = items.value.map((i) => i.id)
}
const domItems = computed(() => domOrder.value.map((id) => items.value.find((i) => i.id === id)).filter((i): i is Item => !!i))
const numberOf = (id: number) => items.value.findIndex((i) => i.id === id) + 1

// Focus from a press shouldn't draw the ring (browsers take focus from script as :focus-visible)
const ring = ref(false)
let pressing = false
function focusStop(id: number, fromPress = false) {
  nextTick(() => {
    pressing = fromPress
    stopEls.get(id)?.focus({ preventScroll: true })
    pressing = false
  })
}
function onStopFocus(id: number) {
  select(id)
  ring.value = !pressing
}

const quantize = (v: number) => roundTo(clamp(props.step > 0 ? Math.round(v / props.step) * props.step : v, 0, 100), 3)

// ─── Pointer ────────────────────────────────────────────────────────────────────────────────────────────────────
interface Drag {
  kind: 'stop' | 'angle' | 'center'
  id: number
  /** From the pointer to the center of what it grabbed */
  dx: number
  dy: number
  base: Base
  items: Item[]
  selected: number
}
const drag = shallowRef<Drag | null>(null)
/** How far off the bar a stop is let go of */
const AWAY = 48

const press = useDragPress<Drag>(rootEl, {
  activate: (p) => { drag.value = p.data },
  move: (p, e) => {
    const d = p.data
    if (d.kind === 'stop') {
      const r = barEl.value!.getBoundingClientRect()
      const away = Math.max(r.top - e.clientY, e.clientY - r.bottom)
      leaving.value = away > AWAY && canRemove.value ? d.id : null
      moveStop(d.id, quantize(positionAt(e.clientX - d.dx, r)), false)
      return
    }
    const r = previewEl.value!.getBoundingClientRect()
    if (d.kind === 'center') {
      patch({
        center: {
          x: Math.round(clamp(((e.clientX - d.dx - r.left) / r.width) * 100, 0, 100)),
          y: Math.round(clamp(((e.clientY - d.dy - r.top) / r.height) * 100, 0, 100)),
        },
      }, false)
      return
    }
    const c = pivot.value
    const x = e.clientX - r.left - (c.x / 100) * r.width
    const y = e.clientY - r.top - (c.y / 100) * r.height
    if (Math.hypot(x, y) < 4) return
    const degrees = (Math.atan2(x, -y) * 180) / Math.PI
    setAngle(e.shiftKey ? Math.round(degrees / 15) * 15 : Math.round(degrees), false)
  },
  end: (p, commit) => {
    drag.value = null
    const away = leaving.value
    leaving.value = null
    if (!commit) {
      base.value = p.data.base
      items.value = p.data.items
      select(p.data.selected)
      publish(false)
      return
    }
    if (away !== null) {
      remove(away)
      focusStop(selectedId.value, true)
    } else if (signature({ ...p.data.base, stops: p.data.items.map((i) => i.stop) }) !== signature(gradient.value)) {
      publish(true)
    }
  },
})
useEscapeStack(() => !!drag.value, () => press.cancel())
watch(locked, () => press.cancel(), { flush: 'sync' })

const positionAt = (clientX: number, r: DOMRect) => ((clientX - r.left - INSET) / Math.max(1, r.width - INSET * 2)) * 100

function begin(e: PointerEvent, kind: Drag['kind'], id: number, dx: number, dy: number, before: Pick<Drag, 'base' | 'items' | 'selected'>) {
  press.start(e, { kind, id, dx, dy, ...before }, { now: true })
}

let tapToAdd = false
function onBarDown(e: PointerEvent) {
  tapToAdd = false
  if (locked.value || e.button !== 0 || drag.value) return
  const r = barEl.value!.getBoundingClientRect()
  const x = e.clientX - r.left
  const touch = e.pointerType === 'touch'
  const before = { base: base.value, items: items.value, selected: selectedId.value }
  const center = (i: Item) => INSET + (clamp(i.stop.position, 0, 100) / 100) * (r.width - INSET * 2)
  // The nearest stop, since close ones overlap; of several in one place the selected one, else the one on top
  let hit: Item | undefined
  let distance = touch ? 24 : 16
  for (const i of items.value) {
    const d = Math.abs(center(i) - x)
    if (d < distance || (d === distance && hit?.id !== selectedId.value)) {
      hit = i
      distance = d
    }
  }
  let id = hit?.id ?? null
  if (id === null) {
    // A finger may be scrolling the page: only a tap adds
    if (touch) {
      tapToAdd = true
      return
    }
    id = insert(quantize(positionAt(e.clientX, r)), undefined, false)
    if (id === null) return
  }
  select(id)
  ring.value = false
  focusStop(id, true)
  begin(e, 'stop', id, hit ? x - center(hit) : 0, 0, before)
}
function onBarClick(e: MouseEvent) {
  if (!tapToAdd || locked.value) return
  tapToAdd = false
  const id = insert(quantize(positionAt(e.clientX, barEl.value!.getBoundingClientRect())), undefined, true)
  if (id !== null) focusStop(id, true)
}

// ─── Keyboard ───────────────────────────────────────────────────────────────────────────────────────────────────
const colorEl = ref<InstanceType<typeof MColorPicker>>()
function openColor() {
  ;(colorEl.value?.$el as HTMLElement | undefined)?.querySelector<HTMLElement>('button')?.click()
}

function onStopKeydown(id: number, e: KeyboardEvent) {
  if (locked.value || drag.value || e.ctrlKey || e.metaKey || e.altKey) return
  const item = items.value.find((i) => i.id === id)!
  const by = (props.step > 0 ? props.step : 1) * (e.shiftKey ? 10 : 1)
  let position = item.stop.position
  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowUp': position += by; break
    case 'ArrowLeft':
    case 'ArrowDown': position -= by; break
    case 'PageUp': position += by * 10; break
    case 'PageDown': position -= by * 10; break
    case 'Home': position = 0; break
    case 'End': position = 100; break
    case 'Enter': e.preventDefault(); openColor(); return
    case 'Delete':
    case 'Backspace':
      e.preventDefault()
      if (remove(id)) focusStop(selectedId.value)
      return
    default: return
  }
  e.preventDefault()
  ring.value = true
  position = roundTo(clamp(position, 0, 100), 3)
  if (position !== item.stop.position) moveStop(id, position, true)
}

// ─── Angle and center ───────────────────────────────────────────────────────────────────────────────────────────
const angle = computed(() => roundTo(((gradientAngle(gradient.value) % 360) + 360) % 360, 2))
const center = computed(() => ({ x: base.value.center?.x ?? 50, y: base.value.center?.y ?? 50 }))
/** What the angle turns around: a linear gradient's line goes through the middle of the box */
const pivot = computed(() => (base.value.type === 'conic' ? center.value : { x: 50, y: 50 }))
const hasAngle = computed(() => base.value.type !== 'radial')
const hasCenter = computed(() => base.value.type !== 'linear')
const { width: previewWidth, measure } = useContentBox(previewEl, { width: 320, height: props.previewHeight })
watch(() => props.preview, () => nextTick(measure))
/** How far from the pivot the angle's handle is: well inside the box, or closer when a conic center is by an edge */
const reach = computed(() => {
  const a = (angle.value * Math.PI) / 180
  const [dx, dy] = [Math.sin(a), -Math.cos(a)]
  const [w, h] = [previewWidth.value, props.previewHeight]
  const [x, y] = [(pivot.value.x / 100) * w, (pivot.value.y / 100) * h]
  const toX = dx > 1e-6 ? (w - x) / dx : dx < -1e-6 ? -x / dx : Infinity
  const toY = dy > 1e-6 ? (h - y) / dy : dy < -1e-6 ? -y / dy : Infinity
  return roundTo(Math.max(32, Math.min(props.previewHeight / 2 - 28, toX - 16, toY - 16)), 1)
})
const setAngle = (degrees: number, done = true) => patch({ angle: roundTo(((degrees % 360) + 360) % 360, 2) }, done)

function onAngleDown(e: PointerEvent) {
  if (locked.value || e.button !== 0) return
  begin(e, 'angle', -1, 0, 0, { base: base.value, items: items.value, selected: selectedId.value })
}
function onCenterDown(e: PointerEvent) {
  if (locked.value || e.button !== 0) return
  const r = previewEl.value!.getBoundingClientRect()
  begin(e, 'center', -1,
    e.clientX - r.left - (center.value.x / 100) * r.width, e.clientY - r.top - (center.value.y / 100) * r.height,
    { base: base.value, items: items.value, selected: selectedId.value })
}
function onAngleKeydown(e: KeyboardEvent) {
  if (locked.value || drag.value) return
  const by = e.shiftKey ? 15 : 1
  const next = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? angle.value + by
    : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? angle.value - by
      : e.key === 'Home' ? 0 : null
  if (next === null) return
  e.preventDefault()
  setAngle(next)
}
function onCenterKeydown(e: KeyboardEvent) {
  if (locked.value || drag.value) return
  const by = e.shiftKey ? 10 : 1
  const x = e.key === 'ArrowRight' ? by : e.key === 'ArrowLeft' ? -by : 0
  const y = e.key === 'ArrowDown' ? by : e.key === 'ArrowUp' ? -by : 0
  if (!x && !y) return
  e.preventDefault()
  setCenter({ x: center.value.x + x, y: center.value.y + y })
}
function setCenter(c: { x: number; y: number }) {
  patch({ center: { x: roundTo(clamp(c.x, 0, 100), 2), y: roundTo(clamp(c.y, 0, 100), 2) } })
}

const percent = computed(() => new Intl.NumberFormat(t.lang, { style: 'percent', maximumFractionDigits: 1 }))
const pct = (v: number) => percent.value.format(v / 100)
const stopText = (s: GradientStop) =>
  t.gradientEditorStopValue.replace('{color}', () => cssColorToHex(s.color) ?? s.color).replace('{position}', pct(s.position))

const typeOptions = computed(() => {
  const labels: Record<GradientType, string> = { linear: t.gradientEditorLinear, radial: t.gradientEditorRadial, conic: t.gradientEditorConic }
  return props.types.map((value) => ({ value, label: labels[value], disabled: locked.value }))
})
const shapeOptions = computed(() => [
  { value: 'ellipse' as const, label: t.gradientEditorEllipse, disabled: locked.value },
  { value: 'circle' as const, label: t.gradientEditorCircle, disabled: locked.value },
])

// ─── CSS and presets ────────────────────────────────────────────────────────────────────────────────────────────
function parse(text: string): Gradient | null {
  const g = parseGradient(text)
  return g && props.types.includes(g.type) ? g : null
}

const PRESETS: Gradient[] = [
  { type: 'linear', angle: 135, stops: [{ color: '#6750a4', position: 0 }, { color: '#efb8c8', position: 100 }] },
  { type: 'linear', angle: 90, stops: [{ color: '#ff512f', position: 0 }, { color: '#f9d423', position: 100 }] },
  { type: 'linear', angle: 180, stops: [{ color: '#0f2027', position: 0 }, { color: '#2c5364', position: 55 }, { color: '#f4a261', position: 100 }] },
  { type: 'linear', angle: 135, stops: [{ color: '#11998e', position: 0 }, { color: '#a8ff78', position: 100 }] },
  { type: 'linear', angle: 180, stops: [{ color: '#00000000', position: 0 }, { color: '#000000cc', position: 100 }] },
  { type: 'radial', shape: 'circle', center: { x: 30, y: 30 }, stops: [{ color: '#c2e9fb', position: 0 }, { color: '#5b6ee1', position: 100 }] },
  { type: 'conic', angle: 0, center: { x: 50, y: 50 }, stops: [{ color: '#f44336', position: 0 }, { color: '#ffeb3b', position: 25 }, { color: '#4caf50', position: 50 }, { color: '#2196f3', position: 75 }, { color: '#f44336', position: 100 }] },
]
const presetItems = computed(() => {
  if (props.presets === false) return []
  const list: GradientPreset[] = props.presets ?? PRESETS.map((value) => ({ value }))
  const now = signature(gradient.value)
  return list
    .map(({ label, value }) => ({ label, value: typeof value === 'string' ? parseGradient(value) : normalize(value) }))
    .filter((p): p is { label: string | undefined; value: Gradient } => !!p.value && props.types.includes(p.value.type))
    .map((p, i) => ({
      label: p.label ?? t.gradientEditorPreset.replace('{n}', String(i + 1)),
      value: p.value, css: gradientToCss(p.value), active: signature(p.value) === now,
    }))
})

defineExpose({
  /** Adds a stop at `position` (0–100; the widest gap by default) with `color` (by default the gradient's color there); its index, or null at `maxStops` */
  addStop,
  /** Removes a stop by its index in the sorted stops; false when `minStops` doesn't allow it */
  removeStop: (index: number): boolean => { const i = items.value[index]; return !!i && remove(i.id) },
  /** Selects a stop by its index */
  selectStop: (index: number) => { const i = items.value[index]; if (i) select(i.id) },
  /** Turns the colors around */
  reverse,
  /** Spaces the stops evenly from 0 to 100 */
  distribute,
  /** The gradient as a CSS `background` value */
  toCss: () => css.value,
})
</script>

<template>
  <div ref="rootEl" class="m3-gradient-editor @container" role="group" :aria-label="label ?? t.gradientEditorLabel" :aria-disabled="disabled || undefined">
    <div
      v-if="preview"
      ref="previewEl"
      dir="ltr"
      class="m3-gradient-edge relative w-full shrink-0 select-none rounded-md"
      :style="{ height: `${previewHeight}px`, background: `${css}, ${CHECKER}` }"
      data-gradient-preview
    >
      <div v-if="$slots.preview" class="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <slot name="preview" :gradient="gradient" :css="css" />
      </div>
      <template v-if="hasAngle">
        <!-- Turned as a whole: the line and the handle at its end -->
        <div
          class="pointer-events-none absolute size-0"
          :style="{ left: `${pivot.x}%`, top: `${pivot.y}%`, rotate: `${angle}deg` }"
        >
          <span class="m3-gradient-line absolute bottom-0 w-0.5 -translate-x-1/2 bg-white" :style="{ height: `${reach}px` }" />
          <div
            role="slider"
            :tabindex="disabled ? -1 : 0"
            :aria-label="t.gradientEditorAngle"
            :aria-valuenow="angle"
            aria-valuemin="0"
            aria-valuemax="360"
            :aria-valuetext="`${angle}°`"
            :aria-disabled="disabled || undefined"
            :aria-readonly="readonly || undefined"
            class="m3-gradient-handle group pointer-events-auto absolute flex size-10 -translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full outline-none"
            :class="locked ? '' : drag?.kind === 'angle' ? 'cursor-grabbing' : 'cursor-grab'"
            :style="{ bottom: `${reach}px` }"
            data-gradient-angle
            @pointerdown="onAngleDown"
            @keydown="onAngleKeydown"
          >
            <span class="m3-gradient-thumb size-4 rounded-full bg-white group-focus-visible:outline-solid group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary" />
          </div>
        </div>
      </template>
      <div
        v-if="hasCenter"
        role="slider"
        :tabindex="disabled ? -1 : 0"
        :aria-label="t.gradientEditorCenter"
        :aria-valuenow="center.x"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuetext="`${pct(center.x)}, ${pct(center.y)}`"
        :aria-disabled="disabled || undefined"
        :aria-readonly="readonly || undefined"
        class="m3-gradient-handle group absolute flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none"
        :class="locked ? '' : drag?.kind === 'center' ? 'cursor-grabbing' : 'cursor-move'"
        :style="{ left: `${center.x}%`, top: `${center.y}%` }"
        data-gradient-center
        @pointerdown="onCenterDown"
        @keydown="onCenterKeydown"
      >
        <span class="m3-gradient-thumb size-5 rounded-full border-3 border-white group-focus-visible:outline-solid group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary" />
      </div>
      <!-- A linear gradient's line turns around the middle -->
      <span v-else class="m3-gradient-thumb pointer-events-none absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <MSegmentedButton
        v-if="types.length > 1"
        :aria-label="t.gradientEditorType"
        :model-value="base.type"
        :options="typeOptions"
        density="comfortable"
        @update:model-value="patch({ type: $event })"
      />
      <div class="ms-auto flex items-center">
        <MIconButton v-tooltip="t.gradientEditorAddStop" icon="add" :label="t.gradientEditorAddStop" :disabled="!canAdd" @click="addStop()" />
        <MIconButton v-tooltip="t.gradientEditorRemoveStop" icon="delete" :label="t.gradientEditorRemoveStop" :disabled="!canRemove" @click="removeSelected" />
        <MIconButton v-tooltip="t.gradientEditorReverse" icon="swap_horiz" :label="t.gradientEditorReverse" :disabled="locked" @click="reverse" />
        <MIconButton v-tooltip="t.gradientEditorDistribute" icon="horizontal_distribute" :label="t.gradientEditorDistribute" :disabled="locked || items.length < 3" @click="distribute" />
        <slot name="actions" :gradient="gradient" :css="css" />
      </div>
    </div>

    <div
      ref="barEl"
      dir="ltr"
      class="m3-gradient-edge relative h-10 w-full shrink-0 select-none rounded-full"
      :class="[canAdd ? 'cursor-copy' : '', disabled ? 'opacity-38' : '']"
      :style="{ background: barFill }"
      data-gradient-bar
      @pointerdown="onBarDown"
      @mousedown="!locked && $event.preventDefault()"
      @click="onBarClick"
      @focusout="onBarFocusOut"
    >
      <div
        v-for="item in domItems"
        :key="item.id"
        :ref="(el) => { el ? stopEls.set(item.id, el as HTMLElement) : stopEls.delete(item.id) }"
        role="slider"
        :tabindex="disabled ? -1 : 0"
        :aria-label="t.gradientEditorStop.replace('{n}', String(numberOf(item.id)))"
        :aria-valuenow="item.stop.position"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuetext="stopText(item.stop)"
        :aria-disabled="disabled || undefined"
        :aria-readonly="readonly || undefined"
        class="m3-gradient-handle absolute top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none"
        :class="[
          locked ? '' : drag?.id === item.id ? 'cursor-grabbing' : 'cursor-grab',
          selectedId === item.id ? 'z-[1]' : '',
        ]"
        :style="{ left: along(item.stop.position) }"
        :data-selected="selectedId === item.id || undefined"
        data-gradient-stop
        @focus="onStopFocus(item.id)"
        @blur="ring = false"
        @keydown="onStopKeydown(item.id, $event)"
        @dblclick="!locked && openColor()"
      >
        <span
          class="m3-gradient-thumb rounded-full border-3 border-white transition-[width,height,opacity,translate] duration-150 motion-reduce:transition-none"
          :class="[
            selectedId === item.id ? 'size-9' : 'size-6',
            leaving === item.id ? 'translate-y-6 opacity-38' : '',
            ring && selectedId === item.id ? 'outline-solid outline-3 outline-offset-2 outline-secondary' : '',
          ]"
          :style="{ background: swatch(item.stop.color) }"
        />
      </div>
    </div>

    <div v-if="selected" class="flex items-start gap-3">
      <MColorPicker
        ref="colorEl"
        class="min-w-0 flex-1"
        :label="t.gradientEditorColor"
        :model-value="cssColorToHex(selected.stop.color) ?? selected.stop.color"
        :alpha="alpha"
        :presets="colorPresets"
        :mode="pickerMode"
        :disabled="locked"
        @update:model-value="setColor"
      />
      <MNumberField
        class="w-28 shrink-0"
        variant="outlined"
        localized
        :stepper="false"
        suffix="%"
        :label="t.gradientEditorPosition"
        :model-value="roundTo(selected.stop.position, 2)"
        :min="0"
        :max="100"
        :step="step"
        :disabled="locked"
        @update:model-value="$event !== null && moveStop(selected.id, roundTo($event, 3), true)"
      />
    </div>

    <div v-if="inputs" class="flex flex-wrap items-center gap-3">
      <MNumberField
        v-if="hasAngle"
        class="min-w-24 flex-1"
        variant="outlined"
        localized
        :stepper="false"
        suffix="°"
        :label="t.gradientEditorAngle"
        :model-value="angle"
        :disabled="locked"
        @update:model-value="$event !== null && setAngle($event)"
      />
      <template v-if="hasCenter">
        <MNumberField
          v-for="axis in (['x', 'y'] as const)"
          :key="axis"
          class="min-w-24 flex-1"
          variant="outlined"
          localized
          :stepper="false"
          suffix="%"
          :label="`${t.gradientEditorCenter} ${axis.toUpperCase()}`"
          :model-value="center[axis]"
          :min="0"
          :max="100"
          :disabled="locked"
          @update:model-value="$event !== null && setCenter({ ...center, [axis]: $event })"
        />
      </template>
      <MSegmentedButton
        v-if="base.type === 'radial'"
        :aria-label="t.gradientEditorShape"
        :model-value="base.shape ?? 'ellipse'"
        :options="shapeOptions"
        density="comfortable"
        @update:model-value="patch({ shape: $event })"
      />
    </div>

    <MCssField
      v-if="showCss"
      label="CSS"
      :css="css"
      :parse="readonly ? undefined : parse"
      :invalid="t.gradientEditorInvalidCss"
      :disabled="disabled"
      @apply="replace"
    />

    <div v-if="presetItems.length" role="group" :aria-label="t.gradientEditorPresets" class="flex flex-wrap gap-2">
      <button
        v-for="(p, i) in presetItems"
        :key="i"
        v-tooltip="p.label"
        type="button"
        class="m3-gradient-edge m3-gradient-preset size-10 outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
        :class="[p.active ? 'm3-gradient-preset-active' : '', locked ? 'cursor-not-allowed opacity-38' : 'cursor-pointer']"
        :style="{ background: `${p.css}, ${CHECKER}` }"
        :aria-label="p.label"
        :aria-pressed="p.active"
        :disabled="locked"
        @click="replace(p.value)"
      />
    </div>
  </div>
</template>

<style>
/* Defaults in the base layer so a size or display class on the component wins (see MShape). */
@layer base {
  .m3-gradient-editor {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    width: 100%;
    min-width: 0;
  }
}
/* A hairline, so a white gradient shows on a light surface and a black one on a dark one */
.m3-gradient-edge {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-on-surface) 12%, transparent);
}
/* White with a dark edge: it has to read on any color, in either scheme */
.m3-gradient-thumb {
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.25), 0 1px 3px 1px rgb(0 0 0 / 0.25);
}
.m3-gradient-line {
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.25);
}
.m3-gradient-handle {
  touch-action: none;
}
/* 48px for a finger */
@media (pointer: coarse) {
  .m3-gradient-handle::after {
    content: '';
    position: absolute;
    inset: -4px;
  }
}
/* The color picker's swatches: rounded squares that turn round when chosen */
.m3-gradient-preset {
  border-radius: 30%;
  transition: border-radius 250ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-gradient-preset-active {
  border-radius: 50%;
}
@media (prefers-reduced-motion: reduce) {
  .m3-gradient-preset {
    transition: none;
  }
}
</style>

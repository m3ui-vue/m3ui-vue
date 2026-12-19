<script lang="ts">
/** An option of MScrollField's `items`: an object with a separate label (plain strings/numbers work too) */
export interface ScrollFieldItem<V extends string | number = string | number> {
  /** What v-model receives when this item is centered */
  value: V
  /** Text shown on the wheel and announced by screen readers (defaults to `String(value)`) */
  label?: string
}
</script>

<script setup lang="ts" generic="V extends string | number = number">
/**
 * An endless wheel to pick a number or option by scrolling (M3 Expressive's ScrollField, a port of Compose's
 * `ScrollField`): the centered item is the selected one. Drag, flick, use the mouse wheel, the arrow keys, or
 * click an item. Put two side by side for a time (hours and minutes), or for an amount and its unit.
 *
 * Three ways to say what it holds: `count` (v-model is the index, as in Compose), `items` (strings, numbers or
 * `{ value, label }`; v-model is the item's value) or `min` + `max` (+ `step`; v-model is the number, decimals
 * allowed, shown with `Intl.NumberFormat`).
 *
 * @slot item Custom content for each item, instead of the formatted text. Receives `{ index, value, label, selected }`.
 * @event update:modelValue Emitted with the centered item's value (its index with `count`), as it changes while scrolling
 */
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { splineFling } from '../composables/_useAppBarDrag'
import { shouldReduceMotion, type SpringSpec } from '../composables/motion'

const props = withDefaults(defineProps<{
  /** The selected item (v-model): its index with `count`, its value with `items`, the number with `min`/`max` */
  modelValue: V
  /** Number of items; v-model is the index, 0 to count - 1. Not needed with `items` or `min`/`max` */
  count?: number
  /** The options: strings, numbers or `{ value, label }`. v-model is the selected item's value */
  items?: (V | ScrollFieldItem<V>)[]
  /** With `max`, a numeric range: v-model is the number itself (min, min + step, …, max) */
  min?: number
  /** Last value of the numeric range (included when it falls on a step) */
  max?: number
  /** Distance between values of the numeric range; its decimals set the decimals shown (0.1 → one) */
  step?: number
  /** `Intl.NumberFormat` options for the numeric range (grouping is off unless set, as in Compose's samples) */
  formatOptions?: Intl.NumberFormatOptions
  /**
   * Accessible name of the field. Include the range when it isn't obvious ("Select year between 2000 and
   * 2025"): the wheel wraps, so screen readers can't tell where it ends.
   */
  label?: string
  /**
   * Text for each item (also what screen readers announce); gets the index and the value. Defaults to the index
   * with at least 2 digits (`count`), the item's label (`items`) or the localized number (`min`/`max`).
   */
  format?: (index: number, value: V) => string
  /**
   * A unit shown after the wheel, fixed in the middle ("kg"), and added to what screen readers announce. Plus:
   * Compose's units sample puts a second wheel of units beside the amount instead (use `items` for that)
   */
  suffix?: string
  /**
   * The wheel wraps around after the last item, as Compose's always does. Set false for a list that stops at its
   * first and last items (short lists like units, where an endless 2-item wheel repeats itself). Plus
   */
  wrap?: boolean
  /** Height in px. The default 120 (ScrollFieldDefaults.ScrollFieldHeight) shows the selected item with its neighbors cut off; taller shows more */
  height?: number
  /** Distance between the centers of adjacent items in px. The default 52 (ScrollFieldDefaults.ItemHeight) leaves a 16px gap between them; 200 / 3 gives the pre-1.10 spacing */
  itemHeight?: number
  /** Disables the field */
  disabled?: boolean
  /**
   * The selected item's emphasis overshoots: it grows past its selected size and settles back, on Compose's
   * `ScrollFieldDefaults.overshootSelectionAnimationSpec` (spring, damping 0.4, StiffnessMediumLow), instead of the
   * default FastSpatial spring
   */
  overshoot?: boolean
  /**
   * How many items a fling can travel at most (Compose's `ScrollFieldDefaults.flingBehavior(maxFlingItems)`,
   * `PagerSnapDistance.atMost`). The default 1 moves a flick on by one item; a bigger number lets a fast flick spin
   * the wheel through several, as far as Android's spline decay would carry it
   */
  maxFlingItems?: number
  /**
   * The spring that settles the wheel on an item after a drag or fling (Compose's `snapAnimationSpec`). Default
   * `{ stiffness: 400, dampingRatio: 1 }` (StiffnessMediumLow); `{ stiffness: 200 }` (StiffnessLow) is
   * `FlingScrollFieldSample`'s slower settle
   */
  snapSpring?: Partial<SpringSpec>
}>(), {
  maxFlingItems: 1,
  count: 0,
  step: 1,
  wrap: true,
  height: 120,
  itemHeight: 52,
  disabled: false,
})

const emit = defineEmits<{ 'update:modelValue': [V] }>()
const slots = defineSlots<{ item?: (props: { index: number; value: V; label: string; selected: boolean }) => unknown }>()
const custom = computed(() => !!slots.item)
const locale = useLocale()

// ── What the wheel holds: index ↔ value ↔ label ─────────────────────────────────────────────────
const mode = computed<'items' | 'range' | 'count'>(() =>
  props.items ? 'items' : props.min !== undefined && props.max !== undefined ? 'range' : 'count')

function decimals(x: number) {
  const s = String(x)
  const exp = s.match(/e-(\d+)$/)
  if (exp) return Number(exp[1])
  const dot = s.indexOf('.')
  return dot < 0 ? 0 : s.length - dot - 1
}
const rangeDecimals = computed(() => Math.max(decimals(props.step), decimals(props.min ?? 0)))

const n = computed(() => {
  if (mode.value === 'items') return props.items!.length
  if (mode.value === 'range') {
    if (!(props.step > 0) || props.max! < props.min!) return 0
    return Math.floor((props.max! - props.min!) / props.step + 1e-9) + 1
  }
  return Math.max(0, Math.floor(props.count))
})

const isObject = (it: unknown): it is ScrollFieldItem<V> => typeof it === 'object' && it !== null

function valueAt(i: number): V {
  if (mode.value === 'items') {
    const it = props.items![i]!
    return isObject(it) ? it.value : it
  }
  if (mode.value === 'range') return Number((props.min! + i * props.step).toFixed(rangeDecimals.value)) as V
  return i as V
}

function indexOf(v: V): number {
  if (mode.value === 'items') return props.items!.findIndex((it) => (isObject(it) ? it.value : it) === v)
  if (mode.value === 'range') {
    const i = Math.round((Number(v) - props.min!) / props.step)
    return i >= 0 && i < n.value ? i : -1
  }
  return Number(v)
}

const numberFormat = computed(() => {
  const opts: Intl.NumberFormatOptions = {
    useGrouping: false,
    minimumFractionDigits: rangeDecimals.value,
    maximumFractionDigits: rangeDecimals.value,
    ...props.formatOptions,
  }
  try {
    return new Intl.NumberFormat(locale.lang, opts)
  } catch {
    return new Intl.NumberFormat('en', opts)
  }
})

function labelAt(i: number): string {
  const v = valueAt(i)
  if (props.format) return props.format(i, v)
  if (mode.value === 'items') {
    const it = props.items![i]!
    return isObject(it) ? (it.label ?? String(it.value)) : String(it)
  }
  if (mode.value === 'range') return numberFormat.value.format(v as number)
  return String(i).padStart(2, '0')
}

// Pager pages are a fixed itemHeight (PageSize.Fixed), whatever the field's own height
const item = () => props.itemHeight
// PagerDefaults: the snap after a fling is spring(StiffnessMediumLow); animateScrollToPage uses spring()
const SNAP = { stiffness: 400, dampingRatio: 1 }
const SCROLL_TO = { stiffness: 1500, dampingRatio: 1 }
// Item text emphasis: MotionScheme.fastSpatialSpec() (Standard)
const EMPHASIS = { stiffness: 1400, dampingRatio: 0.9 }
// ScrollFieldDefaults.overshootSelectionAnimationSpec: spring(dampingRatio = 0.4f, stiffness = StiffnessMediumLow)
const OVERSHOOT = { stiffness: 400, dampingRatio: 0.4 }
// PagerDefaults' snapVelocityThreshold (400dp/s)
const FLING_VELOCITY = 400

const mod = (k: number) => ((k % n.value) + n.value) % n.value
// A bounded wheel (wrap off) has pages 0 … n - 1 only; an endless one, every page
const clampPage = (p: number) => (props.wrap || n.value <= 0 ? p : Math.max(0, Math.min(n.value - 1, p)))
const inRange = (p: number) => n.value > 0 && (props.wrap || (p >= 0 && p < n.value))

// ── Position (in items, not wrapped) ──────────────────────────────────────────────────────────
const initialIndex = n.value > 0 ? indexOf(props.modelValue) : -1
let pos = initialIndex >= 0 ? mod(initialIndex) : 0
let vel = 0
let target: number | null = null
let spec = SNAP
const selectedPage = ref(Math.round(pos))
const range = computed(() => Math.ceil(props.height / 2 / item()) + 1)
const pages = shallowRef<number[]>([])

function updatePages() {
  const base = Math.round(pos)
  if (pages.value[range.value] === base) return
  pages.value = Array.from({ length: range.value * 2 + 1 }, (_, i) => base - range.value + i)
}
updatePages()

// ── Per-item emphasis (0 → 1 as an item becomes the selected one) ───────────────────────────────
const emphasis = new Map<number, { f: number; v: number }>()
const itemEls = new Map<number, HTMLElement>()

function setItemEl(page: number, el: unknown) {
  if (el instanceof HTMLElement) itemEls.set(page, el)
  else itemEls.delete(page)
}

function write() {
  const center = props.height / 2 - item() / 2
  for (const [page, el] of itemEls) {
    el.style.transform = `translateY(${center + (page - pos) * item()}px)`
    if (custom.value) continue
    const f = emphasis.get(page)?.f ?? (page === selectedPage.value ? 1 : 0)
    const text = el.firstElementChild as HTMLElement | null
    if (!text) continue
    // displayMedium (45/52, regular) → displayLargeEmphasized (57/64, medium). The style lerp is only held at 0 from
    // below (ScrollFieldDefaults.Item's coerceAtLeast), so an overshooting spring grows it past the selected size;
    // the color lerp clamps to 0..1, as Compose's Color lerp does
    const fs = Math.max(0, f)
    const fc = Math.min(1, fs)
    text.style.fontSize = `${45 + 12 * fs}px`
    text.style.lineHeight = `${52 + 12 * fs}px`
    text.style.fontWeight = String(Math.round(400 + 100 * fs))
    text.style.letterSpacing = '0'
    text.style.color = props.disabled
      ? ''
      : `color-mix(in srgb, var(--color-on-surface) ${Math.round(fc * 100)}%, var(--color-outline))`
  }
}

// ── Animation loop ──────────────────────────────────────────────────────────────────────────────
let raf = 0
let last = 0
let dragging = false
// The value this wheel itself last emitted: v-model hands it back while the wheel is still moving
let lastEmitted: V | null = null

function setSelected() {
  const page = Math.round(pos)
  if (page === selectedPage.value) return
  selectedPage.value = page
  updatePages()
  if (n.value > 0) {
    lastEmitted = valueAt(mod(page))
    emit('update:modelValue', lastEmitted)
  }
}

function frame(now: number) {
  let dt = Math.min((now - last) / 1000, 1 / 30)
  last = now
  let busy = false
  while (dt > 0) {
    const h = Math.min(dt, 0.004)
    dt -= h
    if (target !== null && !dragging) {
      const c = 2 * spec.dampingRatio * Math.sqrt(spec.stiffness)
      vel += (-spec.stiffness * (pos - target) - c * vel) * h
      pos += vel * h
    }
    for (const [page, e] of emphasis) {
      const goal = page === selectedPage.value ? 1 : 0
      const em = props.overshoot ? OVERSHOOT : EMPHASIS
      const c = 2 * em.dampingRatio * Math.sqrt(em.stiffness)
      e.v += (-em.stiffness * (e.f - goal) - c * e.v) * h
      e.f += e.v * h
    }
  }
  if (target !== null && !dragging) {
    if (Math.abs(pos - target) < 0.001 && Math.abs(vel) < 0.01) {
      pos = target
      vel = 0
      target = null
    } else busy = true
  }
  for (const [page, e] of emphasis) {
    const goal = page === selectedPage.value ? 1 : 0
    if (Math.abs(e.f - goal) < 0.002 && Math.abs(e.v) < 0.01) {
      e.f = goal
      e.v = 0
      if (goal === 0) emphasis.delete(page)
    } else busy = true
  }
  setSelected()
  write()
  raf = busy || dragging ? requestAnimationFrame(frame) : 0
}

function kick() {
  if (raf) return
  last = performance.now()
  raf = requestAnimationFrame(frame)
}

// `release`: the snap after a finger's drag, which plays even with reduced motion; clicks, wheel, keys and v-model jump
function animateTo(page: number, s = SCROLL_TO, release = false) {
  if (!release && shouldReduceMotion()) {
    cancelAnimationFrame(raf)
    raf = 0
    pos = clampPage(page)
    target = null
    vel = 0
    setSelected()
    write()
    return
  }
  target = clampPage(page)
  spec = s
  kick()
}

// To an index: an endless wheel takes the short way around, a bounded one goes straight there
function animateToIndex(index: number) {
  const current = target ?? Math.round(pos)
  let d = index - mod(current)
  if (props.wrap) {
    if (d > n.value / 2) d -= n.value
    if (d < -n.value / 2) d += n.value
  }
  if (d !== 0) animateTo(current + d)
}

watch(selectedPage, (page, prev) => {
  if (shouldReduceMotion()) {
    emphasis.clear()
    write()
    return
  }
  // Both the item leaving and the one arriving animate their emphasis
  if (!emphasis.has(prev)) emphasis.set(prev, { f: 1, v: 0 })
  if (!emphasis.has(page)) emphasis.set(page, { f: 0, v: 0 })
  kick()
})

// Outside changes take the short way around the wheel
watch(() => props.modelValue, (v) => {
  // Our own value coming back through v-model mid-fling isn't an outside change. Treating it as one
  // retargeted the snap toward an item the wheel had already passed, and on a short wheel (4 items)
  // the shortest-way-around math flipped the target back and forth forever.
  if (n.value <= 0 || v === lastEmitted) return
  const index = indexOf(v)
  if (index >= 0) animateToIndex(index)
})

// Switching wrap on or off lands on the same item as a page of the new kind
watch(() => props.wrap, () => {
  if (n.value <= 0) return
  pos = mod(Math.round(target ?? pos))
  target = null
  vel = 0
  emphasis.clear()
  selectedPage.value = pos
  updatePages()
  nextTick(write)
})
// A bounded list that got shorter than its selected item moves back to its new last one
watch(n, (count) => {
  if (!props.wrap && count > 0 && Math.round(target ?? pos) > count - 1) animateTo(count - 1)
})

watch(pages, () => nextTick(write))
watch(() => [props.height, props.itemHeight, props.disabled], () => { updatePages(); nextTick(write) })

// ── Pointer ─────────────────────────────────────────────────────────────────────────────────────
const rootEl = ref<HTMLElement>()
let startY = 0
let startPos = 0
let moved = false
let samples: { t: number; y: number }[] = []

function onPointerDown(e: PointerEvent) {
  if (props.disabled || e.button !== 0) return
  rootEl.value?.setPointerCapture?.(e.pointerId)
  dragging = true
  moved = false
  startY = e.clientY
  startPos = pos
  target = null
  vel = 0
  samples = [{ t: e.timeStamp, y: e.clientY }]
  kick()
}

function onPointerMove(e: PointerEvent) {
  if (!dragging) return
  if (Math.abs(e.clientY - startY) > 4) moved = true
  const p = startPos - (e.clientY - startY) / item()
  pos = props.wrap || n.value <= 0 ? p : Math.max(0, Math.min(n.value - 1, p))
  samples.push({ t: e.timeStamp, y: e.clientY })
  samples = samples.filter((s) => e.timeStamp - s.t < 100)
}

function onPointerUp(e: PointerEvent) {
  if (!dragging) return
  dragging = false
  if (!moved) {
    // A click scrolls the clicked item to the center
    const rect = rootEl.value!.getBoundingClientRect()
    animateTo(Math.round(pos + (e.clientY - rect.top - props.height / 2) / item()))
    return
  }
  // VelocityTracker: the last 100ms of movement, none if the pointer had stopped for 40ms before release
  const recent = samples.filter((s) => e.timeStamp - s.t < 100)
  const first = recent[0]
  const lastSample = recent[recent.length - 1]
  const dt = first && lastSample && e.timeStamp - lastSample.t <= 40 ? (lastSample.t - first.t) / 1000 : 0
  const vy = dt > 0 ? (lastSample!.y - first!.y) / dt : 0
  vel = -vy / item()
  // PagerSnapDistance.atMost(maxFlingItems): a fling goes as far as the spline decay would carry it, at least
  // on to the next item in its direction and at most maxFlingItems from where the gesture started
  let page: number
  if (Math.abs(vy) > FLING_VELOCITY) {
    const next = vy < 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1
    const max = Math.max(1, Math.floor(props.maxFlingItems))
    const start = Math.round(startPos)
    const decayed = Math.round(pos + splineFling(-vy).distance / item())
    page = vy < 0 ? Math.max(next, Math.min(decayed, start + max)) : Math.min(next, Math.max(decayed, start - max))
  } else page = Math.round(pos)
  animateTo(page, { ...SNAP, ...props.snapSpring }, true)
}

// ── Wheel and keys ──────────────────────────────────────────────────────────────────────────────
let wheelAcc = 0
function onWheel(e: WheelEvent) {
  if (props.disabled) return
  e.preventDefault()
  wheelAcc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
  const steps = Math.trunc(wheelAcc / 40)
  if (!steps) return
  wheelAcc -= steps * 40
  animateTo((target ?? Math.round(pos)) + steps)
}

function onKeydown(e: KeyboardEvent) {
  if (props.disabled || n.value <= 0) return
  // Compose handles Up/Down; Home/End (first/last item, as any ARIA slider) are a plus
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    animateToIndex(e.key === 'Home' ? 0 : n.value - 1)
    return
  }
  const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  e.preventDefault()
  animateTo((target ?? Math.round(pos)) + step)
}

onMounted(() => {
  rootEl.value?.addEventListener('wheel', onWheel, { passive: false })
  write()
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  rootEl.value?.removeEventListener('wheel', onWheel)
})

const selectedIndex = computed(() => (n.value > 0 ? mod(selectedPage.value) : 0))
const valueText = computed(() => {
  if (n.value <= 0) return undefined
  const text = labelAt(selectedIndex.value)
  return props.suffix ? `${text} ${props.suffix}` : text
})
// A numeric range reports its own numbers; the other kinds, the index (as Compose's range info does)
const ariaNow = computed(() => (mode.value === 'range' && n.value > 0 ? valueAt(selectedIndex.value) : selectedIndex.value))
const ariaMin = computed(() => (mode.value === 'range' ? props.min : 0))
const ariaMax = computed(() =>
  mode.value === 'range' && n.value > 0 ? valueAt(n.value - 1) : Math.max(n.value - 1, 0))
// The widest label sets the width: of the first and last for numbers, of every option for items
const sizer = computed(() => {
  if (n.value <= 0) return ''
  if (mode.value === 'items') {
    let widest = ''
    for (let i = 0; i < n.value; i++) {
      const l = labelAt(i)
      if (l.length > widest.length) widest = l
    }
    return widest
  }
  const a = labelAt(0)
  const b = labelAt(n.value - 1)
  return a.length >= b.length ? a : b
})
</script>

<template>
  <div
    ref="rootEl"
    role="slider"
    :tabindex="disabled ? -1 : 0"
    :aria-label="label"
    :aria-valuenow="ariaNow"
    :aria-valuemin="ariaMin"
    :aria-valuemax="ariaMax"
    :aria-valuetext="valueText"
    :aria-disabled="disabled || undefined"
    class="relative inline-block touch-none overflow-hidden rounded-lg outline-none select-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
    :class="disabled ? 'cursor-default bg-surface-container-lowest/38 text-on-surface/38' : 'cursor-grab bg-surface-container-lowest'"
    :style="{ height: `${height}px` }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @keydown="onKeydown"
  >
    <div class="flex h-full">
      <div class="relative min-w-0 flex-1">
        <!-- Sets the width: the widest label in the selected style -->
        <span v-if="!custom" aria-hidden="true" class="invisible block px-4 font-medium" style="font-size: 57px; line-height: 0; height: 0">{{ sizer }}</span>
        <div
          v-for="page in pages"
          :key="page"
          :ref="(el) => setItemEl(page, el)"
          aria-hidden="true"
          class="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center"
          :style="{ height: `${item()}px` }"
        >
          <template v-if="inRange(page)">
            <slot v-if="custom" name="item" :index="mod(page)" :value="valueAt(mod(page))" :label="labelAt(mod(page))" :selected="page === selectedPage" />
            <span v-else class="font-sans tabular-nums whitespace-nowrap">{{ labelAt(mod(page)) }}</span>
          </template>
        </div>
      </div>
      <span
        v-if="suffix"
        aria-hidden="true"
        class="flex shrink-0 items-center pe-4 text-headline-medium"
        :class="disabled ? '' : 'text-on-surface-variant'"
      >{{ suffix }}</span>
    </div>
  </div>
</template>

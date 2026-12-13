<script lang="ts">
/** One action revealed behind an `MSwipeActions` row (the `actions` prop) */
export interface SwipeAction {
  /** Text under the icon; also the button's accessible name */
  label: string
  /** Material Symbol name */
  icon?: string
  /**
   * Container color: an M3 role or any CSS color. A key role (`primary`, `secondary`, `tertiary`, `error`,
   * `success`, `info`, `warning`) uses its container pair (`error` → `error-container` with
   * `on-error-container` content); other roles (`surface-container-high`, `primary-container`…) are used as they
   * are. Default `secondary`.
   */
  color?: string
  /** Content (icon and label) color, an M3 role or CSS color. Default: the role that sits on `color` */
  contentColor?: string
  /** Which side the action is revealed on: `start` (swipe towards the end, right in LTR) or `end`. Default `end` */
  side?: SwipeActionsSide
  /** Called when the action is clicked or committed by a full swipe */
  onClick?: () => void
  /** Greys the action out (not clickable, never committed by a full swipe) */
  disabled?: boolean
}

export type SwipeActionsSide = 'start' | 'end'

// Rows that close each other when one opens (the `group` prop), across the whole page
const groups = new Map<string, Set<() => void>>()
</script>

<script setup lang="ts">
/**
 * A row (or any content) that reveals actions when swiped sideways, like the archive / delete buttons behind a
 * message in Gmail or iOS Mail. The row snaps open to show the actions of the side it was swiped from; with
 * `fullSwipe`, dragging further commits the first action of that side (it stretches to fill the row first). Only
 * one row of a `group` is open at a time; an open row closes on a tap outside it or when its scroll container
 * scrolls.
 *
 * Not an M3 component: M3 lists don't define swipe actions (the nearest, Compose's `SwipeToDismissBox`, is
 * `MSwipeToDismiss`). This is a plus built from M3 pieces: role container colors, `label-medium` type, the
 * Standard `DefaultSpatial` spring (carrying the finger's velocity), AnchoredDraggable's settling rules (the
 * closest anchor, or the next one for a fling over 125px/s) and state layers.
 *
 * Keyboard and assistive tech: the action buttons are real buttons after the content in the tab and reading
 * order, so nothing needs a swipe. Focusing one opens its side; Escape closes the row and returns focus to the
 * content.
 *
 * @slot default The content that moves. Receives `{ open, close }`: the open side (or null) and a function
 *   that closes the row. It gets a `--color-surface` background unless `--m3-swipe-actions-content-bg` says
 *   otherwise, so it covers the actions
 * @slot start-actions Custom actions on the start side (left in LTR), instead of the `actions` with
 *   `side: 'start'`. Receives `{ close, progress, armed }`: a function closing the row, how far the side is
 *   revealed (0 to 1, more when stretched) and whether letting go would commit a full swipe
 * @slot end-actions Custom actions on the end side, with the same slot props
 * @event update:open Emitted when the row opens on a side or closes (null) — powers v-model:open
 * @event action Emitted with `(action, side)` when an `actions` button is clicked or committed by a full swipe
 * @event full-swipe Emitted with the side when a full swipe commits (with slot actions too)
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useSlots, watch } from 'vue'
import MIcon from './MIcon.vue'
import { vStateLayer } from '../directives/vStateLayer'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'
import { sampleAt, sampleSpring, samplesDuration } from '../composables/_springAnimation'
import { shouldReduceMotion } from '../composables/motion'
import { isRtl } from '../composables/_rtl'
import { haptic } from '../composables/haptics'
import { containerColorStyle } from '../composables/_colorRole'

const props = withDefaults(defineProps<{
  /** The open side (v-model:open): `'start'`, `'end'` or null (closed). Set it to animate there. */
  open?: SwipeActionsSide | null
  /** Actions rendered as M3 buttons filling the row's height, each on its `side` (default `end`), listed from the outer edge inward. Slots replace a side's buttons */
  actions?: SwipeAction[]
  /** Swiping past `fullSwipeThreshold` commits the side's first action: `true` for both sides, or one side */
  fullSwipe?: boolean | SwipeActionsSide
  /** How far a full swipe has to go, as a fraction of the row's width (never less than the actions' width plus 48px) */
  fullSwipeThreshold?: number
  /** Rows of the same group close when another opens. `false` opts out */
  group?: string | false
  /** Close after an `actions` button is clicked */
  closeOnAction?: boolean
  /** Turns the gesture and the actions off (the content stays usable) */
  disabled?: boolean
}>(), {
  open: null,
  actions: () => [],
  fullSwipe: false,
  fullSwipeThreshold: 0.5,
  group: 'default',
  closeOnAction: true,
  disabled: false,
})

const emit = defineEmits<{
  'update:open': [SwipeActionsSide | null]
  action: [SwipeAction, SwipeActionsSide]
  'full-swipe': [SwipeActionsSide]
}>()

const slots = useSlots()

const rootEl = ref<HTMLElement>()
const contentEl = ref<HTMLElement>()
const startEl = ref<HTMLElement>()
const endEl = ref<HTMLElement>()

const startActions = computed(() => props.actions.filter((a) => a.side === 'start'))
// The end side is laid out start → end, so its outermost action (the first listed) goes last
const endActions = computed(() => props.actions.filter((a) => a.side !== 'start'))
const endActionsLaidOut = computed(() => [...endActions.value].reverse())
const hasSide = (side: SwipeActionsSide) =>
  side === 'start' ? !!slots['start-actions'] || startActions.value.length > 0 : !!slots['end-actions'] || endActions.value.length > 0
const fullSwipeOn = (side: SwipeActionsSide) =>
  props.fullSwipe === true || props.fullSwipe === side
const firstAction = (side: SwipeActionsSide) =>
  (side === 'start' ? startActions.value : endActions.value)[0]

// ── State ──────────────────────────────────────────────────────────────────────────────────────
// Offset in px along the reading direction (positive = towards the end, revealing the start side). Plain
// variable, written to the DOM once per frame; `offset` mirrors it for the slot props.
let pos = 0
const offset = ref(0)
const openSide = ref<SwipeActionsSide | null>(props.open)
const armedSide = ref<SwipeActionsSide | null>(null)
let startW = 0
let endW = 0
let rowW = 0
let rtl = false
let unmounting = false

function measure() {
  rtl = isRtl(rootEl.value)
  rowW = rootEl.value?.offsetWidth ?? 0
  // The sides' natural (shrink-to-fit) width: clear the width the reveal wrote, read, write it back
  for (const [el, set] of [[startEl.value, (w: number) => { startW = w }], [endEl.value, (w: number) => { endW = w }]] as const) {
    if (!el) { set(0); continue }
    const prev = el.style.width
    el.style.width = ''
    set(el.offsetWidth)
    el.style.width = prev
  }
  if (!hasSide('start')) startW = 0
  if (!hasSide('end')) endW = 0
}

const anchorOf = (side: SwipeActionsSide | null) => (side === 'start' ? startW : side === 'end' ? -endW : 0)
const fullThreshold = (side: SwipeActionsSide) =>
  Math.max(rowW * props.fullSwipeThreshold, (side === 'start' ? startW : endW) + 48)

function write() {
  if (contentEl.value) contentEl.value.style.transform = pos ? `translateX(${rtl ? -pos : pos}px)` : ''
  // The revealed side stretches with the row past its natural width; its buttons grow with it
  if (startEl.value) startEl.value.style.width = pos > startW ? `${pos}px` : ''
  if (endEl.value) endEl.value.style.width = -pos > endW ? `${-pos}px` : ''
  // Only the side being revealed shows: a long swipe stretches it across the row, where the other side's panel
  // (pinned to the opposite edge, later in the DOM) would otherwise paint over it
  if (startEl.value) startEl.value.style.visibility = pos < 0 ? 'hidden' : ''
  if (endEl.value) endEl.value.style.visibility = pos > 0 ? 'hidden' : ''
}

function setPos(x: number) {
  pos = x
  offset.value = x
  write()
}

const progressOf = (side: SwipeActionsSide) => {
  const w = side === 'start' ? startW : endW
  const along = side === 'start' ? offset.value : -offset.value
  return w > 0 && along > 0 ? along / w : 0
}

// ── Settling: a DefaultSpatial spring sampled up front, played in rAF so the actions' width follows it ──
let samples: number[] | null = null
let animStart = 0
let raf = 0
let onSettled: (() => void) | null = null

function velocityNow(now: number) {
  if (!samples) return 0
  const t = now - animStart
  return (sampleAt(samples, t + 8) - sampleAt(samples, t)) / 0.008
}

function stopAnimation() {
  cancelAnimationFrame(raf)
  raf = 0
  samples = null
  onSettled = null
}

function animateTo(target: number, velocity?: number, done?: () => void) {
  const now = performance.now()
  const v = velocity ?? velocityNow(now)
  stopAnimation()
  if (shouldReduceMotion() || Math.abs(target - pos) < 0.5) {
    setPos(target)
    done?.()
    return
  }
  samples = sampleSpring(pos, target, v, DEFAULT_SPATIAL, 0.5)
  animStart = now
  onSettled = done ?? null
  const total = samplesDuration(samples)
  const frame = (t: number) => {
    if (!samples) return
    const elapsed = t - animStart
    setPos(sampleAt(samples, elapsed))
    if (elapsed < total) { raf = requestAnimationFrame(frame); return }
    const cb = onSettled
    samples = null
    raf = 0
    onSettled = null
    cb?.()
  }
  raf = requestAnimationFrame(frame)
}

function setOpen(side: SwipeActionsSide | null) {
  if (openSide.value === side) return
  openSide.value = side
  emit('update:open', side)
  if (side) closeOthers()
  syncOutsideListeners()
}

/** Animates open on `side` (or closed with null), carrying `velocity` (px/s along the reading direction) */
function moveTo(side: SwipeActionsSide | null, velocity?: number) {
  if (side && !hasSide(side)) side = null
  measure()
  setOpen(side)
  animateTo(anchorOf(side), velocity)
}

function close() {
  if (!openSide.value && !pos && !raf) return
  moveTo(null)
}

watch(() => props.open, (side) => {
  if (side !== openSide.value) moveTo(side ?? null)
})

// ── Group: one open row at a time ──────────────────────────────────────────────────────────────
const closeFromGroup = () => { if (!dragging) close() }
function closeOthers() {
  if (props.group === false) return
  for (const fn of groups.get(props.group) ?? []) if (fn !== closeFromGroup) fn()
}
function joinGroup(name: string | false) {
  if (name === false) return
  let set = groups.get(name)
  if (!set) groups.set(name, (set = new Set()))
  set.add(closeFromGroup)
}
function leaveGroup(name: string | false) {
  if (name === false) return
  const set = groups.get(name)
  set?.delete(closeFromGroup)
  if (set && !set.size) groups.delete(name)
}
watch(() => props.group, (next, prev) => { leaveGroup(prev); joinGroup(next) })

// ── Closing on an outside tap or a scroll of what contains the row ─────────────────────────────
let listening = false
function onOutsidePointer(e: PointerEvent) {
  if (rootEl.value && e.target instanceof Node && rootEl.value.contains(e.target)) return
  close()
}
function onScroll(e: Event) {
  const t = e.target
  const root = rootEl.value
  if (!root || dragging) return
  // Tabbing through the actions can scroll the list to them: keep the row open while focus is in it
  if (root.contains(document.activeElement)) return
  if (t === document || t === window || (t instanceof Node && t !== root && t.contains(root))) close()
}
function syncOutsideListeners() {
  const want = openSide.value !== null
  if (want === listening || typeof document === 'undefined') return
  listening = want
  if (want) {
    document.addEventListener('pointerdown', onOutsidePointer, true)
    window.addEventListener('scroll', onScroll, true)
  } else {
    document.removeEventListener('pointerdown', onOutsidePointer, true)
    window.removeEventListener('scroll', onScroll, true)
  }
}

// ── Gesture ────────────────────────────────────────────────────────────────────────────────────
// ViewConfiguration.touchSlop (8dp) for a finger, the library's 4px for a mouse (a click stays a click). Touch
// keeps vertical scrolling (touch-action: pan-y): a drag starts only once the pointer went more sideways than down.
const TOUCH_SLOP = 8
const MOUSE_SLOP = 4
// AnchoredDraggableMinFlingVelocity (125dp/s)
const FLING_VELOCITY = 125
let pointerId: number | null = null
let pointerType = ''
let startX = 0
let startY = 0
let startPos = 0
let dragging = false
let velocitySamples: { t: number; x: number }[] = []
let suppressClick = false
let savedUserSelect = ''

function onPointerDown(e: PointerEvent) {
  if (props.disabled || pointerId !== null || e.button !== 0) return
  if (!hasSide('start') && !hasSide('end')) return
  pointerId = e.pointerId
  pointerType = e.pointerType
  startX = e.clientX
  startY = e.clientY
  dragging = false
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerCancel)
}

// Past the anchor of a side without a full swipe: resistance that grows with the distance (rubber band)
function rubberBand(over: number) {
  const d = rowW || 300
  return (1 - 1 / ((over * 0.55) / d + 1)) * d
}

function constrain(x: number) {
  const maxStart = hasSide('start') ? (fullSwipeOn('start') ? rowW : startW) : 0
  const maxEnd = hasSide('end') ? (fullSwipeOn('end') ? rowW : endW) : 0
  if (x > maxStart) return maxStart === 0 ? 0 : maxStart + rubberBand(x - maxStart)
  if (x < -maxEnd) return maxEnd === 0 ? 0 : -maxEnd - rubberBand(-maxEnd - x)
  return x
}

function along(e: PointerEvent) {
  return rtl ? startX - e.clientX : e.clientX - startX
}

function onPointerMove(e: PointerEvent) {
  if (e.pointerId !== pointerId) return
  const dx = e.clientX - startX
  const dy = e.clientY - startY
  if (!dragging) {
    const slop = pointerType === 'mouse' ? MOUSE_SLOP : TOUCH_SLOP
    if (Math.abs(dy) > slop && Math.abs(dy) > Math.abs(dx)) return release()
    if (Math.abs(dx) <= slop) return
    dragging = true
    // Pick the row up where it is, mid-animation included
    stopAnimation()
    measure()
    startPos = pos
    // The drag takes over only what's past the slop, so the row doesn't jump
    startX += Math.sign(dx) * slop
    savedUserSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'
    closeOthers()
  }
  setPos(constrain(startPos + along(e)))
  velocitySamples.push({ t: e.timeStamp, x: rtl ? -e.clientX : e.clientX })
  velocitySamples = velocitySamples.filter((s) => e.timeStamp - s.t < 100)
  updateArmed()
}

function updateArmed() {
  const side: SwipeActionsSide | null = pos > 0 ? 'start' : pos < 0 ? 'end' : null
  const first = side && firstAction(side)
  const can = !!side && fullSwipeOn(side) && hasSide(side) && !first?.disabled
  const next = can && Math.abs(pos) >= fullThreshold(side!) ? side : null
  if (next !== armedSide.value) {
    armedSide.value = next
    haptic('segmentTick')
  }
}

// Compose's VelocityTracker: the last 100ms of movement, nothing if the pointer had stopped 40ms before the release
function releaseVelocity(upTime: number) {
  const first = velocitySamples[0]
  const last = velocitySamples[velocitySamples.length - 1]
  if (!first || !last || upTime - last.t > 40) return 0
  const dt = (last.t - first.t) / 1000
  return dt > 0 ? (last.x - first.x) / dt : 0
}

// AnchoredDraggable's computeTarget(): a fling over 125px/s goes to the next anchor its way; otherwise the
// closest anchor (the default positional threshold is half the distance between anchors)
function targetSide(velocity: number): SwipeActionsSide | null {
  const anchors: [SwipeActionsSide | null, number][] = [[null, 0]]
  if (hasSide('start')) anchors.push(['start', startW])
  if (hasSide('end')) anchors.push(['end', -endW])
  anchors.sort((a, b) => a[1] - b[1])
  if (Math.abs(velocity) >= FLING_VELOCITY) {
    if (velocity > 0) return (anchors.find((a) => a[1] > pos + 0.5) ?? anchors[anchors.length - 1]!)[0]
    return ([...anchors].reverse().find((a) => a[1] < pos - 0.5) ?? anchors[0]!)[0]
  }
  return anchors.reduce((best, a) => (Math.abs(a[1] - pos) < Math.abs(best[1] - pos) ? a : best))[0]
}

function onPointerUp(e: PointerEvent) {
  if (e.pointerId !== pointerId) return
  if (!dragging) return release()
  const velocity = releaseVelocity(e.timeStamp)
  suppressClick = true
  // A click doesn't follow every drag (the pointer may end outside the row): don't swallow a later one
  setTimeout(() => { suppressClick = false }, 0)
  release()
  const armed = armedSide.value
  // Letting go of an armed full swipe commits it, unless the finger was flinging it back
  if (armed && velocity * (armed === 'start' ? 1 : -1) > -FLING_VELOCITY) commit(armed, velocity)
  else {
    armedSide.value = null
    moveTo(targetSide(velocity), velocity)
  }
}

function onPointerCancel(e: PointerEvent) {
  if (e.pointerId !== pointerId) return
  const was = dragging
  release()
  if (was) {
    armedSide.value = null
    moveTo(targetSide(0), 0)
  }
}

function release() {
  if (dragging) document.body.style.userSelect = savedUserSelect
  pointerId = null
  dragging = false
  velocitySamples = []
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerCancel)
}

// Pointer Events can't stop the page scrolling once a sideways drag has claimed the touch: a non-passive
// touchmove can
function onTouchMove(e: TouchEvent) {
  if (dragging && e.cancelable) e.preventDefault()
}

// ── Full swipe: the first action fills the row, the content slides out, the action runs, the row comes back ──
function commit(side: SwipeActionsSide, velocity: number) {
  armedSide.value = side
  setOpen(null)
  const action = firstAction(side)
  animateTo(side === 'start' ? rowW : -rowW, velocity, () => {
    action?.onClick?.()
    if (action) emit('action', action, side)
    emit('full-swipe', side)
    // A parent that removes the row on the action unmounts it first; otherwise slide back
    nextTick(() => requestAnimationFrame(() => {
      if (unmounting) return
      armedSide.value = null
      moveTo(null)
    }))
  })
}

// ── Clicks ─────────────────────────────────────────────────────────────────────────────────────
function onClickCapture(e: MouseEvent) {
  if (!suppressClick) return
  suppressClick = false
  e.stopPropagation()
  e.preventDefault()
}

// A tap on the content of an open row closes it instead of activating what's under the finger
function onContentClickCapture(e: MouseEvent) {
  if (!openSide.value) return
  e.stopPropagation()
  e.preventDefault()
  close()
}

function onActionClick(action: SwipeAction, side: SwipeActionsSide) {
  if (action.disabled || props.disabled) return
  action.onClick?.()
  emit('action', action, side)
  if (props.closeOnAction) close()
}

// ── Keyboard and focus ─────────────────────────────────────────────────────────────────────────
// Focusing an action (Tab, or a screen reader's cursor) opens its side; focus leaving the row closes it
function onFocusIn(side: SwipeActionsSide) {
  if (props.disabled || pointerId !== null || armedSide.value) return
  if (openSide.value !== side) moveTo(side)
}

function onFocusOut(e: FocusEvent) {
  if (pointerId !== null || dragging || !openSide.value) return
  const next = e.relatedTarget
  if (next instanceof Node && rootEl.value?.contains(next)) return
  // Focus going nowhere (a click on something that isn't focusable) is the outside-tap handler's call
  if (!next) return
  close()
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable]'
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !openSide.value) return
  e.stopPropagation()
  const focusWasInside = rootEl.value?.contains(document.activeElement)
  moveTo(null)
  if (!focusWasInside || !contentEl.value) return
  const target = contentEl.value.querySelector<HTMLElement>(FOCUSABLE)
  if (target) target.focus()
  else {
    contentEl.value.tabIndex = -1
    contentEl.value.focus()
  }
}

// ── Lifecycle ──────────────────────────────────────────────────────────────────────────────────
let resizeObserver: ResizeObserver | undefined
onMounted(() => {
  joinGroup(props.group)
  measure()
  setPos(anchorOf(openSide.value))
  syncOutsideListeners()
  rootEl.value?.addEventListener('touchmove', onTouchMove, { passive: false })
  if (typeof ResizeObserver !== 'undefined' && rootEl.value) {
    resizeObserver = new ResizeObserver(() => {
      if (dragging || raf) return
      measure()
      setPos(anchorOf(openSide.value))
    })
    resizeObserver.observe(rootEl.value)
  }
})

onBeforeUnmount(() => {
  unmounting = true
  leaveGroup(props.group)
  stopAnimation()
  release()
  openSide.value = null
  syncOutsideListeners()
  rootEl.value?.removeEventListener('touchmove', onTouchMove)
  resizeObserver?.disconnect()
})

// ── Rendering ──────────────────────────────────────────────────────────────────────────────────
const KEY_ROLE = /^(primary|secondary|tertiary|error|success|info|warning)$/
function actionStyle(a: SwipeAction) {
  const c = (a.color ?? 'secondary').trim()
  return KEY_ROLE.test(c) ? containerColorStyle(`${c}-container`, a.contentColor) : containerColorStyle(c, a.contentColor)
}

const slotProps = (side: SwipeActionsSide) => ({ close, progress: progressOf(side), armed: armedSide.value === side })

defineExpose({
  /** Animates open on a side */
  openSide: (side: SwipeActionsSide) => moveTo(side),
  /** Animates closed */
  close,
})
</script>

<template>
  <div ref="rootEl" class="m3-swipe-actions" @pointerdown="onPointerDown" @click.capture="onClickCapture" @focusout="onFocusOut" @keydown="onKeydown">
    <div ref="contentEl" class="m3-swipe-actions__content" @click.capture="onContentClickCapture">
      <slot :open="openSide" :close="close" />
    </div>
    <div
      v-if="hasSide('start')"
      ref="startEl"
      data-swipe-side="start"
      class="m3-swipe-actions__side start-0"
      :data-armed="armedSide === 'start' ? '' : undefined"
      :inert="disabled || undefined"
      @focusin="onFocusIn('start')"
    >
      <slot name="start-actions" v-bind="slotProps('start')">
        <button
          v-for="(a, i) in startActions"
          :key="`${i}-${a.label}`"
          v-state-layer
          type="button"
          class="m3-swipe-action focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
          :data-primary="i === 0 ? '' : undefined"
          :disabled="a.disabled"
          :style="actionStyle(a)"
          @click="onActionClick(a, 'start')"
        >
          <MIcon v-if="a.icon" :name="a.icon" :size="24" />
          <span class="m3-swipe-action__label">{{ a.label }}</span>
        </button>
      </slot>
    </div>
    <div
      v-if="hasSide('end')"
      ref="endEl"
      data-swipe-side="end"
      class="m3-swipe-actions__side end-0"
      :data-armed="armedSide === 'end' ? '' : undefined"
      :inert="disabled || undefined"
      @focusin="onFocusIn('end')"
    >
      <slot name="end-actions" v-bind="slotProps('end')">
        <button
          v-for="(a, i) in endActionsLaidOut"
          :key="`${i}-${a.label}`"
          v-state-layer
          type="button"
          class="m3-swipe-action focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
          :data-primary="i === endActionsLaidOut.length - 1 ? '' : undefined"
          :disabled="a.disabled"
          :style="actionStyle(a)"
          @click="onActionClick(a, 'end')"
        >
          <MIcon v-if="a.icon" :name="a.icon" :size="24" />
          <span class="m3-swipe-action__label">{{ a.label }}</span>
        </button>
      </slot>
    </div>
  </div>
</template>

<style>
@layer base {
  /* Defaults on a class, not utilities on the root, so the consumer's own classes win */
  .m3-swipe-actions {
    position: relative;
    display: block;
    overflow: hidden;
    touch-action: pan-y;
  }
}

.m3-swipe-actions__content {
  position: relative;
  z-index: 1;
  background: var(--m3-swipe-actions-content-bg, var(--color-surface));
}

.m3-swipe-actions__side {
  position: absolute;
  inset-block: 0;
  display: flex;
}

.m3-swipe-action {
  position: relative;
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 72px;
  max-width: 100vw;
  padding-inline: 16px;
  overflow: hidden;
  outline: none;
  cursor: pointer;
  background: var(--color-secondary-container);
  color: var(--color-on-secondary-container);
  transition: flex-grow 200ms cubic-bezier(0.2, 0, 0, 1), min-width 200ms cubic-bezier(0.2, 0, 0, 1),
    max-width 200ms cubic-bezier(0.2, 0, 0, 1), padding 200ms cubic-bezier(0.2, 0, 0, 1), opacity 150ms linear;
}
.m3-swipe-action:disabled {
  cursor: default;
  opacity: 0.38;
}
.m3-swipe-action__label {
  font-size: var(--text-label-medium);
  line-height: var(--text-label-medium--line-height);
  font-weight: 500;
  white-space: nowrap;
}

/* Armed full swipe: the first action takes the whole revealed width, its content next to the row's edge */
.m3-swipe-actions__side[data-armed] > .m3-swipe-action:not([data-primary]) {
  flex-grow: 0;
  min-width: 0;
  max-width: 0;
  padding-inline: 0;
  opacity: 0;
}
.m3-swipe-actions__side[data-armed] > .m3-swipe-action[data-primary] {
  flex-grow: 1;
}
.m3-swipe-actions__side[data-swipe-side='start'][data-armed] > .m3-swipe-action[data-primary] {
  align-items: flex-end;
}
.m3-swipe-actions__side[data-swipe-side='end'][data-armed] > .m3-swipe-action[data-primary] {
  align-items: flex-start;
}
</style>

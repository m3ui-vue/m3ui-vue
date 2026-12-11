/**
 * Dragging an app bar itself to collapse or expand it: a port of Compose's `appBarDragModifier` (AppBar.kt), the
 * `Modifier.draggable(Orientation.Vertical)` that TopAppBar, TwoRowsTopAppBar and BottomAppBar put on their
 * container whenever their scroll behavior isn't pinned. While the finger moves, each delta goes to the bar's
 * height offset; on release, `settleAppBar` / `settleAppBarBottom` fling it with the release velocity on
 * `rememberSplineBasedDecay()` (Android's fling spline, ported below), stopping as soon as the bar can't take the
 * whole delta, then snap it to the closer end.
 *
 * Web specifics: Pointer Events for mouse, pen and touch. The bar is a drag along the page's scroll axis, so per
 * the library's touch rules it claims the gesture outright: `touch-action: none` on the bar (the component's
 * class) and a non-passive `touchmove` that calls preventDefault() from the first move, so the page never starts
 * its own pan under the finger. A click that ends a drag (released over a button in the bar) is swallowed.
 */
import { onMounted, onUnmounted, type Ref } from 'vue'

// ── AndroidFlingSpline (compose/animation/SplineBasedDecay.kt) ──────────────────────────────────────
const INFLECTION = 0.35
const START_TENSION = 0.5
const END_TENSION = 1
const P1 = START_TENSION * INFLECTION
const P2 = 1 - END_TENSION * (1 - INFLECTION)
const NB_SAMPLES = 100
let splinePositions: Float64Array | null = null

function computeSplinePositions() {
  const positions = new Float64Array(NB_SAMPLES + 1)
  let xMin = 0
  for (let i = 0; i < NB_SAMPLES; i++) {
    const alpha = i / NB_SAMPLES
    let xMax = 1
    let x: number
    let coef: number
    for (;;) {
      x = xMin + (xMax - xMin) / 2
      coef = 3 * x * (1 - x)
      const tx = coef * ((1 - x) * P1 + x * P2) + x * x * x
      if (Math.abs(tx - alpha) < 1e-5) break
      if (tx > alpha) xMax = x
      else xMin = x
    }
    positions[i] = coef * ((1 - x) * START_TENSION + x) + x * x * x
  }
  positions[NB_SAMPLES] = 1
  return positions
}

/** AndroidFlingSpline.flingPosition: the share of the fling's distance covered at `time` (0–1) of its duration */
export function splineDistance(time: number): number {
  splinePositions ??= computeSplinePositions()
  const t = Math.min(1, Math.max(0, time))
  const index = Math.floor(NB_SAMPLES * t)
  if (index >= NB_SAMPLES) return 1
  const tInf = index / NB_SAMPLES
  const dInf = splinePositions[index]!
  const velocityCoef = (splinePositions[index + 1]! - dInf) * NB_SAMPLES
  return dInf + (t - tInf) * velocityCoef
}

// ── FlingCalculator (compose/animation/FlingCalculator.kt) ──────────────────────────────────────────
const DECELERATION_RATE = Math.log(0.78) / Math.log(0.9)
// SplineBasedFloatDecayAnimationSpec's friction: ViewConfiguration.getScrollFriction()
const FRICTION = 0.015
// computeDeceleration(0.84f, density): GravityEarth * InchesPerMeter * density * 160 * 0.84, a CSS px for a dp
const PHYSICAL_COEFFICIENT = 9.80665 * 39.37 * 160 * 0.84

/** FlingCalculator.flingInfo: how far (signed px) and how long (s) a fling released at `velocity` px/s goes */
export function splineFling(velocity: number): { distance: number; duration: number } {
  if (!velocity) return { distance: 0, duration: 0 }
  const l = Math.log((INFLECTION * Math.abs(velocity)) / (FRICTION * PHYSICAL_COEFFICIENT))
  const decelMinusOne = DECELERATION_RATE - 1
  return {
    distance: Math.sign(velocity) * FRICTION * PHYSICAL_COEFFICIENT * Math.exp((DECELERATION_RATE / decelMinusOne) * l),
    duration: Math.exp(l / decelMinusOne),
  }
}

// ── The drag ────────────────────────────────────────────────────────────────────────────────────────
// ViewConfiguration.touchSlop (8dp) for a finger; the library's 4px for a mouse, so a click's jitter stays a click
const TOUCH_SLOP = 8
const MOUSE_SLOP = 4
// VelocityTracker: samples from the last 100ms, none if the pointer held still 40ms before the release
// (AssumePointerMoveStoppedMilliseconds)
const VELOCITY_WINDOW = 100
const STOPPED_MS = 40

export interface AppBarDragOptions {
  /** The bar's container, the element the drag starts on */
  el: Ref<HTMLElement | undefined>
  /** Compose: a scroll behavior that isn't pinned */
  enabled: () => boolean
  /** The bar's collapsed fraction (0 expanded, 1 collapsed): settleAppBar neither flings nor snaps at either end */
  fraction: () => number
  /** Moves the bar by a delta in the finger's direction (px, positive = down); returns how much of it the bar took */
  drag: (delta: number) => number
  /** A drag is starting: stop whatever the bar was animating */
  start: () => void
  /** The drag and its fling are over: snap to the closer end (settleAppBar's snapAnimationSpec) */
  snap: () => void
}

export function useAppBarDrag(o: AppBarDragOptions) {
  let pointerId = -1
  let startY = 0
  let lastY = 0
  let active = false
  let samples: { t: number; y: number }[] = []
  let flingRaf = 0
  let savedUserSelect = ''

  /** True from the drag's start until its fling ends */
  let busy = false

  function stopFling() {
    cancelAnimationFrame(flingRaf)
    flingRaf = 0
  }

  function finish() {
    stopFling()
    busy = false
    o.snap()
  }

  function velocity(now: number) {
    const recent = samples.filter((s) => now - s.t <= VELOCITY_WINDOW)
    if (recent.length < 2) return 0
    const last = recent[recent.length - 1]!
    if (now - last.t > STOPPED_MS) return 0
    const first = recent[0]!
    const dt = last.t - first.t
    return dt > 0 ? ((last.y - first.y) / dt) * 1000 : 0
  }

  // settleAppBar: fling first (when the release had speed), then snap
  function settle(v: number) {
    const f = o.fraction()
    if (f < 0.01 || f === 1) {
      busy = false
      return
    }
    if (Math.abs(v) <= 1) return finish()
    const { distance, duration } = splineFling(v)
    if (duration <= 0) return finish()
    const t0 = performance.now()
    let travelled = 0
    const frame = (now: number) => {
      const t = (now - t0) / 1000 / duration
      const pos = distance * splineDistance(t)
      const delta = pos - travelled
      travelled = pos
      const consumed = o.drag(delta)
      // "avoid rounding errors and stop if anything is unconsumed"
      if (Math.abs(delta - consumed) > 0.5 || t >= 1) return finish()
      flingRaf = requestAnimationFrame(frame)
    }
    flingRaf = requestAnimationFrame(frame)
  }

  function onPointerDown(e: PointerEvent) {
    if (!o.enabled() || pointerId !== -1) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    pointerId = e.pointerId
    startY = lastY = e.clientY
    active = false
    samples = [{ t: e.timeStamp, y: e.clientY }]
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
  }

  function onPointerMove(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    const y = e.clientY
    if (!active) {
      const slop = e.pointerType === 'mouse' ? MOUSE_SLOP : TOUCH_SLOP
      if (Math.abs(y - startY) < slop) return
      active = true
      busy = true
      stopFling()
      o.start()
      // draggable hands over only what's past the slop
      lastY = startY + Math.sign(y - startY) * slop
      savedUserSelect = document.body.style.userSelect
      document.body.style.userSelect = 'none'
    }
    samples.push({ t: e.timeStamp, y })
    if (samples.length > 20) samples.shift()
    const delta = y - lastY
    lastY = y
    if (delta) o.drag(delta)
  }

  function end(e: PointerEvent, fling: boolean) {
    if (e.pointerId !== pointerId) return
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    pointerId = -1
    if (!active) return
    active = false
    document.body.style.userSelect = savedUserSelect
    // The click a drag ends with (on a button in the bar) isn't a click
    const swallow = (ev: Event) => {
      ev.stopPropagation()
      ev.preventDefault()
    }
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
    settle(fling ? velocity(e.timeStamp) : 0)
  }

  const onPointerUp = (e: PointerEvent) => end(e, true)
  const onPointerCancel = (e: PointerEvent) => end(e, false)

  // Claims the touch from its first move: nothing under a finger on the bar scrolls the page
  function onTouchMove(e: TouchEvent) {
    if (o.enabled() && e.cancelable) e.preventDefault()
  }

  onMounted(() => {
    o.el.value?.addEventListener('pointerdown', onPointerDown)
    o.el.value?.addEventListener('touchmove', onTouchMove, { passive: false })
  })

  function stop() {
    stopFling()
    busy = false
  }

  onUnmounted(() => {
    o.el.value?.removeEventListener('pointerdown', onPointerDown)
    o.el.value?.removeEventListener('touchmove', onTouchMove)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    if (active) document.body.style.userSelect = savedUserSelect
    stopFling()
  })

  return {
    /** A drag or its fling is under way: scroll-driven settles wait for it */
    busy: () => busy,
    /** Cancels a fling in flight (the user took over by scrolling) */
    stop,
  }
}

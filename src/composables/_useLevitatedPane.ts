import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useEscapeStack } from './_useEscapeStack'
import { useModalLayer } from './_useModalLayer'
import { useFocusTrap } from './_useFocusTrap'
import { playSamples, prefersReducedMotion, springTrack } from './_springAnimation'
import { shouldReduceMotion, type SpringSpec } from './motion'
import { useSpring } from './_useSpring'
import { isRtl } from './_rtl'

/**
 * Internal: a pane levitated over the others, after androidx material3-adaptive's `AdaptStrategy.Levitate` (used by
 * MListDetail and MSupportingPane). With the samples' `.onlyIfSinglePane()`, a pane with this strategy that is the
 * current destination floats over the layout instead of replacing it: placed by `alignment` (`Alignment.align`,
 * start/end following the direction), at its preferred size capped to the layout (360×420dp by default,
 * `PaneScaffoldDirective.DefaultPreferredWidth/Height`), above the other panes, optionally over a
 * `LevitatedPaneScrim` (black at 32%) that dismisses it.
 *
 * Motion: `PaneMotion.EnterAsModal` / `ExitAsModal`, a fade of the pane and its scrim with
 * `PaneMotionDefaults.VisibilityAnimationSpec` (spring dampingRatio 0.8, stiffness 380), played as Web Animations.
 * Departures: the pane gets the modal layer's z-index (so it stacks with dialogs and sheets), Escape dismisses it,
 * and with a scrim it's modal (focus trapped, restored on close), none of which Compose does by itself.
 */
export type LevitateAlign =
  | 'center' | 'top' | 'bottom' | 'start' | 'end'
  | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'

/** PaneMotionDefaults.VisibilityAnimationSpec */
const VISIBILITY: SpringSpec = { dampingRatio: 0.8, stiffness: 380 }

/** PaneScaffoldDirective.DefaultPreferredWidth / DefaultPreferredHeight */
export const LEVITATE_WIDTH = '360px'
export const LEVITATE_HEIGHT = '420px'

/**
 * Classes placing a levitated pane in its layer by alignment: the pane is `absolute inset-0` with an explicit size,
 * auto margins push it to its spot (logical, so start/end mirror right to left like Compose's `Alignment`).
 */
export function levitateAlignClasses(align: LevitateAlign): string {
  const v = align.startsWith('top') ? 'mb-auto' : align.startsWith('bottom') ? 'mt-auto' : 'my-auto'
  const h = align.endsWith('start') ? 'me-auto' : align.endsWith('end') ? 'ms-auto' : 'mx-auto'
  return `absolute inset-0 ${v} ${h}`
}

export function useLevitatedPane(o: {
  /** Whether the pane is levitated now (strategy, one-pane layout, current destination) */
  active: () => boolean
  /** Turned off because the layout changed (two panes fit again), not dismissed: hide without the fade */
  snap?: () => boolean
  pane: Ref<HTMLElement | undefined>
  scrim: Ref<HTMLElement | undefined>
  /** A scrim is shown: the pane is modal (focus trapped) */
  modal: () => boolean
  dismiss: () => void
}) {
  /** Drawn levitated: while active and while its exit fade plays */
  const shown = ref(false)
  /** One frame after the exit, so the pane's own hide transitions don't replay as it goes back to its place */
  const instant = ref(false)
  const layer = useModalLayer(() => o.active())
  useEscapeStack(() => o.active(), () => o.dismiss())
  useFocusTrap(() => o.pane.value, () => o.active() && o.modal())

  const track = springTrack(0, () => VISIBILITY, 0.005)
  let anims: Animation[] = []
  let raf = 0

  function play(to: number, done?: () => void) {
    anims.forEach((a) => a.cancel())
    anims = []
    const els = [o.pane.value, o.scrim.value].filter(Boolean) as HTMLElement[]
    if (prefersReducedMotion() || !els.length) {
      track.snap(to)
      els.forEach((el) => { el.style.opacity = String(to) })
      done?.()
      return
    }
    const samples = track.to(to)
    for (const el of els) {
      el.style.opacity = String(to)
      const a = playSamples(el, samples, (v) => ({ opacity: v }))
      if (a) anims.push(a)
    }
    track.playing(anims[0] ?? null)
    if (!anims.length) { done?.(); return }
    anims[0]!.finished.then(() => { if (track.target === to) done?.() }, () => {})
  }

  function settleHidden() {
    shown.value = false
    instant.value = true
    for (const el of [o.pane.value, o.scrim.value]) if (el) el.style.opacity = ''
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { instant.value = false }) })
  }

  watch(
    () => o.active(),
    async (on) => {
      if (on) {
        const wasShown = shown.value
        shown.value = true
        if (!wasShown) track.snap(0)
        await nextTick() // the pane is in its levitated place and the scrim is mounted
        if (!o.active()) return
        play(1)
      } else if (shown.value) {
        if (o.snap?.()) {
          anims.forEach((a) => a.cancel())
          anims = []
          track.snap(0)
          settleHidden()
          return
        }
        play(0, () => { if (!o.active()) settleHidden() })
      }
    },
    { immediate: true, flush: 'post' },
  )
  onUnmounted(() => {
    cancelAnimationFrame(raf)
    anims.forEach((a) => a.cancel())
  })

  return { shown, instant, layer }
}

/** `DockedEdge`: the edge of a levitated pane that stays put while it's resized (start/end follow the direction) */
export type DockedEdge = 'top' | 'bottom' | 'start' | 'end'
/** `DragToResizeState.State` */
export type DragToResizeValue = 'default' | 'dragged' | 'expanded' | 'collapsed'

/** ThreePaneScaffoldDefaults.MinPaneWidth / MinPaneHeight */
export const MIN_PANE_SIZE = 48
/** `animate()`'s default `spring()`: DampingRatioNoBouncy, StiffnessMedium */
const RESIZE_SPRING: SpringSpec = { dampingRatio: 1, stiffness: 1500 }
/** Android's touch slop (8dp); a mouse drags on almost any movement (Compose's mouse slop: 0.125dp per 18dp of touch slop) */
const TOUCH_SLOP = 8
const MOUSE_SLOP = (0.125 / 18) * TOUCH_SLOP
/** What a press on the whole pane (no handle) leaves alone: the controls inside it */
const CONTROLS = 'input, textarea, select, button, a, label, summary, [contenteditable], [role="button"], [role="link"]'

/**
 * The levitated pane's inline style: its preferred size capped to the layout, on the modal layer. With drag to resize
 * the resized dimension is left out (useDragToResize writes it: a key bound to undefined would be cleared on every
 * re-render), and without a handle the pane keeps only the crosswise pan for touch.
 */
export function levitatedPaneStyle(o: { width?: string; height?: string; resize?: DockedEdge; handle: boolean; layer: number }) {
  const horizontal = o.resize === 'start' || o.resize === 'end'
  const style: Record<string, string | number> = { maxWidth: '100%', maxHeight: '100%', zIndex: o.layer }
  if (!o.resize || !horizontal) style.width = o.width ?? LEVITATE_WIDTH
  if (!o.resize || horizontal) style.height = o.height ?? LEVITATE_HEIGHT
  if (o.resize && !o.handle) style.touchAction = horizontal ? 'pan-y' : 'pan-x'
  return style
}

/** A CSS length along one axis, in px (px, %, rem/em; anything else: the whole space) */
function resolveLength(css: string, total: number): number {
  const v = css.trim()
  const n = parseFloat(v)
  if (/^[\d.]+px$/.test(v)) return n
  if (/^[\d.]+%$/.test(v)) return (n / 100) * total
  if (/^[\d.]+r?em$/.test(v)) {
    const root = typeof document !== 'undefined' ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 16
    return n * (root || 16)
  }
  return total
}

/**
 * Internal: drag-to-resize for a levitated pane, a port of material3-adaptive's `DragToResizeState` (with
 * `Modifier.dragToResize` / `clickToResize`). The pane keeps the edge it's docked to and moves the other one: its
 * size ranges from `min` (48dp by default, `ThreePaneScaffoldDefaults.MinPaneWidth/Height`) to `max` capped to the
 * layout; dragging to an end of that range makes it `collapsed`/`expanded`, a drag in between leaves it `dragged`
 * (no fling, no snapping). A click goes expanded → collapsed → default (its preferred size, or the size it was last
 * dragged to) → expanded, animated with `animate()`'s default spring, except from the untouched default state,
 * which Compose changes at once. The size is written to the DOM imperatively.
 */
export function useDragToResize(o: {
  edge: () => DockedEdge | undefined
  /** The pane is levitated */
  active: () => boolean
  pane: Ref<HTMLElement | undefined>
  /** The layout's size */
  scaffold: () => { width: number; height: number }
  /** The pane's preferred width and height (CSS lengths) */
  preferred: () => { width: string; height: string }
  min: () => number | undefined
  max: () => number | undefined
}) {
  const state = ref<DragToResizeValue>('default')
  const enabled = () => !!o.edge() && o.active()
  const horizontal = () => o.edge() === 'start' || o.edge() === 'end'

  let size = NaN
  let range: [number, number] = [0, 0]
  let lastMeasured = NaN
  let lastDragged = NaN
  let written: 'width' | 'height' | null = null

  /** DragToResizeState.size's setter: reaching an end of the range collapses or expands it */
  function setSize(v: number) {
    const [lo, hi] = range
    if (lo > hi) size = v
    else if (v <= lo) { state.value = 'collapsed'; size = lo }
    else if (v >= hi) { state.value = 'expanded'; size = hi }
    else size = v
  }
  function write() {
    const el = o.pane.value
    if (!el || !Number.isFinite(size)) return
    const dim = horizontal() ? 'width' : 'height'
    if (written && written !== dim) el.style[written] = ''
    el.style[dim] = `${size}px`
    written = dim
  }
  function clear() {
    if (written && o.pane.value) o.pane.value.style[written] = ''
    written = null
  }
  const targetSize = (s: DragToResizeValue) =>
    s === 'expanded' ? range[1] : s === 'collapsed' ? range[0] : s === 'default' ? (Number.isNaN(lastDragged) ? lastMeasured : lastDragged) : size

  // The resize animation, from wherever the size is (drags and re-measures keep the spring's value in step)
  const goal = ref(NaN)
  const spring = useSpring(
    () => [goal.value],
    ([v]) => {
      if (!enabled() || !Number.isFinite(v)) return
      // The animation only moves the size (Compose's animateTo sets the state first and animates the size): going
      // through setSize, its first frame at an end of the range flipped the state back (collapsed → default started
      // at the minimum and was marked collapsed again, so the next tap went the wrong way)
      const [lo, hi] = range
      size = lo > hi ? v! : Math.min(Math.max(v!, lo), hi)
      write()
    },
    RESIZE_SPRING,
  )
  const animate = (to: number) => { goal.value = to }
  function jump(v: number) {
    setSize(v)
    goal.value = size
    spring.snap()
    write()
  }

  /** getDraggedWidth / getDraggedHeight, on every layout of the levitated pane */
  function measure() {
    if (!enabled()) { clear(); return }
    const box = o.scaffold()
    const pref = o.preferred()
    const total = horizontal() ? box.width : box.height
    lastMeasured = Math.min(resolveLength(horizontal() ? pref.width : pref.height, total), total)
    range = [o.min() ?? MIN_PANE_SIZE, Math.min(o.max() ?? Infinity, total)]
    jump(Number.isNaN(size) ? targetSize(state.value) : size)
  }
  watch(
    [enabled, () => o.edge(), () => JSON.stringify(o.scaffold()), () => JSON.stringify(o.preferred()), () => o.min(), () => o.max()],
    measure,
    { flush: 'post' },
  )
  onMounted(measure)

  const nextState = (): DragToResizeValue =>
    state.value === 'expanded' ? 'collapsed' : state.value === 'collapsed' ? 'default' : 'expanded'

  /** DragToResizeState.animateTo(State) */
  function animateTo(target: DragToResizeValue) {
    if (state.value === target || !enabled()) return
    const to = targetSize(target)
    if (state.value === 'default') jump(to)
    else animate(to)
    state.value = target
  }

  // Dragging (Modifier.draggable along the edge's axis) and clicking (clickToResize)
  let pointer: number | null = null
  let start = 0
  let base = 0
  let slop = 0
  let dragging = false
  let suppressClick = false
  const coord = (e: PointerEvent) => (horizontal() ? e.clientX : e.clientY)
  /** convertDelta: the Right and Bottom states grow against the pointer */
  const sign = () => {
    const edge = o.edge()
    if (edge === 'top') return 1
    if (edge === 'bottom') return -1
    return (edge === 'start') !== isRtl(o.pane.value) ? 1 : -1
  }

  function onPointerDown(e: PointerEvent, whole: boolean) {
    if (e.button !== 0 || !enabled() || pointer !== null) return
    if (whole && (e.target as Element | null)?.closest?.(CONTROLS)) return
    pointer = e.pointerId
    start = coord(e)
    slop = e.pointerType === 'mouse' ? MOUSE_SLOP : TOUCH_SLOP
    dragging = false
    suppressClick = false
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    const d = coord(e) - start
    if (!dragging) {
      if (Math.abs(d) <= slop) return
      // The drag starts past the slop with only the overshoot (awaitTouchSlopOrCancellation)
      dragging = true
      suppressClick = true
      start += Math.sign(d) * slop
      base = size
      document.body.style.userSelect = 'none'
    }
    e.preventDefault()
    if (!enabled() || Number.isNaN(size)) return
    // dispatchRawDelta
    state.value = 'dragged'
    setSize(base + (coord(e) - start) * sign())
    lastDragged = size
    goal.value = size
    spring.snap()
    write()
  }
  function onPointerEnd(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    pointer = null
    if (dragging) document.body.style.userSelect = ''
    dragging = false
  }
  function onClick(e: MouseEvent, whole: boolean) {
    if (suppressClick) { suppressClick = false; return }
    if (whole && (e.target as Element | null)?.closest?.(CONTROLS)) return
    animateTo(nextState())
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    animateTo(nextState())
  }

  const bind = (whole: boolean) => ({
    pointerdown: (e: PointerEvent) => onPointerDown(e, whole),
    pointermove: onPointerMove,
    pointerup: onPointerEnd,
    pointercancel: onPointerEnd,
    click: (e: MouseEvent) => onClick(e, whole),
  })
  /** On the drag handle (a button): drags, clicks, Enter / Space */
  const handleHandlers = { ...bind(false), keydown: onKeydown }
  /** On the whole pane when there's no handle (Compose's levitatedProperties): drags, and clicks outside its controls */
  const paneHandlers = bind(true)

  onUnmounted(() => {
    if (dragging) document.body.style.userSelect = ''
  })

  return { state, nextState, handleHandlers, paneHandlers }
}

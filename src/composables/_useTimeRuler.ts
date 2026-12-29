// Internal: the scrolling, zooming time axis under MWaveform and MKeyframeTimeline. The scroller is a native one
// (momentum, touch, the browser's own scrollbar) whose content is as wide as the media at the current zoom; `inset`
// is the width of a fixed column at its left (the track headers).
//
// Zoom is relative: 1 fits the whole duration in the view, so a resize keeps it fitted. Zooming is a spring on a log
// scale (even steps look even) that keeps a point of the view in place. Time always runs left to right, as in every
// player: the scroller needs `dir="ltr"`, which also keeps `scrollLeft` positive.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { DEFAULT_SPATIAL, useSpring } from './_useSpring'
import { shouldReduceMotion } from './motion'
import { edgeSpeed } from './_useMarquee'

export interface TimeRulerOptions {
  scroller: Ref<HTMLElement | undefined>
  /** Seconds the axis spans */
  duration: () => number
  /** px of a fixed column over the left of the scroller, given the scroller's width */
  inset?: (width: number) => number
  /** px kept free before 0 and after the end, for what's drawn centered on a time there */
  pad?: number
  zoom: () => number | undefined
  onZoom: (zoom: number) => void
  /** Closest zoom, px per second */
  maxPxPerSecond: () => number
  /** Two fingers landed: drop whatever drag was going on */
  onPinch?: () => void
}

// Browsers stop laying out elements somewhere past 16 million px
const MAX_WIDTH = 8_000_000
const STEP = 1.6
const SCALE = 1000

export function useTimeRuler(o: TimeRulerOptions) {
  const pad = o.pad ?? 0
  const view = ref({ left: 0, top: 0, width: 0, height: 0 })
  const inset = () => o.inset?.(view.value.width) ?? 0
  const duration = computed(() => { const d = o.duration(); return Number.isFinite(d) && d > 0 ? d : 0 })
  /** px of the view that show the axis */
  const viewWidth = computed(() => Math.max(0, view.value.width - inset()))
  const fitPps = computed(() => (duration.value ? Math.max(1, viewWidth.value - 2 * pad) / duration.value : 0))
  const maxZoom = computed(() => {
    if (!fitPps.value || !viewWidth.value) return Infinity
    return Math.max(1, Math.min(o.maxPxPerSecond(), MAX_WIDTH / duration.value) / fitPps.value)
  })
  const clamp = (z: number) => (Number.isFinite(z) ? Math.min(maxZoom.value, Math.max(1, z)) : 1)

  const target = ref(clamp(o.zoom() ?? 1))
  const zoom = ref(target.value)
  const pps = computed(() => fitPps.value * zoom.value)
  /** Width of the axis, px */
  const width = computed(() => (duration.value ? 2 * pad + duration.value * pps.value : viewWidth.value))
  const xOf = (t: number) => pad + t * pps.value
  const timeAt = (x: number) => (pps.value ? Math.min(duration.value, Math.max(0, (x - pad) / pps.value)) : 0)

  function readView() {
    const el = o.scroller.value
    if (!el) return
    const v = view.value
    if (v.left === el.scrollLeft && v.top === el.scrollTop && v.width === el.clientWidth && v.height === el.clientHeight) return
    view.value = { left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth, height: el.clientHeight }
  }

  /** The time under a client x, wherever it's scrolled */
  function timeAtClient(clientX: number): number {
    const el = o.scroller.value
    if (!el) return 0
    return timeAt(clientX - el.getBoundingClientRect().left - inset() + el.scrollLeft)
  }

  // What's rendered around the view: a window that only moves once the view has crossed a whole view's width, so a
  // scroll doesn't re-render on every pixel
  const chunk = computed(() => (viewWidth.value ? Math.floor(view.value.left / viewWidth.value) : 0))
  const windowPx = computed(() => {
    const w = viewWidth.value
    if (!w) return { from: 0, to: 0 }
    return { from: Math.max(0, (chunk.value - 1) * w), to: Math.min(width.value, (chunk.value + 2) * w) }
  })

  // ── Zoom ──────────────────────────────────────────────────────────────────────────────────────────────────
  let emitted = target.value
  let anchor = { px: 0, time: 0 }
  const { snap } = useSpring(() => [Math.log(target.value) * SCALE], ([v]) => applyZoom(Math.exp(v! / SCALE)), DEFAULT_SPATIAL)

  function applyZoom(z: number) {
    z = Math.min(maxZoom.value, Math.max(1, z))
    if (z === zoom.value) return
    zoom.value = z
    scrollAfterRender(xOf(anchor.time) - anchor.px)
  }
  function scrollAfterRender(left: number) {
    left = Math.max(0, Math.min(left, width.value - viewWidth.value))
    view.value = { ...view.value, left }
    // The content has its new width only once it has rendered
    nextTick(() => { if (o.scroller.value) o.scroller.value.scrollLeft = left })
  }

  /** `px`: the point of the view that stays in place (default its middle); `time`: what ends up there */
  function zoomTo(z: number, opts: { px?: number; time?: number; animate?: boolean } = {}) {
    const px = opts.px ?? viewWidth.value / 2
    anchor = { px, time: opts.time ?? timeAt(view.value.left + px) }
    target.value = clamp(z)
    if (opts.animate === false || shouldReduceMotion()) snap()
    if (target.value !== emitted) {
      emitted = target.value
      o.onZoom(emitted)
    }
  }
  const zoomIn = () => zoomTo(target.value * STEP)
  const zoomOut = () => zoomTo(target.value / STEP)
  const fit = () => zoomTo(1)
  /** Zooms so a range fills the view, a small margin each side */
  function zoomToRange(start: number, end: number, animate = true) {
    const span = Math.max(end - start, 1e-3)
    if (!fitPps.value) return
    zoomTo((viewWidth.value * 0.9) / span / fitPps.value, { time: (start + end) / 2, animate })
  }
  watch(o.zoom, (z) => {
    if (z === undefined || z === emitted) return
    emitted = z
    zoomTo(z)
  })
  // The duration arrived or the view changed: a zoom past the new limit comes back inside it
  watch(maxZoom, (max) => {
    if (target.value > max) zoomTo(max, { animate: false })
  })

  // ── Scrolling to a time ───────────────────────────────────────────────────────────────────────────────────
  const inView = (t: number) => {
    const x = xOf(t) - view.value.left
    return x >= 0 && x <= viewWidth.value
  }
  /** Scrolls a time into the view if it's out of it. `start` leaves it near the left, with what comes next ahead */
  function reveal(t: number, align: 'nearest' | 'start' | 'center' = 'nearest', force = false) {
    const el = o.scroller.value
    if (!el || (!force && inView(t))) return
    const x = xOf(t)
    const w = viewWidth.value
    const left = align === 'center' ? x - w / 2 : align === 'start' ? x - w * 0.1 : x < view.value.left ? x - 32 : x - w + 32
    el.scrollLeft = Math.max(0, Math.min(left, width.value - w))
    readView()
  }
  /** Keeps a moving playhead in sight. It turns the page when the playhead runs off it, and leaves a view alone that the user scrolled elsewhere */
  function followTime(from: number, to: number, mode: boolean | 'center') {
    if (!mode || !viewWidth.value || zoom.value <= 1) return
    if (mode === 'center') return reveal(to, 'center', true)
    if (inView(from) && !inView(to)) reveal(to, to > from ? 'start' : 'nearest')
  }

  // Dragging near an edge scrolls: the pointer stays still, so the drag's own update runs from here
  let edgeRaf = 0
  let edgeX = 0
  let edgeMove: (() => void) | null = null
  function edgeScroll(clientX: number, onScroll: () => void) {
    edgeX = clientX
    edgeMove = onScroll
    if (!edgeRaf) edgeRaf = requestAnimationFrame(edgeTick)
  }
  function edgeTick() {
    edgeRaf = 0
    const el = o.scroller.value
    if (!el || !edgeMove) return
    const r = el.getBoundingClientRect()
    const speed = edgeSpeed(edgeX, r.left + inset(), r.right, Math.min(32, viewWidth.value / 6), 14)
    if (speed) {
      const before = el.scrollLeft
      el.scrollLeft = before + speed
      if (el.scrollLeft !== before) {
        readView()
        edgeMove()
      }
    }
    // The drag may have ended in there
    if (edgeMove !== null) edgeRaf = requestAnimationFrame(edgeTick)
  }
  function stopEdgeScroll() {
    cancelAnimationFrame(edgeRaf)
    edgeRaf = 0
    edgeMove = null
  }

  // ── Wheel and pinch ───────────────────────────────────────────────────────────────────────────────────────
  const viewPx = (clientX: number) => clientX - o.scroller.value!.getBoundingClientRect().left - inset()
  function onWheel(e: WheelEvent) {
    // Ctrl + wheel is also what a trackpad pinch sends; a plain wheel stays the page's
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    const px = viewPx(e.clientX)
    if (px < 0) return
    zoomTo(target.value * Math.exp(-e.deltaY * 0.002 * (e.deltaMode === 1 ? 16 : 1)), { px, animate: false })
  }
  let pinch: { dist: number; zoom: number; px: number; time: number } | null = null
  const spread = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY) || 1
  function onTouchStart(e: TouchEvent) {
    if (e.touches.length !== 2) return
    o.onPinch?.()
    const px = viewPx((e.touches[0]!.clientX + e.touches[1]!.clientX) / 2)
    pinch = { dist: spread(e), zoom: zoom.value, px, time: timeAt(view.value.left + px) }
  }
  function onTouchMove(e: TouchEvent) {
    if (!pinch || e.touches.length !== 2) return
    if (e.cancelable) e.preventDefault()
    zoomTo((pinch.zoom * spread(e)) / pinch.dist, { px: pinch.px, time: pinch.time, animate: false })
  }
  function onTouchEnd(e: TouchEvent) {
    if (e.touches.length < 2) pinch = null
  }

  let ro: ResizeObserver | undefined
  let el: HTMLElement | undefined
  onMounted(() => {
    el = o.scroller.value
    if (!el) return
    el.addEventListener('scroll', readView, { passive: true })
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    readView()
    if (typeof ResizeObserver === 'undefined') return
    ro = new ResizeObserver(readView)
    ro.observe(el)
  })
  onBeforeUnmount(() => {
    stopEdgeScroll()
    ro?.disconnect()
    if (!el) return
    el.removeEventListener('scroll', readView)
    el.removeEventListener('wheel', onWheel)
    el.removeEventListener('touchstart', onTouchStart)
    el.removeEventListener('touchmove', onTouchMove)
    el.removeEventListener('touchend', onTouchEnd)
    el.removeEventListener('touchcancel', onTouchEnd)
  })

  return {
    view, viewWidth, duration, zoom, target, maxZoom, pps, width, windowPx, xOf, timeAt, timeAtClient, readView,
    zoomTo, zoomIn, zoomOut, fit, zoomToRange, inView, reveal, followTime, edgeScroll, stopEdgeScroll,
    canZoomIn: computed(() => target.value < maxZoom.value * 0.999),
    canZoomOut: computed(() => target.value > 1.001),
  }
}

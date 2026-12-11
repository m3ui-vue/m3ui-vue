import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { shouldReduceMotion } from './motion'
import { isRtl, logicalKey } from './_rtl'
import { useLocale } from './useLocale'

/**
 * Pane resizing for the two-pane adaptive layouts (MListDetail, MSupportingPane), after androidx
 * material3-adaptive's `PaneExpansionState`: the user drags the handle in the 24dp spacer; on release the fling
 * carries on (`settleToAnchorIfNeeded` runs the scrollable fling first) and the pane settles to the anchor closest
 * to where it would stop; a fling that runs into an edge with velocity to spare (still past 200px/s) settles to
 * the closest anchor in its direction (`getPositionOfTheClosestAnchor`). Compose's default anchoring spring
 * (dampingRatio 0.8, stiffness 380). The fling is an exponential decay (like MCarousel's), approximating
 * Android's spline-based one, and it isn't played on its own: the spring starts at the release with its velocity.
 * A tap or Enter on the handle goes to the next anchor along the layout (PaneExpansionState.nextAnchor).
 *
 * Anchors come in two kinds. Numbers and `'NN%'` are the width of the side pane (the list, the supporting pane), so
 * 360/412 mean the same in both layouts: 0 collapses that pane, '100%' the other one (a departure, kept as the
 * default). Objects are Compose's `PaneExpansionAnchor`s, positions of the handle (the middle of the 24dp spacer)
 * measured from the layout's start, i.e. where the *first* pane ends: `{ proportion: 0.3 }` (`Proportion`, of the
 * whole width), `{ fromStart: 240 }` / `{ fromEnd: 240 }` (`Offset.fromStart` / `Offset.fromEnd`, px). A position
 * within half a spacer of an edge collapses the pane on that side (ThreePaneScaffold's measure). Start and end follow
 * the text direction (`positionIn` mirrors them right to left). Widths are written to the DOM imperatively (no
 * per-frame re-render of the slots).
 */
export type PaneAnchor =
  | number
  | `${number}%`
  | { proportion: number }
  | { fromStart: number }
  | { fromEnd: number }

export const DEFAULT_PANE_ANCHORS: PaneAnchor[] = [0, 360, 412, '50%', '100%']
export const PANE_SPACER = 24

/** How an anchor is spoken (PaneExpansionAnchor.description): a percentage, or px from the start or the end */
export type PaneAnchorDescription = { kind: 'percent' | 'start' | 'end'; n: number }

/**
 * An anchor's description as Compose words it, as a position of the handle: `Proportion` is "N percent",
 * `Offset.fromStart`/`fromEnd` "N from start/end". Side-pane widths say the same of the handle they put: a
 * percentage of the space for 'NN%' (and 0, which is a collapsed pane), px from that pane's edge for other numbers.
 */
export function describePaneAnchor(a: PaneAnchor, side: 'start' | 'end'): PaneAnchorDescription {
  if (typeof a === 'object') {
    if ('proportion' in a) return { kind: 'percent', n: Math.trunc(a.proportion * 100) }
    if ('fromStart' in a) return { kind: 'start', n: Math.trunc(a.fromStart) }
    return { kind: 'end', n: Math.trunc(a.fromEnd) }
  }
  const pct = typeof a === 'string' ? parseFloat(a) : a === 0 ? 0 : null
  if (pct !== null) return { kind: 'percent', n: Math.trunc(side === 'start' ? pct : 100 - pct) }
  return { kind: side, n: Math.trunc((a as number) + PANE_SPACER / 2) }
}

const STIFFNESS = 380
const DAMPING = 0.8
const VELOCITY_THRESHOLD = 200
const SUBSTEP = 0.004
const TAP_SLOP = 4
/** Exponential fling decay rate (1/s): a release at v px/s would travel v / FLING_FRICTION px */
const FLING_FRICTION = 4

export function usePaneResize(o: {
  /** The resized pane */
  /** The resized pane (it may change: the first or the second of whichever two panes are shown) */
  pane: Readonly<Ref<HTMLElement | undefined>>
  /** The handle (separator) */
  handle: Ref<HTMLElement | undefined>
  /** resizable && two panes */
  enabled: () => boolean
  /** Which side of the layout the resized pane is on */
  side: 'start' | 'end'
  /** The layout's width */
  width: Ref<number>
  anchors: () => PaneAnchor[] | undefined
  /** The pane's width before any resize (a CSS length) */
  initial: () => string
  storageKey: () => string | undefined
  /** Emitted after a resize settles */
  onChange?: (anchor: PaneAnchor) => void
}) {
  const anchor = ref<PaneAnchor | null>(null)
  const dragging = ref(false)
  /** Which pane a settled resize has collapsed: the resized one ('pane') or the other one ('other') */
  const collapsed = ref<'pane' | 'other' | null>(null)
  /** The handle's position along the layout, 0–100, for aria-valuenow */
  const position = ref(0)
  /** Where a tap would take the handle (PaneExpansionState.nextAnchor), for the handle's action description */
  const next = ref<PaneAnchor | null>(null)

  const anchors = () => {
    const list = o.anchors()
    return list && list.length ? list : DEFAULT_PANE_ANCHORS
  }
  const avail = () => Math.max(0, o.width.value - PANE_SPACER)
  const clamp = (px: number) => Math.min(avail(), Math.max(0, px))
  /** A Compose anchor's position in the layout (PaneExpansionAnchor.positionIn), from the start edge */
  const anchorPosition = (a: Exclude<PaneAnchor, number | string>) => {
    const total = Math.max(0, o.width.value)
    if ('proportion' in a) return Math.min(total, Math.max(0, Math.round(total * a.proportion)))
    if ('fromStart' in a) return Math.max(0, a.fromStart)
    return total - Math.max(0, a.fromEnd)
  }
  const resolve = (a: PaneAnchor) => {
    if (typeof a === 'number') return clamp(a)
    if (typeof a === 'string') return clamp((parseFloat(a) / 100) * avail())
    // The handle sits in the middle of the spacer: the first pane ends half a spacer before it
    const p = anchorPosition(a)
    const half = PANE_SPACER / 2
    return clamp(o.side === 'start' ? p - half : o.width.value - p - half)
  }
  const same = (a: PaneAnchor, b: PaneAnchor) => JSON.stringify(a) === JSON.stringify(b)

  let px = 0
  let owned = false // the width on the pane is ours
  let busy = false // dragging or settling: the watcher below leaves the width alone
  let raf = 0

  function write(value: number) {
    px = value
    if (o.pane.value) o.pane.value.style.width = `${value}px`
  }
  function settled() {
    const max = avail()
    collapsed.value = px <= 0.5 ? 'pane' : px >= max - 0.5 && max > 0 ? 'other' : null
    const handlePos = o.side === 'start' ? px : max - px
    position.value = max ? Math.round((handlePos / max) * 100) : 0
    next.value = nextAnchor()
  }

  // Lays the pane out from the settled anchor (or the initial width) whenever the layout changes
  function apply() {
    const el = o.pane.value
    if (!el || busy) return
    if (!o.enabled()) {
      // Clears only its own width: without `resizable` the template binds it
      if (owned) el.style.width = ''
      owned = false
      collapsed.value = null
      return
    }
    owned = true
    if (anchor.value !== null) {
      write(resolve(anchor.value))
    } else {
      const css = o.initial().trim()
      el.style.width = css
      // px and % resolve without reading layout; anything else (rem, calc) is measured
      if (/^[\d.]+px$/.test(css)) px = clamp(parseFloat(css))
      else if (/^[\d.]+%$/.test(css)) px = resolve(css as PaneAnchor)
      else px = el.offsetWidth
    }
    settled()
  }
  watch([() => o.enabled(), o.width, () => o.initial(), () => JSON.stringify(anchor.value), () => JSON.stringify(anchors())], apply, { flush: 'post' })
  // Another pane resized: the previous one gets its layout width back
  watch(
    () => o.pane.value,
    (el, old) => {
      if (old === el) return
      if (old) {
        if (owned) old.style.width = ''
        owned = false
      }
      apply()
    },
    { flush: 'post' },
  )

  onMounted(() => {
    const key = o.storageKey()
    if (key) {
      try {
        const raw = localStorage.getItem(`m3-pane-${key}`)
        if (raw !== null) {
          const saved = JSON.parse(raw) as PaneAnchor
          if (anchors().some((a) => same(a, saved))) anchor.value = saved
        }
      } catch { /* unavailable or malformed: keep the default */ }
    }
    apply()
  })
  onUnmounted(() => cancelAnimationFrame(raf))

  function commit(a: PaneAnchor) {
    anchor.value = a
    const key = o.storageKey()
    if (key) {
      try { localStorage.setItem(`m3-pane-${key}`, JSON.stringify(a)) } catch { /* ignore */ }
    }
    o.onChange?.(a)
  }

  function animateTo(a: PaneAnchor, velocity = 0) {
    cancelAnimationFrame(raf)
    const target = resolve(a)
    const reduced = shouldReduceMotion()
    if (reduced || !o.pane.value) {
      busy = false
      write(target)
      commit(a)
      settled()
      return
    }
    busy = true
    collapsed.value = null // shown while it opens; settled() hides it again if it ends collapsed
    let pos = px
    let vel = velocity
    let last = performance.now()
    const c = 2 * DAMPING * Math.sqrt(STIFFNESS)
    const frame = (now: number) => {
      let dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      while (dt > 0) {
        const h = Math.min(dt, SUBSTEP)
        dt -= h
        vel += (-STIFFNESS * (pos - target) - c * vel) * h
        pos += vel * h
      }
      if (Math.abs(pos - target) < 0.5 && Math.abs(vel) < 1) {
        raf = 0
        busy = false
        write(target)
        commit(a)
        settled()
        return
      }
      write(clamp(pos))
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
  }

  /** The anchor a release at `px` with `velocity` (px/s, positive = wider) settles to */
  function settleAnchor(velocity: number): PaneAnchor {
    const list = anchors()
    const max = avail()
    // Where the fling stops, and the velocity left if it hits an edge first (v - k·distance for an exponential decay)
    let at = px + velocity / FLING_FRICTION
    let left = 0
    if (at > max) { left = velocity - FLING_FRICTION * (max - px); at = max }
    else if (at < 0) { left = velocity + FLING_FRICTION * px; at = 0 }
    const cost = (a: PaneAnchor) => {
      const delta = resolve(a) - at
      if (left >= VELOCITY_THRESHOLD) return delta < 0 ? max - delta : delta
      if (left <= -VELOCITY_THRESHOLD) return delta > 0 ? max + delta : -delta
      return Math.abs(delta)
    }
    return list.reduce((best, a) => (cost(a) < cost(best) ? a : best), list[0]!)
  }

  /**
   * PaneExpansionState.nextAnchor (tap / Enter on the handle): the first anchor whose handle position lies past the
   * current one along the layout, left to right on screen (positions are mirrored right to left), or after the last
   * one the first position. Departure: Compose wraps to the first anchor of the list as given, here to the first
   * position, so a list not in position order can't get stuck.
   */
  function nextAnchor(): PaneAnchor {
    const half = PANE_SPACER / 2
    const total = o.width.value
    const rtl = isRtl(o.handle.value ?? o.pane.value)
    const physical = (w: number) => {
      const p = o.side === 'start' ? w + half : total - w - half
      return rtl ? total - p : p
    }
    const current = physical(px)
    const sorted = anchors()
      .map((a) => ({ a, x: physical(resolve(a)) }))
      .sort((m, n) => m.x - n.x)
    return (sorted.find((m) => m.x > current + 0.5) ?? sorted[0]!).a
  }
  function stepAnchor(dir: 1 | -1): PaneAnchor {
    const sorted = [...anchors()].sort((a, b) => resolve(a) - resolve(b))
    if (dir > 0) return sorted.find((a) => resolve(a) > px + 0.5) ?? sorted[sorted.length - 1]!
    return [...sorted].reverse().find((a) => resolve(a) < px - 0.5) ?? sorted[0]!
  }

  // Pointer drag
  let startX = 0
  let startPx = 0
  let moved = false
  let samples: { t: number; px: number }[] = []
  let sign = 1

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || !o.enabled() || !o.pane.value) return
    cancelAnimationFrame(raf)
    raf = 0
    busy = true
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    startX = e.clientX
    startPx = px
    moved = false
    samples = [{ t: e.timeStamp, px }]
    // The pane grows toward the handle's movement on the start side, away from it on the end side
    sign = (o.side === 'start' ? 1 : -1) * (isRtl(o.handle.value) ? -1 : 1)
    dragging.value = true
    collapsed.value = null
    document.body.style.userSelect = 'none'
  }
  function onPointerMove(e: PointerEvent) {
    if (!dragging.value) return
    const dx = (e.clientX - startX) * sign
    if (!moved && Math.abs(dx) < TAP_SLOP) return
    moved = true
    write(clamp(startPx + dx))
    samples.push({ t: e.timeStamp, px })
    if (samples.length > 8) samples.shift()
  }
  function onPointerUp(e: PointerEvent) {
    if (!dragging.value) return
    dragging.value = false
    document.body.style.userSelect = ''
    if (!moved) {
      animateTo(nextAnchor())
      return
    }
    // Velocity over the last 100ms of movement (VelocityTracker's horizon); none once the pointer has rested
    // 40ms before lifting (AssumePointerMoveStoppedMilliseconds)
    const last = samples[samples.length - 1]!
    const recent = samples.filter((s) => e.timeStamp - s.t <= 100)
    const first = recent[0]
    const dt = first ? (last.t - first.t) / 1000 : 0
    const velocity = dt > 0 && e.timeStamp - last.t <= 40 ? (last.px - first!.px) / dt : 0
    animateTo(settleAnchor(velocity), velocity)
  }
  function onPointerCancel() {
    if (!dragging.value) return
    dragging.value = false
    document.body.style.userSelect = ''
    animateTo(settleAnchor(0))
  }

  function onKeydown(e: KeyboardEvent) {
    if (!o.enabled()) return
    const key = logicalKey(e, o.handle.value)
    // ArrowRight moves the handle toward the end: the start pane grows, the end pane shrinks
    const grow = o.side === 'start' ? 1 : -1
    let target: PaneAnchor | null = null
    const sorted = () => [...anchors()].sort((a, b) => resolve(a) - resolve(b))
    if (key === 'ArrowRight') target = stepAnchor(grow as 1 | -1)
    else if (key === 'ArrowLeft') target = stepAnchor(-grow as 1 | -1)
    else if (e.key === 'Home') target = o.side === 'start' ? sorted()[0]! : sorted()[sorted().length - 1]!
    else if (e.key === 'End') target = o.side === 'start' ? sorted()[sorted().length - 1]! : sorted()[0]!
    else if (e.key === 'Enter' || e.key === ' ') target = nextAnchor()
    if (target === null) return
    e.preventDefault()
    animateTo(target)
  }

  const handlers = {
    pointerdown: onPointerDown,
    pointermove: onPointerMove,
    pointerup: onPointerUp,
    pointercancel: onPointerCancel,
    keydown: onKeydown,
  }
    // PaneExpansionState.defaultDragHandleSemantics: "Current pane split, <anchor>" once settled on an anchor (the
  // state, aria-valuetext here) and "Change pane split to <next anchor>" (the click's label, aria-description)
  const t = useLocale()
  const spoken = (a: PaneAnchor) => {
    const d = describePaneAnchor(a, o.side)
    const tpl = d.kind === 'percent' ? t.paneAnchorPercent : d.kind === 'start' ? t.paneAnchorFromStart : t.paneAnchorFromEnd
    return tpl.replace('{n}', String(d.n))
  }
  const valueText = computed(() => (anchor.value === null ? undefined : t.paneSplitState.replace('{anchor}', spoken(anchor.value))))
  const actionText = computed(() => (next.value === null ? undefined : t.paneSplitAction.replace('{anchor}', spoken(next.value))))
  return { dragging, collapsed, position, anchor: computed(() => anchor.value), handlers, valueText, actionText }
}

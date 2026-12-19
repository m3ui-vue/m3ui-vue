// The drag-to-reorder engine shared by MDragDropList (vertical) and MTabs' `reorderable` (horizontal).
//
// Pointer Events, not native HTML5 drag-and-drop: native DnD never fires for touch on most mobile browsers, can't
// be styled, and gives no way to animate the other items out of the way.
//
// Motion follows the library convention (see CLAUDE.md): every item's offset along the axis is a spring stepped in
// one rAF loop, held in plain variables and written straight to `style.transform`, never a CSS transition or a
// reactive :style binding. Standard `DefaultSpatial` (dampingRatio 0.9, stiffness 700), MTabs' indicator spring.
//
// Positions are kept in *logical* units along the axis: on a horizontal axis in a right-to-left page, position 0
// is the right end and grows leftwards, so the same index math works in both directions. Only `write` and the
// pointer delta convert to physical pixels.
import { ref, onBeforeUpdate, onUpdated, onMounted, onBeforeUnmount, type Ref } from 'vue'
import { isRtl } from './_rtl'
import { announce } from './useAnnounce'
import { useDragPress } from './_useDragPress'
import { shouldReduceMotion } from './motion'

export type ReorderId = string | number
type Spring = { pos: number; vel: number; target: number }

export interface ReorderOptions<T> {
  /** The items in their current order */
  items: () => readonly T[]
  keyOf: (item: T) => ReorderId
  /** Axis the items are laid out along: 'y' (a list) or 'x' (a row, logical order under RTL) */
  axis: 'x' | 'y'
  /** Root element: gets the non-passive touchmove that blocks scrolling while dragging */
  root: Ref<HTMLElement | null>
  /** Reordering allowed (pointer drags) */
  enabled: () => boolean
  /** Animate any change of order with FLIP, including the parent's own (default: always) */
  flip?: () => boolean
  /** Applies a move: emit the new order */
  commit: (from: number, to: number) => void
  /** Restores the order a keyboard grab started from (Escape) */
  restore?: (origin: T[], from: number, to: number) => void
  /** Item that can't be picked up (it can still be passed over) */
  isLocked?: (item: T, index: number) => boolean
  /** Scroll container to auto-scroll when the pointer nears its edges while dragging */
  scrollEl?: () => HTMLElement | null
  /** Called whenever an item's offset is written, with the physical offset in px */
  onWrite?: (id: ReorderId, offset: number) => void
  /**
   * Called in onUpdated when FLIP re-bases an item that moved in the layout, with its physical natural offset
   * before and after (offsetLeft/offsetTop)
   */
  onRebase?: (id: ReorderId, before: number, after: number) => void
  /** Called on every pointer move of an active drag, with the pointer's position (MEditorTabs' drag out of the row) */
  onDragMove?: (id: ReorderId, x: number, y: number) => void
}

const DAMPING = 0.9
const STIFFNESS = 700
// Auto-scroll: within this many px of the scroll container's edge, up to this many px per second
const EDGE = 48
const MAX_SCROLL_SPEED = 900

const INTERACTIVE = 'input, textarea, select, button, a, label, [contenteditable]'

interface DragState {
  id: ReorderId
  from: number
  to: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  startScroll: number
  active: boolean
  /** Logical start of each item along the axis, and its size */
  starts: number[]
  sizes: number[]
  gap: number
}

export function useReorder<T>(o: ReorderOptions<T>) {
  const els = new Map<ReorderId, HTMLElement>()
  const springs = new Map<ReorderId, Spring>()
  // 1, or -1 on a horizontal axis in a right-to-left page; refreshed when a drag starts and before every FLIP
  let sign = 1

  // Reactive only for classes (lifted look); per-frame state stays in `drag`/`springs`.
  const draggingId = ref<ReorderId | null>(null)
  const settlingId = ref<ReorderId | null>(null)
  const grabbedId = ref<ReorderId | null>(null)

  let drag: DragState | null = null
  let suppressClick = false

  // Press → activate (thresholds, long press, scroll and selection blocking) is the shared _useDragPress
  const press = useDragPress<DragState>(o.root, {
    activate: (p) => activate(p.data),
    move: (p) => {
      p.data.lastX = p.x
      p.data.lastY = p.y
      update()
      o.onDragMove?.(p.data.id, p.x, p.y)
    },
    end: (p, commit) => finishDrag(commit ? p.data.to : p.data.from),
    release: () => { drag = null },
  })

  function setEl(id: ReorderId, el: unknown) {
    if (el) els.set(id, el as HTMLElement)
    else {
      els.delete(id)
      springs.delete(id)
    }
  }

  function springOf(id: ReorderId): Spring {
    let s = springs.get(id)
    if (!s) {
      s = { pos: 0, vel: 0, target: 0 }
      springs.set(id, s)
    }
    return s
  }

  const refreshSign = () => {
    sign = o.axis === 'x' && o.root.value && isRtl(o.root.value) ? -1 : 1
  }
  /** Physical offset of an item from its natural place, in px */
  const offsetOf = (id: ReorderId) => sign * (springs.get(id)?.pos ?? 0)
  const physStart = (el: HTMLElement) => (o.axis === 'x' ? el.offsetLeft : el.offsetTop)
  const size = (el: HTMLElement) => (o.axis === 'x' ? el.offsetWidth : el.offsetHeight)
  // offsetLeft/offsetTop ignore transforms, so this is the natural layout even mid-animation
  const logicalStart = (el: HTMLElement) => (sign < 0 ? -(el.offsetLeft + el.offsetWidth) : physStart(el))
  const scrollPos = (el: HTMLElement) => (o.axis === 'x' ? sign * el.scrollLeft : el.scrollTop)

  function write(id: ReorderId, s: Spring) {
    const el = els.get(id)
    const off = Math.abs(s.pos) < 0.01 ? 0 : sign * s.pos
    if (el) el.style.transform = off ? `translate${o.axis === 'x' ? 'X' : 'Y'}(${off}px)` : ''
    o.onWrite?.(id, off)
  }

  let raf = 0
  let last = 0
  function kick() {
    if (raf) return
    last = performance.now()
    raf = requestAnimationFrame(step)
  }
  function step(now: number) {
    raf = 0
    const dt = Math.min((now - last) / 1000, 1 / 30)
    last = now
    if (drag?.active) autoScroll(dt)
    let moving = false
    for (const [id, s] of springs) {
      // The item under the pointer follows it directly; update() sets its pos.
      if (drag?.active && id === drag.id) {
        write(id, s)
        continue
      }
      const accel = -STIFFNESS * (s.pos - s.target) - 2 * DAMPING * Math.sqrt(STIFFNESS) * s.vel
      s.vel += accel * dt
      s.pos += s.vel * dt
      if (Math.abs(s.pos - s.target) < 0.5 && Math.abs(s.vel) < 5) {
        s.pos = s.target
        s.vel = 0
      } else {
        moving = true
      }
      write(id, s)
    }
    if (moving || drag?.active) {
      last = now
      raf = requestAnimationFrame(step)
    } else {
      settlingId.value = null
    }
  }

  const isLifted = (id: ReorderId) => draggingId.value === id || settlingId.value === id || grabbedId.value === id

  // ---------- Pointer dragging ----------

  /**
   * pointerdown on an item (or its handle, `fromHandle`). Mouse and pen start after 4px of movement, so a click
   * stays a click; touch on the item itself needs a 350ms long press so a swipe still scrolls (a handle with
   * `touch-action: none` starts right away).
   */
  function onPointerDown(e: PointerEvent, index: number, fromHandle = false) {
    if (!o.enabled() || drag || e.button !== 0) return
    const item = o.items()[index]
    if (!item || o.isLocked?.(item, index)) return
    const id = o.keyOf(item)
    // Let the item's own controls (checkboxes, switches, links...) work normally.
    if (!fromHandle) {
      const itemEl = els.get(id)
      const ctl = (e.target as Element).closest(INTERACTIVE)
      if (ctl && ctl !== itemEl && (!itemEl || itemEl.contains(ctl))) return
    }
    suppressClick = false
    drag = {
      id,
      from: index,
      to: index,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startScroll: 0,
      active: false,
      starts: [],
      sizes: [],
      gap: 0,
    }
    press.start(e, drag, { instant: fromHandle })
  }

  // The press became a drag: measure the items. False aborts it (an item isn't rendered)
  function activate(d: DragState): boolean {
    if (drag !== d || d.active) return false
    refreshSign()
    const list = o.items().map((it) => els.get(o.keyOf(it)))
    if (list.some((el) => !el)) return false
    d.starts = list.map((el) => logicalStart(el!))
    d.sizes = list.map((el) => size(el!))
    d.gap = list.length > 1 ? d.starts[1]! - d.starts[0]! - d.sizes[0]! : 0
    const sc = o.scrollEl?.()
    d.startScroll = sc ? scrollPos(sc) : 0
    d.active = true
    draggingId.value = d.id
    springOf(d.id).vel = 0
    kick()
    return true
  }

  /** Logical distance the item has travelled: pointer delta plus whatever the container auto-scrolled */
  function delta(d: DragState) {
    const raw = o.axis === 'x' ? sign * (d.lastX - d.startX) : d.lastY - d.startY
    const sc = o.scrollEl?.()
    return raw + (sc ? scrollPos(sc) - d.startScroll : 0)
  }

  function update() {
    if (!drag) return
    const { starts, sizes, from, gap } = drag
    const n = starts.length
    // Keep the lifted item within the list's own bounds.
    const min = starts[0]! - starts[from]!
    const max = starts[n - 1]! + sizes[n - 1]! - sizes[from]! - starts[from]!
    const d = Math.min(max, Math.max(min, delta(drag)))
    const center = starts[from]! + d + sizes[from]! / 2
    let to = from
    // Inclusive: the clamp above stops the item exactly at the first/last item's midpoint,
    // so a strict comparison would make the two ends unreachable.
    for (let i = from + 1; i < n; i++) if (center >= starts[i]! + sizes[i]! / 2) to = i
    for (let i = from - 1; i >= 0; i--) if (center <= starts[i]! + sizes[i]! / 2) to = i
    drag.to = to
    const shift = sizes[from]! + gap
    o.items().forEach((it, i) => {
      const s = springOf(o.keyOf(it))
      if (i === from) {
        s.pos = d
        return
      }
      s.target = from < to && i > from && i <= to ? -shift : from > to && i >= to && i < from ? shift : 0
    })
    kick()
  }

  // Scrolls the container while the pointer is near one of its edges (faster the closer it gets)
  function autoScroll(dt: number) {
    const sc = o.scrollEl?.()
    if (!sc || !drag) return
    const r = sc.getBoundingClientRect()
    const p = o.axis === 'x' ? drag.lastX : drag.lastY
    const lo = o.axis === 'x' ? r.left : r.top
    const hi = o.axis === 'x' ? r.right : r.bottom
    if (hi - lo <= EDGE * 2) return
    let v = 0
    if (p < lo + EDGE) v = -Math.min(1, (lo + EDGE - p) / EDGE)
    else if (p > hi - EDGE) v = Math.min(1, (p - (hi - EDGE)) / EDGE)
    if (!v) return
    const before = o.axis === 'x' ? sc.scrollLeft : sc.scrollTop
    const next = before + v * MAX_SCROLL_SPEED * dt
    if (o.axis === 'x') sc.scrollLeft = next
    else sc.scrollTop = next
    if ((o.axis === 'x' ? sc.scrollLeft : sc.scrollTop) !== before) update()
  }

  function finishDrag(to: number) {
    if (!drag) return
    const { id, from } = drag
    drag = null
    draggingId.value = null
    settlingId.value = id
    // The click that follows a drag's pointerup isn't a click on the item
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
    // Everything heads home; if the parent applies the new order, onUpdated re-bases each
    // item so it springs from where it is on screen into its new slot instead.
    for (const s of springs.values()) s.target = 0
    if (to !== from) o.commit(from, to)
    kick()
  }

  /** Kept for templates that bind it as @contextmenu (useDragPress already blocks the long-press menu on the root) */
  function onContextMenu(e: Event) {
    if (press.current()) e.preventDefault()
  }
  function onClickCapture(e: Event) {
    if (!suppressClick) return
    suppressClick = false
    e.preventDefault()
    e.stopPropagation()
  }

  // ---------- FLIP: animate any reorder of the rendered items ----------
  // Covers a pointer drop, keyboard moves, and the parent changing the array itself.

  let before: Map<ReorderId, { natural: number; visual: number; phys: number }> | null = null
  onBeforeUpdate(() => {
    if (drag?.active || (o.flip && !o.flip())) return
    refreshSign()
    before = new Map()
    for (const [id, el] of els) {
      const natural = logicalStart(el)
      before.set(id, { natural, visual: natural + (springs.get(id)?.pos ?? 0), phys: physStart(el) })
    }
  })
  onUpdated(() => {
    const b4 = before
    before = null
    if (!b4) return
    // Keyboard moves and the parent's own changes jump with reduced motion; a pointer drop still settles
    const jump = settlingId.value === null && shouldReduceMotion()
    let changed = false
    for (const [id, el] of els) {
      const b = b4.get(id)
      if (!b) continue
      const natural = logicalStart(el)
      if (Math.abs(b.natural - natural) < 0.5) continue
      const s = springOf(id)
      s.pos = jump ? 0 : b.visual - natural
      s.vel = jump ? 0 : s.vel
      s.target = 0
      write(id, s)
      o.onRebase?.(id, b.phys, physStart(el))
      changed = true
    }
    if (changed && !jump) kick()
  })

  // ---------- Keyboard ----------

  let grabOrigin: T[] | null = null
  let grabFromIndex = 0

  /** Announces `template` in the aria-live region, with `{pos}`/`{total}` filled in */
  function say(template: string, index?: number) {
    announce(template
      .replace('{pos}', String((index ?? 0) + 1))
      .replace('{total}', String(o.items().length)), { politeness: 'assertive' })
  }

  /** Picks up the item at `index` for keyboard moves */
  function grab(index: number) {
    const item = o.items()[index]
    if (!item) return
    grabbedId.value = o.keyOf(item)
    grabOrigin = [...o.items()]
    grabFromIndex = index
  }

  /** Drops the grabbed item where it is */
  function drop() {
    const id = grabbedId.value
    grabbedId.value = null
    grabOrigin = null
    if (id !== null) settlingId.value = id
    kick()
  }

  /** Moves the item at `index` one or more steps; false when `to` is out of range */
  function move(index: number, to: number) {
    if (to < 0 || to >= o.items().length || to === index) return false
    o.commit(index, to)
    return true
  }

  /** Puts a grabbed item back where the grab started */
  function cancelGrab(currentIndex: number) {
    const origin = grabOrigin
    const id = grabbedId.value
    grabbedId.value = null
    grabOrigin = null
    if (origin && currentIndex !== grabFromIndex) o.restore?.(origin, currentIndex, grabFromIndex)
    if (id !== null) settlingId.value = id
    kick()
  }

  /** Forgets a grab without moving anything (focus left the item) */
  function releaseGrab() {
    grabbedId.value = null
    grabOrigin = null
  }

  onMounted(() => {
    o.root.value?.addEventListener('click', onClickCapture, true)
  })
  onBeforeUnmount(() => {
    o.root.value?.removeEventListener('click', onClickCapture, true)
    cancelAnimationFrame(raf)
    raf = 0
    drag = null
  })

  return {
    setEl,
    /** The element registered for an item */
    elOf: (id: ReorderId) => els.get(id),
    onPointerDown,
    onContextMenu,
    isLifted,
    offsetOf,
    draggingId,
    settlingId,
    grabbedId,
    say,
    grab,
    drop,
    move,
    cancelGrab,
    releaseGrab,
    /** True while a pointer drag is active */
    isDragging: () => !!drag?.active,
    /** Ends the pointer drag without moving anything: the item springs back */
    cancelDrag: () => press.cancel(),
  }
}

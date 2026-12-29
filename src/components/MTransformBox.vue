<script lang="ts">
import type { TransformBoxValue, TransformHandle, TransformRect } from '../composables/transformGeometry'

export type { TransformBoxValue, TransformHandle, TransformRect }

/** What a gesture or key does to the box */
export type TransformAction = 'move' | 'resize' | 'rotate' | 'pinch' | 'flip'

/** What `transform-start`, `transform` and `transform-end` carry */
export interface TransformEvent {
  /** The box now */
  value: TransformBoxValue
  /** The box when it started: what undo goes back to */
  start: TransformBoxValue
  action: TransformAction
  /** The handle used, for a resize */
  handle?: TransformHandle
  source: 'pointer' | 'keyboard' | 'program'
  /** `transform-end` only: Escape or a cancelled pointer put the box back */
  cancelled?: boolean
}
</script>

<script setup lang="ts">
/**
 * MTransformBox — wraps any content in a box people move, resize and rotate, as in a design tool: stickers on a
 * photo, blocks on a slide, tables on a plan. Not an M3 component (Material has none); a plus built from M3 pieces
 * (primary outline and handles, inverse-surface badge, focus ring). For a panel that only changes size use MResizable.
 *
 * The box is one `v-model`, `{ x, y, width, height, rotation }` in the px of its parent (which must be positioned):
 * `x` / `y` the top-left corner before turning, `rotation` in degrees around the center, as CSS does it. Deliberately
 * physical like the canvases: nothing mirrors in right-to-left pages.
 *
 * - Press it to make it active (`v-model:active`): it gets its frame and handles. Pressing elsewhere in its parent,
 *   or Escape, ends that; a toolbar outside the parent doesn't.
 * - Drag it to move. A corner or side resizes with the opposite one still, also when it's turned; just outside a
 *   corner, or the round handle, rotates. On touch two fingers move, scale and turn it together.
 * - While dragging: Shift keeps the direction (move), the proportions (resize) or 15° steps (rotate), Alt resizes
 *   from the center, Ctrl/⌘ turns snapping off, Escape puts it back.
 * - It snaps to the sides and centers of `snapTo` boxes and of `bounds`, drawing the lines, or to a `grid`.
 * - Keyboard on the box: arrows move (Shift: ten times as far), Ctrl/⌘ + arrows resize, [ and ] rotate, H and V flip
 *   (`flippable`), Delete emits `delete`. Handles are focusable too: arrows resize or rotate from there.
 *
 * Inside something zoomed (MZoomable, MInfiniteCanvas) pass its zoom as `scale`: handles keep their size on screen
 * and drags follow the pointer.
 *
 * @slot default The content, filling the box. Slot props: `value`, `active`, `action` (what's going on, or null)
 * @slot badge What the badge shows during a gesture. Slot props: `value`, `action`
 * @slot toolbar Actions under the active box, upright and unscaled, hidden during a gesture. Slot props: `value`
 * @event update:modelValue The box changed
 * @event update:active It was pressed, or left
 * @event transform-start A gesture or key started changing it: `TransformEvent`
 * @event transform It changed: `TransformEvent`
 * @event transform-end It ended: `TransformEvent`; push `start` to your undo history here. A held key is one gesture
 * @event delete Delete or Backspace on the active box
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useSlots, watch } from 'vue'
import MTransformHandle from './_MTransformHandle.vue'
import { announce } from '../composables/useAnnounce'
import { holdDragCursor, releaseDragCursor } from '../composables/_dragCursor'
import { formatMessage, useLocale } from '../composables/useLocale'
import {
  alignmentGuides, angleBetween, boxBounds, boxCenter, boxInside, guideLines, HANDLE_ANGLE, handleDirection, isUpright, keepInside,
  limitResize, normalizeAngle, pinchBox, resizeBox, resizeCursorAt, rotatePoint, snapAngle, snapToTargets, TRANSFORM_HANDLES,
  type AlignmentGuide, type Point2D,
} from '../composables/transformGeometry'

const props = withDefaults(
  defineProps<{
    /** The box: `{ x, y, width, height, rotation }`, plus `flipX` / `flipY` (v-model) */
    modelValue?: TransformBoxValue
    /** Selected: it shows its frame and handles, and a finger can drag it (v-model:active) */
    active?: boolean
    /** It can be moved */
    movable?: boolean
    /** It can be resized */
    resizable?: boolean
    /** It can be rotated */
    rotatable?: boolean
    /** H and V mirror the content, and so does dragging a handle past the opposite side */
    flippable?: boolean
    /** Which sides and corners have a handle */
    handles?: TransformHandle[]
    /** Where the rotation handle sits */
    rotateHandle?: 'top' | 'bottom' | 'none'
    /** Width / height to keep, or `true` to keep the ratio it has. Otherwise Shift keeps it while dragging */
    aspectRatio?: number | boolean
    /** Smallest width */
    minWidth?: number
    /** Largest width */
    maxWidth?: number
    /** Smallest height */
    minHeight?: number
    /** Largest height */
    maxHeight?: number
    /** Keep the whole box, as turned, inside its positioned parent (`parent`) or a rectangle */
    bounds?: 'parent' | TransformRect | null
    /** Move and resize in steps of this many px; 0 is off */
    grid?: number
    /** Other boxes (turned ones by their bounds) whose sides and centers it lines up with. `bounds` counts too */
    snapTo?: TransformBoxValue[]
    /** How near a line catches it, in px on screen */
    snapThreshold?: number
    /** Angles that catch the rotation, every so many degrees; 0 is off */
    rotationSnap?: number
    /** How near one of those angles catches it, in degrees */
    rotationSnapTolerance?: number
    /** Px an arrow key moves or resizes (default `grid`, or 1); Shift: ten times as far */
    keyStep?: number
    /** The zoom of whatever it's inside of. Without it a drag measures it, but the handles scale with the content */
    scale?: number
    /** Show the size, position or angle next to the box during a gesture */
    badge?: boolean
    /** Accessible name */
    label?: string
    /** Only shows the content, in place */
    disabled?: boolean
  }>(),
  {
    modelValue: undefined,
    active: undefined,
    movable: true,
    resizable: true,
    rotatable: true,
    flippable: false,
    handles: () => [...TRANSFORM_HANDLES],
    rotateHandle: 'top',
    aspectRatio: false,
    minWidth: 16,
    maxWidth: undefined,
    minHeight: 16,
    maxHeight: undefined,
    bounds: null,
    grid: 0,
    snapTo: () => [],
    snapThreshold: 6,
    rotationSnap: 45,
    rotationSnapTolerance: 4,
    keyStep: undefined,
    scale: undefined,
    badge: true,
    label: undefined,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: TransformBoxValue]
  'update:active': [active: boolean]
  'transform-start': [event: TransformEvent]
  transform: [event: TransformEvent]
  'transform-end': [event: TransformEvent]
  delete: []
}>()

const slots = useSlots()
const t = useLocale()
const root = ref<HTMLElement | null>(null)

const normalized = (v?: Partial<TransformBoxValue> | null): TransformBoxValue => ({
  ...(v as TransformBoxValue),
  x: v?.x ?? 0, y: v?.y ?? 0, width: v?.width ?? 160, height: v?.height ?? 120, rotation: v?.rotation ?? 0,
})
// The box drawn. A drag writes it and emits, so it works without a v-model too, and what comes back changes nothing
const box = shallowRef(normalized(props.modelValue))
watch(() => props.modelValue, (v) => { if (v) box.value = normalized(v) }, { deep: true })

const activeState = ref(!!props.active)
watch(() => props.active, (v) => { if (v !== undefined) activeState.value = v })
const isActive = computed(() => activeState.value && !props.disabled)
function setActive(v: boolean) {
  if (activeState.value === v) return
  // Bound without a listener it stays as given; unbound it keeps its own
  if (props.active === undefined) activeState.value = v
  emit('update:active', v)
}

const zoom = computed(() => (props.scale && props.scale > 0 ? props.scale : 1))
/** Screen px per px of the parent, measured when `scale` isn't given */
function screenScale() {
  if (props.scale && props.scale > 0) return props.scale
  const p = root.value?.offsetParent as HTMLElement | null
  const w = p?.getBoundingClientRect().width ?? 0
  return p?.offsetWidth && w ? w / p.offsetWidth : 1
}

// ── A gesture: pointers or a held key ──
interface Session {
  action: TransformAction
  handle?: TransformHandle
  source: 'pointer' | 'keyboard'
  /** Where the whole gesture started (what Escape and undo go back to) */
  begin: TransformBoxValue
  /** What the current pointers' movement applies to: `begin`, until a finger comes or goes */
  base: TransformBoxValue
  /** Client px of the box's center when the gesture started, and the same point in the parent */
  client: Point2D
  center: Point2D
  scale: number
  area: TransformRect | null
  started: boolean
}
interface Press { id: number; type: string; from: Point2D; at: Point2D }
let session: Session | null = null
let presses: Press[] = []
let mods = { shift: false, alt: false, ctrl: false }
const action = ref<TransformAction | null>(null)
const activeHandle = ref<TransformHandle | null>(null)
const guides = shallowRef<AlignmentGuide[]>([])

function area(): TransformRect | null {
  if (!props.bounds) return null
  if (props.bounds !== 'parent') return props.bounds
  const p = root.value?.offsetParent as HTMLElement | null
  return p && p.clientWidth && p.clientHeight ? { x: 0, y: 0, width: p.clientWidth, height: p.clientHeight } : null
}
const limits = () => ({ minWidth: props.minWidth, maxWidth: props.maxWidth, minHeight: props.minHeight, maxHeight: props.maxHeight })
function targets(a: TransformRect | null): TransformRect[] {
  const list = props.snapTo.map(boxBounds)
  return a ? [...list, a] : list
}
const toEvent = (s: Session, cancelled?: boolean): TransformEvent => ({
  value: { ...box.value }, start: { ...s.begin }, action: s.action, ...(s.handle ? { handle: s.handle } : {}), source: s.source,
  ...(cancelled === undefined ? {} : { cancelled }),
})
const same = (a: TransformBoxValue, b: TransformBoxValue) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.rotation === b.rotation && !!a.flipX === !!b.flipX && !!a.flipY === !!b.flipY

function begin(act: TransformAction, source: Session['source'], handle?: TransformHandle): Session {
  const r = root.value?.getBoundingClientRect()
  return {
    action: act, handle, source, begin: box.value, base: box.value,
    // The rect around a turned element shares its center
    client: { x: (r?.left ?? 0) + (r?.width ?? 0) / 2, y: (r?.top ?? 0) + (r?.height ?? 0) / 2 },
    center: boxCenter(box.value), scale: screenScale(), area: area(), started: false,
  }
}
function announceStart(s: Session) {
  if (s.started) return
  s.started = true
  action.value = s.action
  activeHandle.value = s.handle ?? null
  emit('transform-start', toEvent(s))
}
function write(next: TransformBoxValue, s: Session) {
  if (same(next, box.value)) return
  box.value = next
  emit('update:modelValue', { ...next })
  emit('transform', toEvent(s))
}

// ── What each gesture makes of the box ──
function moved(from: TransformBoxValue, dx: number, dy: number, s: Session, snap: boolean): TransformBoxValue {
  let next = { ...from, x: from.x + dx, y: from.y + dy }
  if (snap) {
    const r = boxBounds(next)
    const near = snapToTargets(r, targets(s.area), props.snapThreshold / s.scale)
    const step = (v: number) => (props.grid > 0 ? Math.round(v / props.grid) * props.grid - v : 0)
    // A direction that isn't moving stays put, whatever it's near to
    next = { ...next, x: next.x + (dx ? near.dx || step(r.x) : 0), y: next.y + (dy ? near.dy || step(r.y) : 0) }
  }
  return s.area ? keepInside(next, s.area) : next
}
function resized(from: TransformBoxValue, h: TransformHandle, dx: number, dy: number, s: Session, o: { snap: boolean; lock: boolean; center: boolean }): TransformBoxValue {
  const own = from.height > 0 ? from.width / from.height : null
  const ratio = typeof props.aspectRatio === 'number' && props.aspectRatio > 0 ? props.aspectRatio : props.aspectRatio || o.lock ? own : null
  const next = resizeBox(from, h, dx, dy, {
    ...limits(), ratio, fromCenter: o.center, flip: props.flippable,
    ...(o.snap ? { lines: guideLines(targets(s.area)), threshold: props.snapThreshold / s.scale, grid: props.grid } : {}),
  })
  return s.area ? limitResize(from, next, h, s.area, { fromCenter: o.center, locked: !!ratio }) : next
}
/** Turning near an edge pushes the box in; where it can't fit it stays at the last angle that does */
function fitted(next: TransformBoxValue, s: Session): TransformBoxValue {
  if (!s.area) return next
  const inside = keepInside(next, s.area)
  return boxInside(inside, s.area) || !boxInside(s.begin, s.area) ? inside : box.value
}

const toParent = (s: Session, p: Point2D): Point2D => ({
  x: s.center.x + (p.x - s.client.x) / s.scale,
  y: s.center.y + (p.y - s.client.y) / s.scale,
})

function update() {
  const s = session
  const p = presses[0]
  if (!s || !p) return
  const snap = !mods.ctrl
  if (s.action === 'pinch' && presses[1]) {
    const q = presses[1]
    const next = pinchBox(s.base, toParent(s, p.from), toParent(s, q.from), toParent(s, p.at), toParent(s, q.at), {
      ...limits(), scale: props.resizable, rotate: props.rotatable, rotationSnap: props.rotationSnap, rotationTolerance: props.rotationSnapTolerance,
    })
    if (!props.movable) {
      const c = boxCenter(s.base)
      next.x = c.x - next.width / 2
      next.y = c.y - next.height / 2
    }
    write(fitted(next, s), s)
    return
  }
  let dx = (p.at.x - p.from.x) / s.scale
  let dy = (p.at.y - p.from.y) / s.scale
  if (s.action === 'rotate') {
    const a0 = angleBetween(s.client, p.from)
    const a = (s.base.rotation ?? 0) + angleBetween(s.client, p.at) - a0
    const rotation = normalizeAngle(mods.shift ? snapAngle(a, 15) : snap ? snapAngle(a, props.rotationSnap, props.rotationSnapTolerance) : a)
    write(fitted({ ...s.base, rotation }, s), s)
    return
  }
  if (s.action === 'resize' && s.handle) {
    write(resized(s.base, s.handle, dx, dy, s, { snap, lock: mods.shift, center: mods.alt }), s)
  } else if (props.movable) {
    if (mods.shift) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0
      else dx = 0
    }
    write(moved(s.base, dx, dy, s, snap), s)
  }
  guides.value = snap && (s.action === 'move' || isUpright(box.value.rotation))
    ? alignmentGuides(boxBounds(box.value), targets(s.area))
    : []
}

// ── Pointers ──
const CONTROLS = 'input, textarea, select, button, a[href], label, [contenteditable]:not([contenteditable="false"]), [data-transform-ignore]'
const readMods = (e: PointerEvent | KeyboardEvent) => { mods = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey } }

function press(e: PointerEvent, act: TransformAction, cursor: string, handle?: TransformHandle) {
  endKeys()
  session = begin(act, 'pointer', handle)
  presses = [{ id: e.pointerId, type: e.pointerType, from: { x: e.clientX, y: e.clientY }, at: { x: e.clientX, y: e.clientY } }]
  readMods(e)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  window.addEventListener('pointerdown', onSecondFinger, true)
  window.addEventListener('keydown', onSessionKey, true)
  window.addEventListener('keyup', onSessionKey, true)
  if (act !== 'move') {
    // A handle takes the press at once; the box waits for some movement, so a click on its content stays a click
    holdDragCursor(cursor)
    announceStart(session)
  }
}
function onBoxDown(e: PointerEvent) {
  if (props.disabled || (e.pointerType !== 'touch' && e.button !== 0)) return
  if (session?.source === 'pointer') return
  // A finger on an inactive box may be scrolling the page: a tap activates it (onClick)
  if (e.pointerType === 'touch' && !isActive.value) return
  // Whatever it's on (a zoomed canvas, a selection box) mustn't start its own gesture
  e.stopPropagation()
  setActive(true)
  const inner = (e.target as Element | null)?.closest?.(CONTROLS)
  if (inner && root.value?.contains(inner)) return
  // One that can't move still takes fingers, for a pinch
  if (props.movable || e.pointerType === 'touch') press(e, 'move', 'move')
}
function onHandleDown(e: PointerEvent, act: 'resize' | 'rotate', cursor: string, handle?: TransformHandle) {
  if (e.pointerType !== 'touch' && e.button !== 0) return
  e.stopPropagation()
  if (session?.source === 'pointer') return
  press(e, act, cursor, handle)
}
function onClick() {
  if (!props.disabled) setActive(true)
}

/** Another finger, wherever it lands, makes it a pinch: a small box has no room for two */
function onSecondFinger(e: PointerEvent) {
  const s = session
  if (!s || e.pointerType !== 'touch' || presses[0]?.type !== 'touch') return
  e.stopPropagation()
  if (presses.length > 1 || (!props.resizable && !props.rotatable)) return
  const p = presses[0]
  presses = [{ ...p, from: p.at }, { id: e.pointerId, type: 'touch', from: { x: e.clientX, y: e.clientY }, at: { x: e.clientX, y: e.clientY } }]
  s.base = box.value
  s.action = 'pinch'
  s.handle = undefined
  guides.value = []
  action.value = s.started ? 'pinch' : null
  activeHandle.value = null
}
function onMove(e: PointerEvent) {
  const p = presses.find((x) => x.id === e.pointerId)
  if (!p || !session) return
  p.at = { x: e.clientX, y: e.clientY }
  readMods(e)
  if (!session.started) {
    if (Math.hypot(p.at.x - p.from.x, p.at.y - p.from.y) < (p.type === 'touch' ? 6 : 3)) return
    if (session.action === 'move') {
      if (!props.movable) return
      holdDragCursor('move')
    }
    announceStart(session)
  }
  update()
}
function onUp(e: PointerEvent) {
  const i = presses.findIndex((x) => x.id === e.pointerId)
  if (i < 0 || !session) return
  if (presses.length > 1) {
    // The finger left goes on moving it from here
    const left = presses[1 - i]!
    presses = [{ ...left, from: left.at }]
    session.base = box.value
    return
  }
  if (session.started && e.pointerType !== 'touch') swallowClick()
  finish(false)
}
function onCancel(e: PointerEvent) {
  if (presses.some((x) => x.id === e.pointerId)) cancel()
}
function onSessionKey(e: KeyboardEvent) {
  if (!session) return
  if (e.key === 'Escape') {
    if (e.type !== 'keydown') return
    e.preventDefault()
    e.stopPropagation()
    cancel()
  } else if (['Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) {
    // Alt alone would focus the browser's menu
    e.preventDefault()
    readMods(e)
    if (session.started) update()
  }
}
/** The click that ends a drag mustn't press what's in the box */
function swallowClick() {
  const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault() }
  window.addEventListener('click', stop, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }))
}

function release() {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  window.removeEventListener('pointerdown', onSecondFinger, true)
  window.removeEventListener('keydown', onSessionKey, true)
  window.removeEventListener('keyup', onSessionKey, true)
  if (session?.source === 'pointer' && session.started) releaseDragCursor()
  session = null
  presses = []
  guides.value = []
  action.value = null
  activeHandle.value = null
}
function finish(cancelled: boolean) {
  const s = session
  if (!s) return
  release()
  if (s.started) emit('transform-end', toEvent(s, cancelled))
}
/** Ends the gesture in progress, putting the box back where it was */
function cancel() {
  if (!session) return
  write(session.begin, session)
  finish(true)
}

// While a finger drags the box the page mustn't scroll (touch-action doesn't reach SVG content in Chrome)
const onTouchMove = (e: TouchEvent) => { if (session?.source === 'pointer' && e.cancelable) e.preventDefault() }
// Pressing elsewhere in the parent leaves the box; a toolbar beside the canvas keeps it active
function onOutside(e: PointerEvent) {
  const el = root.value
  const at = e.target as Node | null
  if (!isActive.value || !el || !at || session || el.contains(at) || !(el.offsetParent ?? el.parentElement)?.contains(at)) return
  setActive(false)
}
let touchEl: HTMLElement | null = null
onMounted(() => {
  touchEl = root.value
  touchEl?.addEventListener('touchmove', onTouchMove, { passive: false })
  document.addEventListener('pointerdown', onOutside, true)
})
onBeforeUnmount(() => {
  touchEl?.removeEventListener('touchmove', onTouchMove)
  document.removeEventListener('pointerdown', onOutside, true)
  release()
})
watch(() => props.disabled, (d) => { if (d) cancel() })

// ── Keyboard: one gesture per held key, so undo gets one step ──
function byKey(act: TransformAction, next: (s: Session) => TransformBoxValue, handle?: TransformHandle) {
  if (session?.source === 'pointer') return
  if (session && (session.action !== act || session.handle !== handle)) endKeys()
  session ??= begin(act, 'keyboard', handle)
  announceStart(session)
  write(next(session), session)
  say(act)
}
function endKeys() {
  if (session?.source === 'keyboard') finish(false)
}
const px = Math.round
function say(act: TransformAction) {
  const b = box.value
  if (act === 'move') announce(formatMessage(t.transformBoxPosition, { x: px(b.x), y: px(b.y) }))
  else if (act === 'resize') announce(formatMessage(t.resizeSize, { width: px(b.width), height: px(b.height) }))
  else if (act === 'rotate') announce(formatMessage(t.transformBoxAngle, { deg: px(b.rotation ?? 0) }))
}
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const stepOf = (e: KeyboardEvent) => (props.keyStep ?? (props.grid > 0 ? props.grid : 1)) * (e.shiftKey ? 10 : 1)
/** Arrows on a handle go along the box's own axes, as it's turned */
function resizeByKey(e: KeyboardEvent, handle: TransformHandle, [ax, ay]: [number, number]) {
  const k = stepOf(e)
  byKey('resize', (s) => {
    const d = rotatePoint({ x: ax * k, y: ay * k }, box.value.rotation ?? 0)
    return resized(box.value, handle, d.x, d.y, s, { snap: false, lock: false, center: e.altKey })
  }, handle)
}
function rotateByKey(delta: number) {
  byKey('rotate', (s) => fitted({ ...box.value, rotation: normalizeAngle((box.value.rotation ?? 0) + delta) }, s))
}
function onKeydown(e: KeyboardEvent) {
  if (props.disabled || e.target !== root.value) return
  const arrow = ARROWS[e.key]
  const ctrl = e.ctrlKey || e.metaKey
  if (!isActive.value) {
    if (e.key !== 'Enter' && e.key !== ' ') return
    setActive(true)
  } else if (arrow) {
    if (ctrl ? !props.resizable : !props.movable) return
    if (ctrl) resizeByKey(e, arrow[0] ? 'right' : 'bottom', arrow)
    else byKey('move', (s) => moved(box.value, arrow[0] * stepOf(e), arrow[1] * stepOf(e), s, false))
  } else if (ctrl || e.altKey) {
    return
  } else if ('[]{}'.includes(e.key)) {
    if (!props.rotatable) return
    rotateByKey(('[{'.includes(e.key) ? -1 : 1) * (e.shiftKey ? 15 : 1))
  } else if (props.flippable && /^[hv]$/i.test(e.key)) {
    if (!e.repeat) flip(e.key.toLowerCase() === 'h' ? 'x' : 'y', 'keyboard')
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    emit('delete')
  } else if (e.key === 'Escape') {
    endKeys()
    setActive(false)
  } else return
  e.preventDefault()
  // Handled here: a canvas around it doesn't pan, a dialog doesn't close
  e.stopPropagation()
}
function onHandleKey(e: KeyboardEvent, handle: TransformHandle) {
  const arrow = ARROWS[e.key]
  const { sx, sy } = handleDirection(handle)
  if (!arrow || e.ctrlKey || e.metaKey || (arrow[0] ? !sx : !sy)) return
  e.preventDefault()
  e.stopPropagation()
  resizeByKey(e, handle, arrow)
}
function onRotateKey(e: KeyboardEvent) {
  const arrow = ARROWS[e.key]
  if (e.ctrlKey || e.metaKey || e.altKey || (!arrow && e.key !== 'Home')) return
  e.preventDefault()
  e.stopPropagation()
  // A slider's keys: right and up are more
  if (arrow) rotateByKey((arrow[0] || -arrow[1]) * (e.shiftKey ? 15 : 1))
  else rotateByKey(-(box.value.rotation ?? 0))
}
/** Escape on a handle goes back to the box */
function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.target === root.value || session?.source === 'pointer') return
  e.preventDefault()
  e.stopPropagation()
  endKeys()
  root.value?.focus()
}
function onKeyup(e: KeyboardEvent) {
  if (!['Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) endKeys()
}

// ── Methods ──
function program(next: TransformBoxValue, act: TransformAction, source: TransformEvent['source']) {
  cancel()
  const start = { ...box.value }
  if (same(start, next)) return
  const base = { start, action: act, source }
  emit('transform-start', { ...base, value: { ...start } })
  box.value = next
  emit('update:modelValue', { ...next })
  emit('transform', { ...base, value: { ...next } })
  emit('transform-end', { ...base, value: { ...next }, cancelled: false })
}
/** Mirrors the content left to right (`x`) or top to bottom (`y`) */
function flip(axis: 'x' | 'y', source: TransformEvent['source'] = 'program') {
  const b = box.value
  program(axis === 'x' ? { ...b, flipX: !b.flipX } : { ...b, flipY: !b.flipY }, 'flip', source)
}
/** Turns it to an angle, in degrees, around its center */
function rotateTo(deg: number) {
  const next = { ...box.value, rotation: normalizeAngle(deg) }
  const a = area()
  program(a ? keepInside(next, a) : next, 'rotate', 'program')
}
const focus = () => root.value?.focus()
defineExpose({ focus, flip: (axis: 'x' | 'y') => flip(axis), rotateTo, cancel, getBounds: () => boxBounds(box.value) })

// ── Drawing ──
const rotation = computed(() => box.value.rotation ?? 0)
const boxStyle = computed(() => ({
  width: `${box.value.width}px`,
  height: `${box.value.height}px`,
  transform: `translate(${box.value.x}px, ${box.value.y}px)${rotation.value ? ` rotate(${rotation.value}deg)` : ''}`,
  '--m3-tb-px': `${1 / zoom.value}px`,
}))
const flipStyle = computed(() =>
  box.value.flipX || box.value.flipY ? { transform: `scale(${box.value.flipX ? -1 : 1}, ${box.value.flipY ? -1 : 1})` } : undefined)

const shown = computed(() => {
  if (!isActive.value || !props.resizable) return []
  const w = box.value.width * zoom.value
  const h = box.value.height * zoom.value
  return TRANSFORM_HANDLES.filter((x) => props.handles.includes(x)).flatMap((handle) => {
    const { sx, sy } = handleDirection(handle)
    // No room for a side's handle between two corners' ones
    if ((!sx && w < 48) || (!sy && h < 48)) return []
    return [{
      handle,
      kind: sx && sy ? 'corner' as const : sx ? 'down' as const : 'across' as const,
      style: { left: `${50 + sx * 50}%`, top: `${50 + sy * 50}%` },
      cursor: resizeCursorAt(HANDLE_ANGLE[handle] + rotation.value),
      room: (sx && sy ? Math.min(w, h) : sx ? h : w) / (sx && sy ? 2 : 3),
    }]
  })
})
const HANDLE_LABEL: Record<TransformHandle, () => string> = {
  top: () => t.transformBoxTop, right: () => t.transformBoxRight, bottom: () => t.transformBoxBottom, left: () => t.transformBoxLeft,
  'top-left': () => t.transformBoxTopLeft, 'top-right': () => t.transformBoxTopRight,
  'bottom-right': () => t.transformBoxBottomRight, 'bottom-left': () => t.transformBoxBottomLeft,
}
function handleAria(h: TransformHandle) {
  const { sx, sy } = handleDirection(h)
  // A side is a splitter with the width or the height as its value; ARIA has no role for a value with two axes
  if (sx && sy) return { role: 'button', 'aria-label': HANDLE_LABEL[h]() }
  return {
    role: 'separator',
    'aria-label': HANDLE_LABEL[h](),
    'aria-orientation': sx ? 'vertical' as const : 'horizontal' as const,
    'aria-valuenow': px(sx ? box.value.width : box.value.height),
    'aria-valuemin': sx ? props.minWidth : props.minHeight,
    'aria-valuemax': sx ? props.maxWidth : props.maxHeight,
  }
}

// Just outside each corner: a mouse turns the box from there, as in every design tool
const TURN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g id="a" stroke="#fff" stroke-width="5"><path d="M5 12a7 7 0 1 1 2 5"/><path d="M2 9l3 4 4-3"/></g><g stroke="#000" stroke-width="2"><path d="M5 12a7 7 0 1 1 2 5"/><path d="M2 9l3 4 4-3"/></g></svg>',
)}") 12 12, grab`
const turnZones = computed(() => (isActive.value && props.rotatable
  ? [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({
      left: `${x}%`, top: `${y}%`, cursor: TURN_CURSOR,
      transform: `translate(${x ? 0 : -100}%, ${y ? 0 : -100}%) scale(${1 / zoom.value})`,
      transformOrigin: `${x ? 0 : 100}% ${y ? 0 : 100}%`,
    }))
  : []))

/** From the box's center to under its bounds, the axes upright again */
const underStyle = computed(() => {
  const h = boxBounds(box.value).height
  // Clear of a handle that hangs below: the rotation one, when it's the lowest thing
  const down = props.rotatable && props.rotateHandle !== 'none' && isActive.value
    ? Math.cos((rotation.value * Math.PI) / 180) * (props.rotateHandle === 'bottom' ? 1 : -1)
    : 0
  const gap = (down > 0.5 ? 52 : 16) / zoom.value
  return { transform: `rotate(${-rotation.value}deg) translate(0, ${h / 2 + gap}px) scale(${1 / zoom.value}) translate(-50%, 0)` }
})
const guidesStyle = computed(() => {
  const c = boxCenter(box.value)
  return { transform: `rotate(${-rotation.value}deg) translate(${-c.x}px, ${-c.y}px)` }
})
const guideStyle = (g: AlignmentGuide) => (g.axis === 'x'
  ? { left: `${g.position}px`, top: `${g.from}px`, height: `${g.to - g.from}px`, borderLeftWidth: 'var(--m3-tb-px)' }
  : { top: `${g.position}px`, left: `${g.from}px`, width: `${g.to - g.from}px`, borderTopWidth: 'var(--m3-tb-px)' })

const badgeText = computed(() => {
  const b = box.value
  const size = `${px(b.width)} × ${px(b.height)}`
  const angle = `${px(b.rotation ?? 0)}°`
  if (action.value === 'rotate') return angle
  if (action.value === 'pinch') return `${size} · ${angle}`
  return action.value === 'resize' ? size : `${px(b.x)}, ${px(b.y)}`
})
</script>

<template>
  <div
    ref="root"
    class="m3-transform-box"
    role="group"
    :aria-roledescription="disabled ? undefined : t.transformBoxRole"
    :aria-label="label ?? t.transformBoxLabel"
    :aria-description="disabled ? undefined : isActive ? t.transformBoxHelp : t.transformBoxActivate"
    :tabindex="disabled ? undefined : 0"
    data-m3-focus-ring=""
    :data-active="isActive ? '' : undefined"
    :data-action="action ?? undefined"
    :data-disabled="disabled ? '' : undefined"
    :data-zoom-pan-ignore="isActive ? '' : undefined"
    :style="boxStyle"
    @pointerdown="onBoxDown"
    @click="onClick"
    @keydown="onKeydown"
    @keydown.esc="onEscape"
    @keyup="onKeyup"
    @focusout="endKeys"
    @dragstart.prevent
  >
    <div class="m3-transform-box-content" :style="flipStyle">
      <slot :value="box" :active="isActive" :action="action" />
    </div>
    <template v-if="!disabled">
      <span class="m3-transform-box-frame" aria-hidden="true" />
      <span
        v-for="(zone, i) in turnZones"
        :key="i"
        class="m3-transform-box-turn"
        data-m3-turn-zone
        aria-hidden="true"
        :style="zone"
        @pointerdown="onHandleDown($event, 'rotate', TURN_CURSOR)"
      />
      <template v-if="isActive && rotatable && rotateHandle !== 'none'">
        <span class="m3-transform-box-stem" :data-at="rotateHandle" aria-hidden="true" />
        <MTransformHandle
          kind="turn"
          data-m3-transform-rotate
          role="slider"
          tabindex="0"
          :aria-label="t.transformBoxRotate"
          aria-valuemin="-180"
          aria-valuemax="180"
          :aria-valuenow="Math.round(rotation)"
          :aria-valuetext="`${Math.round(rotation)}°`"
          :cursor="TURN_CURSOR"
          :scale="zoom"
          :active="action === 'rotate'"
          :style="{ left: '50%', top: rotateHandle === 'top' ? `${-32 / zoom}px` : `calc(100% + ${32 / zoom}px)` }"
          @pointerdown="onHandleDown($event, 'rotate', TURN_CURSOR)"
          @keydown="onRotateKey"
        />
      </template>
      <MTransformHandle
        v-for="h in shown"
        :key="h.handle"
        v-bind="handleAria(h.handle)"
        :kind="h.kind"
        :data-m3-transform-handle="h.handle"
        tabindex="0"
        :cursor="h.cursor"
        :room="h.room"
        :scale="zoom"
        :active="activeHandle === h.handle"
        :style="h.style"
        @pointerdown="onHandleDown($event, 'resize', h.cursor, h.handle)"
        @keydown="onHandleKey($event, h.handle)"
      />
      <div v-if="guides.length" class="m3-transform-box-layer" :style="guidesStyle" aria-hidden="true">
        <span v-for="g in guides" :key="`${g.axis}${g.position}`" class="m3-transform-box-guide" data-m3-guide :style="guideStyle(g)" />
      </div>
      <div v-if="action && badge" class="m3-transform-box-layer" :style="underStyle" aria-hidden="true">
        <slot name="badge" :value="box" :action="action">
          <span dir="ltr" class="block rounded-full bg-inverse-surface px-2.5 py-1 text-label-medium whitespace-nowrap text-inverse-on-surface tabular-nums">{{ badgeText }}</span>
        </slot>
      </div>
      <div
        v-if="slots.toolbar && isActive && !action"
        class="m3-transform-box-layer m3-transform-box-toolbar"
        data-transform-ignore
        :style="underStyle"
        @pointerdown.stop
        @click.stop
      >
        <slot name="toolbar" :value="box" />
      </div>
    </template>
  </div>
</template>

<style>
@layer base {
  /* Physical on purpose, like the canvases: x and y go from the parent's top-left corner in any direction */
  .m3-transform-box {
    position: absolute;
    left: 0;
    top: 0;
    box-sizing: border-box;
    --m3-focus-ring-offset: calc(4 * var(--m3-tb-px, 1px));
  }
  .m3-transform-box[data-active] {
    z-index: 1;
    cursor: move;
    touch-action: none;
    user-select: none;
  }
  .m3-transform-box-content {
    width: 100%;
    height: 100%;
  }
  .m3-transform-box-frame {
    position: absolute;
    inset: 0;
    pointer-events: none;
    outline: calc(2 * var(--m3-tb-px)) solid transparent;
    outline-offset: calc(-1 * var(--m3-tb-px));
    transition: outline-color 150ms;
  }
  @media (hover: hover) {
    .m3-transform-box:not([data-active]):hover > .m3-transform-box-frame {
      outline-color: color-mix(in srgb, var(--color-primary) 50%, transparent);
    }
  }
  .m3-transform-box[data-active] > .m3-transform-box-frame {
    outline-color: var(--color-primary);
  }
  .m3-transform-box-turn {
    position: absolute;
    width: 24px;
    height: 24px;
    touch-action: none;
  }
  /* A finger can't hover to find these, and they'd take taps meant for what's beside the box */
  @media (pointer: coarse) {
    .m3-transform-box-turn {
      display: none;
    }
  }
  .m3-transform-box-stem {
    position: absolute;
    left: 50%;
    width: calc(2 * var(--m3-tb-px));
    height: calc(32 * var(--m3-tb-px));
    margin-left: calc(-1 * var(--m3-tb-px));
    background: var(--color-primary);
    pointer-events: none;
  }
  .m3-transform-box-stem[data-at='top'] {
    bottom: 100%;
  }
  .m3-transform-box-stem[data-at='bottom'] {
    top: 100%;
  }
  /* A point at the box's center, from which the upright things are placed */
  .m3-transform-box-layer {
    position: absolute;
    left: 50%;
    top: 50%;
    transform-origin: 0 0;
    pointer-events: none;
  }
  .m3-transform-box-toolbar {
    z-index: 1;
    width: max-content;
    pointer-events: auto;
    cursor: auto;
  }
  .m3-transform-box-guide {
    position: absolute;
    border: 0 solid var(--color-tertiary);
  }
}
</style>

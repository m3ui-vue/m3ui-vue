<script lang="ts">
import type { ZoomPanViewport } from '../composables/_useZoomPan'

/** An item on the canvas, in world units: its top-left corner (`x`, `y`) and size (`w`, `h`) */
export interface InfiniteCanvasItem {
  id: string | number
  x: number
  y: number
  w: number
  h: number
  /** Can be dragged (default: the canvas' `draggable`) */
  draggable?: boolean
  /** false: clicks and the marquee skip it */
  selectable?: boolean
  /** Accessible name (default: the id) */
  label?: string
}
/** Where the world sits: world point `p` shows at `p * zoom + (x, y)` px from the canvas' top-left corner */
export type InfiniteCanvasView = ZoomPanViewport
export type InfiniteCanvasBackground = 'dots' | 'lines' | 'none'
export type InfiniteCanvasMinimapPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
/** Items moved by a drag: their ids and the offset in world units */
export interface InfiniteCanvasMove {
  ids: InfiniteCanvasItem['id'][]
  dx: number
  dy: number
}
</script>

<script setup lang="ts" generic="T extends InfiniteCanvasItem = InfiniteCanvasItem">
/**
 * MInfiniteCanvas — a pannable, zoomable surface with no edges for content you place yourself: whiteboards, node
 * editors, mood boards. Not an M3 component (Material has no canvas); a plus built from M3 pieces (surface and
 * outline-variant tokens, primary selection, the DefaultSpatial spring for programmatic moves). Deliberately physical
 * like the other canvases: nothing mirrors in right-to-left pages.
 *
 * - Items (`items`, world units `x`/`y`/`w`/`h`) are drawn by the `#item` slot at their place; only those near the
 *   view are rendered (`cull`), so boards with thousands of items stay fast.
 * - Wheel zooms at the cursor (`wheel="pan"`: it pans, Ctrl/⌘ + wheel zooms), a trackpad or two-finger pinch zooms,
 *   one finger pans. Space + drag or the middle button pans with a mouse (`panOnDrag`: a plain drag on empty space).
 * - A drag on empty space draws a selection box (Shift adds, Ctrl/⌘ toggles; on touch, hold a finger still first);
 *   a click selects an item. Escape while dragging an item or a box puts it back.
 * - `draggable` items move with the pointer, on the grid with `snapToGrid`; the drop emits `update:items` and `move`.
 * - Keyboard on the canvas: arrows pan (Shift: further), + / - zoom, 0 goes home, Ctrl/⌘ + A selects all, Escape
 *   clears the selection, Delete / Backspace emits `delete`. Items are focusable (Tab), Enter / Space selects one.
 * - The background (`dots` / `lines`) is a CSS background following the view, coarser when zoomed out.
 *
 * Needs a height: 480px unless you give it a class or style.
 *
 * @slot item One item. Slot props: `item`, `selected`, `dragging`
 * @slot default World-space content under the items (e.g. an SVG of connectors), positioned in world units
 * @slot overlay Screen-space layer over the canvas (pointer-events off; turn them on for your own controls). Slot props: `view` (re-renders every frame the view moves)
 * @event update:view The view, once per frame while it changes
 * @event update:selected The selected ids (live while a selection box is dragged)
 * @event update:items The items with new positions, when a drag is dropped
 * @event move `{ ids, dx, dy }` when a drag is dropped
 * @event drag `{ ids, dx, dy }` every move while items are dragged
 * @event delete The selected ids, on Delete / Backspace
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useSlots, watch } from 'vue'
import MInfiniteCanvasMinimap from './_MInfiniteCanvasMinimap.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { countLabel } from '../composables/_countLabel'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { marqueeOp, resolveSelection, useMarquee, type MarqueeItem } from '../composables/_useMarquee'
import {
  useZoomPan,
  type ZoomPanAnimateOptions,
  type ZoomPanFitOptions,
  type ZoomPanPoint,
  type ZoomPanRect,
  type ZoomPanSize,
  type ZoomPanSource,
} from '../composables/_useZoomPan'
import { gridPattern, rectContains, rectsOverlap, unionRect, viewWorldRect } from '../composables/_canvasView'

type Id = InfiniteCanvasItem['id']

const props = withDefaults(
  defineProps<{
    /** The items, in world units; array order is stacking order */
    items?: T[]
    /** The view (`v-model:view`); setting it jumps there. Unset: starts at home */
    view?: InfiniteCanvasView
    /** Selected item ids (`v-model:selected`) */
    selected?: Id[]
    /** Smallest zoom */
    minZoom?: number
    /** Largest zoom */
    maxZoom?: number
    /** Factor of `zoomIn()` / `zoomOut()` and the + / - keys */
    zoomStep?: number
    /** What a plain wheel does: `zoom` at the cursor, or `pan` (Ctrl/⌘ + wheel always zooms) */
    wheel?: 'zoom' | 'pan'
    /** A plain drag on empty space pans (Shift / Ctrl / ⌘ + drag then draws the selection box) */
    panOnDrag?: boolean
    /** The background pattern, drawn every `gridSize` world units */
    background?: InfiniteCanvasBackground
    /** Spacing of the background and of the grid dragged items snap to, in world units */
    gridSize?: number
    /** Dragged items land on the grid */
    snapToGrid?: boolean
    /** Items can be dragged (an item's own `draggable` wins) */
    draggable?: boolean
    /** Clicks and the selection box select items */
    selectable?: boolean
    /** `intersect`: the box selects what it touches; `contain`: only what's fully inside it */
    marqueeMode?: 'intersect' | 'contain'
    /** Fling after a pan released with speed */
    inertia?: boolean
    /** Double click / double tap on empty space zooms in */
    doubleTap?: boolean
    /** Keyboard pan, zoom, select all and delete while focused */
    keyboard?: boolean
    /** Start fitted to the items; `reset()` and the 0 key fit again */
    fitOnMount?: boolean
    /** Space around the items when fitting, in px */
    fitPadding?: number
    /** Render only the items near the view */
    cull?: boolean
    /** How far past the view's edges items are still rendered, in px */
    cullMargin?: number
    /** A small overview of the items with the view outlined: drag in it to move, wheel to zoom */
    minimap?: boolean
    /** Corner of the minimap */
    minimapPosition?: InfiniteCanvasMinimapPosition
    /** Minimap width in px */
    minimapWidth?: number
    /** Minimap height in px */
    minimapHeight?: number
    /** Accessible name (default: the locale's "Infinite canvas") */
    label?: string
    /** No panning, zooming, selecting or dragging by the user (methods still work) */
    disabled?: boolean
  }>(),
  {
    items: () => [],
    view: undefined,
    selected: undefined,
    minZoom: 0.1,
    maxZoom: 4,
    zoomStep: 1.25,
    wheel: 'zoom',
    panOnDrag: false,
    background: 'dots',
    gridSize: 24,
    snapToGrid: false,
    draggable: false,
    selectable: true,
    marqueeMode: 'intersect',
    inertia: true,
    doubleTap: true,
    keyboard: true,
    fitOnMount: false,
    fitPadding: 48,
    cull: true,
    cullMargin: 256,
    minimap: false,
    minimapPosition: 'bottom-right',
    minimapWidth: 200,
    minimapHeight: 140,
    label: undefined,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:view': [view: InfiniteCanvasView]
  'update:selected': [ids: Id[]]
  'update:items': [items: T[]]
  move: [move: InfiniteCanvasMove]
  drag: [move: InfiniteCanvasMove]
  delete: [ids: Id[]]
}>()

const slots = useSlots()
const locale = useLocale()
const root = ref<HTMLElement>()
const world = ref<HTMLElement>()
const state = shallowRef<InfiniteCanvasView>({ x: 0, y: 0, zoom: 1, ...props.view })
const viewSize = shallowRef<ZoomPanSize>({ width: 0, height: 0 })
const panning = ref(false)
const spaceHeld = ref(false)

const ITEM = '[data-canvas-item]'
const CONTROLS = 'input, textarea, select, button, a[href], label, [contenteditable]:not([contenteditable="false"])'
const targetEl = (e: Event) => e.target as Element | null
const onItem = (e: Event) => !!targetEl(e)?.closest?.(ITEM)
const onUi = (e: Event) => !!targetEl(e)?.closest?.('[data-canvas-ui]')

const byId = computed(() => new Map(props.items.map((it) => [it.id, it])))
const rectOf = (it: InfiniteCanvasItem): ZoomPanRect => ({ x: it.x, y: it.y, width: it.w, height: it.h })
const itemsBounds = computed(() => unionRect(props.items.map(rectOf)))
const canDrag = (it: InfiniteCanvasItem) => !props.disabled && (it.draggable ?? props.draggable)
const canSelect = (it: InfiniteCanvasItem) => !props.disabled && props.selectable && it.selectable !== false

// ── Selection ──
const local = ref<Id[]>([...(props.selected ?? [])])
watch(() => props.selected, (v) => {
  if (v && (v.length !== local.value.length || v.some((k, i) => k !== local.value[i]))) local.value = [...v]
})
const selection = computed<Id[]>({
  get: () => local.value,
  set: (v) => {
    local.value = v
    emit('update:selected', v)
  },
})
const selectedSet = computed(() => new Set(local.value))

// ── Announcements (zoom level and selection count, once they settle) ──
const announcement = ref('')
let announceTimer: ReturnType<typeof setTimeout> | undefined
function announce(text: () => string) {
  clearTimeout(announceTimer)
  announceTimer = setTimeout(() => { announcement.value = text() }, 400)
}
const announceSelection = () => announce(() => countLabel(locale.selectedCount, local.value.length, locale.lang))

// ── View ──
const cullRect = shallowRef<ZoomPanRect | null>(null)
let cullZoom = 1
function updateCull(vp: InfiniteCanvasView, force = false) {
  const size = viewSize.value
  if (!size.width || !size.height) {
    cullRect.value = null
    return
  }
  const c = cullRect.value
  // Re-cull only when the view leaves the rendered area or has zoomed in a lot (the area is then far too big)
  if (!force && c && rectContains(c, viewWorldRect(vp, size)) && vp.zoom < cullZoom * 2) return
  cullZoom = vp.zoom
  cullRect.value = viewWorldRect(vp, size, props.cullMargin)
}

function writeBackground(vp: InfiniteCanvasView) {
  const el = root.value
  if (!el) return
  const g = gridPattern(vp, props.gridSize)
  el.style.setProperty('--m3-ic-gap', `${g.gap}px`)
  el.style.setProperty('--m3-ic-x', `${g.x}px`)
  el.style.setProperty('--m3-ic-y', `${g.y}px`)
  el.style.setProperty('--m3-ic-dot', `${g.r}px`)
  // The selection box lives in world units: its border stays 1px on screen
  el.style.setProperty('--m3-ic-px', `${1 / vp.zoom}px`)
}

let lastZoom = state.value.zoom
function onChange(vp: InfiniteCanvasView, source: ZoomPanSource) {
  state.value = vp
  writeBackground(vp)
  updateCull(vp)
  emit('update:view', vp)
  if (Math.abs(vp.zoom - lastZoom) > 1e-9) {
    lastZoom = vp.zoom
    if (source !== 'init' && source !== 'resize') announce(() => formatMessage(locale.zoomLevel, { pct: Math.round(state.value.zoom * 100) }))
  }
}

const zp = useZoomPan({
  el: root,
  content: world,
  minZoom: () => props.minZoom,
  maxZoom: () => props.maxZoom,
  wheel: () => props.wheel,
  // Middle button anywhere; left with Space held, or on empty space with panOnDrag
  panPointer: (e, space) =>
    e.button === 1 ||
    (e.button === 0 && (space || (props.panOnDrag && !onItem(e) && !e.shiftKey && !e.ctrlKey && !e.metaKey))),
  // A finger on a draggable item drags it, not the view
  canStart: (e) => !onUi(e) && !(e.pointerType === 'touch' && isOnDraggable(e)),
  contentRect: () => itemsBounds.value,
  enabled: () => !props.disabled,
  inertia: () => props.inertia,
  keyboard: () => props.keyboard,
  doubleTap: () => props.doubleTap,
  step: () => props.zoomStep,
  home: () => (props.fitOnMount ? 'fit' : { x: 0, y: 0, zoom: 1 }),
  fitPadding: () => props.fitPadding,
  initial: () => props.view,
  onChange,
  onPanning: (p) => { panning.value = p },
  onSpaceHeld: (h) => { spaceHeld.value = h },
})

function isOnDraggable(e: Event) {
  const el = targetEl(e)?.closest?.(ITEM) as HTMLElement | null
  const it = el ? byId.value.get(idOf(el)) : undefined
  return !!it && canDrag(it)
}
// data-id is a string: map back to the item's own id type
function idOf(el: HTMLElement): Id {
  const raw = el.dataset.id ?? ''
  return byId.value.has(raw) ? raw : Number(raw)
}

watch(() => props.view, (v) => {
  if (!v) return
  const c = zp.viewport
  if (Math.abs(v.x - c.x) < 0.01 && Math.abs(v.y - c.y) < 0.01 && Math.abs(v.zoom - c.zoom) < 1e-6) return
  zp.setViewport(v, { animate: false })
})
watch(() => [props.minZoom, props.maxZoom], () => zp.setViewport(zp.viewport, { animate: false, source: 'resize' }))
watch(() => props.gridSize, () => writeBackground(zp.viewport))
watch(() => props.cullMargin, () => updateCull(zp.viewport, true))

let ro: ResizeObserver | null = null
function measure() {
  const s = zp.viewSize()
  viewSize.value = s
  updateCull(zp.viewport, true)
}
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    ro = new ResizeObserver(measure)
    ro.observe(root.value)
  }
})

// ── Marquee ──
const marquee = useMarquee<Id>({
  container: root,
  selection,
  items: (): MarqueeItem<Id>[] => props.items.filter(canSelect).map((it) => ({ key: it.id, rect: rectOf(it) })),
  canStart: (e) =>
    !onItem(e) &&
    !onUi(e) &&
    !targetEl(e)?.closest?.(CONTROLS) &&
    !zp.spaceHeld &&
    !(props.panOnDrag && e.pointerType !== 'touch' && !e.shiftKey && !e.ctrlKey && !e.metaKey),
  toContent: (x, y) => zp.toContent(x, y),
  mode: () => props.marqueeMode,
  disabled: () => props.disabled || !props.selectable,
  autoScroll: false,
  touch: () => (props.selectable ? 'long-press' : 'off'),
  // The held finger was also waiting to pan: the box has it now
  onStart: (e) => { if (e.pointerType === 'touch') zp.releasePointer() },
  onEnd: announceSelection,
  onCancel: announceSelection,
  onClick: announceSelection,
})
const marqueeStyle = computed(() => {
  const r = marquee.rect.value
  return r ? { transform: `translate(${r.x}px, ${r.y}px)`, width: `${r.width}px`, height: `${r.height}px` } : undefined
})

// ── Item press: click to select, drag to move ──
interface Press {
  item: T
  pointerId: number
  type: string
  sx: number
  sy: number
  shift: boolean
  ctrl: boolean
  started: boolean
  moved: boolean
}
let press: Press | null = null
const dragIds = shallowRef<Set<Id>>(new Set())
const dragDelta = shallowRef({ dx: 0, dy: 0 })
const dragging = ref(false)
let savedUserSelect = ''

function onItemDown(e: PointerEvent, it: T) {
  if (props.disabled || zp.spaceHeld) return
  // A second finger while a finger drags an item: the gesture is a pinch now
  if (press) {
    if (e.pointerType === 'touch' && press.type === 'touch') cancelDrag()
    return
  }
  if (e.pointerType !== 'touch' && e.button !== 0) return
  const control = targetEl(e)?.closest?.(CONTROLS)
  if (control && control !== e.currentTarget) return
  press = { item: it, pointerId: e.pointerId, type: e.pointerType, sx: e.clientX, sy: e.clientY, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, started: false, moved: false }
  window.addEventListener('pointermove', onPressMove)
  window.addEventListener('pointerup', onPressUp)
  window.addEventListener('pointercancel', onPressCancel)
}

function startDrag(p: Press) {
  const it = p.item
  let ids: Id[]
  if (selectedSet.value.has(it.id)) {
    ids = local.value.filter((id) => { const o = byId.value.get(id); return !!o && canDrag(o) })
  } else {
    if (canSelect(it)) selection.value = resolveSelection(local.value, [it.id], p.shift ? 'add' : p.ctrl ? 'toggle' : 'replace')
    ids = [it.id]
  }
  dragIds.value = new Set(ids)
  dragDelta.value = { dx: 0, dy: 0 }
  dragging.value = true
  savedUserSelect = document.body.style.userSelect
  document.body.style.userSelect = 'none'
}

function onPressMove(e: PointerEvent) {
  const p = press
  if (!p || e.pointerId !== p.pointerId) return
  if (!p.started) {
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < (p.type === 'touch' ? 8 : 4)) return
    p.moved = true
    if (!canDrag(p.item)) return
    p.started = true
    startDrag(p)
  }
  if (!dragging.value) return
  const z = zp.viewport.zoom
  let dx = (e.clientX - p.sx) / z
  let dy = (e.clientY - p.sy) / z
  if (props.snapToGrid && props.gridSize > 0) {
    // The pressed item lands on the grid; the others keep their offsets to it
    const g = props.gridSize
    dx = Math.round((p.item.x + dx) / g) * g - p.item.x
    dy = Math.round((p.item.y + dy) / g) * g - p.item.y
  }
  const d = dragDelta.value
  if (d.dx === dx && d.dy === dy) return
  dragDelta.value = { dx, dy }
  emit('drag', { ids: [...dragIds.value], dx, dy })
}

function endPress() {
  window.removeEventListener('pointermove', onPressMove)
  window.removeEventListener('pointerup', onPressUp)
  window.removeEventListener('pointercancel', onPressCancel)
  if (dragging.value) document.body.style.userSelect = savedUserSelect
  dragging.value = false
  dragIds.value = new Set()
  dragDelta.value = { dx: 0, dy: 0 }
  press = null
}

function onPressUp(e: PointerEvent) {
  const p = press
  if (!p || e.pointerId !== p.pointerId) return
  if (dragging.value) {
    const { dx, dy } = dragDelta.value
    const ids = dragIds.value
    endPress()
    if (p.type !== 'touch') swallowClick()
    if (dx || dy) {
      emit('update:items', props.items.map((it) => (ids.has(it.id) ? { ...it, x: it.x + dx, y: it.y + dy } : it)))
      emit('move', { ids: [...ids], dx, dy })
    }
    return
  }
  endPress()
  if (p.moved || !canSelect(p.item)) return
  selection.value = resolveSelection(local.value, [p.item.id], marqueeOp(e))
  announceSelection()
}
function onPressCancel(e: PointerEvent) {
  if (press && e.pointerId === press.pointerId) cancelDrag()
}
/** Puts a running drag back where it started */
function cancelDrag() {
  if (press) endPress()
}
useEscapeStack(dragging, cancelDrag)

// The click that ends a mouse drag mustn't click the item's content
function swallowClick() {
  const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault() }
  window.addEventListener('click', stop, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }))
}

// While a finger drags an item the page mustn't scroll (touch-action doesn't reach SVG content in Chrome)
function onTouchMove(e: TouchEvent) {
  if (dragging.value && e.cancelable) e.preventDefault()
}

// ── Rendering ──
const focusedId = ref<Id | null>(null)
const rendered = computed(() => {
  const c = props.cull ? cullRect.value : null
  if (!c) return props.items
  const keep = dragIds.value
  return props.items.filter((it) => keep.has(it.id) || it.id === focusedId.value || rectsOverlap(c, rectOf(it)))
})
function itemStyle(it: T) {
  const moving = dragIds.value.has(it.id)
  const x = it.x + (moving ? dragDelta.value.dx : 0)
  const y = it.y + (moving ? dragDelta.value.dy : 0)
  return { transform: `translate(${x}px, ${y}px)`, width: `${it.w}px`, height: `${it.h}px` }
}

const minimapBlocks = computed(() => {
  if (!props.minimap) return []
  return props.items.map((it) => ({ key: it.id, ...rectOf(it), selected: selectedSet.value.has(it.id) }))
})
const minimapClass: Record<InfiniteCanvasMinimapPosition, string> = {
  'top-left': 'top-0 left-0',
  'top-right': 'top-0 right-0',
  'bottom-left': 'bottom-0 left-0',
  'bottom-right': 'bottom-0 right-0',
}
const getView = () => state.value
const getSize = () => viewSize.value

// ── Keyboard ──
function onKeyDown(e: KeyboardEvent) {
  if (props.disabled || !props.keyboard) return
  const t = targetEl(e)
  if (t?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') {
    if (!props.selectable) return
    e.preventDefault()
    selection.value = props.items.filter(canSelect).map((it) => it.id)
    announceSelection()
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && local.value.length) {
    e.preventDefault()
    emit('delete', [...local.value])
  } else if (e.key === 'Escape' && local.value.length && !dragging.value && !marquee.active.value) {
    // Handled here: a dialog around the canvas doesn't also close
    e.stopPropagation()
    selection.value = []
    announceSelection()
  }
}
function onItemKey(e: KeyboardEvent, it: T) {
  if (e.target !== e.currentTarget || props.disabled || !canSelect(it)) return
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  selection.value = resolveSelection(local.value, [it.id], marqueeOp(e))
  announceSelection()
}
// Tabbing to an item out of view brings it into view
function onItemFocus(e: FocusEvent, it: T) {
  focusedId.value = it.id
  let keyboard = true
  try { keyboard = (e.target as HTMLElement).matches(':focus-visible') } catch { /* old engines */ }
  if (!keyboard) return
  const size = viewSize.value
  if (size.width && !rectContains(viewWorldRect(zp.target, size), rectOf(it))) zp.panTo({ x: it.x + it.w / 2, y: it.y + it.h / 2 })
}
function onItemBlur(it: T) {
  if (focusedId.value === it.id) focusedId.value = null
}

// ── Methods ──
type AnyItem = InfiniteCanvasItem | Id
const resolveItem = (t: AnyItem) => (typeof t === 'object' ? t : byId.value.get(t))

/** Fits every item in the view (or `opts.rect`, in world units) */
function fit(opts: ZoomPanFitOptions = {}) {
  zp.fit({ rect: itemsBounds.value ?? undefined, ...opts })
}
/** Zooms to an item (or its id): fitted with `fitPadding` around it, at most `opts.maxZoom` (default 2) */
function zoomTo(target: AnyItem, opts: ZoomPanFitOptions = {}) {
  const it = resolveItem(target)
  if (it) zp.fit({ rect: rectOf(it), maxZoom: 2, ...opts })
}
/** Zooms to `zoom` keeping `anchor` (view px; default the center) where it is */
const setZoom = (zoom: number, anchor?: ZoomPanPoint, opts?: ZoomPanAnimateOptions) => zp.zoomTo(zoom, anchor, opts)
const zoomIn = (opts?: ZoomPanAnimateOptions) => zp.zoomIn(opts)
const zoomOut = (opts?: ZoomPanAnimateOptions) => zp.zoomOut(opts)
/** Back home: fitted with `fitOnMount`, else world 0, 0 at the top-left at zoom 1 */
const reset = (opts?: ZoomPanAnimateOptions) => zp.reset(opts)
/** Centers the view on a world point, optionally at `opts.zoom` */
const panTo = (point: ZoomPanPoint, opts?: ZoomPanAnimateOptions & { zoom?: number }) => zp.panTo(point, opts)
/** Moves the world by view px */
const panBy = (dx: number, dy: number, opts?: ZoomPanAnimateOptions) => zp.panBy(dx, dy, opts)
/** Sets the whole view (animated unless `{ animate: false }`) */
const setView = (v: InfiniteCanvasView, opts?: ZoomPanAnimateOptions) => zp.setViewport(v, opts)
/** A client point (e.g. a pointer event's) in world units: where to drop a new item */
const screenToWorld = (clientX: number, clientY: number) => zp.toContent(clientX, clientY)

function onMinimapNavigate(p: ZoomPanPoint, animate: boolean) {
  zp.panTo(p, { animate })
}
function onMinimapZoom(factor: number) {
  zp.zoomBy(factor, undefined, { animate: false })
}

onBeforeUnmount(() => {
  clearTimeout(announceTimer)
  ro?.disconnect()
  if (press) endPress()
})

defineExpose({ fit, zoomTo, setZoom, zoomIn, zoomOut, reset, panTo, panBy, setView, screenToWorld, getView: () => zp.viewport })
</script>

<template>
  <div
    ref="root"
    class="m3-infinite-canvas"
    role="group"
    :aria-roledescription="locale.infiniteCanvasRole"
    :aria-label="label ?? locale.infiniteCanvasLabel"
    :aria-keyshortcuts="disabled || !keyboard ? undefined : '+ - 0 ArrowLeft ArrowRight ArrowUp ArrowDown Delete Control+A'"
    :tabindex="disabled ? undefined : 0"
    data-m3-focus-ring=""
    :data-background="background"
    :data-pannable="!disabled && (spaceHeld || panOnDrag) ? '' : undefined"
    :data-panning="panning ? '' : undefined"
    :data-dragging="dragging ? '' : undefined"
    :data-disabled="disabled ? '' : undefined"
    @keydown="onKeyDown"
    @touchmove="onTouchMove"
  >
    <div ref="world" class="m3-infinite-canvas-world">
      <slot />
      <div
        role="listbox"
        aria-multiselectable="true"
        :aria-label="label ?? locale.infiniteCanvasLabel"
        class="m3-infinite-canvas-items"
      >
        <div
          v-for="it in rendered"
          :key="it.id"
          class="m3-infinite-canvas-item"
          data-canvas-item
          data-m3-focus-ring=""
          :data-id="it.id"
          :data-draggable="canDrag(it) ? '' : undefined"
          :data-dragging="dragIds.has(it.id) ? '' : undefined"
          role="option"
          :aria-selected="selectedSet.has(it.id)"
          :aria-disabled="it.selectable === false || !selectable ? 'true' : undefined"
          :aria-label="it.label ?? String(it.id)"
          :tabindex="disabled ? undefined : 0"
          :style="itemStyle(it)"
          @pointerdown="onItemDown($event, it)"
          @keydown="onItemKey($event, it)"
          @focus="onItemFocus($event, it)"
          @blur="onItemBlur(it)"
          @dblclick.stop
        >
          <slot name="item" :item="it" :selected="selectedSet.has(it.id)" :dragging="dragIds.has(it.id)">
            <div class="flex size-full items-center justify-center overflow-hidden rounded-md bg-surface-container-high p-3 text-center text-body-medium text-on-surface shadow-elevation-1">
              {{ it.label ?? it.id }}
            </div>
          </slot>
        </div>
      </div>
      <div v-if="marqueeStyle" class="m3-infinite-canvas-marquee" :style="marqueeStyle" aria-hidden="true" />
    </div>
    <div v-if="slots.overlay" class="pointer-events-none absolute inset-0">
      <slot name="overlay" :view="state" />
    </div>
    <MInfiniteCanvasMinimap
      v-if="minimap"
      class="absolute z-[1] m-3 overflow-hidden rounded-lg bg-surface-container shadow-elevation-3"
      :class="minimapClass[minimapPosition]"
      :blocks="minimapBlocks"
      :view="getView"
      :size="getSize"
      :width="minimapWidth"
      :height="minimapHeight"
      :label="locale.infiniteCanvasMinimap"
      @navigate="onMinimapNavigate"
      @zoom="onMinimapZoom"
    />
    <span class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</span>
  </div>
</template>

<style>
@layer base {
  .m3-infinite-canvas {
    --m3-ic-gap: 24px;
    --m3-ic-x: 0px;
    --m3-ic-y: 0px;
    --m3-ic-dot: 1px;
    --m3-ic-px: 1px;
    position: relative;
    height: 480px;
    overflow: hidden;
    background-color: var(--color-surface);
    /* Every finger gesture is ours; _useZoomPan also cancels touchmove for SVG shapes, which Chrome exempts */
    touch-action: none;
    overscroll-behavior: contain;
  }
  /* A dot on every grid point: each tile's dot sits at its top-left corner, offset by the view */
  .m3-infinite-canvas[data-background='dots'] {
    background-image: radial-gradient(
      circle at var(--m3-ic-dot) var(--m3-ic-dot),
      var(--color-outline-variant) var(--m3-ic-dot),
      transparent calc(var(--m3-ic-dot) + 0.5px)
    );
    background-size: var(--m3-ic-gap) var(--m3-ic-gap);
    background-position: calc(var(--m3-ic-x) - var(--m3-ic-dot)) calc(var(--m3-ic-y) - var(--m3-ic-dot));
  }
  .m3-infinite-canvas[data-background='lines'] {
    --m3-ic-line: color-mix(in srgb, var(--color-outline-variant) 60%, transparent);
    background-image:
      linear-gradient(to right, var(--m3-ic-line) 1px, transparent 1px),
      linear-gradient(to bottom, var(--m3-ic-line) 1px, transparent 1px);
    background-size: var(--m3-ic-gap) var(--m3-ic-gap);
    background-position: var(--m3-ic-x) var(--m3-ic-y);
  }
  .m3-infinite-canvas[data-disabled] {
    touch-action: auto;
  }
  .m3-infinite-canvas[data-pannable] {
    cursor: grab;
  }
  .m3-infinite-canvas[data-panning] {
    cursor: grabbing;
  }
  /* Physical on purpose (like maps): the transform's origin is the canvas' top-left corner in any direction */
  .m3-infinite-canvas-world {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
  }
  .m3-infinite-canvas-item {
    position: absolute;
    left: 0;
    top: 0;
    border-radius: var(--radius-md, 12px);
  }
  .m3-infinite-canvas-item[data-draggable] {
    cursor: grab;
  }
  .m3-infinite-canvas[data-dragging],
  .m3-infinite-canvas[data-dragging] .m3-infinite-canvas-item {
    cursor: grabbing;
  }
  .m3-infinite-canvas[data-pannable] .m3-infinite-canvas-item[data-draggable] {
    cursor: inherit;
  }
  .m3-infinite-canvas-item[aria-selected='true'] {
    outline: calc(2 * var(--m3-ic-px)) solid var(--color-primary);
    outline-offset: calc(2 * var(--m3-ic-px));
  }
  .m3-infinite-canvas-marquee {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
    border: var(--m3-ic-px) solid var(--color-primary);
    background-color: color-mix(in srgb, var(--color-primary) 8%, transparent);
  }
}
</style>

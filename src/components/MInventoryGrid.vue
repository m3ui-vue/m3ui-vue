<script lang="ts">
export type { InventoryItem, InventoryDropKind } from '../composables/_inventoryGrid'
</script>

<script setup lang="ts" generic="T extends InventoryItem = InventoryItem">
/**
 * MInventoryGrid — an RPG-style inventory: `rows` × `cols` slots holding items (v-model), each with an icon or image,
 * a quantity, a rarity color and a size in cells. Drag an item to another slot to move it, onto another item to swap
 * them, or onto a stack of the same item to merge into it (up to `maxStack`). Works with a mouse, a finger (long
 * press, so a swipe still scrolls) and the keyboard (arrows move between slots, Space picks an item up, arrows choose
 * where, Space drops, Escape cancels), with screen reader announcements. `accept` keeps items out of slots they don't
 * belong in (equipment slots). `cellSize="fit"` sizes the slots to fill the container's width, and the `cell` slot draws
 * in each slot under the items (an equipment slot's label or placeholder icon).
 *
 * @slot cell Content of a slot, under any item on it (`{ slot, row, col, empty }`): a label or placeholder icon
 * @slot item Content of an item (`{ item, quantity, dragging }`), instead of its icon/image and quantity
 * @slot tooltip Details shown in a rich tooltip on hover, keyboard focus or a tap (`{ item }`); without it, the
 *   item's `name` shows as a plain tooltip
 * @event update:modelValue Emitted with the items after a move, swap or stack (v-model)
 * @event move Emitted with `{ item, from, to, kind, other }` after a drop (`kind`: move, swap or stack)
 * @event reject Emitted with `{ item, slot }` when an item is dropped where it can't go
 * @event item-click Emitted with `{ item, event }` when an item is clicked or tapped (not after a drag)
 * @event transfer Emitted with `{ item, direction, slot, displaced }` when an item leaves for (`out`) or arrives from (`in`)
 *   another component of the same `dragGroup` (an MEquipmentPanel, another grid); `displaced` is what came back in a swap
 * @event item-contextmenu Emitted with `{ item, event, rect }` on right click, a context-menu key or Shift+F10 on its
 *   slot (`rect`: the item's box on screen, to place a menu opened from the keyboard); call `event.preventDefault()` to
 *   open your own menu
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useSlots, watch } from 'vue'
import MIcon from './MIcon.vue'
import MTooltip from './MTooltip.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'
import { isRtl, logicalKey } from '../composables/_rtl'
import { useDragPress } from '../composables/_useDragPress'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'
import { playSamples, sampleAt, sampleSpring } from '../composables/_springAnimation'
import {
  cellsAt, itemFaceStyle, itemH, itemQty, itemW, occupancy, resolveDrop,
  type InventoryDropKind, type InventoryItem,
} from '../composables/_inventoryGrid'
import { dragClear, dragEnd, dragMove, registerDropTarget, type GameDragItem } from '../composables/_gameDragBus'

const props = withDefaults(
  defineProps<{
    /** The items (v-model) */
    modelValue: T[]
    rows?: number
    cols?: number
    /** Edge of a slot in px, or 'fit' to fill the container's width (whole px, the grid then as wide as its container) */
    cellSize?: number | 'fit'
    /** Space between slots in px */
    gap?: number
    /** Largest stack, for items without their own `maxStack` */
    maxStack?: number
    /** Whether `item` may go on `slot` (its top-start cell): for equipment-like slots */
    accept?: (item: T, slot: number) => boolean
    /** No moving items (pointer or keyboard); slots stay focusable */
    disabled?: boolean
    /** Name of the grid for screen readers */
    label?: string
    /**
     * Items can be dragged to and from other components with the same group: an MEquipmentPanel's slots, another
     * grid. Unset: items stay in this grid
     */
    dragGroup?: string
  }>(),
  { rows: 4, cols: 6, cellSize: 56, gap: 4, maxStack: 99, disabled: false },
)

const emit = defineEmits<{
  'update:modelValue': [items: T[]]
  move: [e: { item: T; from: number; to: number; kind: InventoryDropKind; other?: T }]
  reject: [e: { item: T; slot: number }]
  'item-click': [e: { item: T; event: MouseEvent }]
  'item-contextmenu': [e: { item: T; event: MouseEvent; rect: DOMRect }]
  transfer: [e: { item: T; direction: 'in' | 'out'; slot: number; displaced?: T }]
}>()

defineSlots<{
  cell?: (props: { slot: number; row: number; col: number; empty: boolean }) => unknown
  item?: (props: { item: T; quantity: number; dragging: boolean }) => unknown
  tooltip?: (props: { item: T }) => unknown
}>()

const t = useLocale()
const slotsFn = useSlots()
const rootEl = ref<HTMLElement | null>(null)

// ---------- Cell size: fixed, or fitted to the container's width ----------

const fit = computed(() => props.cellSize === 'fit')
/** Width the grid has to fill with `cellSize="fit"` (0 until measured) */
const fitWidth = ref(0)
const cell = computed(() => {
  if (!fit.value) return props.cellSize as number
  if (!fitWidth.value) return 56
  return Math.max(1, Math.floor((fitWidth.value - (props.cols - 1) * props.gap) / props.cols))
})
let fitObserver: ResizeObserver | undefined
function observeFit(on: boolean) {
  fitObserver?.disconnect()
  fitObserver = undefined
  const el = rootEl.value
  if (!on || !el || typeof ResizeObserver === 'undefined') return
  fitWidth.value = el.clientWidth
  fitObserver = new ResizeObserver(() => { fitWidth.value = el.clientWidth })
  fitObserver.observe(el)
}
onMounted(() => watch(fit, observeFit, { immediate: true }))

const pitch = computed(() => cell.value + props.gap)
const width = computed(() => props.cols * cell.value + (props.cols - 1) * props.gap)
const height = computed(() => props.rows * cell.value + (props.rows - 1) * props.gap)
const slots = computed(() => Array.from({ length: props.rows * props.cols }, (_, i) => i))
const occ = computed(() => occupancy(props.modelValue, props.rows, props.cols))
const rules = computed(() => ({ rows: props.rows, cols: props.cols, maxStack: props.maxStack, accept: props.accept }))

type Key = string
const keyOf = (it: InventoryItem): Key => `${String(it.id)}@${it.slot}`
const rowOf = (s: number) => Math.floor(s / props.cols)
const colOf = (s: number) => s % props.cols
const nameOf = (it: InventoryItem) => it.name ?? String(it.id)

function boxStyle(slot: number, w = 1, h = 1) {
  return {
    insetInlineStart: `${colOf(slot) * pitch.value}px`,
    top: `${rowOf(slot) * pitch.value}px`,
    width: `${w * cell.value + (w - 1) * props.gap}px`,
    height: `${h * cell.value + (h - 1) * props.gap}px`,
  }
}

const faceStyle = itemFaceStyle

function describe(it: InventoryItem | undefined) {
  if (!it) return t.inventoryEmpty
  const q = itemQty(it)
  return q > 1 ? formatMessage(t.inventoryQuantity, { name: nameOf(it), count: q }, t.lang) : nameOf(it)
}
function cellLabel(s: number) {
  const i = occ.value.get(s)
  return formatMessage(t.inventorySlot, { row: rowOf(s) + 1, col: colOf(s) + 1, content: describe(i === undefined ? undefined : props.modelValue[i]) }, t.lang)
}

// ---------- Elements and motion ----------

const itemEls = new Map<Key, HTMLElement>()
function setItemEl(key: Key, el: unknown) {
  if (el) itemEls.set(key, el as HTMLElement)
  else itemEls.delete(key)
}

/** Physical offset that shows an item placed on `at` where it would sit on `from` */
function slotOffset(from: number, at: number, rtl: boolean) {
  return { x: (colOf(from) - colOf(at)) * pitch.value * (rtl ? -1 : 1), y: (rowOf(from) - rowOf(at)) * pitch.value }
}

interface Glide { anim: Animation; samples: number[]; from: { x: number; y: number }; to: { x: number; y: number } }
const glides = new Map<HTMLElement, Glide>()
const offsets = new WeakMap<HTMLElement, { x: number; y: number }>()

/** Where the element is drawn now, relative to its place */
function currentOffset(el: HTMLElement) {
  const g = glides.get(el)
  if (g && g.anim.playState === 'running') {
    const v = sampleAt(g.samples, g.anim.currentTime)
    return { x: g.from.x + (g.to.x - g.from.x) * v, y: g.from.y + (g.to.y - g.from.y) * v }
  }
  return offsets.get(el) ?? { x: 0, y: 0 }
}
const translate = (o: { x: number; y: number }) => (o.x || o.y ? `translate(${o.x}px, ${o.y}px)` : '')

/** Springs `el` from `from` to `to` (offsets from its place), as a Web Animation: Standard DefaultSpatial */
function glide(el: HTMLElement, from: { x: number; y: number }, to: { x: number; y: number }, done?: () => void) {
  glides.get(el)?.anim.cancel()
  glides.delete(el)
  offsets.set(el, to)
  el.style.transform = translate(to)
  if (shouldReduceMotion() || (from.x === to.x && from.y === to.y)) return done?.()
  const samples = sampleSpring(0, 1, 0, DEFAULT_SPATIAL, 0.002)
  const anim = playSamples(el, samples, (v) => ({ transform: translate({ x: from.x + (to.x - from.x) * v, y: from.y + (to.y - from.y) * v }) || 'none' }))
  if (!anim) return done?.()
  glides.set(el, { anim, samples, from, to })
  anim.finished.then(() => { if (glides.get(el)?.anim === anim) glides.delete(el); done?.() }, () => {})
}

function pop(el: HTMLElement | undefined) {
  const face = el?.querySelector<HTMLElement>('[data-inventory-face]')
  if (!face?.animate || shouldReduceMotion()) return
  face.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
    .finished.catch(() => {})
}

// Reactive only for classes (lifted look, highlight); per-frame positions go straight to the DOM
const draggingKey = ref<Key | null>(null)
const settlingKeys = ref(new Set<Key>())
const target = ref<{ slot: number; w: number; h: number; kind: InventoryDropKind | 'blocked' } | null>(null)
const announcement = ref('')
const isLifted = (k: Key) => draggingKey.value === k || grab.value?.key === k || settlingKeys.value.has(k)

function settle(key: Key, el: HTMLElement, from: { x: number; y: number }) {
  settlingKeys.value = new Set(settlingKeys.value).add(key)
  glide(el, from, { x: 0, y: 0 }, () => {
    const s = new Set(settlingKeys.value)
    s.delete(key)
    settlingKeys.value = s
  })
}

// FLIP for drops: the elements that will show the moved items are new (keys carry the slot), so each one starts
// from where its item was drawn and springs into place
let pendingFlip: { key: Key; from: { x: number; y: number }; pop?: boolean }[] | null = null
let pendingHome: { key: Key; from: { x: number; y: number } } | null = null
let pendingList: readonly T[] | null = null

function runFlip() {
  const flips = pendingFlip
  const home = pendingHome
  const list = pendingList
  pendingFlip = null
  pendingHome = null
  pendingList = null
  if (!flips) return
  // The parent didn't take the new list (no v-model, or it refused the move): back home
  if (props.modelValue === list) {
    if (home) { const el = itemEls.get(home.key); if (el) settle(home.key, el, home.from) }
    return
  }
  for (const f of flips) {
    const el = itemEls.get(f.key)
    if (!el) continue
    if (f.pop) pop(el)
    else settle(f.key, el, f.from)
  }
}

// ---------- Drops (pointer and keyboard) ----------

function drop(index: number, slot: number, offset: { x: number; y: number }, rtl: boolean): boolean {
  const item = props.modelValue[index]
  if (!item) return false
  const res = resolveDrop(props.modelValue, index, slot, rules.value)
  if (!res) {
    emit('reject', { item, slot })
    return false
  }
  const origin = item.slot
  const draggedFrom = { x: slotOffset(origin, slot, rtl).x + offset.x, y: slotOffset(origin, slot, rtl).y + offset.y }
  const flips: NonNullable<typeof pendingFlip> = []
  if (res.kind === 'stack') {
    flips.push({ key: keyOf(res.other!), from: { x: 0, y: 0 }, pop: true })
    // What didn't fit goes back home
    if (res.items.some((it) => keyOf(it) === keyOf(item))) flips.push({ key: keyOf(item), from: offset })
  } else {
    flips.push({ key: keyOf({ ...item, slot }), from: draggedFrom })
    if (res.kind === 'swap') flips.push({ key: keyOf({ ...res.other!, slot: origin }), from: slotOffset(res.other!.slot, origin, rtl) })
  }
  pendingFlip = flips
  pendingHome = { key: keyOf(item), from: offset }
  pendingList = props.modelValue
  emit('update:modelValue', res.items as T[])
  emit('move', { item, from: origin, to: slot, kind: res.kind, other: res.other as T | undefined })
  // Runs after the parent's re-render when it takes the list, or on its own when it doesn't
  nextTick(runFlip)
  return true
}

// ---------- Pointer dragging ----------

const INTERACTIVE = 'input, textarea, select, button, a, label, [contenteditable], [data-inventory-action]'

interface DragData { index: number; key: Key; rtl: boolean; rect: DOMRect; slot: number }
let suppressClick = false
let lastPointer = 'mouse'

const press = useDragPress<DragData>(rootEl, {
  activate: (p) => {
    const el = itemEls.get(p.data.key)
    if (!el || !rootEl.value) return false
    p.data.rect = rootEl.value.getBoundingClientRect()
    p.data.rtl = isRtl(rootEl.value)
    glides.get(el)?.anim.cancel()
    glides.delete(el)
    draggingKey.value = p.data.key
    closeTip()
  },
  move: (p) => {
    const el = itemEls.get(p.data.key)
    const item = props.modelValue[p.data.index]
    if (!el || !item) return
    const dx = p.x - p.startX
    const dy = p.y - p.startY
    offsets.set(el, { x: dx, y: dy })
    el.style.transform = translate({ x: dx, y: dy })
    const r = p.data.rect
    const half = cell.value / 2
    if (p.x < r.left - half || p.x > r.right + half || p.y < r.top - half || p.y > r.bottom + half) {
      target.value = null
      if (props.dragGroup) dragMove(props.dragGroup, owner, item as GameDragItem, p.x, p.y)
      return
    }
    if (props.dragGroup) dragClear(props.dragGroup, owner)
    const ldx = p.data.rtl ? -dx : dx
    const col = Math.min(props.cols - itemW(item), Math.max(0, Math.round((colOf(item.slot) * pitch.value + ldx) / pitch.value)))
    const row = Math.min(props.rows - itemH(item), Math.max(0, Math.round((rowOf(item.slot) * pitch.value + dy) / pitch.value)))
    setTarget(p.data.index, row * props.cols + col)
  },
  end: (p, commit) => {
    const el = itemEls.get(p.data.key)
    const off = el ? currentOffset(el) : { x: 0, y: 0 }
    const to = target.value
    draggingKey.value = null
    target.value = null
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
    if (props.dragGroup && !to && transferOut(p.data.index, commit, p.x, p.y)) return
    if (commit && to && to.kind !== 'blocked' && drop(p.data.index, to.slot, off, p.data.rtl)) return
    if (commit && to?.kind === 'blocked') emit('reject', { item: props.modelValue[p.data.index]!, slot: to.slot })
    if (el) settle(p.data.key, el, off)
  },
})

// ---------- Drags to and from other components (dragGroup) ----------

const owner = {}

/** Whether `item` fits with its top-start cell on `slot`, ignoring the item at `ignore` (the one leaving) */
function fitsAt(item: InventoryItem, slot: number, ignore: number) {
  const cells = cellsAt(item, slot, props.rows, props.cols)
  if (!cells || cells.some((c) => { const i = occ.value.get(c); return i !== undefined && i !== ignore })) return false
  return props.accept ? props.accept(item as T, slot) : true
}

/** Released outside the grid: hands the item to the component under the pointer, if one takes it */
function transferOut(index: number, commit: boolean, x: number, y: number): boolean {
  const item = props.modelValue[index]
  if (!item || !props.dragGroup) return false
  if (!commit) {
    dragClear(props.dragGroup, owner)
    return false
  }
  const res = dragEnd(props.dragGroup, owner, item as GameDragItem, x, y, (d) => fitsAt({ ...d, slot: item.slot } as InventoryItem, item.slot, index))
  if (!res) return false
  const rest = props.modelValue.filter((_, i) => i !== index)
  const displaced = res.displaced ? ({ ...res.displaced, slot: item.slot } as unknown as T) : undefined
  if (displaced) rest.push(displaced)
  emit('update:modelValue', rest)
  emit('transfer', { item, direction: 'out', slot: item.slot, displaced })
  say(formatMessage(t.inventoryTransferred, { name: nameOf(item) }, t.lang))
  // Still here (the parent didn't take the list): back home
  const key = keyOf(item)
  nextTick(() => { const el = itemEls.get(key); if (el && props.modelValue.includes(item)) settle(key, el, currentOffset(el)) })
  return true
}

/** The slot under a viewport point for an item coming from elsewhere (its top-start cell, kept inside the grid) */
function slotAt(x: number, y: number, item: InventoryItem): number | null {
  const el = rootEl.value
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null
  const lx = isRtl(el) ? r.right - x : x - r.left
  const col = Math.min(props.cols - itemW(item), Math.max(0, Math.floor(lx / pitch.value)))
  const row = Math.min(props.rows - itemH(item), Math.max(0, Math.floor((y - r.top) / pitch.value)))
  return row * props.cols + col
}

let unregister: (() => void) | undefined
onMounted(() => {
  unregister = registerDropTarget({
    group: () => props.dragGroup,
    owner,
    probe: (x, y, it) => {
      if (props.disabled) return null
      const slot = slotAt(x, y, it as InventoryItem)
      return slot === null ? null : { ok: fitsAt({ ...it, slot } as InventoryItem, slot, -1) }
    },
    hover: (x, y, it) => {
      const slot = it ? slotAt(x, y, it as InventoryItem) : null
      if (slot === null || !it) {
        if (target.value && draggingKey.value === null && !grab.value) target.value = null
        return
      }
      target.value = { slot, w: itemW(it as InventoryItem), h: itemH(it as InventoryItem), kind: fitsAt({ ...it, slot } as InventoryItem, slot, -1) ? 'move' : 'blocked' }
    },
    accept: (x, y, it) => {
      const slot = slotAt(x, y, it as InventoryItem)
      if (slot === null) return
      const item = { ...it, slot } as unknown as T
      emit('update:modelValue', [...props.modelValue, item])
      emit('transfer', { item, direction: 'in', slot })
      nextTick(() => pop(itemEls.get(keyOf(item))))
    },
  })
})

function setTarget(index: number, slot: number) {
  const item = props.modelValue[index]
  if (!item) return
  if (slot === item.slot) {
    target.value = null
    return
  }
  if (target.value?.slot === slot) return
  const res = resolveDrop(props.modelValue, index, slot, rules.value)
  target.value = { slot, w: itemW(item), h: itemH(item), kind: res ? res.kind : 'blocked' }
}

function onPointerDown(e: PointerEvent, index: number) {
  lastPointer = e.pointerType
  if (props.disabled || grab.value || e.button !== 0) return
  if ((e.target as Element).closest(INTERACTIVE)) return
  const item = props.modelValue[index]
  if (!item) return
  press.start(e, { index, key: keyOf(item), rtl: false, rect: new DOMRect(), slot: item.slot })
}

function onItemClick(e: MouseEvent, item: T) {
  if (suppressClick) return
  const hit = (e.target as Element).closest(INTERACTIVE)
  if (hit && (e.currentTarget as Element).contains(hit)) return
  // A tap shows the details (no hover on touch)
  if (lastPointer === 'touch' && hasTip(item)) tipKey.value = tipKey.value === keyOf(item) ? null : keyOf(item)
  emit('item-click', { item, event: e })
}

function onContextMenu(e: MouseEvent) {
  if (press.current()) return
  const at = (e.target as Element).closest<HTMLElement>('[data-inventory-key], [data-slot]')
  if (!at) return
  let item: T | undefined
  if (at.dataset.inventoryKey) item = props.modelValue.find((it) => keyOf(it) === at.dataset.inventoryKey)
  else {
    const i = occ.value.get(Number(at.dataset.slot))
    item = i === undefined ? undefined : props.modelValue[i]
  }
  if (!item) return
  const el = itemEls.get(keyOf(item))
  emit('item-contextmenu', { item, event: e, rect: el ? el.getBoundingClientRect() : at.getBoundingClientRect() })
}

// ---------- Tooltips ----------

const tipKey = ref<Key | null>(null)
let tipTimer: ReturnType<typeof setTimeout> | undefined
function hasTip(it: InventoryItem) {
  return !!it.name || !!slotsFn.tooltip
}
function closeTip() {
  clearTimeout(tipTimer)
  tipKey.value = null
}
function onItemEnter(e: PointerEvent, item: T) {
  if (e.pointerType !== 'mouse' || press.isActive() || grab.value || !hasTip(item)) return
  clearTimeout(tipTimer)
  tipTimer = setTimeout(() => { if (!press.isActive()) tipKey.value = keyOf(item) }, 500)
}
function onItemLeave(e: PointerEvent, item: T) {
  if (e.pointerType !== 'mouse') return
  clearTimeout(tipTimer)
  if (tipKey.value === keyOf(item)) tipKey.value = null
}
function tipProps(item: T) {
  if (!hasTip(item)) return {}
  return {
    text: item.name ?? (slotsFn.tooltip ? undefined : String(item.id)),
    rich: !!slotsFn.tooltip,
    userInput: false,
    modelValue: tipKey.value === keyOf(item),
    'onUpdate:modelValue': (v: boolean) => { if (!v && tipKey.value === keyOf(item)) tipKey.value = null },
    class: 'size-full',
  }
}

// ---------- Keyboard ----------

const focusSlot = ref(props.modelValue[0]?.slot ?? 0)
const focusVisible = ref(false)
const grab = ref<{ index: number; key: Key; origin: number; anchor: number; rtl: boolean } | null>(null)
const cellEls = new Map<number, HTMLElement>()
function setCellEl(s: number, el: unknown) {
  if (el) cellEls.set(s, el as HTMLElement)
  else cellEls.delete(s)
}

function say(text: string) {
  announcement.value = text
}
function itemAt(s: number): { item: T; index: number } | null {
  const i = occ.value.get(s)
  return i === undefined ? null : { item: props.modelValue[i]!, index: i }
}

function focusCell(s: number) {
  focusSlot.value = s
  cellEls.get(s)?.focus({ preventScroll: false })
}

function onCellFocus(e: FocusEvent, s: number) {
  focusSlot.value = s
  focusVisible.value = (e.target as HTMLElement).matches?.(':focus-visible') ?? true
  const at = itemAt(s)
  clearTimeout(tipTimer)
  tipKey.value = focusVisible.value && !grab.value && at && hasTip(at.item) ? keyOf(at.item) : null
}

function onFocusOut(e: FocusEvent) {
  const next = e.relatedTarget as Node | null
  if (next && rootEl.value?.contains(next)) return
  focusVisible.value = false
  if (tipKey.value && lastPointer !== 'touch') tipKey.value = null
  // Tabbing away while carrying an item puts it back
  if (grab.value) cancelGrab()
}

function targetMessage(index: number, slot: number) {
  const vars = { row: rowOf(slot) + 1, col: colOf(slot) + 1 }
  const res = slot === props.modelValue[index]?.slot ? null : resolveDrop(props.modelValue, index, slot, rules.value)
  if (slot === props.modelValue[index]?.slot || res?.kind === 'move') return formatMessage(t.inventoryTargetMove, vars, t.lang)
  if (!res) return formatMessage(t.inventoryTargetBlocked, vars, t.lang)
  return formatMessage(res.kind === 'swap' ? t.inventoryTargetSwap : t.inventoryTargetStack, { ...vars, name: nameOf(res.other!) }, t.lang)
}

function moveGrab(drow: number, dcol: number) {
  const g = grab.value!
  const item = props.modelValue[g.index]!
  const row = Math.min(props.rows - itemH(item), Math.max(0, rowOf(g.anchor) + drow))
  const col = Math.min(props.cols - itemW(item), Math.max(0, colOf(g.anchor) + dcol))
  const anchor = row * props.cols + col
  if (anchor === g.anchor) return
  g.anchor = anchor
  const el = itemEls.get(g.key)
  if (el) glide(el, currentOffset(el), slotOffset(anchor, g.origin, g.rtl))
  setTarget(g.index, anchor)
  focusCell(anchor)
  say(targetMessage(g.index, anchor))
}

function cancelGrab() {
  const g = grab.value
  if (!g) return
  grab.value = null
  target.value = null
  const el = itemEls.get(g.key)
  if (el) settle(g.key, el, currentOffset(el))
  say(t.inventoryCancelled)
}

function onKeydown(e: KeyboardEvent) {
  const s = focusSlot.value
  const key = logicalKey(e, rootEl.value)
  const g = grab.value
  const steps: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }

  if (g) {
    if (steps[key]) {
      e.preventDefault()
      moveGrab(...steps[key]!)
    } else if (key === ' ' || key === 'Enter') {
      e.preventDefault()
      const item = props.modelValue[g.index]!
      if (g.anchor === g.origin) return cancelGrab()
      const el = itemEls.get(g.key)
      const off = el ? currentOffset(el) : { x: 0, y: 0 }
      const res = resolveDrop(props.modelValue, g.index, g.anchor, rules.value)
      if (!res) {
        emit('reject', { item, slot: g.anchor })
        return say(formatMessage(t.inventoryTargetBlocked, { row: rowOf(g.anchor) + 1, col: colOf(g.anchor) + 1 }, t.lang))
      }
      grab.value = null
      target.value = null
      drop(g.index, g.anchor, off, g.rtl)
      say(formatMessage(t.inventoryDropped, { name: nameOf(item), row: rowOf(g.anchor) + 1, col: colOf(g.anchor) + 1 }, t.lang))
    } else if (key === 'Escape') {
      // Cancelling uses the key: a dialog around the grid stays open
      e.preventDefault()
      e.stopPropagation()
      const origin = g.origin
      cancelGrab()
      focusCell(origin)
    } else if (key === 'Tab') {
      cancelGrab()
    }
    return
  }

  if (steps[key]) {
    e.preventDefault()
    const [dr, dc] = steps[key]!
    const row = Math.min(props.rows - 1, Math.max(0, rowOf(s) + dr))
    const col = Math.min(props.cols - 1, Math.max(0, colOf(s) + dc))
    focusCell(row * props.cols + col)
  } else if (key === 'Home' || key === 'End') {
    e.preventDefault()
    const row = e.ctrlKey ? (key === 'Home' ? 0 : props.rows - 1) : rowOf(s)
    focusCell(row * props.cols + (key === 'Home' ? 0 : props.cols - 1))
  } else if ((key === ' ' || key === 'Enter') && !props.disabled) {
    const at = itemAt(s)
    if (!at) return
    e.preventDefault()
    closeTip()
    grab.value = { index: at.index, key: keyOf(at.item), origin: at.item.slot, anchor: at.item.slot, rtl: isRtl(rootEl.value) }
    focusCell(at.item.slot)
    say(formatMessage(t.inventoryGrabbed, { name: nameOf(at.item) }, t.lang))
  } else if (key === 'Escape' && tipKey.value) {
    e.stopPropagation()
    closeTip()
  }
}

const focusBox = computed(() => {
  if (!focusVisible.value) return null
  const at = grab.value ? null : itemAt(focusSlot.value)
  return at ? boxStyle(at.item.slot, itemW(at.item), itemH(at.item)) : boxStyle(focusSlot.value)
})


onBeforeUnmount(() => {
  unregister?.()
  fitObserver?.disconnect()
  clearTimeout(tipTimer)
  for (const g of glides.values()) g.anim.cancel()
})
</script>

<template>
  <div
    ref="rootEl"
    class="m3-inventory-grid relative select-none [-webkit-touch-callout:none]"
    :class="disabled ? 'opacity-[0.38]' : ''"
    role="grid"
    :aria-label="label ?? t.inventoryLabel"
    :aria-rowcount="rows"
    :aria-colcount="cols"
    :aria-disabled="disabled || undefined"
    :style="{ width: fit ? '100%' : `${width}px`, height: `${height}px` }"
    @keydown="onKeydown"
    @focusout="onFocusOut"
    @contextmenu="onContextMenu"
  >
    <div v-for="r in rows" :key="r" role="row" class="contents" :aria-rowindex="r">
      <div
        v-for="s in slots.slice((r - 1) * cols, r * cols)"
        :key="s"
        :ref="(el) => setCellEl(s, el)"
        role="gridcell"
        class="absolute rounded-sm bg-surface-container shadow-[inset_0_0_0_1px_var(--color-outline-variant)] outline-none"
        :style="boxStyle(s)"
        :tabindex="s === focusSlot ? 0 : -1"
        :aria-colindex="colOf(s) + 1"
        :aria-label="cellLabel(s)"
        :aria-selected="grab && occ.get(s) === grab.index ? true : undefined"
        :data-slot="s"
        @focus="onCellFocus($event, s)"
        @pointerdown="focusSlot = s"
      >
        <span
          v-if="$slots.cell"
          aria-hidden="true"
          class="pointer-events-none flex size-full items-center justify-center overflow-hidden text-on-surface-variant"
          data-inventory-cell
        >
          <slot name="cell" :slot="s" :row="rowOf(s)" :col="colOf(s)" :empty="!occ.has(s)" />
        </span>
      </div>
    </div>

    <!-- Where the item would land: primary to move or swap, tertiary to stack, error where it can't go -->
    <div
      v-if="target"
      aria-hidden="true"
      class="pointer-events-none absolute rounded-sm outline-2 outline-solid -outline-offset-2"
      :class="{
        'bg-primary/12 outline-primary': target.kind === 'move' || target.kind === 'swap',
        'bg-tertiary/16 outline-tertiary': target.kind === 'stack',
        'bg-error/12 outline-error': target.kind === 'blocked',
      }"
      :style="boxStyle(target.slot, target.w, target.h)"
      :data-target-kind="target.kind"
    />

    <div
      v-for="(item, index) in modelValue"
      :key="keyOf(item)"
      :ref="(el) => setItemEl(keyOf(item), el)"
      aria-hidden="true"
      class="group absolute touch-pan-y [-webkit-touch-callout:none]"
      :class="[
        isLifted(keyOf(item)) ? 'z-10' : '',
        disabled ? '' : draggingKey === keyOf(item) ? 'cursor-grabbing' : 'cursor-grab',
      ]"
      :style="boxStyle(item.slot, itemW(item), itemH(item))"
      :data-inventory-key="keyOf(item)"
      @pointerdown="onPointerDown($event, index)"
      @pointerenter="onItemEnter($event, item)"
      @pointerleave="onItemLeave($event, item)"
      @click="onItemClick($event, item)"
    >
      <component :is="hasTip(item) ? MTooltip : 'span'" v-bind="tipProps(item)" :class="hasTip(item) ? undefined : 'block size-full'">
        <span
          data-inventory-face
          class="relative flex size-full items-center justify-center overflow-hidden rounded-sm text-on-surface transition-shadow duration-150"
          :style="faceStyle(item, isLifted(keyOf(item)))"
        >
          <slot name="item" :item="item" :quantity="itemQty(item)" :dragging="isLifted(keyOf(item))">
            <img
              v-if="item.image"
              :src="item.image"
              alt=""
              draggable="false"
              class="pointer-events-none size-[78%] object-contain"
            />
            <MIcon v-else-if="item.icon" :name="item.icon" :size="Math.round(cell * 0.55 * Math.min(itemW(item), itemH(item)))" />
            <span
              v-if="itemQty(item) > 1"
              class="absolute bottom-0.5 end-1 text-label-medium font-medium tabular-nums text-on-surface [text-shadow:0_0_3px_var(--color-surface)]"
            >{{ itemQty(item) }}</span>
          </slot>
          <!-- State layer: 8% hover, 16% lifted -->
          <span
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 bg-on-surface transition-opacity duration-150"
            :class="isLifted(keyOf(item)) ? 'opacity-[0.16]' : disabled ? 'opacity-0' : 'opacity-0 group-hover:opacity-[0.08]'"
          />
        </span>
        <template v-if="$slots.tooltip" #content>
          <slot name="tooltip" :item="item" />
        </template>
      </component>
    </div>

    <!-- Keyboard focus ring, above the items -->
    <div
      v-if="focusBox"
      aria-hidden="true"
      class="pointer-events-none absolute z-20 rounded-sm outline-3 outline-solid outline-offset-2 outline-secondary"
      :style="focusBox"
      data-inventory-focus
    />

    <div class="sr-only" aria-live="assertive" aria-atomic="true">{{ announcement }}</div>
  </div>
</template>

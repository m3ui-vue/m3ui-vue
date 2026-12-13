<script lang="ts">
import type { GameDragItem } from '../composables/_gameDragBus'

/** An item that can be equipped (an inventory item: `type` decides which slots take it) */
export type EquipmentItem = GameDragItem

/** A slot of `MEquipmentPanel` */
export interface EquipmentSlot {
  id: string
  /** Name of the slot ("Head", "Main hand") */
  label: string
  /** Placeholder icon while empty (Material Symbols) */
  icon?: string
  /** Item `type`s it takes, or a test; unset: anything */
  accept?: string[] | ((item: EquipmentItem) => boolean)
  /** Where it sits: beside the figure (start or end column) or under it */
  side?: 'start' | 'end' | 'bottom'
}
</script>

<script setup lang="ts">
/**
 * MEquipmentPanel — a paper doll: equipment slots around a figure (start column, end column, a row under it). Drag an
 * equipped item to another slot that takes it to move it (onto an equipped one to swap them); with a `dragGroup`
 * shared with an MInventoryGrid, drag items from the inventory onto a slot to equip them (what was there goes back to
 * the inventory, where the new one came from) and from a slot back to the inventory to unequip them. While an item is
 * carried, the slots that take it glow and the one under it shows whether it fits. Mouse, pen and finger (long press)
 * through the library's drag pattern; keyboard: Tab through the slots, Delete or Backspace unequips. Rich tooltips
 * with the `tooltip` slot, the item's name otherwise. `v-model` maps slot ids to items. Not an M3 component.
 *
 * @slot silhouette The figure in the middle, instead of the built-in outline
 * @slot item An equipped item's content (`{ item, slot }`), instead of its icon / image
 * @slot tooltip Rich tooltip content for an equipped item (`{ item, slot }`)
 * @event update:modelValue The equipment after a change (v-model)
 * @event equip Emitted with `{ slot, item, previous }` when an item lands on a slot
 * @event unequip Emitted with `{ slot, item }` when an item leaves the panel (to the inventory, or Delete)
 * @event reject Emitted with `{ slot, item }` when an item is dropped on a slot that doesn't take it
 * @event item-click Emitted with `{ slot, item }` when an equipped item is clicked
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import MEquipmentSlot from './_MEquipmentSlot.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useDragPress } from '../composables/_useDragPress'
import { dragClear, dragEnd, dragMove, registerDropTarget } from '../composables/_gameDragBus'
import { haptic } from '../composables/haptics'
import { shouldReduceMotion } from '../composables/motion'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'
import { playSamples, sampleSpring } from '../composables/_springAnimation'

const props = withDefaults(
  defineProps<{
    slots: EquipmentSlot[]
    /** Equipped items by slot id (v-model) */
    modelValue?: Record<string, EquipmentItem | null | undefined>
    /** Share drags with MInventoryGrid (or other panels) using the same group */
    dragGroup?: string
    /** Slot size in px */
    slotSize?: number
    /** No changes (slots stay focusable) */
    disabled?: boolean
    /** Accessible name (default: the locale's "Equipment") */
    label?: string
  }>(),
  { modelValue: () => ({}), slotSize: 56, disabled: false },
)

const emit = defineEmits<{
  'update:modelValue': [equipment: Record<string, EquipmentItem | null | undefined>]
  equip: [e: { slot: EquipmentSlot; item: EquipmentItem; previous?: EquipmentItem }]
  unequip: [e: { slot: EquipmentSlot; item: EquipmentItem }]
  reject: [e: { slot: EquipmentSlot; item: EquipmentItem }]
  'item-click': [e: { slot: EquipmentSlot; item: EquipmentItem }]
}>()

defineSlots<{
  silhouette?: () => unknown
  item?: (p: { item: EquipmentItem; slot: EquipmentSlot }) => unknown
  tooltip?: (p: { item: EquipmentItem; slot: EquipmentSlot }) => unknown
}>()

const t = useLocale()
const rootEl = ref<HTMLElement | null>(null)

const sideOf = (s: EquipmentSlot, i: number) => s.side ?? (i % 2 === 0 ? 'start' : 'end')
const columns = computed(() => {
  const out = { start: [] as EquipmentSlot[], end: [] as EquipmentSlot[], bottom: [] as EquipmentSlot[] }
  props.slots.forEach((s, i) => out[sideOf(s, i)].push(s))
  return out
})
const itemIn = (s: EquipmentSlot) => props.modelValue[s.id] ?? null
function accepts(s: EquipmentSlot, item: EquipmentItem) {
  if (!s.accept) return true
  return typeof s.accept === 'function' ? s.accept(item) : !!item.type && s.accept.includes(item.type)
}
const nameOf = (it: EquipmentItem) => it.name ?? String(it.id)

// ── Hit-testing slots ───────────────────────────────────────────────────

const slotEls = new Map<string, HTMLElement>()
function slotAt(x: number, y: number): EquipmentSlot | null {
  for (const s of props.slots) {
    const r = slotEls.get(s.id)?.getBoundingClientRect()
    if (r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return s
  }
  return null
}

/** The item being carried over the panel (from here or elsewhere), and the slot under it */
const carrying = shallowRef<EquipmentItem | null>(null)
const hoverSlot = ref<string | null>(null)
const announcement = ref('')

function setEquipment(next: Record<string, EquipmentItem | null | undefined>) {
  emit('update:modelValue', next)
}

// ── Taking items from other components ─────────────────────────────────

const owner = {}
let unregister: (() => void) | undefined
onMounted(() => {
  unregister = registerDropTarget({
    group: () => props.dragGroup,
    owner,
    probe: (x, y, item) => {
      if (props.disabled) return null
      const s = slotAt(x, y)
      if (!s) return null
      const prev = itemIn(s)
      return { ok: accepts(s, item), displaced: prev ?? undefined }
    },
    hover: (x, y, item) => {
      carrying.value = item
      hoverSlot.value = item ? slotAt(x, y)?.id ?? null : null
    },
    accept: (x, y, item) => {
      const s = slotAt(x, y)
      if (!s) return
      const previous = itemIn(s) ?? undefined
      setEquipment({ ...props.modelValue, [s.id]: item })
      emit('equip', { slot: s, item, previous })
      announcement.value = formatMessage(t.equipmentEquipped, { name: nameOf(item), slot: s.label }, t.lang)
      haptic('confirm')
      pop(s.id)
    },
  })
})
onBeforeUnmount(() => unregister?.())

// ── Dragging equipped items ─────────────────────────────────────────────

const itemEls = new Map<string, HTMLElement>()
const dragging = ref<string | null>(null)
let suppressClick = false

function glideBack(id: string, dx: number, dy: number) {
  const el = itemEls.get(id)
  if (!el) return
  el.style.transform = ''
  if (shouldReduceMotion() || (!dx && !dy)) return
  const samples = sampleSpring(1, 0, 0, DEFAULT_SPATIAL, 0.002)
  playSamples(el, samples, (v) => ({ transform: `translate(${dx * v}px, ${dy * v}px)` }))
}
function pop(id: string) {
  requestAnimationFrame(() => {
    const el = itemEls.get(id)
    if (!el?.animate || shouldReduceMotion()) return
    el.animate([{ transform: 'scale(0.8)' }, { transform: 'scale(1.1)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' }).finished.catch(() => {})
  })
}

const press = useDragPress<{ slot: EquipmentSlot; item: EquipmentItem }>(rootEl, {
  activate: (p) => {
    dragging.value = p.data.slot.id
    carrying.value = p.data.item
    haptic('longPress')
  },
  move: (p) => {
    const el = itemEls.get(p.data.slot.id)
    if (el) el.style.transform = `translate(${p.x - p.startX}px, ${p.y - p.startY}px)`
    const s = slotAt(p.x, p.y)
    hoverSlot.value = s?.id ?? null
    if (props.dragGroup) {
      if (s || isOver(p.x, p.y)) dragClear(props.dragGroup, owner)
      else dragMove(props.dragGroup, owner, p.data.item, p.x, p.y)
    }
  },
  end: (p, commit) => {
    const { slot, item } = p.data
    const dx = p.x - p.startX
    const dy = p.y - p.startY
    dragging.value = null
    carrying.value = null
    hoverSlot.value = null
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
    const target = commit ? slotAt(p.x, p.y) : null
    if (target && target.id !== slot.id) {
      const other = itemIn(target)
      if (accepts(target, item) && (!other || accepts(slot, other))) {
        const el = itemEls.get(slot.id)
        if (el) el.style.transform = ''
        setEquipment({ ...props.modelValue, [target.id]: item, [slot.id]: other })
        emit('equip', { slot: target, item, previous: other ?? undefined })
        if (other) emit('equip', { slot, item: other, previous: item })
        pop(target.id)
        if (other) pop(slot.id)
        return
      }
      emit('reject', { slot: target, item })
      haptic('reject')
    } else if (commit && !target && props.dragGroup && !isOver(p.x, p.y)) {
      // Out of the panel: to the inventory under the pointer, if it takes it
      const res = dragEnd(props.dragGroup, owner, item, p.x, p.y, (d) => accepts(slot, d))
      if (res) {
        const el = itemEls.get(slot.id)
        if (el) el.style.transform = ''
        setEquipment({ ...props.modelValue, [slot.id]: res.displaced ?? null })
        emit('unequip', { slot, item })
        if (res.displaced) emit('equip', { slot, item: res.displaced })
        announcement.value = formatMessage(t.equipmentUnequipped, { name: nameOf(item), slot: slot.label }, t.lang)
        return
      }
    } else if (props.dragGroup) dragClear(props.dragGroup, owner)
    glideBack(slot.id, dx, dy)
  },
})

function isOver(x: number, y: number) {
  const r = rootEl.value?.getBoundingClientRect()
  return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
}

function onPointerDown(e: PointerEvent, s: EquipmentSlot) {
  const item = itemIn(s)
  if (!item || props.disabled || e.button !== 0) return
  press.start(e, { slot: s, item })
}
function onClick(s: EquipmentSlot) {
  const item = itemIn(s)
  if (suppressClick || !item) return
  emit('item-click', { slot: s, item })
}
function onKeydown(e: KeyboardEvent, s: EquipmentSlot) {
  const item = itemIn(s)
  if ((e.key === 'Delete' || e.key === 'Backspace') && item && !props.disabled) {
    e.preventDefault()
    setEquipment({ ...props.modelValue, [s.id]: null })
    emit('unequip', { slot: s, item })
    announcement.value = formatMessage(t.equipmentUnequipped, { name: nameOf(item), slot: s.label }, t.lang)
  }
}

function slotLabel(s: EquipmentSlot) {
  const item = itemIn(s)
  return formatMessage(t.equipmentSlot, { slot: s.label, content: item ? nameOf(item) : t.inventoryEmpty }, t.lang)
}

/** Look of a slot while something is carried: glows when it takes it, outlined under the pointer */
function slotState(s: EquipmentSlot): 'none' | 'can' | 'over' | 'blocked' {
  const c = carrying.value
  if (!c || dragging.value === s.id) return 'none'
  const ok = accepts(s, c)
  if (hoverSlot.value === s.id) return ok ? 'over' : 'blocked'
  return ok ? 'can' : 'none'
}

onBeforeUnmount(() => press.cancel())
</script>

<template>
  <div
    ref="rootEl"
    class="m3-equipment-panel select-none [-webkit-touch-callout:none]"
    :class="disabled ? 'opacity-[0.38]' : ''"
    role="group"
    :aria-label="label ?? t.equipmentLabel"
  >
    <div class="flex items-stretch justify-center gap-3">
      <template v-for="col in (['start', 'figure', 'end'] as const)" :key="col">
        <div v-if="col === 'figure'" class="relative flex min-w-0 max-w-56 flex-1 items-center justify-center" aria-hidden="true">
          <slot name="silhouette">
            <svg viewBox="0 0 100 200" class="h-full max-h-80 w-auto text-surface-container-highest" fill="currentColor" data-silhouette>
              <circle cx="50" cy="26" r="17" />
              <path d="M26 52 Q50 44 74 52 L82 108 Q76 112 70 108 L66 80 L64 126 L68 190 Q60 196 54 190 L50 134 L46 190 Q40 196 32 190 L36 126 L34 80 L30 108 Q24 112 18 108 Z" />
            </svg>
          </slot>
        </div>
        <ul v-else class="flex flex-col justify-center gap-2">
          <li v-for="s in columns[col]" :key="s.id" class="flex items-center gap-2" :class="col === 'end' ? 'flex-row-reverse text-end' : ''">
            <MEquipmentSlot
              :slot-def="s"
              :item="itemIn(s)"
              :state="slotState(s)"
              :dragging="dragging === s.id"
              :disabled="disabled"
              :size="slotSize"
              :rich-tooltip="!!$slots.tooltip"
              :slot-label="slotLabel(s)"
              :set-slot-el="(el) => (el ? slotEls.set(s.id, el) : slotEls.delete(s.id))"
              :set-item-el="(el) => (el ? itemEls.set(s.id, el) : itemEls.delete(s.id))"
              @press="onPointerDown($event, s)"
              @activate="onClick(s)"
              @key="onKeydown($event, s)"
            >
              <template v-if="$slots.item" #item="p"><slot name="item" v-bind="p" /></template>
              <template v-if="$slots.tooltip" #tooltip="p"><slot name="tooltip" v-bind="p" /></template>
            </MEquipmentSlot>
            <span class="m3-equipment-label flex min-w-0 flex-col" aria-hidden="true">
              <span class="truncate text-label-medium text-on-surface-variant">{{ s.label }}</span>
              <span v-if="itemIn(s)" class="truncate text-body-small text-on-surface">{{ nameOf(itemIn(s)!) }}</span>
            </span>
          </li>
        </ul>
      </template>
    </div>
    <ul v-if="columns.bottom.length" class="mt-3 flex flex-wrap justify-center gap-3">
      <li v-for="s in columns.bottom" :key="s.id" class="flex flex-col items-center gap-1">
        <MEquipmentSlot
          :slot-def="s"
          :item="itemIn(s)"
          :state="slotState(s)"
          :dragging="dragging === s.id"
          :disabled="disabled"
          :size="slotSize"
          :rich-tooltip="!!$slots.tooltip"
          :slot-label="slotLabel(s)"
          :set-slot-el="(el) => (el ? slotEls.set(s.id, el) : slotEls.delete(s.id))"
          :set-item-el="(el) => (el ? itemEls.set(s.id, el) : itemEls.delete(s.id))"
          @press="onPointerDown($event, s)"
          @activate="onClick(s)"
          @key="onKeydown($event, s)"
        >
          <template v-if="$slots.item" #item="p"><slot name="item" v-bind="p" /></template>
          <template v-if="$slots.tooltip" #tooltip="p"><slot name="tooltip" v-bind="p" /></template>
        </MEquipmentSlot>
        <span class="max-w-20 truncate text-label-small text-on-surface-variant" aria-hidden="true">{{ s.label }}</span>
      </li>
    </ul>
    <div class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</div>
  </div>
</template>

<style>
@layer base {
  .m3-equipment-panel {
    container-type: inline-size;
    display: block;
    width: 100%;
  }
  @container (max-width: 380px) {
    .m3-equipment-label { display: none; }
  }
}
</style>

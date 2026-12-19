<script setup lang="ts">
/**
 * A reorderable list: v-model the array and render each row with the #default slot. Works with a mouse, a
 * finger and the keyboard. The dragged row lifts with M3's dragged-item elevation and the rest slide out of its
 * way.
 *
 * @slot default Content of each row (or the whole row with bare). Falls back to item.id. Controls inside it
 *   (checkboxes, switches, buttons, links) keep working and never start a drag. dragging is true while the row
 *   is lifted; handleProps (with handle) goes on your own grip element via v-bind
 * @event update:modelValue Emitted with the reordered array (v-model)
 * @event reorder Emitted alongside update:modelValue with the source and destination indices. Useful for saving
 *   the new order to a backend
 */
import { ref, onUpdated } from 'vue'
import { watchUnique } from '../composables/_devWarn'
import MIcon from './MIcon.vue'
import { useLocale } from '../composables/useLocale'
import { useReorder } from '../composables/_useReorder'

export interface DragDropItem {
  id: string | number
  [key: string]: any
}

const props = withDefaults(
  defineProps<{
    /** Array of items with a unique id (v-model) */
    modelValue: DragDropItem[]
    /**
     * Drag only from a handle button at the start of each row. Touch drags start right away from the handle;
     * without it, a whole row starts dragging after a long press so swipes still scroll the page
     */
    handle?: boolean
    /** Turns reordering off (pointer and keyboard) and dims the list */
    disabled?: boolean
    /**
     * Drops the row's own look (padding, min height, hover/dragged state layer, background)
     * so the slot draws the whole row, e.g. one card per item. Dragging, the lift shadow
     * (as a drop-shadow that follows your content's shape) and keyboard support remain.
     * With `handle`, bind the slot's `handleProps` onto your own grip element.
     */
    bare?: boolean
  }>(),
  { handle: false, disabled: false, bare: false },
)

const emit = defineEmits<{
  'update:modelValue': [DragDropItem[]]
  reorder: [{ from: number; to: number; items: DragDropItem[] }]
}>()

const t = useLocale()

defineSlots<{
  default?: (props: {
    item: DragDropItem
    index: number
    /** True while this row is lifted (pointer drag, drop settle, or keyboard grab). */
    dragging: boolean
    /** With `handle`: spread onto your own grip (`v-bind="handleProps"`), needed in `bare` mode. */
    handleProps: Record<string, unknown>
  }) => unknown
}>()

/*
 * The drag engine (Pointer Events, a spring per row, FLIP, edge clamping, keyboard grab) is
 * `_useReorder`, shared with MTabs' `reorderable`.
 *
 * M3 has no reorderable-list component, but ListTokens defines the dragged item:
 * ItemDraggedContainerElevation = Level4, ItemDraggedContainerExpressiveShape = CornerLarge
 * (16dp), DraggedStateLayerOpacity = 0.16, ItemOneLineContainerHeight = 56dp,
 * ItemLeading/TrailingSpace = 16dp.
 */
type Id = string | number

const rootEl = ref<HTMLElement | null>(null)

function commit(from: number, to: number) {
  const items = [...props.modelValue]
  const moved = items.splice(from, 1)[0]!
  items.splice(to, 0, moved)
  emit('update:modelValue', items)
  emit('reorder', { from, to, items })
}

const engine = useReorder<DragDropItem>({
  items: () => props.modelValue,
  keyOf: (it) => it.id,
  axis: 'y',
  root: rootEl,
  enabled: () => !props.disabled,
  commit,
  restore: (origin, from, to) => {
    emit('update:modelValue', origin)
    emit('reorder', { from, to, items: origin })
  },
})
const { draggingId, grabbedId, isLifted, onContextMenu, say } = engine
const setRowEl = engine.setEl

function onPointerDown(e: PointerEvent, index: number, fromHandle: boolean) {
  if (props.handle && !fromHandle) return
  engine.onPointerDown(e, index, fromHandle)
}

// A keyboard move re-inserts the focused row in the DOM, which can drop focus.
onUpdated(() => {
  if (grabbedId.value !== null) focusRow(grabbedId.value)
})

// ---------- Keyboard ----------

function focusRow(id: Id) {
  const row = engine.elOf(id)
  const target = props.handle ? row?.querySelector<HTMLElement>('[data-drag-handle]') : row
  if (target && document.activeElement !== target) target.focus({ preventScroll: true })
}

function onKeydown(e: KeyboardEvent, index: number) {
  // Only keys aimed at the row/handle itself, not at a control inside the slot.
  if (props.disabled || e.target !== e.currentTarget) return
  const item = props.modelValue[index]
  if (!item) return
  const grabbed = grabbedId.value === item.id

  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (!grabbed) {
      engine.grab(index)
      say(t.reorderGrabbed, index)
    } else {
      engine.drop()
      say(t.reorderDropped, index)
    }
  } else if (grabbed && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault()
    const to = e.key === 'ArrowUp' ? index - 1 : index + 1
    if (engine.move(index, to)) say(t.reorderMoved, to)
  } else if (grabbed && e.key === 'Escape') {
    // Cancelling the move uses the key: a dialog around the list stays open
    e.preventDefault()
    e.stopPropagation()
    engine.cancelGrab(index)
    say(t.reorderCancelled)
  }
}

function onBlur(e: FocusEvent, index: number) {
  // Tabbing away while grabbed drops the row where it is.
  if (e.target !== e.currentTarget) return
  const item = props.modelValue[index]
  if (!item || grabbedId.value !== item.id) return
  // Focus can briefly leave while Vue moves the row; onUpdated restores it.
  requestAnimationFrame(() => {
    const row = engine.elOf(item.id)
    if (grabbedId.value === item.id && row && !row.contains(document.activeElement)) engine.releaseGrab()
  })
}

function handlePropsFor(index: number, id: Id): Record<string, unknown> {
  if (!props.handle) return {}
  return {
    'data-drag-handle': '',
    role: 'button',
    tabindex: props.disabled ? -1 : 0,
    'aria-label': t.reorderHandle,
    'aria-pressed': grabbedId.value === id,
    'aria-disabled': props.disabled || undefined,
    style: { touchAction: 'none', cursor: props.disabled ? 'default' : draggingId.value === id ? 'grabbing' : 'grab' },
    onPointerdown: (e: PointerEvent) => {
      e.stopPropagation()
      onPointerDown(e, index, true)
    },
    onKeydown: (e: KeyboardEvent) => onKeydown(e, index),
    onBlur: (e: FocusEvent) => onBlur(e, index),
  }
}


// Dev mode: rows are told apart (and keyed) by their id
watchUnique('MDragDropList', () => props.modelValue, (i) => i.id, 'id')
</script>

<template>
  <div
    ref="rootEl"
    class="relative flex flex-col"
    :class="disabled ? 'opacity-[0.38]' : ''"
    role="list"
    @contextmenu="onContextMenu"
  >
    <div
      v-for="(item, index) in modelValue"
      :key="item.id"
      :ref="(el) => setRowEl(item.id, el)"
      role="listitem"
      class="group relative outline-none"
      :class="[
        bare
          ? ['transition-[filter] duration-150', isLifted(item.id) ? 'm3-dd-bare-lifted z-10' : '']
          : [
              'flex min-h-14 items-center gap-4 px-4 py-2 transition-[box-shadow,background-color,border-radius] duration-150',
              isLifted(item.id) ? 'z-10 rounded-lg bg-surface shadow-elevation-4' : 'rounded-none',
            ],
        !handle && !disabled
          ? [
              'cursor-grab touch-pan-y select-none [-webkit-touch-callout:none]',
              bare
                ? 'focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-secondary'
                : 'focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3',
            ]
          : '',
        draggingId === item.id ? 'cursor-grabbing' : '',
      ]"
      :tabindex="!handle && !disabled ? 0 : undefined"
      :aria-grabbed="!handle ? grabbedId === item.id : undefined"
      @pointerdown="onPointerDown($event, index, false)"
      @keydown="!handle && onKeydown($event, index)"
      @blur="!handle && onBlur($event, index)"
    >
      <!-- State layer: 8% hover, 16% while dragged (DraggedStateLayerOpacity) -->
      <span
        v-if="!bare"
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 rounded-[inherit] bg-on-surface transition-opacity duration-150"
        :class="
          isLifted(item.id)
            ? 'opacity-[0.16]'
            : !disabled && !handle
              ? 'opacity-0 group-hover:opacity-[0.08]'
              : 'opacity-0'
        "
      />

      <button
        v-if="handle && !bare"
        type="button"
        data-drag-handle
        class="relative -ms-2 flex h-10 w-10 shrink-0 touch-none items-center justify-center rounded-full text-on-surface-variant outline-none transition-colors hover:bg-on-surface/8 focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2"
        :class="disabled ? 'cursor-default' : draggingId === item.id ? 'cursor-grabbing' : 'cursor-grab'"
        :aria-label="t.reorderHandle"
        :aria-pressed="grabbedId === item.id"
        :disabled="disabled"
        @pointerdown.stop="onPointerDown($event, index, true)"
        @keydown="onKeydown($event, index)"
        @blur="onBlur($event, index)"
      >
        <MIcon name="drag_indicator" :size="24" />
      </button>

      <div :class="bare ? '' : 'relative min-w-0 flex-1 text-body-large text-on-surface'">
        <slot
          :item="item"
          :index="index"
          :dragging="isLifted(item.id)"
          :handle-props="handlePropsFor(index, item.id)"
        >
          <span>{{ item.id }}</span>
        </slot>
      </div>
    </div>

  </div>
</template>

<style scoped>
/* Elevation level 4 as a drop-shadow, so in `bare` mode it follows whatever shape the slot
   draws (rounded card, pill...) instead of the row's own box. */
.m3-dd-bare-lifted {
  filter: drop-shadow(0 2px 3px rgb(0 0 0 / 0.3)) drop-shadow(0 6px 10px rgb(0 0 0 / 0.15));
}
</style>

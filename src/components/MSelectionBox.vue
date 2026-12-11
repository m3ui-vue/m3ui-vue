<script setup lang="ts">
/**
 * Marquee ("rubber band") selection over any content: drag out a rectangle on empty space and every item it
 * touches (`mode="intersect"`) or fully contains (`mode="contain"`) is selected, live while dragging. Items are the
 * elements inside carrying `data-selection-key="<key>"` (or matching `itemSelector`). Not an M3 component (a plus):
 * the rectangle uses M3 tokens (primary outline, primary at 8%, extra-small corners).
 *
 * Pointer: mouse/pen press on empty space and move past `threshold` px; a plain click there clears the selection.
 * Shift adds to the selection, Ctrl/Cmd toggles, no modifier replaces it. Escape while dragging cancels and restores
 * the selection the drag started from. Dragging near the edge of the scroll container (the box itself, if it
 * scrolls, or its nearest scrolling ancestor) auto-scrolls. Touch: a swipe scrolls as usual; hold a finger still on
 * empty space (~450ms, with a haptic tick) to start the rectangle. Clicking an item selects it (`clickToSelect`):
 * Ctrl/Cmd toggles it, Shift selects the range from the last clicked item.
 *
 * Keyboard: the box is focusable; Ctrl/Cmd+A selects every item, Escape clears the selection. Changes are announced
 * through a polite live region ("3 selected"). It's a `role="group"`, not a listbox: items keep their own roles and
 * keyboard behavior, so it doesn't claim per-item arrow-key navigation it doesn't have.
 *
 * @slot default The content. Receives `{ isSelected, selected, selecting }`: `isSelected(key)`, the selected keys,
 *   and whether a marquee is being dragged
 * @slot rect Draws the rectangle yourself, filling a box positioned over the dragged area. Receives `{ rect }`
 *   (`x`, `y`, `width`, `height` in the box's content space)
 * @event update:modelValue Emitted with the selected keys — powers v-model (live while dragging)
 * @event selection-start Emitted with the PointerEvent when a marquee starts (past the threshold / long press)
 * @event selection-end Emitted with the selected keys when a marquee is released
 * @event selection-cancel Emitted with the restored keys when a marquee is cancelled (Escape)
 */
import { computed, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { countLabel } from '../composables/_countLabel'
import { clientRectToContent, marqueeOp, useMarquee, type MarqueeItem, type MarqueeRect } from '../composables/_useMarquee'

/** `'intersect'`: items the rectangle touches; `'contain'`: only items fully inside it */
export type SelectionBoxMode = 'intersect' | 'contain'
/** The dragged rectangle, in the box's content space (px, scroll included) */
export interface SelectionBoxRect {
  x: number
  y: number
  width: number
  height: number
}

const props = withDefaults(defineProps<{
  /** Selected item keys (v-model) */
  modelValue?: string[]
  /** `'intersect'`: items the rectangle touches are selected; `'contain'`: only items fully inside it */
  mode?: SelectionBoxMode
  /** Turns selection off (gesture, clicks and shortcuts); the content stays as it is */
  disabled?: boolean
  /** Screen px a mouse/pen has to move before a press becomes a rectangle, so a click stays a click */
  threshold?: number
  /** Scroll the scroll container when dragging near its edge */
  autoScroll?: boolean
  /**
   * CSS selector of the selectable items. Default `[data-selection-key]`. An item's key is its
   * `data-selection-key`, else its `id`, else its index among the items
   */
  itemSelector?: string
  /** Clicking an item selects it (Ctrl/Cmd toggles, Shift selects a range). Turn off when items handle clicks themselves */
  clickToSelect?: boolean
  /** Hold a finger still on empty space to start a rectangle (a swipe still scrolls). Off: touch never selects */
  touch?: boolean
  /**
   * Whether a press may start a rectangle. Default: not on an item, a form control or a link. Receives the
   * PointerEvent
   */
  canStart?: (e: PointerEvent) => boolean
  /** Accessible name of the box (it's a focusable group) */
  label?: string
}>(), {
  modelValue: () => [],
  mode: 'intersect',
  disabled: false,
  threshold: 4,
  autoScroll: true,
  itemSelector: '[data-selection-key]',
  clickToSelect: true,
  touch: true,
  canStart: undefined,
  label: undefined,
})

const emit = defineEmits<{
  'update:modelValue': [keys: string[]]
  'selection-start': [event: PointerEvent]
  'selection-end': [keys: string[]]
  'selection-cancel': [keys: string[]]
}>()

const locale = useLocale()
const root = ref<HTMLElement>()
const local = ref<string[]>([...props.modelValue])
watch(() => props.modelValue, (v) => {
  if (v.length !== local.value.length || v.some((k, i) => k !== local.value[i])) local.value = [...v]
})
const selection = computed<string[]>({
  get: () => local.value,
  set: (v) => {
    local.value = v
    emit('update:modelValue', v)
  },
})
const selectedSet = computed(() => new Set(local.value))
const isSelected = (key: string | number) => selectedSet.value.has(String(key))

const announcement = ref('')
function announce() {
  announcement.value = countLabel(locale.selectedCount, local.value.length, locale.lang)
}

/** The item elements inside, in document order, with their keys */
function itemEls(): { el: HTMLElement; key: string }[] {
  const el = root.value
  if (!el) return []
  return [...el.querySelectorAll<HTMLElement>(props.itemSelector)].map((item, i) => ({
    el: item,
    key: item.getAttribute('data-selection-key') ?? (item.id || String(i)),
  }))
}

const CONTROLS = 'input, textarea, select, button, a[href], label, [contenteditable]:not([contenteditable="false"])'
function defaultCanStart(e: PointerEvent) {
  const t = e.target as Element | null
  return !t?.closest?.(props.itemSelector) && !t?.closest?.(CONTROLS)
}

const { rect, active, toContent, cancel: cancelMarquee } = useMarquee<string>({
  container: root,
  selection,
  items: (): MarqueeItem<string>[] => itemEls().map(({ el, key }) => ({ key, rect: clientRectToContent(el.getBoundingClientRect(), toContent) })),
  canStart: (e) => (props.canStart ?? defaultCanStart)(e),
  mode: () => props.mode,
  threshold: () => props.threshold,
  disabled: () => props.disabled,
  autoScroll: () => props.autoScroll,
  touch: () => (props.touch ? 'long-press' : 'off'),
  onStart: (e) => emit('selection-start', e),
  onEnd: (keys) => {
    announce()
    emit('selection-end', [...keys])
  },
  onCancel: (keys) => {
    announce()
    emit('selection-cancel', [...keys])
  },
  onClick: () => announce(),
})

const rectStyle = computed(() => {
  const r = rect.value as MarqueeRect | null
  return r ? { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` } : undefined
})

// Item clicks: the last plainly clicked / toggled item anchors a Shift range
let anchorKey: string | null = null
function onClick(e: MouseEvent) {
  if (props.disabled || !props.clickToSelect || !root.value) return
  const t = e.target as Element | null
  const item = t?.closest?.(props.itemSelector) as HTMLElement | null
  if (!item || !root.value.contains(item)) return
  // A control inside the item keeps its own click
  const control = t?.closest?.(CONTROLS)
  if (control && control !== item && item.contains(control)) return
  const items = itemEls()
  const key = items.find((i) => i.el === item)?.key
  if (key == null) return
  const op = marqueeOp(e)
  let next: string[]
  if (op === 'add' && anchorKey != null) {
    const keys = items.map((i) => i.key)
    const a = keys.indexOf(anchorKey)
    const b = keys.indexOf(key)
    const range = a < 0 ? [key] : keys.slice(Math.min(a, b), Math.max(a, b) + 1)
    next = e.ctrlKey || e.metaKey ? [...new Set([...local.value, ...range])] : range
  } else if (op === 'toggle') {
    next = isSelected(key) ? local.value.filter((k) => k !== key) : [...local.value, key]
    anchorKey = key
  } else {
    next = [key]
    anchorKey = key
  }
  selection.value = next
  announce()
}

function onKeydown(e: KeyboardEvent) {
  if (props.disabled || active.value) return
  const t = e.target as Element | null
  if (t?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') {
    e.preventDefault()
    selectAll()
  } else if (e.key === 'Escape' && local.value.length) {
    // Handled here: a dialog around the box doesn't also close
    e.stopPropagation()
    clear()
  }
}

/** Selects every item */
function selectAll() {
  selection.value = itemEls().map((i) => i.key)
  announce()
}
/** Clears the selection */
function clear() {
  selection.value = []
  anchorKey = null
  announce()
}
/** Cancels a running rectangle, restoring the selection it started from */
function cancel() {
  cancelMarquee()
}

defineExpose({ selectAll, clear, cancel })
</script>

<template>
  <div
    ref="root"
    class="m3-selection-box outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2"
    role="group"
    :tabindex="disabled ? undefined : 0"
    :aria-label="label"
    :aria-disabled="disabled || undefined"
    :data-selecting="active || undefined"
    @click="onClick"
    @keydown="onKeydown"
  >
    <slot :is-selected="isSelected" :selected="local" :selecting="active" />
    <div
      v-if="rect"
      class="m3-selection-box-rect pointer-events-none absolute z-10"
      :style="rectStyle"
      aria-hidden="true"
    >
      <slot name="rect" :rect="rect">
        <div class="size-full rounded-xs border border-primary bg-primary/8" />
      </slot>
    </div>
    <span class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</span>
  </div>
</template>

<style>
@layer base {
  /* Defaults on a class, not utilities on the root, so the consumer's own classes win */
  .m3-selection-box {
    position: relative;
  }
}
</style>

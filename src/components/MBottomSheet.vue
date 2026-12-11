<script setup lang="ts">
/**
 * A sheet that slides up from the bottom of the screen, capped at a 640px max width and rounded top corners.
 * Supports drag-to-dismiss via the handle bar, or tapping the scrim. As Compose's ModalBottomSheet, it opens
 * partially expanded at half its height (`partial`) and is dragged (handle or content) up to its full height, which
 * can reach the top of the screen. With `modal` false it's Compose's standalone `BottomSheet`: no scrim, the page
 * behind stays usable; `inline` renders it in place, at the bottom of its parent.
 *
 * @slot default Sheet body content (scrollable)
 * @slot actions Footer action buttons, shown in a bordered strip below the content
 * @slot handle Replaces the drag handle's pill (the 48px tall row around it still drags and toggles the sheet)
 * @event update:modelValue Emitted when the sheet closes (scrim click, drag-to-dismiss, Escape, the handle or the
 *   close button), unless `confirmValueChange` vetoes it — powers v-model
 * @event update:expanded Emitted when the sheet moves between partially and fully expanded (or closes) —
 *   powers v-model:expanded
 */
import MPortal from './_MPortal.vue'
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { focusableIn, useFocusTrap } from '../composables/_useFocusTrap'
import MIcon from './MIcon.vue'
import { useLocale } from '../composables/useLocale'
import { useSheetMotion } from '../composables/_useSheetMotion'
import { FAST_EFFECTS } from '../composables/_useSpring'
import type { BottomSheetValue } from './MBottomSheetScaffold.vue'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useModalLayer } from '../composables/_useModalLayer'
import { containWheel, useScrollLock } from '../composables/_useScrollLock'

const props = withDefaults(defineProps<{
  /** Open/closed state (v-model) */
  modelValue: boolean
  /** Sheet header title */
  title?: string
  /**
   * Tallest the sheet gets, as a CSS length (`'480px'`, `'70dvh'`); past it the content scrolls. Default the whole
   * screen (the parent, inline) below the top safe area, as Compose's; before 2.0.0 it was 60vh
   */
  maxHeight?: string
  /** @deprecated Use `max-height="92vh"` */
  fullHeight?: boolean
  /**
   * A partially expanded state (`true` = half, or a ratio like 0.4): the sheet opens there and dragging the handle
   * or the content up expands it fully; the full sheet reaches up to the top of the screen. Where it rests is set by
   * `partialAnchor`. Default half, as Compose's `ModalBottomSheet`/`BottomSheet` with their default `SheetState`
   * (`rememberBottomSheetState`). `false` = no partial state (`skipPartiallyExpanded`); with `max-height="60vh"`
   * that's the sheet before 2.0.0
   */
  partial?: boolean | number
  /**
   * How `partial` places the partially expanded state. `'screen'`: it shows that share of the screen, and exists
   * only for a sheet taller than that (Compose's legacy rule, `rememberModalBottomSheetState`). `'sheet'`: it shows
   * that share of the sheet, at most that share of the screen, and always exists (Compose's current rule,
   * `rememberBottomSheetState`). Default `'sheet'`
   */
  partialAnchor?: 'screen' | 'sheet'
  /**
   * Renders the sheet in place, at the bottom of its parent (which must be positioned and have a height) instead of
   * over the window, as Compose's standalone `BottomSheet` sits in the layout: its heights (partial state, full
   * height) are its parent's, and it slides out of the parent's bottom edge. Meant with `modal` false
   */
  inline?: boolean
  /** The sheet's maximum width, as a CSS length (`sheetMaxWidth`, `BottomSheetDefaults.SheetMaxWidth` 640dp); `'none'` spans the whole width */
  maxWidth?: string
  /**
   * Shadow elevation level, 0–5 (Compose's `shadowElevation`, 0 for both `BottomSheet` and `ModalBottomSheet`: their
   * Level 1 is a tonal elevation, which doesn't tint the surface-container-low color)
   */
  shadowElevation?: 0 | 1 | 2 | 3 | 4 | 5
  /** Fully (true) or partially (false) expanded, with `partial` (v-model:expanded) */
  expanded?: boolean
  /** Squares the top corners while the expanded sheet fills the screen, as Android's views sheet does */
  squareCornersWhenFull?: boolean
  /**
   * Pads the sheet by the bottom and side safe areas (gesture bar, notch) and keeps the top one (status bar) clear
   * when it fills the screen, as Compose's `windowInsets` does, when the page draws under them (viewport-fit=cover,
   * Capacitor)
   */
  safeArea?: boolean
  /**
   * Blocks the page behind a scrim, traps focus and locks its scroll (ModalBottomSheet). With false it's Compose's
   * standalone `BottomSheet`: no scrim, the page stays scrollable and clickable, Escape still closes it
   */
  modal?: boolean
  /** Tapping the scrim closes the sheet (ModalBottomSheetProperties.shouldDismissOnClickOutside) */
  dismissOnScrim?: boolean
  /**
   * Escape (or a back gesture wired to the library's escape stack) closes the sheet, or collapses an expanded
   * one with a partially expanded state first (ModalBottomSheetProperties.shouldDismissOnBackPress)
   */
  dismissOnEscape?: boolean
  /** The sheet can be dragged by its handle and content (`sheetGesturesEnabled`); taps on the handle still work */
  swipeEnabled?: boolean
  /** Shows the drag handle (Compose's `dragHandle = null` hides it) */
  handle?: boolean
  /**
   * Confirms or vetoes a change the user asks for (drag, handle, scrim, Escape, close button), as SheetState's
   * `confirmValueChange`: return false and the sheet stays where it was. `hidden` = closing
   */
  confirmValueChange?: (value: BottomSheetValue) => boolean
}>(), {
  fullHeight: false,
  partial: undefined,
  partialAnchor: undefined,
  inline: false,
  maxWidth: '640px',
  shadowElevation: 0,
  expanded: false,
  squareCornersWhenFull: false,
  safeArea: true,
  modal: true,
  dismissOnScrim: true,
  dismissOnEscape: true,
  swipeEnabled: true,
  handle: true,
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; 'update:expanded': [boolean] }>()
const confirm = (value: BottomSheetValue) => !props.confirmValueChange || props.confirmValueChange(value) !== false
const close = () => emit('update:modelValue', false)
// A dismissal the user asked for (scrim, Escape, handle, close button): SheetState.hide() asks confirmValueChange
function requestClose() {
  if (confirm('hidden')) close()
}
// Escape is the web's back press: BottomSheet's settleToDismiss collapses an expanded sheet that has a partially
// expanded state, and hides it otherwise. Through the library's stack (a dialog or menu over it takes it first);
// with dismissOnEscape false the sheet still takes it and stays, as a persistent dialog does.
function onEscape() {
  if (!props.dismissOnEscape) return
  const panel = panelEl.value
  const p = panel ? partialAnchor(panel) : null
  if (p !== null && isExpanded.value) {
    if (confirm('partial')) motion.snapTo(p, FAST_EFFECTS)
  } else requestClose()
}
useEscapeStack(() => props.modelValue, onEscape)
const layer = useModalLayer(() => props.modelValue)
// A modal sheet blocks the page under it, as MDialog does: the wheel over the scrim no longer scrolls it
useScrollLock(() => props.modelValue && props.modal && !props.inline)
const locale = useLocale()

// Compose's default SheetState: a partially expanded state at half the sheet
const partialValue = computed(() => props.partial ?? true)
const ratio = computed(() => {
  const p = partialValue.value
  return p === true ? 0.5 : typeof p === 'number' ? Math.min(1, Math.max(0, p)) : 0
})
const anchorRule = computed(() => props.partialAnchor ?? 'sheet')
// Filling the screen (or the parent, inline), only the top safe area stays clear, like the status bar inset in Compose
// Compose has no cap of its own: the sheet's anchors span the window (ModalBottomSheet) or the parent (BottomSheet)
const cap = computed(() => props.maxHeight
  ?? (props.inline
    ? (props.fullHeight ? '92%' : '100%')
    : props.fullHeight ? '92vh' : props.safeArea ? 'calc(100dvh - var(--m3-safe-top))' : '100dvh'))

const rootEl = ref<HTMLElement>()
// The height the sheet's anchors are measured in: the window, or its parent when inline (the draggableAnchors'
// constraints.maxHeight)
const fullHeight = () => (props.inline ? rootEl.value?.clientHeight ?? 0 : window.innerHeight)

// The partially expanded offset, as a fraction of the panel's height (calculatePartiallyExpandedOffset /
// isPartiallyExpandedAnchorAvailable). 'screen': it shows `ratio` of the screen and exists only when the sheet is
// taller than that; 'sheet': it shows `ratio` of the sheet, at most `ratio` of the screen, whenever the sheet has a height
function partialAnchor(panel: HTMLElement): number | null {
  if (!ratio.value) return null
  const h = panel.offsetHeight
  const full = fullHeight()
  const visible = anchorRule.value === 'sheet' ? Math.min(full, h) * ratio.value : full * ratio.value
  return h > 0 && h > visible ? (h - visible) / h : null
}
const fills = (panel: HTMLElement) => panel.offsetHeight >= fullHeight() - 2

const isExpanded = ref(true)
// The sheet is tall enough for a partially expanded state (the handle then toggles it)
const hasPartial = ref(false)
const dragging = ref(false)
const fillsScreen = ref(false)
const panelEl = ref<HTMLElement>()
const titleId = `m3-bottom-sheet-${useId()}`
// Modal: focus moves in on open (an `autofocus` element, else the first control past the handle and close
// button), Tab stays inside, and closing returns focus to the opener
useFocusTrap(() => panelEl.value, () => props.modelValue && props.modal, {
  initialFocus: () => {
    const root = panelEl.value
    if (!root) return null
    return root.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? focusableIn(root).find((el) => !el.closest('[data-sheet-handle], [data-sheet-close]'))
  },
})

const contentEl = ref<HTMLElement>()

// Slide in/out and drags between the anchors, as springs (see _useSheetMotion).
const motion = useSheetMotion('y', close, {
  anchors: (panel) => {
    const p = partialAnchor(panel)
    return p === null ? [0] : [0, p]
  },
  openAt: (panel) => (props.expanded ? 0 : partialAnchor(panel) ?? 0),
  onAnchor: (anchor, panel) => {
    hasPartial.value = !!panel && partialAnchor(panel) !== null
    fillsScreen.value = !!panel && fills(panel)
    setExpanded(anchor === 0)
  },
  onDrag: (active) => { dragging.value = active },
  confirm: (anchor) => confirm(anchor >= 1 ? 'hidden' : anchor === 0 ? 'expanded' : 'partial'),
})

function setExpanded(v: boolean) {
  const changed = v !== isExpanded.value
  isExpanded.value = v
  if (ratio.value && changed) emit('update:expanded', v)
  updateContentTouchAction()
}

watch(() => props.expanded, (v) => {
  const panel = panelEl.value
  if (!props.modelValue || !panel || v === isExpanded.value) return
  // SheetState.expand() runs showMotionSpec (DefaultSpatial), partialExpand() hideMotionSpec (FastEffects)
  if (v) motion.snapTo(0)
  else motion.snapTo(partialAnchor(panel) ?? 0, FAST_EFFECTS)
})

watch(() => props.modelValue, (open) => {
  if (!open && isExpanded.value && ratio.value) setExpanded(false)
})

// Content or window size changed: stay on the same state, its anchor recomputed
function reanchor() {
  const panel = panelEl.value
  if (!panel || !props.modelValue || dragging.value) return
  const p = partialAnchor(panel)
  hasPartial.value = p !== null
  fillsScreen.value = fills(panel)
  if (!isExpanded.value) motion.snapTo(p ?? 0)
}
let observer: ResizeObserver | null = null
watch(panelEl, (panel) => {
  observer?.disconnect()
  observer = null
  if (!panel || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(reanchor)
  observer.observe(panel)
  // Inline, the parent's height is the full height
  if (props.inline && rootEl.value) observer.observe(rootEl.value)
})
onMounted(() => window.addEventListener('resize', reanchor))
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', reanchor)
})

// ── The handle: drag it (pointer events, touch-none), or tap it: with a partially expanded state it toggles
// between the two, without one it dismisses the sheet (BottomSheet's handle click on Expanded) ──────────────
let handleDownY = 0
let handleDragged = false
function onHandleDown(e: PointerEvent) {
  handleDownY = e.clientY
  handleDragged = false
  if (props.swipeEnabled) motion.onDragStart(e)
}
function toggle() {
  const panel = panelEl.value
  const p = panel && partialAnchor(panel)
  if (p == null) return requestClose()
  if (isExpanded.value) {
    if (confirm('partial')) motion.snapTo(p, FAST_EFFECTS)
  } else if (confirm('expanded')) motion.snapTo(0)
}
function onHandleUp(e: PointerEvent) {
  handleDragged = Math.abs(e.clientY - handleDownY) >= 4
  motion.onDragEnd()
}
function onHandleClick() {
  // A drag that ended on the handle isn't a tap
  if (handleDragged) {
    handleDragged = false
    return
  }
  toggle()
}

// ── With `partial`, the content drags the sheet too (ConsumeSwipeWithinBottomSheetBoundsNestedScrollConnection):
// a drag up expands it before the content scrolls, a drag down with the content at its top collapses or
// dismisses it. The drag runs along the content's scroll, so a touch goes through touch events and the first
// move decides, as in MNavigationDrawer; touch-action allows only the scroll that can actually happen (none while
// partially expanded, pan-down at the top), or Chrome delivers the touchmoves at 60Hz on a 120Hz phone.
let touch: { id: number; x: number; y: number; active: boolean; scrollFrom: number } | null = null

function updateContentTouchAction() {
  const el = contentEl.value
  if (!el || !ratio.value) return
  const directional = typeof CSS !== 'undefined' && !!CSS.supports?.('touch-action', 'pan-down')
  el.style.touchAction = !isExpanded.value
    ? 'pan-x'
    : el.scrollTop <= 0 && directional ? 'pan-x pan-down' : 'pan-x pan-y'
}

function onTouchStart(e: TouchEvent) {
  if (!ratio.value || !props.swipeEnabled || e.touches.length !== 1) return
  if ((e.target as Element).closest('[data-sheet-handle]')) return
  const t = e.touches[0]!
  touch = { id: t.identifier, x: t.clientX, y: t.clientY, active: false, scrollFrom: 0 }
}

function onTouchMove(e: TouchEvent) {
  if (!touch) return
  const id = touch.id
  const t = Array.from(e.changedTouches).find((x) => x.identifier === id)
  if (!t) return
  if (!touch.active) {
    const dy = t.clientY - touch.y
    const dx = t.clientX - touch.x
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { touch = null; return }
    if (Math.abs(dy) < 2) return
    const content = contentEl.value
    const scrolled = !!content && content.contains(e.target as Node) && content.scrollTop > 0
    const sheetTakes = dy < 0 ? motion.target() > 1e-3 : !scrolled
    if (!sheetTakes) { touch = null; return }
    touch.active = true
    touch.scrollFrom = content?.scrollTop ?? 0
    motion.dragStart(e.currentTarget as Element, touch.y)
  }
  // Past fully expanded, the rest of the drag scrolls the content
  const over = motion.dragMove(t.clientY)
  if (contentEl.value && over > 0) contentEl.value.scrollTop = touch.scrollFrom + over
  if (e.cancelable) e.preventDefault()
}

function onTouchEnd(e: TouchEvent) {
  if (!touch) return
  const id = touch.id
  if (!Array.from(e.changedTouches).some((x) => x.identifier === id)) return
  const wasActive = touch.active
  touch = null
  if (wasActive) motion.dragEnd()
}

// A mouse wheel scrolling down a partially expanded sheet expands it first
function onWheel(e: WheelEvent) {
  if (!ratio.value || isExpanded.value || e.deltaY <= 0 || !hasPartial.value) return
  e.preventDefault()
  motion.snapTo(0)
}

const handleLabel = computed(() =>
  hasPartial.value ? (isExpanded.value ? locale.sheetCollapse : locale.sheetExpand) : locale.sheetDismiss)

function onScrimClick() {
  if (props.dismissOnScrim) requestClose()
}
// Modal only: the wheel stays inside the sheet; a standalone sheet lets the page scroll
function onRootWheel(e: WheelEvent) {
  if (props.modal) containWheel(e)
}

const SHADOWS = ['', 'shadow-elevation-1', 'shadow-elevation-2', 'shadow-elevation-3', 'shadow-elevation-4', 'shadow-elevation-5']

const squareCorners = computed(() => props.squareCornersWhenFull && isExpanded.value && fillsScreen.value && !dragging.value)
</script>

<template>
  <MPortal :disabled="inline">
    <Transition :css="false" @enter="motion.onEnter" @leave="motion.onLeave" appear>
      <div
        v-if="modelValue"
        ref="rootEl"
        class="inset-0 flex flex-col justify-end"
        :class="[inline ? 'absolute overflow-hidden' : 'fixed', modal ? '' : 'pointer-events-none']"
        :style="{ zIndex: layer }"
        @wheel="onRootWheel"
      >
        <!-- Scrim -->
        <div v-if="modal" data-sheet-scrim class="absolute inset-0 bg-scrim/32" @click="onScrimClick" />

        <!-- Panel -->
        <div
          ref="panelEl"
          data-sheet-panel
          role="dialog"
          :aria-modal="modal ? 'true' : undefined"
          :aria-labelledby="title ? titleId : undefined"
          :aria-label="title ? undefined : locale.bottomSheet"
          class="pointer-events-auto relative mx-auto flex w-full flex-col bg-surface-container-low [--m3-content-color:var(--color-on-surface)] transition-[border-radius] duration-200 after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-surface-container-low"
          :class="[
            squareCorners ? 'rounded-t-none' : 'rounded-t-[28px]',
            SHADOWS[shadowElevation] ?? '',
            ratio && swipeEnabled ? 'touch-none' : '',
            safeArea ? 'pb-(--m3-safe-bottom) pl-(--m3-safe-left) pr-(--m3-safe-right)' : '',
          ]"
          :style="{ maxHeight: cap, maxWidth }"
          @touchstart.passive="onTouchStart"
          @touchmove="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="onTouchEnd"
          @wheel="onWheel"
        >
          <!-- Drag handle (BottomSheetDefaults.DragHandle: 32×4dp, on-surface-variant, 22dp above and below), a button:
               its tap collapses/expands with a partially expanded state, else dismisses -->
          <div
            v-if="handle"
            data-sheet-handle
            class="flex h-12 shrink-0 select-none items-center justify-center outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
            :class="swipeEnabled ? 'cursor-grab touch-none active:cursor-grabbing' : 'cursor-pointer'"
            role="button"
            tabindex="0"
            :aria-label="handleLabel"
            :aria-expanded="hasPartial ? isExpanded : undefined"
            @pointerdown="onHandleDown"
            @pointermove="motion.onDragMove"
            @pointerup="onHandleUp"
            @pointercancel="motion.onDragEnd"
            @click="onHandleClick"
            @keydown.enter.prevent="toggle"
            @keydown.space.prevent="toggle"
          >
            <slot name="handle">
              <div class="h-1 w-8 rounded-full bg-on-surface-variant" />
            </slot>
          </div>

          <!-- Header -->
          <div v-if="title" class="flex shrink-0 items-center justify-between px-6 pb-4" :class="handle ? '' : 'pt-6'">
            <h2 :id="titleId" class="text-title-large text-on-surface">{{ title }}</h2>
            <button
              data-sheet-close
              :aria-label="locale.close"
              type="button"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8"
              @click="requestClose"
            >
              <MIcon name="close" :size="20" />
            </button>
          </div>

          <!-- Content (touch-action set by updateContentTouchAction with `partial`: it stops at this scroll container) -->
          <div
            ref="contentEl"
            class="flex-1 overflow-y-auto px-6 pb-6"
            :class="[ratio ? 'overscroll-y-contain' : '', !handle && !title ? 'pt-6' : '']"
            @scroll.passive="updateContentTouchAction"
          >
            <slot />
          </div>

          <!-- Actions -->
          <div v-if="$slots.actions" class="shrink-0 border-t border-outline-variant px-6 py-4">
            <slot name="actions" />
          </div>
        </div>
      </div>
    </Transition>
  </MPortal>
</template>

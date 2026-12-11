<script setup lang="ts">
/**
 * A modal side sheet: a panel that slides in from the end edge of the screen (the right, or the left in a
 * right-to-left page). A finger or pen drags it closed from anywhere on it (as MDC's SideSheetBehavior drags the
 * whole sheet), a mouse from its inner edge; tapping the scrim closes it too. Compose has no side sheet:
 * tokens and release thresholds come from MDC-Android's `sidesheet` (Widget.Material3.SideSheet.Modal,
 * SideSheetBehavior): surface-container-low, elevation level 1, 16dp corners on the inner edge (all four, 16dp from
 * the edges, when `detached`).
 *
 * @slot header Replaces the default title text entirely — the close button stays
 * @slot default Sheet body content (scrollable)
 * @slot actions Footer action buttons, shown in a bordered strip below the content
 * @event update:modelValue Emitted when the sheet closes (scrim click, drag-to-dismiss, Escape, or the close
 *   button) — powers v-model
 */
import MPortal from './_MPortal.vue'
import MSideSheetBody from './_MSideSheetBody.vue'
import { useSheetMotion } from '../composables/_useSheetMotion'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useLocale } from '../composables/useLocale'
import { focusableIn, useFocusTrap } from '../composables/_useFocusTrap'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useSpring } from '../composables/_useSpring'
import { useModalLayer } from '../composables/_useModalLayer'
import { containWheel, useScrollLock } from '../composables/_useScrollLock'

const locale = useLocale()
const props = withDefaults(defineProps<{
  /** Open/closed state (v-model) */
  modelValue: boolean
  /** Sheet header title, ignored if the header slot is used */
  title?: string
  /** Tailwind width class for the panel (capped at max-w-[90vw]) */
  width?: string
  /**
   * `true` (default): the modal side sheet, over the page with a scrim (Widget.Material3.SideSheet.Modal).
   * `false`: the standard side sheet (Widget.Material3.SideSheet): in the page's layout beside the content, which
   * gives it room as it opens (its width springs open on DefaultSpatial), in `surface` with no elevation, corners or
   * scrim, and the page stays usable. Place it in a row next to the content; it doesn't trap focus, lock scrolling,
   * take Escape or drag
   */
  modal?: boolean
  /** Shows the header's close button (a standard side sheet that's always open may not want one) */
  closable?: boolean
  /**
   * Pads the panel by the end, top and bottom safe areas (notch, status and gesture bars), as Compose's
   * `windowInsets` does, when the page draws under them (viewport-fit=cover, Capacitor)
   */
  safeArea?: boolean
  /**
   * Floats the sheet 16dp from the screen edges with all corners rounded (Widget.Material3.SideSheet.Modal.Detached)
   */
  detached?: boolean
  /** Tapping the scrim closes the sheet (MDC's setCanceledOnTouchOutside) */
  dismissOnScrim?: boolean
  /** Escape (or a back gesture wired to the library's escape stack) closes the sheet (MDC's setCancelable) */
  dismissOnEscape?: boolean
  /**
   * The sheet can be dragged closed (MDC's setDraggable): by touch or pen from anywhere on it, by mouse from its
   * inner edge (so a mouse still selects text). Mark an element `data-sheet-no-drag` to keep drags on it its own
   */
  swipeEnabled?: boolean
  /**
   * Confirms or vetoes a close the user asks for (drag, scrim, Escape, close button): return false and the sheet
   * stays open. Same signature as MBottomSheet's
   */
  confirmValueChange?: (value: 'hidden' | 'expanded') => boolean
}>(), { width: 'w-80', modal: true, closable: true, safeArea: true, detached: false, dismissOnScrim: true, dismissOnEscape: true, swipeEnabled: true })

const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const confirm = (value: 'hidden' | 'expanded') => !props.confirmValueChange || props.confirmValueChange(value) !== false
const close = () => emit('update:modelValue', false)
function requestClose() {
  if (confirm('hidden')) close()
}
// Modal: Escape closes it, through the library's stack (a dialog or menu over it takes it first); with
// dismissOnEscape false the sheet still takes it and stays, as a persistent dialog does
useEscapeStack(() => props.modal && props.modelValue, () => { if (props.dismissOnEscape) requestClose() })
const layer = useModalLayer(() => props.modal && props.modelValue)
// A modal sheet blocks the page under it, as MDialog does: the wheel over the scrim no longer scrolls it
useScrollLock(() => props.modal && props.modelValue)

// Slide in/out and drag-to-dismiss, as springs (see _useSheetMotion).
const motion = useSheetMotion('x', close, { confirm: (anchor) => confirm(anchor >= 1 ? 'hidden' : 'expanded') })

// ── The whole sheet drags, by touch or pen (SideSheetBehavior: ViewDragHelper captures the sheet view itself once
// a move passes the touch slop). The drag runs across the content's vertical scroll, so Pointer Events with
// `touch-action: pan-y` on the sheet and its scroll container do: a mostly vertical move is the browser's scroll, a
// mostly horizontal one past the slop is the sheet's. A mouse keeps the inner edge strip, where dragging can't
// start a text selection. Fields, sliders, anything that drags or scrolls sideways on its own keep their gestures.
const TOUCH_SLOP = 8
let pending: { id: number; x: number; y: number; active: boolean } | null = null

function ownsHorizontalGesture(target: Element, root: Element) {
  if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [data-sheet-no-drag]')) return true
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    const style = getComputedStyle(el)
    const ta = style.touchAction
    if (ta && (ta === 'none' || (ta.includes('pan-x') && !ta.includes('pan-y')))) return true
    if (/(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth) return true
  }
  return false
}

function onSheetPointerDown(e: PointerEvent) {
  if (!props.swipeEnabled || e.pointerType === 'mouse' || !e.isPrimary || pending) return
  const root = e.currentTarget as Element
  const target = e.target as Element
  if (target.closest('[data-sheet-edge]') || ownsHorizontalGesture(target, root)) return
  pending = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false }
}
function onSheetPointerMove(e: PointerEvent) {
  if (!pending || e.pointerId !== pending.id) return
  if (!pending.active) {
    const dx = Math.abs(e.clientX - pending.x)
    const dy = Math.abs(e.clientY - pending.y)
    if (dy > TOUCH_SLOP && dy >= dx) { pending = null; return }
    if (dx <= TOUCH_SLOP || dx <= dy) return
    // Captured: it follows the finger from here, without jumping by the slop
    pending.active = true
    const el = e.currentTarget as HTMLElement
    motion.dragStart(el, e.clientX)
    try { el.setPointerCapture(e.pointerId) } catch { /* not a live pointer (synthetic) */ }
  }
  motion.dragMove(e.clientX)
}
function onSheetPointerUp(e: PointerEvent) {
  if (!pending || e.pointerId !== pending.id) return
  const wasActive = pending.active
  pending = null
  if (wasActive) motion.dragEnd()
}

function onScrimClick() {
  if (props.dismissOnScrim) requestClose()
}

// Detached, the panel that slides is a transparent frame holding the 16dp margins (plus the safe areas), so sliding
// it by its own width takes the visible sheet fully off-screen
const frameStyle = computed(() => {
  if (!props.detached) return undefined
  const m = (side: string) => (props.safeArea ? `calc(16px + var(--m3-safe-${side}))` : '16px')
  return { paddingTop: m('top'), paddingBottom: m('bottom'), paddingInlineEnd: m('end'), paddingInlineStart: '16px' }
})
const titleId = `m3-side-sheet-${useId()}`

// Modal: focus moves in on open (an `autofocus` element, else the first control past the handle and close
// button), Tab stays inside, and closing returns focus to the opener
const sheetPanelEl = ref<HTMLElement>()
useFocusTrap(() => sheetPanelEl.value, () => props.modal && props.modelValue, {
  initialFocus: () => {
    const root = sheetPanelEl.value
    if (!root) return null
    return root.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? focusableIn(root).find((el) => !el.closest('[data-sheet-handle], [data-sheet-close]'))
  },
})


// ── Standard sheet: the wrapper's width springs between 0 and the sheet's (layout, so a rAF spring writing it once
// per frame, as MNavigationSuite's show/hide); the sheet keeps its own width inside and is clipped meanwhile
const standardEl = ref<HTMLElement>()
const standardShown = ref(!props.modal && props.modelValue)
let standardP = standardShown.value ? 1 : 0
function applyStandard() {
  const wrap = standardEl.value
  const sheet = wrap?.firstElementChild as HTMLElement | null
  if (!wrap || !sheet) return
  wrap.style.width = standardP >= 1 ? '' : `${standardP * sheet.offsetWidth}px`
}
// DefaultSpatial (Standard): 0.9 / 700. Progress in thousandths, so the spring settles within a pixel
useSpring(() => [!props.modal && props.modelValue ? 1000 : 0], ([p]) => {
  standardP = p! / 1000
  applyStandard()
  if (p === 0 && !props.modelValue) standardShown.value = false
}, { dampingRatio: 0.9, stiffness: 700 })
watch(() => props.modelValue, (v) => {
  if (!v || props.modal) return
  standardShown.value = true
  nextTick(applyStandard)
})
</script>

<template>
  <!-- Standard: in the page's layout, the wrapper opens to the sheet's width -->
  <div v-if="!modal" v-show="standardShown" ref="standardEl" class="m3-side-sheet-standard">
    <aside
      ref="sheetPanelEl"
      :aria-labelledby="title || $slots.header ? titleId : undefined"
      :aria-label="title || $slots.header ? undefined : locale.sideSheet"
      :inert="!modelValue || undefined"
      class="flex h-full max-w-[90vw] shrink-0 flex-col overflow-hidden bg-surface"
      :class="[width, safeArea ? 'pe-(--m3-safe-end) pt-(--m3-safe-top) pb-(--m3-safe-bottom)' : '']"
    >
      <MSideSheetBody :title="title" :title-id="titleId" :closable="closable" @close="requestClose">
        <template v-if="$slots.header" #header><slot name="header" /></template>
        <slot />
        <template v-if="$slots.actions" #actions><slot name="actions" /></template>
      </MSideSheetBody>
    </aside>
  </div>
  <MPortal v-else>
    <Transition :css="false" @enter="motion.onEnter" @leave="motion.onLeave" appear>
      <div v-if="modelValue" class="fixed inset-0 flex justify-end" :style="{ zIndex: layer }" @wheel="containWheel">
        <!-- Scrim -->
        <div data-sheet-scrim class="absolute inset-0 bg-scrim/32" @click="onScrimClick" />

        <!-- Panel: the frame slides (and holds the detached margins), the aside is the sheet -->
        <div data-sheet-panel class="pointer-events-none relative flex h-full" :style="frameStyle">
        <aside
          ref="sheetPanelEl"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="title || $slots.header ? titleId : undefined"
          :aria-label="title || $slots.header ? undefined : locale.sideSheet"
          class="pointer-events-auto relative flex h-full flex-col overflow-hidden bg-surface-container-low shadow-elevation-1"
          :class="[
            swipeEnabled ? 'touch-pan-y' : '',
            width,
            'max-w-[90vw]',
            detached ? 'rounded-[16px]' : 'rounded-s-[16px]',
            safeArea && !detached ? 'pe-(--m3-safe-end) pt-(--m3-safe-top) pb-(--m3-safe-bottom)' : '',
          ]"
          @pointerdown="onSheetPointerDown"
          @pointermove="onSheetPointerMove"
          @pointerup="onSheetPointerUp"
          @pointercancel="onSheetPointerUp"
        >
          <!-- Drag edge: a mouse (or a finger, at once) drags from here -->
          <div
            v-if="swipeEnabled"
            data-sheet-edge
            class="absolute top-0 start-0 z-10 h-full w-3 cursor-ew-resize touch-none"
            @pointerdown="motion.onDragStart"
            @pointermove="motion.onDragMove"
            @pointerup="motion.onDragEnd"
            @pointercancel="motion.onDragEnd"
          />

          <MSideSheetBody :title="title" :title-id="titleId" :pan-y="swipeEnabled" :closable="closable" @close="requestClose">
            <template v-if="$slots.header" #header><slot name="header" /></template>
            <slot />
            <template v-if="$slots.actions" #actions><slot name="actions" /></template>
          </MSideSheetBody>
        </aside>
        </div>
      </div>
    </Transition>
  </MPortal>
</template>

<style>
@layer base {
  /* No size of its own beyond the sheet's: the consumer's row gives it its height */
  .m3-side-sheet-standard {
    display: flex;
    flex-shrink: 0;
    overflow: hidden;
  }
}
</style>

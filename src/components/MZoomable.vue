<script lang="ts">
import type { ZoomPanBounds, ZoomPanButton, ZoomPanModifier, ZoomPanRect, ZoomPanViewport, ZoomPanWheel } from '../composables/_useZoomPan'

/** Where the content sits: content point `p` shows at `p * zoom + (x, y)` px from the view's top-left corner */
export type ZoomableViewport = ZoomPanViewport
/** A rectangle in content units (`fit({ rect })`) */
export type ZoomableRect = ZoomPanRect
export type ZoomableBounds = ZoomPanBounds
export type ZoomableWheel = ZoomPanWheel
export type ZoomablePanButton = ZoomPanButton
export type ZoomablePanModifier = ZoomPanModifier
</script>

<script setup lang="ts">
/**
 * MZoomable — a view that zooms and pans whatever you put in it: an image, a map-like canvas, a diagram, an SVG.
 * Not an M3 component (Material has no zoom container); a plus built from M3 pieces (tonal icon buttons, focus
 * ring, the DefaultSpatial spring for programmatic moves).
 *
 * - Ctrl/⌘ + wheel or a trackpad pinch zooms at the cursor; a plain wheel pans (`wheel`), Shift + wheel sideways.
 * - Drag to pan (`panButton`, `panModifier`), with a fling on release (`inertia`); one finger pans on touch and
 *   two pinch around their midpoint.
 * - Double click / double tap zooms in at the point (at the maximum, back home).
 * - Keyboard when focused: + and - zoom, 0 resets, arrows pan (Shift: further). Zoom changes are announced.
 * - `bounds` keeps the content in view; `fitContent` starts fitted (and refits on resize until the view is moved).
 *
 * The state is `v-model:viewport` (`{ x, y, zoom }`, the same shape as MFlow's and MDrawCanvas's viewport: one
 * object, since a zoom at a point changes the pan too) plus `v-model:zoom` for a zoom slider or readout (setting it
 * zooms at the center). The view clips its content and needs a height: 320px unless you give it a class or style.
 * Content keeps its own size (the wrapper is absolutely positioned at the top-left; `w-full` resolves against the
 * view); pass `contentWidth`/`contentHeight` when its layout box isn't its real extent.
 *
 * @slot default The content, transformed. Slot props: `zoom`, `x`, `y` (e.g. to counter-scale markers by `1 / zoom`)
 * @slot controls Replaces the built-in zoom buttons (shown with `controls` or when this slot is given). Slot props: `zoom`, `zoomIn`, `zoomOut`, `reset`, `fit`, `canZoomIn`, `canZoomOut`
 * @slot overlay Untransformed layer over the view (pointer-events off; turn them on for your own controls). Slot props: `zoom`, `x`, `y`
 * @event update:viewport The viewport, once per frame while it changes
 * @event update:zoom The zoom, when it changes
 */
import { computed, ref, shallowRef, useSlots, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useZoomPan, type ZoomPanAnimateOptions, type ZoomPanFitOptions, type ZoomPanPoint, type ZoomPanSource } from '../composables/_useZoomPan'

const props = withDefaults(
  defineProps<{
    /** The viewport (`v-model:viewport`); setting it jumps there. Unset: starts at home (fitted with `fitContent`, else 0, 0 at `zoom` or 1) */
    viewport?: ZoomableViewport
    /** The zoom (`v-model:zoom`); setting it zooms at the center, animated */
    zoom?: number
    /** Smallest zoom */
    minZoom?: number
    /** Largest zoom */
    maxZoom?: number
    /** Factor of `zoomIn()` / `zoomOut()`, the buttons and the + / - keys */
    zoomStep?: number
    /** What a plain wheel does (Ctrl/⌘ + wheel always zooms): `pan` the view, `zoom` it, or scroll the `page` */
    wheel?: ZoomableWheel
    /** Mouse button that pans (pen pans like `left`; touch always pans with one finger); `none`: no mouse pan */
    panButton?: ZoomablePanButton
    /** Key that must be held for `panButton` to pan, e.g. `space` as in design tools */
    panModifier?: ZoomablePanModifier
    /** `contain`: no empty space while the content is bigger than the view (centered while smaller). `visible`: keep `boundsMargin` px of it on screen. `none`: pan anywhere */
    bounds?: ZoomableBounds
    /** Px of content kept on screen with `bounds="visible"` */
    boundsMargin?: number
    /** Start fitted to the content; reset() fits again, and the view refits on resize until it's moved */
    fitContent?: boolean
    /** Space around the content when fitting, in px */
    fitPadding?: number
    /** Content width in content px (default: measured) */
    contentWidth?: number
    /** Content height in content px (default: measured) */
    contentHeight?: number
    /** Fling after a pan released with speed */
    inertia?: boolean
    /** Double click / double tap zooms in at the point */
    doubleTap?: boolean
    /** Keyboard zoom and pan while focused */
    keyboard?: boolean
    /** Built-in zoom in / out / reset buttons in the bottom end corner */
    controls?: boolean
    /** Accessible name (default: the locale's "Zoomable view") */
    label?: string
    /** No zooming or panning by the user (methods still work) */
    disabled?: boolean
  }>(),
  {
    minZoom: 0.25,
    maxZoom: 8,
    zoomStep: 1.5,
    wheel: 'pan',
    panButton: 'left',
    panModifier: 'none',
    bounds: 'none',
    boundsMargin: 48,
    fitContent: false,
    fitPadding: 0,
    inertia: true,
    doubleTap: true,
    keyboard: true,
    controls: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:viewport': [viewport: ZoomableViewport]
  'update:zoom': [zoom: number]
}>()

const slots = useSlots()
const locale = useLocale()
const root = ref<HTMLElement>()
const content = ref<HTMLElement>()
const state = shallowRef<ZoomableViewport>({ x: 0, y: 0, zoom: 1, ...props.viewport })
const panning = ref(false)
const announcement = ref('')
let announceTimer: ReturnType<typeof setTimeout> | undefined
let lastEmittedZoom = state.value.zoom

const contentRect = () =>
  props.contentWidth != null || props.contentHeight != null
    ? { x: 0, y: 0, width: props.contentWidth ?? content.value?.offsetWidth ?? 0, height: props.contentHeight ?? content.value?.offsetHeight ?? 0 }
    : undefined

function onChange(vp: ZoomableViewport, source: ZoomPanSource) {
  const zoomChanged = Math.abs(vp.zoom - lastEmittedZoom) > 1e-9
  state.value = vp
  emit('update:viewport', vp)
  if (zoomChanged) {
    lastEmittedZoom = vp.zoom
    emit('update:zoom', vp.zoom)
    if (source !== 'init' && source !== 'resize') announce()
  }
}

// Politely, once the zoom has settled (a pinch or an animation would otherwise speak every frame)
function announce() {
  clearTimeout(announceTimer)
  announceTimer = setTimeout(() => {
    announcement.value = formatMessage(locale.zoomLevel, { pct: Math.round(state.value.zoom * 100) })
  }, 400)
}

const zp = useZoomPan({
  el: root,
  content,
  minZoom: () => props.minZoom,
  maxZoom: () => props.maxZoom,
  wheel: () => props.wheel,
  panButton: () => props.panButton,
  panModifier: () => props.panModifier,
  bounds: () => props.bounds,
  boundsMargin: () => props.boundsMargin,
  contentRect,
  enabled: () => !props.disabled,
  inertia: () => props.inertia,
  keyboard: () => props.keyboard,
  doubleTap: () => props.doubleTap,
  step: () => props.zoomStep,
  home: () => (props.fitContent ? 'fit' : { x: 0, y: 0, zoom: 1 }),
  fitPadding: () => props.fitPadding,
  // A v-model:viewport wins; then fitContent; a v-model:zoom alone starts at that zoom from the top-left
  initial: () => props.viewport ?? (props.zoom != null && !props.fitContent ? { x: 0, y: 0, zoom: props.zoom } : undefined),
  onChange,
  onPanning: (p) => { panning.value = p },
})

watch(() => props.viewport, (v) => {
  if (!v) return
  const c = zp.viewport
  if (Math.abs(v.x - c.x) < 0.01 && Math.abs(v.y - c.y) < 0.01 && Math.abs(v.zoom - c.zoom) < 1e-6) return
  zp.setViewport(v, { animate: false })
})
watch(() => props.zoom, (z) => {
  if (z == null || Math.abs(z - zp.target.zoom) < 1e-6 || Math.abs(z - lastEmittedZoom) < 1e-9) return
  zp.zoomTo(z)
})
// New limits or bounds: bring the view back inside them
watch(() => [props.minZoom, props.maxZoom, props.bounds, props.boundsMargin, props.contentWidth, props.contentHeight], () => {
  zp.setViewport(zp.viewport, { animate: false, source: 'resize' })
})

const canZoomIn = computed(() => state.value.zoom < props.maxZoom - 1e-6)
const canZoomOut = computed(() => state.value.zoom > props.minZoom + 1e-6)
const showControls = computed(() => props.controls || !!slots.controls)

const zoomIn = (opts?: ZoomPanAnimateOptions) => zp.zoomIn(opts)
const zoomOut = (opts?: ZoomPanAnimateOptions) => zp.zoomOut(opts)
/** Zooms to `zoom` keeping `anchor` (view px from the top-left; default the center) where it is */
const zoomTo = (zoom: number, anchor?: ZoomPanPoint, opts?: ZoomPanAnimateOptions) => zp.zoomTo(zoom, anchor, opts)
/** Centers the view on a content point, optionally at `opts.zoom` */
const panTo = (point: ZoomPanPoint, opts?: ZoomPanAnimateOptions & { zoom?: number }) => zp.panTo(point, opts)
/** Moves the content by view px */
const panBy = (dx: number, dy: number, opts?: ZoomPanAnimateOptions) => zp.panBy(dx, dy, opts)
/** Back home: fitted with `fitContent`, else 0, 0 at zoom 1 */
const reset = (opts?: ZoomPanAnimateOptions) => zp.reset(opts)
/** Fits the content (or `opts.rect`, in content units) in the view */
const fit = (opts?: ZoomPanFitOptions) => zp.fit(opts)
/** Sets the whole viewport (animated unless `{ animate: false }`) */
const setViewport = (vp: ZoomableViewport, opts?: ZoomPanAnimateOptions) => zp.setViewport(vp, opts)
/** A client point (e.g. a pointer event's) in content units */
const toContent = (clientX: number, clientY: number) => zp.toContent(clientX, clientY)
/** Re-measures: re-applies bounds and, while untouched with `fitContent`, refits (the ResizeObserver does this on its own) */
const refresh = () => zp.refresh()

defineExpose({ zoomIn, zoomOut, zoomTo, panTo, panBy, reset, fit, setViewport, toContent, refresh, getViewport: () => zp.viewport })
</script>

<template>
  <div
    ref="root"
    class="m3-zoomable"
    role="group"
    :aria-label="label ?? locale.zoomableLabel"
    :aria-keyshortcuts="disabled || !keyboard ? undefined : '+ - 0 ArrowLeft ArrowRight ArrowUp ArrowDown'"
    :tabindex="disabled ? undefined : 0"
    data-m3-focus-ring=""
    :data-pannable="!disabled && panButton === 'left' && panModifier === 'none' ? '' : undefined"
    :data-panning="panning ? '' : undefined"
    :data-disabled="disabled ? '' : undefined"
  >
    <div ref="content" class="m3-zoomable-content">
      <slot :zoom="state.zoom" :x="state.x" :y="state.y" />
    </div>
    <div v-if="slots.overlay" class="pointer-events-none absolute inset-0">
      <slot name="overlay" :zoom="state.zoom" :x="state.x" :y="state.y" />
    </div>
    <div v-if="showControls" class="absolute bottom-2 end-2 z-[1] flex flex-col gap-1" data-zoom-pan-ignore>
      <slot name="controls" :zoom="state.zoom" :zoom-in="zoomIn" :zoom-out="zoomOut" :reset="reset" :fit="fit" :can-zoom-in="canZoomIn" :can-zoom-out="canZoomOut">
        <MIconButton icon="add" variant="tonal" size="sm" :aria-label="locale.zoomIn" :disabled="!canZoomIn" @click="zoomIn()" />
        <MIconButton icon="remove" variant="tonal" size="sm" :aria-label="locale.zoomOut" :disabled="!canZoomOut" @click="zoomOut()" />
        <MIconButton :icon="fitContent ? 'fit_screen' : 'restart_alt'" variant="tonal" size="sm" :aria-label="locale.zoomReset" @click="reset()" />
      </slot>
    </div>
    <span class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</span>
  </div>
</template>

<style>
@layer base {
  .m3-zoomable {
    position: relative;
    height: 320px;
    overflow: hidden;
    /* Every finger gesture is ours; _useZoomPan also cancels touchmove for SVG shapes, which Chrome exempts */
    touch-action: none;
    overscroll-behavior: contain;
  }
  .m3-zoomable[data-disabled] {
    touch-action: auto;
  }
  .m3-zoomable[data-pannable] {
    cursor: grab;
  }
  .m3-zoomable[data-panning] {
    cursor: grabbing;
  }
  /* Physical on purpose (like maps): the transform's origin is the view's top-left corner in any direction */
  .m3-zoomable-content {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
  }
}
</style>

<script lang="ts">
import type { ResizeHandle } from '../composables/_useResize'

export type { ResizeHandle }

/** MResizable's size, for its `v-model` */
export interface ResizableSize {
  width: number
  height: number
}

/** What `resize-start`, `resize` and `resize-end` carry */
export interface ResizableEvent extends ResizableSize {
  /**
   * The left offset: `v-model:x` when bound, else how far the left edge has moved since the resize started (a
   * handle on the left moves it)
   */
  x: number
  /** The top offset, like `x` */
  y: number
  /** The handle being used */
  handle: ResizeHandle
  /** A drag, or an arrow / Home / End key on a focused handle */
  source: 'pointer' | 'keyboard'
  /** `resize-end` only: Escape or a cancelled pointer put the size back */
  cancelled?: boolean
}
</script>

<script setup lang="ts">
/**
 * Wraps content in a box people resize by handles on its edges and corners (any of the 8). Not an M3 component (a
 * plus): the handles are built from M3 pieces, a small pill in on-surface-variant like the bottom sheet's drag
 * handle, a state layer on hover and press, the focus ring. The size is a `v-model` (`{ width, height }`) or
 * `v-model:width` / `v-model:height`, in px; without one it starts at its natural size and keeps what it's resized
 * to. `start`/`end` handles follow the page's direction (`end` is on the left right to left).
 *
 * Handles are 24px wide hit areas centered on the edge, so a thin visible handle is still easy to grab with a finger.
 * Shift while dragging locks the aspect ratio, Escape puts the size back. Edge handles are WAI-ARIA window splitters
 * (`role="separator"` with the width or height as their value): focus one with Tab and use the arrows along its
 * axis (Shift for five times as far), Home and End for the minimum and maximum. Corner handles take all four arrows;
 * ARIA has no role for a value with two axes, so they're named buttons and announce the new size.
 *
 * Bind `v-model:x` / `v-model:y` on an absolutely positioned box to let the `start` and `top` handles move it too
 * (then it writes `left` / `top`); otherwise those handles grow it the other way and report the move in the events.
 *
 * @slot default The content
 * @slot handle Draw a handle yourself, inside its hit area: `{ handle, resizing, active }` (`resizing`: this one is
 *   being dragged; `active`: any is)
 * @event update:modelValue The size changed: `{ width, height }`
 * @event update:width The width changed
 * @event update:height The height changed
 * @event update:x A `start`-side handle moved the left edge (only with `v-model:x`)
 * @event update:y A `top` handle moved the top edge (only with `v-model:y`)
 * @event resize-start A drag or key press started resizing: `ResizableEvent`
 * @event resize The size changed during it: `ResizableEvent`
 * @event resize-end It ended: `ResizableEvent` (with `cancelled`)
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { handleOrientation, isCorner, useResize, type ResizeRect } from '../composables/_useResize'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /** The size, `{ width, height }` in px (or use `v-model:width` / `v-model:height`) */
    modelValue?: ResizableSize
    /** The width in px; without it (and without `modelValue`) the box starts at its natural width */
    width?: number
    /** The height in px; without it the box starts at its natural height */
    height?: number
    /** The left offset in px, written as `left` (give the box `position: absolute`); the `start`-side handle on the left moves it */
    x?: number
    /** The top offset in px, written as `top`; the `top` handles move it */
    y?: number
    /** Which edges and corners have a handle */
    handles?: ResizeHandle[]
    /** Smallest width, px */
    minWidth?: number
    /** Largest width, px */
    maxWidth?: number
    /** Smallest height, px */
    minHeight?: number
    /** Largest height, px */
    maxHeight?: number
    /** Width / height to keep while resizing, or `true` to keep the ratio it has when a resize starts. Without one, Shift while dragging keeps it */
    aspectRatio?: number | boolean
    /** Snap the size to multiples of this many px (a grid) */
    step?: number
    /** Px per arrow key press on a focused handle (Shift: five times as far); defaults to `step`, or 10 */
    keyStep?: number
    /** No handles: the box keeps its size */
    disabled?: boolean
    /** Show the handles all the time, or only while the pointer is over the box or a handle has focus (always on touch screens) */
    showHandles?: 'always' | 'hover'
  }>(),
  {
    modelValue: undefined,
    width: undefined,
    height: undefined,
    x: undefined,
    y: undefined,
    handles: () => ['end', 'bottom', 'bottom-end'],
    minWidth: 48,
    maxWidth: undefined,
    minHeight: 48,
    maxHeight: undefined,
    aspectRatio: false,
    step: undefined,
    keyStep: undefined,
    disabled: false,
    showHandles: 'hover',
  },
)

const emit = defineEmits<{
  'update:modelValue': [size: ResizableSize]
  'update:width': [width: number]
  'update:height': [height: number]
  'update:x': [x: number]
  'update:y': [y: number]
  'resize-start': [event: ResizableEvent]
  resize: [event: ResizableEvent]
  'resize-end': [event: ResizableEvent]
}>()

const t = useLocale()
const root = ref<HTMLElement | null>(null)

// The one source of the box's size and offset: the template draws these, a drag writes them (and emits), and a
// v-model coming back with the same values changes nothing, so a re-render never puts back an older size
const w = ref<number | null>(null)
const h = ref<number | null>(null)
const left = ref<number | null>(null)
const top = ref<number | null>(null)
watch(() => props.modelValue?.width ?? props.width, (v) => { if (v != null) w.value = v }, { immediate: true })
watch(() => props.modelValue?.height ?? props.height, (v) => { if (v != null) h.value = v }, { immediate: true })
watch(() => props.x, (v) => { left.value = v ?? null }, { immediate: true })
watch(() => props.y, (v) => { top.value = v ?? null }, { immediate: true })

const boxStyle = computed(() => ({
  width: w.value != null ? `${w.value}px` : undefined,
  height: h.value != null ? `${h.value}px` : undefined,
  left: left.value != null ? `${left.value}px` : undefined,
  top: top.value != null ? `${top.value}px` : undefined,
}))

// The natural size, for the handles' aria values before the first resize
const measured = ref({ width: 0, height: 0 })
function measure() {
  if (root.value) measured.value = { width: root.value.offsetWidth, height: root.value.offsetHeight }
}
onMounted(measure)

const currentRect = (): ResizeRect => {
  measure()
  return {
    x: left.value ?? 0,
    y: top.value ?? 0,
    width: w.value ?? measured.value.width,
    height: h.value ?? measured.value.height,
  }
}

const announcement = ref('')
const toEvent = (r: ResizeRect, handle: ResizeHandle, source: 'pointer' | 'keyboard', cancelled?: boolean): ResizableEvent =>
  ({ width: r.width, height: r.height, x: r.x, y: r.y, handle, source, ...(cancelled === undefined ? {} : { cancelled }) })

const { resizing, onPointerDown, onKeydown } = useResize({
  target: root,
  rect: currentRect,
  constraints: () => ({
    minWidth: props.minWidth,
    maxWidth: props.maxWidth,
    minHeight: props.minHeight,
    maxHeight: props.maxHeight,
    aspectRatio: props.aspectRatio,
    step: props.step,
  }),
  disabled: () => props.disabled,
  keyStep: () => props.keyStep,
  onStart: (r, handle, source) => emit('resize-start', toEvent(r, handle, source)),
  onResize: (r, handle, source) => {
    const sizeChanged = r.width !== w.value || r.height !== h.value
    w.value = r.width
    h.value = r.height
    if (props.x !== undefined && r.x !== left.value) {
      left.value = r.x
      emit('update:x', r.x)
    }
    if (props.y !== undefined && r.y !== top.value) {
      top.value = r.y
      emit('update:y', r.y)
    }
    if (sizeChanged) {
      emit('update:modelValue', { width: r.width, height: r.height })
      emit('update:width', r.width)
      emit('update:height', r.height)
    }
    emit('resize', toEvent(r, handle, source))
    // Edge handles report their own value; a corner says both
    if (source === 'keyboard' && isCorner(handle)) {
      announcement.value = ''
      nextTick(() => {
        announcement.value = t.resizeSize
          .replace('{width}', String(Math.round(r.width)))
          .replace('{height}', String(Math.round(r.height)))
      })
    }
  },
  onEnd: (r, handle, cancelled, source) => emit('resize-end', toEvent(r, handle, source, cancelled)),
})

const shownWidth = computed(() => Math.round(w.value ?? measured.value.width))
const shownHeight = computed(() => Math.round(h.value ?? measured.value.height))

function ariaFor(handle: ResizeHandle) {
  const orientation = handleOrientation(handle)
  if (!orientation) {
    return { role: 'button', 'aria-label': t.resizeCorner, 'aria-keyshortcuts': 'ArrowUp ArrowDown ArrowLeft ArrowRight' }
  }
  const sideways = orientation === 'vertical'
  const max = sideways ? props.maxWidth : props.maxHeight
  return {
    role: 'separator',
    'aria-orientation': orientation,
    'aria-label': sideways ? t.resizeWidth : t.resizeHeight,
    'aria-valuenow': sideways ? shownWidth.value : shownHeight.value,
    'aria-valuemin': sideways ? props.minWidth : props.minHeight,
    'aria-valuemax': max != null && Number.isFinite(max) ? max : undefined,
  }
}

// Hit areas: 24px across, centered on the edge or corner; edges leave the corners' 12px to them
const HIT: Record<ResizeHandle, string> = {
  top: '-top-3 inset-x-3 h-6 z-[1] cursor-ns-resize',
  bottom: '-bottom-3 inset-x-3 h-6 z-[1] cursor-ns-resize',
  start: '-start-3 inset-y-3 w-6 z-[1] cursor-ew-resize',
  end: '-end-3 inset-y-3 w-6 z-[1] cursor-ew-resize',
  'top-start': '-top-3 -start-3 size-6 z-[2] cursor-nwse-resize m3-rtl:cursor-nesw-resize',
  'top-end': '-top-3 -end-3 size-6 z-[2] cursor-nesw-resize m3-rtl:cursor-nwse-resize',
  'bottom-start': '-bottom-3 -start-3 size-6 z-[2] cursor-nesw-resize m3-rtl:cursor-nwse-resize',
  'bottom-end': '-bottom-3 -end-3 size-6 z-[2] cursor-nwse-resize m3-rtl:cursor-nesw-resize',
}
// The knob (state layer + focus ring) and what's drawn on it
const KNOB: Record<ResizeHandle, string> = {
  top: 'h-4 w-10',
  bottom: 'h-4 w-10',
  start: 'h-10 w-4',
  end: 'h-10 w-4',
  'top-start': 'size-6',
  'top-end': 'size-6',
  'bottom-start': 'size-6',
  'bottom-end': 'size-6',
}
// A corner's mark: an L along its two edges, 2px inside the box (the knob is centered on the corner)
const CORNER_MARK: Partial<Record<ResizeHandle, string>> = {
  'top-start': 'bottom-0 end-0 border-t-[3px] border-s-[3px] rounded-ss-[4px]',
  'top-end': 'bottom-0 start-0 border-t-[3px] border-e-[3px] rounded-se-[4px]',
  'bottom-start': 'top-0 end-0 border-b-[3px] border-s-[3px] rounded-es-[4px]',
  'bottom-end': 'top-0 start-0 border-b-[3px] border-e-[3px] rounded-ee-[4px]',
}
</script>

<template>
  <div
    ref="root"
    class="m3-resizable group/resizable"
    :data-resizing="resizing ?? undefined"
    :style="boxStyle"
  >
    <slot />
    <template v-if="!disabled">
      <div
        v-for="handle in handles"
        :key="handle"
        v-bind="ariaFor(handle)"
        tabindex="0"
        :data-m3-resize-handle="handle"
        class="group absolute flex touch-none items-center justify-center outline-none transition-opacity duration-150 select-none"
        :class="[
          HIT[handle],
          showHandles === 'hover' && resizing === null
            ? 'opacity-0 group-hover/resizable:opacity-100 focus:opacity-100 pointer-coarse:opacity-100'
            : '',
        ]"
        @pointerdown="onPointerDown($event, handle)"
        @keydown="onKeydown($event, handle)"
        @contextmenu.prevent
      >
        <slot name="handle" :handle="handle" :resizing="resizing === handle" :active="resizing !== null">
          <span
            data-m3-inset-ring="group"
            class="relative block shrink-0 rounded-full group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary group-focus-visible:outline-solid"
            :class="KNOB[handle]"
          >
            <!-- State layer: 8% hover, 10% focus and press (the inset focus ring replaces the focus one) -->
            <span
              class="absolute inset-0 rounded-full bg-on-surface transition-opacity duration-150"
              :class="resizing === handle ? 'opacity-10' : 'opacity-0 group-hover:opacity-[0.08] group-focus-visible:opacity-10 group-active:opacity-10'"
            />
            <span
              v-if="CORNER_MARK[handle]"
              class="absolute size-2.5 transition-colors duration-150"
              :class="[CORNER_MARK[handle], resizing === handle ? 'border-on-surface' : 'border-on-surface-variant']"
            />
            <span
              v-else
              class="absolute inset-0 m-auto rounded-full transition-colors duration-150"
              :class="[
                handleOrientation(handle) === 'vertical' ? 'h-6 w-1' : 'h-1 w-6',
                resizing === handle ? 'bg-on-surface' : 'bg-on-surface-variant',
              ]"
            />
          </span>
        </slot>
      </div>
      <span class="sr-only" aria-live="polite">{{ announcement }}</span>
    </template>
  </div>
</template>

<style>
@layer base {
  /* Defaults on a class, not utilities on the root, so the consumer's own classes win */
  .m3-resizable {
    position: relative;
    box-sizing: border-box;
  }
}
</style>

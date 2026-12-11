<script setup lang="ts">
/*
 * Internal to MInfiniteCanvas: its minimap. A child of its own so the per-frame view only re-renders this, not the
 * canvas and its items (the view comes in as a getter that reads the canvas' reactive viewport).
 */
import { computed, ref, shallowRef } from 'vue'
import type { ZoomPanPoint, ZoomPanRect, ZoomPanSize, ZoomPanViewport } from '../composables/_useZoomPan'
import { minimapFrame, minimapMask, minimapPoint, viewWorldRect } from '../composables/_canvasView'

const props = defineProps<{
  blocks: (ZoomPanRect & { key: string | number; selected: boolean })[]
  view: () => ZoomPanViewport
  size: () => ZoomPanSize
  width: number
  height: number
  label: string
}>()

const emit = defineEmits<{
  navigate: [point: ZoomPanPoint, animate: boolean]
  zoom: [factor: number]
}>()

const svg = ref<SVGSVGElement>()
const viewRect = computed(() => viewWorldRect(props.view(), props.size()))
// Frozen while dragging in it, so the frame doesn't slide under the pointer as the view moves
const frozen = shallowRef<ZoomPanRect | null>(null)
const frame = computed(() => frozen.value ?? minimapFrame(props.blocks, viewRect.value, props.width, props.height))
const mask = computed(() => minimapMask(frame.value, viewRect.value))

const toWorld = (e: PointerEvent) => minimapPoint(e.clientX, e.clientY, svg.value!.getBoundingClientRect(), frame.value)

function onDown(e: PointerEvent) {
  if (e.pointerType !== 'touch' && e.button !== 0) return
  e.preventDefault()
  frozen.value = { ...frame.value }
  try { svg.value!.setPointerCapture?.(e.pointerId) } catch { /* gone */ }
  emit('navigate', toWorld(e), true)
}
function onMove(e: PointerEvent) {
  if (frozen.value) emit('navigate', toWorld(e), false)
}
function onUp() {
  frozen.value = null
}
function onWheel(e: WheelEvent) {
  emit('zoom', Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01))
}
</script>

<template>
  <div class="m3-infinite-canvas-minimap" data-zoom-pan-ignore data-canvas-ui @wheel.stop.prevent="onWheel">
    <svg
      ref="svg"
      :width="width"
      :height="height"
      :viewBox="`${frame.x} ${frame.y} ${frame.width} ${frame.height}`"
      class="block cursor-pointer touch-none"
      role="img"
      :aria-label="label"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <rect
        v-for="b in blocks"
        :key="b.key"
        :x="b.x"
        :y="b.y"
        :width="b.width"
        :height="b.height"
        :rx="Math.min(b.width, b.height) * 0.1"
        :class="b.selected ? 'fill-primary' : 'fill-outline-variant'"
      />
      <path :d="mask" fill-rule="evenodd" class="fill-on-surface/8" />
      <rect
        :x="viewRect.x"
        :y="viewRect.y"
        :width="viewRect.width"
        :height="viewRect.height"
        fill="none"
        class="stroke-primary"
        stroke-width="1.5"
        vector-effect="non-scaling-stroke"
        data-minimap-view
      />
    </svg>
  </div>
</template>

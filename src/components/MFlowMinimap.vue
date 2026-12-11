<script setup lang="ts">
/**
 * A small overview of an MFlow (put it in MFlow's default slot): every node as a block, the part in view
 * outlined. Drag or click in it to move the view there; the wheel zooms. Not an M3 spec component.
 */
import { computed, ref, shallowRef } from 'vue'
import { useFlow, type FlowNode } from '../composables/useFlow'
import { panelPositionClass, type FlowPanelPosition } from '../composables/_flowPanel'
import { useLocale } from '../composables/useLocale'
import { minimapFrame, minimapMask, minimapPoint, viewWorldRect } from '../composables/_canvasView'

const props = withDefaults(defineProps<{
  position?: FlowPanelPosition
  width?: number
  height?: number
  /** A node's fill (any CSS color); default outline-variant, primary when selected */
  nodeColor?: (node: FlowNode) => string | undefined
  /** Drag and click move the view */
  pannable?: boolean
  /** The wheel zooms */
  zoomable?: boolean
}>(), {
  position: 'bottom-right',
  width: 200,
  height: 140,
  pannable: true,
  zoomable: true,
})

const flow = useFlow()
const locale = useLocale()
const svg = ref<SVGSVGElement>()

const blocks = computed(() => flow.nodes.value
  .filter((n) => !n.hidden)
  .map((n) => ({ node: n, ...flow.getAbsolutePosition(n.id), ...flow.getSize(n.id) }))
  .filter((b) => b.width > 0 && b.height > 0))
const view = computed(() => viewWorldRect(flow.viewport.value, flow.size.value))
// Reactive: a plain variable read here left `box` with no dependencies after a drag, so it never refit again
const frozen = shallowRef<{ x: number; y: number; width: number; height: number } | null>(null)
const box = computed(() => frozen.value ?? minimapFrame(blocks.value, view.value, props.width, props.height))
const mask = computed(() => minimapMask(box.value, view.value))

function toFlow(e: PointerEvent | WheelEvent) {
  return minimapPoint(e.clientX, e.clientY, svg.value!.getBoundingClientRect(), box.value)
}
function onPointerDown(e: PointerEvent) {
  if (!props.pannable) return
  e.preventDefault()
  frozen.value = { ...box.value }
  svg.value!.setPointerCapture?.(e.pointerId)
  const p = toFlow(e)
  flow.setCenter(p.x, p.y, { animate: true })
}
function onPointerMove(e: PointerEvent) {
  if (!frozen.value) return
  const p = toFlow(e)
  flow.setCenter(p.x, p.y, { animate: false })
}
function onPointerUp() {
  frozen.value = null
}
function onWheel(e: WheelEvent) {
  if (!props.zoomable) return
  flow.zoomTo(flow.viewport.value.zoom * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01), { animate: false })
}
</script>

<template>
  <div
    class="m3-flow-minimap absolute z-20 m-4 overflow-hidden rounded-lg bg-surface-container shadow-elevation-3"
    :class="panelPositionClass[position]"
    @wheel.stop.prevent="onWheel"
  >
    <svg
      ref="svg"
      :width="width"
      :height="height"
      :viewBox="`${box.x} ${box.y} ${box.width} ${box.height}`"
      class="block touch-none"
      :class="pannable && 'cursor-pointer'"
      role="img"
      :aria-label="locale.flowMinimap"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <rect
        v-for="b in blocks"
        :key="b.node.id"
        :x="b.x"
        :y="b.y"
        :width="b.width"
        :height="b.height"
        :rx="Math.min(b.width, b.height) * 0.1"
        :class="b.node.type === 'group'
          ? 'fill-none stroke-outline-variant'
          : !nodeColor?.(b.node) && (flow.selection.value.nodes.includes(b.node.id) ? 'fill-primary' : 'fill-outline-variant')"
        :style="b.node.type !== 'group' && nodeColor?.(b.node) ? { fill: nodeColor(b.node) } : undefined"
        vector-effect="non-scaling-stroke"
      />
      <path :d="mask" fill-rule="evenodd" class="fill-on-surface/8" />
      <rect :x="view.x" :y="view.y" :width="view.width" :height="view.height" fill="none" class="stroke-primary" stroke-width="1.5" vector-effect="non-scaling-stroke" />
    </svg>
  </div>
</template>

<script setup lang="ts">
// What's drawn of an edge: its line (still, dashes or dots) and its arrowheads. In its place inside _MFlowEdge, or
// `raised` over all the edges for a strong one (then the one in its place is `hidden`)
import { computed, inject, onMounted, ref } from 'vue'
import { FLOW_KEY, type FlowEdge, type FlowMarker } from '../composables/useFlow'
import { arrowPath } from '../composables/flowPaths'
import { wireColor } from '../composables/_ports'
import { prefersReducedMotion } from '../composables/_springAnimation'

const props = defineProps<{ edge: FlowEdge; raised?: boolean; hidden?: boolean }>()

const flow = inject(FLOW_KEY)!
const geo = computed(() => flow.edgeGeometry(props.edge))
const selected = computed(() => flow.selectedEdges.value.has(props.edge.id))
const highlighted = computed(() => flow.insertEdge.value === props.edge.id)

function marker(kind: FlowMarker | undefined, x: number, y: number, angle: number, inset: number) {
  if (!kind || kind === 'none') return ''
  return arrowPath(x - inset * Math.cos(angle), y - inset * Math.sin(angle), angle, 9, kind === 'arrow-closed')
}
const markerEnd = computed(() => {
  const g = geo.value
  return g ? marker(props.edge.markerEnd ?? 'arrow-closed', g.targetX, g.targetY, g.targetAngle, g.targetInset) : ''
})
const markerStart = computed(() => {
  const g = geo.value
  return g ? marker(props.edge.markerStart, g.sourceX, g.sourceY, g.sourceAngle + Math.PI, g.sourceInset) : ''
})
const visibility = computed(() => (props.hidden ? 'hidden' as const : undefined))
const stroke = computed(() => (selected.value || highlighted.value ? 'var(--color-primary)' : wireColor(props.edge.color)))
const base = computed(() => props.edge.width ?? 2)
const width = computed(() => base.value + (props.edge.emphasis === 'strong' ? 1.5 : 0) + (highlighted.value ? 2 : 0))

// ── What flows along it ──
const quiet = computed(() => props.edge.emphasis === 'quiet')
const dots = computed(() => props.edge.animated === 'dots')
const dashes = computed(() => !!props.edge.animated && !dots.value)
const speed = computed(() => props.edge.flowSpeed ?? (dots.value ? 60 : 25))
const reverse = computed(() => (props.edge.animated === 'reverse') !== speed.value < 0)
const gap = computed(() => 100 / Math.max(0.1, props.edge.flowDensity ?? 2.5))
/** The time to travel one dash (or one gap between dots); none when it stands still */
const flowing = computed(() => {
  const v = Math.abs(speed.value)
  return { '--m3-flow-gap': `${gap.value}px`, '--m3-flow-duration': v ? `${((dots.value ? gap.value : 10) / v) * 1000}ms` : undefined, animationPlayState: v ? undefined : 'paused' }
})

// Raised it's a new element, so there's no old width for the transition to start from
const line = ref<SVGPathElement>()
onMounted(() => {
  if (!props.raised || prefersReducedMotion()) return
  line.value?.animate?.([{ strokeWidth: `${base.value}px` }, { strokeWidth: `${width.value}px` }], { duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
})
</script>

<template>
  <template v-if="geo">
    <path
      ref="line"
      :d="geo.path"
      fill="none"
      :stroke-width="width"
      stroke-linecap="round"
      class="m3-flow-edge-line"
      :class="{
        'm3-flow-edge-animated': dashes && !quiet,
        'm3-flow-edge-reverse': dashes && !quiet && reverse,
        'm3-flow-edge-dashed': dashes ? quiet : edge.dashed,
        'm3-flow-edge-track': dots && !quiet,
      }"
      :style="[{ stroke, visibility, strokeWidth: `${width}px` }, dashes && !quiet ? flowing : undefined]"
    />
    <path
      v-if="dots && !quiet"
      :d="geo.path"
      fill="none"
      stroke-linecap="round"
      class="m3-flow-edge-line m3-flow-edge-dots"
      :class="reverse && 'm3-flow-edge-reverse'"
      :style="[{ stroke, visibility, strokeWidth: `${width + 3}px`, strokeDasharray: `0.01 ${gap - 0.01}` }, flowing]"
    />
    <path
      v-for="(m, i) in [markerEnd, markerStart]"
      v-show="m"
      :key="i"
      :d="m"
      stroke-width="2"
      stroke-linejoin="round"
      stroke-linecap="round"
      class="m3-flow-edge-line"
      :style="{ stroke, visibility, fill: (i === 0 ? edge.markerEnd ?? 'arrow-closed' : edge.markerStart) === 'arrow-closed' ? stroke : 'none' }"
    />
  </template>
</template>

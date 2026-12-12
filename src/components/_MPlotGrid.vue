<script setup lang="ts">
// Internal: the grid, axes and their numbers of a math plane (MFunctionPlot, MVectorField, MComplexPlane,
// MGeometryBoard), drawn inside the plane's <svg>. The default slot goes between the grid and the axes (shaded areas).
import { computed } from 'vue'
import { niceStep, piStep, ticks, formatTick, type Mapper, type PlotView } from '../composables/_plotSampling'

const props = defineProps<{
  view: PlotView
  m: Mapper
  W: number
  H: number
  grid?: boolean
  axes?: boolean
  piTicks?: boolean
  xLabel?: string
  yLabel?: string
  /** Formats a tick of the y axis (MComplexPlane writes `2i`) */
  yFormat?: (label: string) => string
}>()

const gridData = computed(() => {
  const v = props.view
  const xStep = props.piTicks ? piStep(v.xMax - v.xMin, props.W / 90) : niceStep(v.xMax - v.xMin, props.W / 90)
  const yStep = niceStep(v.yMax - v.yMin, props.H / 64)
  const minorOf = (step: number) => {
    const lead = Math.round(step / 10 ** Math.floor(Math.log10(step)))
    return step / (props.piTicks && step === xStep ? 2 : lead === 2 ? 4 : 5)
  }
  return {
    xStep, yStep,
    xMajor: ticks(v.xMin, v.xMax, xStep),
    yMajor: ticks(v.yMin, v.yMax, yStep),
    xMinor: ticks(v.xMin, v.xMax, minorOf(xStep)),
    yMinor: ticks(v.yMin, v.yMax, minorOf(yStep)),
  }
})

// Axis lines where they cross the view; numbers stick to the nearest edge when the axis is off screen
const axisY = computed(() => Math.max(0, Math.min(props.H, props.m.sy(0))))
const axisX = computed(() => Math.max(0, Math.min(props.W, props.m.sx(0))))
const xLabelY = computed(() => Math.min(props.H - 6, axisY.value + 16))
const yLabelX = computed(() => (axisX.value < 36 ? axisX.value + 6 : axisX.value - 6))
const yLabelAnchor = computed(() => (axisX.value < 36 ? 'start' : 'end'))
const yText = (y: number) => {
  const s = formatTick(y, gridData.value.yStep)
  return props.yFormat ? props.yFormat(s) : s
}
</script>

<template>
  <g v-if="grid">
    <line v-for="x in gridData.xMinor" :key="'xm' + x" :x1="m.sx(x)" :x2="m.sx(x)" y1="0" :y2="H" class="m3-plot-minor" />
    <line v-for="y in gridData.yMinor" :key="'ym' + y" :y1="m.sy(y)" :y2="m.sy(y)" x1="0" :x2="W" class="m3-plot-minor" />
    <line v-for="x in gridData.xMajor" :key="'xM' + x" :x1="m.sx(x)" :x2="m.sx(x)" y1="0" :y2="H" class="m3-plot-major" />
    <line v-for="y in gridData.yMajor" :key="'yM' + y" :y1="m.sy(y)" :y2="m.sy(y)" x1="0" :x2="W" class="m3-plot-major" />
  </g>

  <slot />

  <g v-if="axes">
    <line v-if="m.sy(0) >= 0 && m.sy(0) <= H" x1="0" :x2="W" :y1="m.sy(0)" :y2="m.sy(0)" class="m3-plot-axis" />
    <line v-if="m.sx(0) >= 0 && m.sx(0) <= W" :x1="m.sx(0)" :x2="m.sx(0)" y1="0" :y2="H" class="m3-plot-axis" />
    <g class="m3-plot-ticks">
      <text v-for="x in gridData.xMajor.filter((v) => Math.abs(v) > gridData.xStep / 2 && m.sx(v) > 14 && m.sx(v) < W - 14)" :key="'tx' + x" :x="m.sx(x)" :y="xLabelY" text-anchor="middle">
        {{ formatTick(x, gridData.xStep, piTicks) }}
      </text>
      <text
        v-for="y in gridData.yMajor.filter((v) => Math.abs(v) > gridData.yStep / 2 && m.sy(v) > 10 && m.sy(v) < H - 6)"
        :key="'ty' + y"
        :x="yLabelX"
        :y="m.sy(y) + 4"
        :text-anchor="yLabelAnchor"
      >
        {{ yText(y) }}
      </text>
      <text v-if="m.sx(0) > 0 && m.sx(0) < W && m.sy(0) > 0 && m.sy(0) < H" :x="m.sx(0) - 6" :y="m.sy(0) + 16" text-anchor="end">0</text>
    </g>
    <text v-if="xLabel" :x="W - 8" :y="Math.max(16, axisY - 8)" text-anchor="end" class="m3-plot-axis-label">{{ xLabel }}</text>
    <text v-if="yLabel" :x="Math.min(W - 8, axisX + 8)" y="16" class="m3-plot-axis-label">{{ yLabel }}</text>
  </g>
</template>

<style>
@layer base {
  /* The box every math plane shares: MFunctionPlot, MVectorField, MComplexPlane, MGeometryBoard */
  .m3-plot-surface {
    position: relative;
    height: 320px;
    overflow: hidden;
    border-radius: var(--radius-lg, 16px);
    background-color: var(--color-surface-container-lowest);
    outline: 1px solid var(--color-outline-variant);
    outline-offset: -1px;
  }
  .m3-plot-surface:focus-visible {
    outline: 2px solid var(--color-secondary);
    outline-offset: 2px;
  }
}
.m3-plot-minor {
  stroke: var(--color-outline-variant);
  stroke-opacity: 0.45;
  stroke-width: 1;
}
.m3-plot-major {
  stroke: var(--color-outline-variant);
  stroke-width: 1;
}
.m3-plot-axis {
  stroke: var(--color-on-surface-variant);
  stroke-width: 1.5;
}
.m3-plot-ticks text,
.m3-plot-axis-label,
.m3-plot-point-label {
  fill: var(--color-on-surface-variant);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  paint-order: stroke;
  stroke: var(--color-surface-container-lowest);
  stroke-width: 3px;
  stroke-linejoin: round;
}
.m3-plot-axis-label,
.m3-plot-point-label {
  fill: var(--color-on-surface);
  font-size: 12px;
  font-weight: 500;
}
</style>

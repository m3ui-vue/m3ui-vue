<script setup lang="ts">
/**
 * Internal: the color scale of MHeatmap, MTreemap and MSunburst below the chart: a gradient with its ends, or one
 * swatch per step with the values where they change, and a mark at the hovered value. For the eye only: the marks
 * say their values in words. Also holds `.m3-chart-ink`, the text color over a mixed fill.
 */
import { computed } from 'vue'
import type { ColorScale } from '../composables/_colorScale'

const props = defineProps<{
  scale: ColorScale
  format: (value: number) => string
  /** diverging: names the middle too */
  diverging?: boolean
  /** The hovered value */
  value?: number | null
  /** Shows what the empty cells look like, with this text */
  missing?: string
}>()

// Nine stops of the scale itself: a plain gradient between the ends would mix in sRGB, not as the cells do
const gradient = computed(() => `linear-gradient(to right, ${Array.from({ length: 9 }, (_, i) => props.scale.at(i / 8)).join(', ')})`)
const mark = computed(() => (props.value == null ? null : props.scale.position(props.value)))
const activeStep = computed(() => (mark.value === null ? -1 : Math.round(mark.value * (props.scale.steps.length - 1))))
</script>

<template>
  <div aria-hidden="true" data-scale-legend class="flex flex-wrap items-end gap-x-6 gap-y-2 text-label-small text-on-surface-variant tabular-nums">
    <div v-if="scale.steps.length" class="flex max-w-full min-w-0 flex-[0_1_20rem]">
      <div v-for="(s, i) in scale.steps" :key="i" class="min-w-0 flex-1">
        <div
          data-scale-step
          class="h-2"
          :class="[i === 0 && 'rounded-s-full', i === scale.steps.length - 1 && 'rounded-e-full', activeStep === i && 'outline-2 outline-on-surface']"
          :style="{ backgroundColor: s.color }"
        />
        <!-- The value where the next step starts, centered under the border -->
        <div class="relative mt-1 h-4">
          <span v-if="i < scale.steps.length - 1" class="absolute end-0 translate-x-1/2 whitespace-nowrap m3-rtl:-translate-x-1/2"><bdi>{{ format(s.to) }}</bdi></span>
        </div>
      </div>
    </div>
    <div v-else class="max-w-full min-w-0 flex-[0_1_16rem]">
      <div class="relative h-2">
        <div class="h-full rounded-full m3-rtl:-scale-x-100" :style="{ backgroundImage: gradient }" />
        <span
          v-if="mark !== null"
          data-scale-mark
          class="absolute -top-1 -ms-0.5 h-4 w-1 rounded-full bg-on-surface outline-2 outline-surface"
          :style="{ insetInlineStart: `${mark * 100}%` }"
        />
      </div>
      <div class="mt-1 flex justify-between gap-3">
        <span><bdi>{{ format(scale.min) }}</bdi></span>
        <span v-if="diverging"><bdi>{{ format(scale.mid) }}</bdi></span>
        <span><bdi>{{ format(scale.max) }}</bdi></span>
      </div>
    </div>
    <span v-if="missing" class="flex items-center gap-2 pb-px">
      <span class="m3-chart-missing size-4 rounded-xs" />{{ missing }}
    </span>
  </div>
</template>

<style>
/* Text over a fill mixed on the fly (--m3-fill): black under a relative luminance over 0.179, white otherwise, the
   point where both contrast the same. Y in xyz is that luminance, so whatever the palette it reaches 4.5:1. */
.m3-chart-ink {
  color: var(--color-on-surface);
}
@supports (color: color(from red xyz-d65 x y z)) {
  .m3-chart-ink {
    color: color(from var(--m3-fill) xyz-d65 calc(clamp(0, (0.179 - y) * 100000, 1) * 0.9505) clamp(0, (0.179 - y) * 100000, 1) calc(clamp(0, (0.179 - y) * 100000, 1) * 1.089));
  }
}
/* No value: hatched, so it isn't taken for a low one */
.m3-chart-missing {
  background-image: repeating-linear-gradient(135deg, var(--color-outline-variant) 0 1px, transparent 1px 5px);
  box-shadow: inset 0 0 0 1px var(--color-outline-variant);
}
</style>

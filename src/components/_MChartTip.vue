<script setup lang="ts">
/**
 * Internal: the tooltip of the plain SVG charts, an M3 plain tooltip (inverse surface, extra-small corners) placed
 * inside the chart's own `relative` box and kept within its width.
 *
 * @slot default What it says
 */
import { computed, onMounted, onUpdated, ref } from 'vue'

const props = defineProps<{
  /** Point it hangs over, in px from the chart's left edge */
  x: number
  /** Point it hangs over, in px from the chart's top edge */
  y: number
  /** Width of the chart, in px */
  width: number
}>()

const el = ref<HTMLElement | null>(null)
const w = ref(0)
const h = ref(0)
function measure() {
  if (!el.value) return
  if (w.value !== el.value.offsetWidth) w.value = el.value.offsetWidth
  if (h.value !== el.value.offsetHeight) h.value = el.value.offsetHeight
}
onMounted(measure)
onUpdated(measure)

const left = computed(() => Math.max(0, Math.min(props.x - w.value / 2, Math.max(0, props.width - w.value))))
// Above the point; below it when there's no room over it
const top = computed(() => (props.y - h.value - 8 < 0 ? props.y + 12 : props.y - h.value - 8))
</script>

<template>
  <div
    ref="el"
    aria-hidden="true"
    data-chart-tip
    class="pointer-events-none absolute z-10 w-max max-w-60 rounded-xs bg-inverse-surface px-2 py-1 text-body-small text-inverse-on-surface"
    :style="{ left: `${left}px`, top: `${top}px` }"
  >
    <slot />
  </div>
</template>

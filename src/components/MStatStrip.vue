<script lang="ts">
import type { InjectionKey } from 'vue'
/** Set by the strip: whether all its numbers are loading */
export const STAT_STRIP_KEY: InjectionKey<{ loading: () => boolean }> = Symbol('m3-stat-strip')
</script>

<script setup lang="ts">
/**
 * A few numbers side by side in one low, connected strip (72px): large corners outside, small ones between the
 * pieces. They sit in one row while they fit and rearrange by themselves by the strip's own width, down to two
 * columns. For one number that stands out, MHeroStat; for cards with a trend, MStatCard. Not an M3 spec component: it
 * follows the connected button group's corners.
 *
 * @slot default The numbers, as MStatStripItem
 */
import { onBeforeUnmount, onMounted, onUpdated, provide, ref } from 'vue'

const props = withDefaults(defineProps<{
  /** The narrowest a piece gets before the strip takes fewer columns, px */
  minItemWidth?: number
  /** Placeholders in every piece (each takes its own `loading` too) */
  loading?: boolean
  /** Its name for screen readers ("Traffic today") */
  label?: string
}>(), { minItemWidth: 176 })

provide(STAT_STRIP_KEY, { loading: () => !!props.loading })

const GAP = 2
const root = ref<HTMLElement>()
/** 0: a single row */
const columns = ref(0)
function arrange() {
  const el = root.value
  if (!el) return
  const n = el.children.length
  const fits = Math.floor((el.clientWidth + GAP) / (props.minItemWidth + GAP))
  // Three or four columns only when they leave no holes; two always work (a last odd one takes the whole row)
  columns.value = !el.clientWidth || n <= fits ? 0 : [4, 3].find((c) => c <= fits && n % c === 0) ?? 2
}
let ro: ResizeObserver | undefined
onMounted(() => {
  arrange()
  ro = new ResizeObserver(arrange)
  ro.observe(root.value!)
})
onUpdated(arrange)
onBeforeUnmount(() => ro?.disconnect())
</script>

<template>
  <div ref="root" class="m3-stat-strip" role="group" :aria-label="label" :data-columns="columns || undefined">
    <slot />
  </div>
</template>

<style>
@layer base {
  .m3-stat-strip {
    display: grid;
    gap: 2px;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
  }
  .m3-stat-strip[data-columns] { grid-auto-flow: row; }
  .m3-stat-strip[data-columns='2'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .m3-stat-strip[data-columns='3'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .m3-stat-strip[data-columns='4'] { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
/* The strip's own corners, on whichever pieces hold them */
.m3-stat-strip:not([data-columns]) > :first-child {
  --m3-stat-ss: 24px;
  --m3-stat-es: 24px;
}
.m3-stat-strip:not([data-columns]) > :last-child {
  --m3-stat-se: 24px;
  --m3-stat-ee: 24px;
}
.m3-stat-strip[data-columns] > :first-child { --m3-stat-ss: 24px; }
.m3-stat-strip[data-columns] > :last-child { --m3-stat-ee: 24px; }
.m3-stat-strip[data-columns='2'] > :nth-child(2),
.m3-stat-strip[data-columns='3'] > :nth-child(3),
.m3-stat-strip[data-columns='4'] > :nth-child(4) { --m3-stat-se: 24px; }
.m3-stat-strip[data-columns='2'] > :nth-last-child(2):nth-child(odd),
.m3-stat-strip[data-columns='3'] > :nth-last-child(3),
.m3-stat-strip[data-columns='4'] > :nth-last-child(4) { --m3-stat-es: 24px; }
.m3-stat-strip[data-columns='2'] > :last-child:nth-child(odd) {
  --m3-stat-es: 24px;
  grid-column: 1 / -1;
}
</style>

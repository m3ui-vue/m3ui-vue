<script setup lang="ts">
/**
 * The summary statistics of a sample at a glance (the `/math` entry): count, mean, median, mode, standard deviation,
 * quartiles, min and max (or any of `statsSummary`'s keys, in the order you list them), formatted with
 * `Intl.NumberFormat` in the app's language. Tiles in a grid that fits its width, or label–value rows. Built as a
 * description list. Not an M3 component.
 *
 * @slot stat One statistic, drawn your way: `{ stat, label, value, text }` (`stat` its key: `mean`, `sd`…; `value` the
 *   number, or the modes' array; `text` it formatted)
 */
import { computed } from 'vue'
import { useLocale, type M3Locale } from '../composables/useLocale'
import { statsSummary, type StatKey, type StatsSummary } from '../composables/stats'

const props = withDefaults(
  defineProps<{
    /** The sample; non-finite values are ignored */
    data: number[]
    /** Which statistics to show, in order */
    stats?: StatKey[]
    /** Tiles in a grid that fits the width, or label–value rows */
    variant?: 'grid' | 'list'
    /** Intl.NumberFormat options for the values (the count always shows as a whole number) */
    format?: Intl.NumberFormatOptions
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Your own labels for some statistics (`{ sd: 'σ' }`) */
    labels?: Partial<Record<StatKey, string>>
  }>(),
  { stats: () => ['n', 'mean', 'median', 'mode', 'sd', 'min', 'q1', 'q3', 'max'], variant: 'grid' },
)

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const summary = computed<StatsSummary>(() => statsSummary(props.data))

const LABEL: Record<StatKey, keyof M3Locale> = {
  n: 'statsCount',
  sum: 'statsSum',
  mean: 'statsMean',
  median: 'statsMedian',
  mode: 'statsMode',
  variance: 'statsVariance',
  sd: 'statsSd',
  min: 'statsMin',
  max: 'statsMax',
  range: 'statsRange',
  q1: 'statsQ1',
  q3: 'statsQ3',
  iqr: 'statsIqr',
}

const numberFormat = computed(() => new Intl.NumberFormat(lang.value, props.format ?? { maximumFractionDigits: 2 }))
const countFormat = computed(() => new Intl.NumberFormat(lang.value, { maximumFractionDigits: 0 }))
const fmt = (v: number) => (Number.isFinite(v) ? numberFormat.value.format(v) : '—')

const items = computed(() =>
  props.stats.map((key) => {
    const value = summary.value[key]
    let text: string
    if (key === 'n') text = countFormat.value.format(value as number)
    else if (key === 'mode') {
      const modes = value as number[]
      text = !summary.value.n ? '—' : modes.length ? modes.map(fmt).join(', ') : t.statsNoMode
    } else text = fmt(value as number)
    return { key, label: props.labels?.[key] ?? (t[LABEL[key]] as string), value, text }
  }),
)
</script>

<template>
  <dl
    class="m3-stats-summary"
    :class="variant === 'list' ? 'flex flex-col divide-y divide-outline-variant' : 'grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2'"
  >
    <div
      v-for="item in items"
      :key="item.key"
      :data-stat="item.key"
      :class="variant === 'list' ? 'flex items-baseline justify-between gap-4 py-2' : 'flex min-w-0 flex-col gap-0.5 rounded-md bg-surface-container-low px-3 py-2.5'"
    >
      <dt class="truncate text-label-medium text-on-surface-variant">{{ item.label }}</dt>
      <dd
        class="tabular-nums text-on-surface"
        :class="variant === 'list' ? 'text-body-large font-medium' : 'truncate text-title-large font-medium'"
        :title="variant === 'grid' ? item.text : undefined"
      >
        <slot name="stat" :stat="item.key" :label="item.label" :value="item.value" :text="item.text">{{ item.text }}</slot>
      </dd>
    </div>
  </dl>
</template>

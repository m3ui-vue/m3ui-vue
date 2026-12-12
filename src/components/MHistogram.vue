<script setup lang="ts">
/**
 * A histogram of a sample, drawn as SVG with no chart library (the `/math` entry): bins picked by a rule (`auto`,
 * Sturges, Scott, Freedman–Diaconis), a count or explicit edges; bars as counts, percents or a density; an optional
 * normal curve fitted to the sample and mean / median markers. Hovering or the arrow keys show a bin's range and
 * count; screen readers get the bins as a list. It fills its box (240px tall by default; size it with classes) and
 * springs the bars to new data. Axes stay left to right in right-to-left pages, like other charts. Not an M3
 * component.
 *
 * @slot tooltip The hovered bin's tooltip, drawn your way: `{ bin, index, value, range }` (`value` in the chosen
 *   `measure`, `range` the formatted "from – to")
 * @event hover The bin under the pointer or the keyboard focus (`bin`, `index`), or null when it leaves
 * @event select A bin was clicked or chosen with Enter: `(bin, index)`
 */
import { computed, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { colorOf } from '../composables/_colorRole'
import { useContentBox } from '../composables/_useContentBox'
import { useSpring, DEFAULT_SPATIAL } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'
import { labelWidth, linearAxis, stepDecimals } from '../composables/_chartAxis'
import { histogram, normalPdf, statsSummary, type HistogramBin, type HistogramBinning } from '../composables/stats'

const props = withDefaults(
  defineProps<{
    /** The sample; non-finite values are ignored */
    data: number[]
    /**
     * A bin count, explicit edges (`[0, 10, 20, 50]`, n + 1 numbers for n bins) or a rule: `auto` (NumPy's default),
     * `sturges`, `scott`, `fd` (Freedman–Diaconis)
     */
    bins?: HistogramBinning
    /** Start of the first bin (otherwise the data's min, rounded to the bin width) */
    min?: number
    /** End of the last bin (otherwise the data's max, rounded) */
    max?: number
    /** Round the bin edges to 1, 2 or 5 × 10ⁿ (ignored with explicit edges) */
    nice?: boolean
    /** What the bars measure: how many values, their percent of the sample, or a density (the areas add up to 1) */
    measure?: 'count' | 'percent' | 'density'
    /** Bar color: an M3 role (`primary`, `tertiary`…) or any CSS color */
    color?: string
    /** Draw the normal curve with the sample's mean and standard deviation, in the bars' units */
    normalCurve?: boolean
    /** The normal curve's color */
    curveColor?: string
    /** A dashed line at the mean */
    showMean?: boolean
    /** A dashed line at the median */
    showMedian?: boolean
    /** Value labels under the bars and on the left */
    axes?: boolean
    /** Horizontal grid lines at the value ticks */
    grid?: boolean
    /** Gap between bars, px */
    gap?: number
    /** Intl.NumberFormat options for the bin edges (axis and tooltip) */
    format?: Intl.NumberFormatOptions
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Hover and keyboard tooltips, `hover` / `select` events */
    interactive?: boolean
    /** Accessible name; defaults to "Histogram of {n} values" in the app's language */
    label?: string
    /** Spring the bars to new data; false (or reduced motion) jumps */
    animate?: boolean
  }>(),
  {
    bins: 'auto',
    nice: true,
    measure: 'count',
    color: 'primary',
    curveColor: 'tertiary',
    axes: true,
    grid: true,
    gap: 2,
    interactive: true,
    animate: true,
  },
)

const emit = defineEmits<{
  hover: [bin: HistogramBin | null, index: number | null]
  select: [bin: HistogramBin, index: number]
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)

const root = ref<HTMLElement>()
const { width: W, height: H } = useContentBox(root, { width: 320, height: 240 })

const summary = computed(() => statsSummary(props.data))
const bins = computed(() => histogram(props.data, { bins: props.bins, min: props.min, max: props.max, nice: props.nice }))
const valueOf = (b: HistogramBin) => (props.measure === 'density' ? b.density : props.measure === 'percent' ? b.fraction : b.count)

// The normal curve in the bars' units: a density, or density × width (× n for counts) with the mean bin width
const curveFactor = computed(() => {
  const b = bins.value
  if (!b.length) return 1
  const w = (b[b.length - 1]!.x1 - b[0]!.x0) / b.length
  return props.measure === 'density' ? 1 : props.measure === 'percent' ? w : w * summary.value.n
})
const showCurve = computed(() => props.normalCurve && summary.value.n > 1 && summary.value.sd > 0)
const curvePeak = computed(() => (showCurve.value ? normalPdf(summary.value.mean, summary.value.mean, summary.value.sd) * curveFactor.value : 0))

const yAxis = computed(() => {
  const top = Math.max(0, ...bins.value.map(valueOf), curvePeak.value)
  return linearAxis(0, top || 1, 4, props.measure === 'count')
})

// Bar heights as thousandths of the axis: what springs when the data changes
const targets = computed(() => bins.value.map((b) => (valueOf(b) / yAxis.value.hi) * 1000))
const shown = ref<number[]>([...targets.value])
const { snap } = useSpring(() => targets.value, (v) => (shown.value = [...v]), DEFAULT_SPATIAL)
watch(targets, () => {
  if (!props.animate || shouldReduceMotion()) snap()
})

// ─── Formatting ─────────────────────────────────────────────────────────────────────────────────────────────────
const xFormat = computed(() => {
  if (props.format) return new Intl.NumberFormat(lang.value, props.format)
  const widths = bins.value.map((b) => b.x1 - b.x0).filter((w) => w > 0)
  const step = widths.length ? Math.min(...widths) : 1
  return new Intl.NumberFormat(lang.value, { maximumFractionDigits: stepDecimals(step) })
})
const fmtX = (v: number) => xFormat.value.format(v)
const yFormat = computed(() => {
  if (props.measure === 'percent') return new Intl.NumberFormat(lang.value, { style: 'percent', maximumFractionDigits: stepDecimals(yAxis.value.step * 100) })
  if (props.measure === 'density') return new Intl.NumberFormat(lang.value, { maximumSignificantDigits: 3 })
  return new Intl.NumberFormat(lang.value, { maximumFractionDigits: 0 })
})
const fmtY = (v: number) => yFormat.value.format(v)
const percentFormat = computed(() => new Intl.NumberFormat(lang.value, { style: 'percent', maximumFractionDigits: 1 }))
const densityFormat = computed(() => new Intl.NumberFormat(lang.value, { maximumSignificantDigits: 3 }))

// ─── Geometry ───────────────────────────────────────────────────────────────────────────────────────────────────
const PAD_END = 8
const top = computed(() => (props.showMean || props.showMedian ? 20 : 8))
const left = computed(() => (props.axes ? Math.max(...yAxis.value.ticks.map((v) => labelWidth(fmtY(v)))) + 8 : 0))
const bottom = computed(() => (props.axes ? 22 : 0))
const plotW = computed(() => Math.max(1, W.value - left.value - PAD_END))
const plotH = computed(() => Math.max(1, H.value - top.value - bottom.value))
const xLo = computed(() => bins.value[0]?.x0 ?? 0)
const xHi = computed(() => bins.value[bins.value.length - 1]?.x1 ?? 1)
const sx = (v: number) => left.value + ((v - xLo.value) / (xHi.value - xLo.value || 1)) * plotW.value
const sy = (v: number) => top.value + plotH.value - (v / yAxis.value.hi) * plotH.value
const baseY = computed(() => top.value + plotH.value)

const bars = computed(() =>
  bins.value.map((b, i) => {
    const x = sx(b.x0) + props.gap / 2
    const w = Math.max(1, sx(b.x1) - sx(b.x0) - props.gap)
    const h = Math.max(0, ((shown.value[i] ?? 0) / 1000) * plotH.value)
    return { x, w, h, y: baseY.value - h, d: barPath(x, baseY.value - h, w, h) }
  }),
)

/** A bar with rounded top corners (M3 data viz shape), square at the baseline */
function barPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return ''
  const r = Math.min(4, w / 2, h)
  const f = (n: number) => n.toFixed(2)
  return `M${f(x)},${f(y + h)}V${f(y + r)}Q${f(x)},${f(y)} ${f(x + r)},${f(y)}H${f(x + w - r)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}V${f(y + h)}Z`
}

const xTicks = computed(() => {
  const b = bins.value
  if (!b.length || !props.axes) return []
  const edges = [b[0]!.x0, ...b.map((x) => x.x1)]
  const widest = Math.max(...edges.map((e) => labelWidth(fmtX(e))))
  const every = Math.max(1, Math.ceil((widest + 8) / (plotW.value / b.length)))
  return edges.filter((_, i) => i % every === 0).map((v) => ({ v, x: sx(v), text: fmtX(v) }))
})

const curvePath = computed(() => {
  if (!showCurve.value) return ''
  const { mean, sd } = summary.value
  const steps = 72
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const v = xLo.value + ((xHi.value - xLo.value) * i) / steps
    const y = Math.max(top.value - 4, sy(normalPdf(v, mean, sd) * curveFactor.value))
    d += `${i ? 'L' : 'M'}${sx(v).toFixed(2)},${y.toFixed(2)}`
  }
  return d
})

const markers = computed(() => {
  const out: { key: string; x: number; text: string; anchor: 'start' | 'middle' | 'end'; dx: number }[] = []
  const inside = (v: number) => Number.isFinite(v) && v >= xLo.value && v <= xHi.value
  if (props.showMean && inside(summary.value.mean)) out.push({ key: 'mean', x: sx(summary.value.mean), text: t.statsMean, anchor: 'middle', dx: 0 })
  if (props.showMedian && inside(summary.value.median)) out.push({ key: 'median', x: sx(summary.value.median), text: t.statsMedian, anchor: 'middle', dx: 0 })
  // Mean and median close together: their centered labels would print over each other, so each one leans away
  if (out.length === 2 && Math.abs(out[0].x - out[1].x) < 64) {
    const [a, b] = out[0].x <= out[1].x ? [out[0], out[1]] : [out[1], out[0]]
    Object.assign(a, { anchor: 'end', dx: -4 })
    Object.assign(b, { anchor: 'start', dx: 4 })
  }
  return out
})

const fill = computed(() => colorOf(props.color) ?? 'var(--color-primary)')
const curveStroke = computed(() => colorOf(props.curveColor) ?? 'var(--color-tertiary)')

// ─── Interaction ────────────────────────────────────────────────────────────────────────────────────────────────
const active = ref<number | null>(null)
function setActive(i: number | null) {
  if (i === active.value) return
  active.value = i
  emit('hover', i === null ? null : bins.value[i]!, i)
}
watch(bins, (b) => {
  if (active.value !== null && active.value >= b.length) setActive(null)
})

function binAt(clientX: number): number | null {
  if (!root.value) return null
  const r = root.value.getBoundingClientRect()
  const pl = parseFloat(getComputedStyle(root.value).paddingLeft) || 0
  const px = clientX - r.left - pl
  const i = bins.value.findIndex((b) => px >= sx(b.x0) && px < sx(b.x1))
  return i < 0 ? null : i
}
function onMove(e: PointerEvent) {
  if (props.interactive) setActive(binAt(e.clientX))
}
function onLeave() {
  if (props.interactive && document.activeElement !== root.value) setActive(null)
}
function onClick(e: MouseEvent) {
  if (!props.interactive) return
  const i = binAt(e.clientX)
  if (i !== null) emit('select', bins.value[i]!, i)
}
function onKey(e: KeyboardEvent) {
  const n = bins.value.length
  if (!props.interactive || !n) return
  const cur = active.value
  let next: number | null = cur
  if (e.key === 'ArrowRight') next = cur === null ? 0 : Math.min(n - 1, cur + 1)
  else if (e.key === 'ArrowLeft') next = cur === null ? n - 1 : Math.max(0, cur - 1)
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = n - 1
  else if (e.key === 'Escape' && cur !== null) next = null
  else if ((e.key === 'Enter' || e.key === ' ') && cur !== null) {
    e.preventDefault()
    emit('select', bins.value[cur]!, cur)
    return
  } else return
  e.preventDefault()
  setActive(next)
}

const rangeText = (b: HistogramBin) => `${fmtX(b.x0)} – ${fmtX(b.x1)}`
const binText = (b: HistogramBin) =>
  t.histogramBin.replace('{from}', fmtX(b.x0)).replace('{to}', fmtX(b.x1)).replace('{count}', `${b.count} (${percentFormat.value.format(b.fraction)})`)
const activeBin = computed(() => (active.value === null ? null : (bins.value[active.value] ?? null)))
const tooltipPos = computed(() => {
  const i = active.value
  if (i === null || !bars.value[i]) return null
  const bar = bars.value[i]!
  return { left: Math.min(Math.max(bar.x + bar.w / 2, 64), W.value - 64), top: Math.max(bar.y - 8, 44) }
})
const ariaLabel = computed(() => props.label ?? t.histogramLabel.replace('{n}', String(summary.value.n)))
</script>

<template>
  <div
    ref="root"
    class="m3-histogram rounded-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-secondary"
    role="group"
    :aria-label="ariaLabel"
    :tabindex="interactive && bins.length ? 0 : undefined"
    @pointermove="onMove"
    @pointerleave="onLeave"
    @click="onClick"
    @keydown="onKey"
    @blur="setActive(null)"
  >
    <svg class="block overflow-visible select-none" :width="W" :height="H" :viewBox="`0 0 ${W} ${H}`" aria-hidden="true">
      <template v-if="bins.length">
        <g v-if="grid">
          <line
            v-for="v in yAxis.ticks"
            :key="'g' + v"
            :x1="left"
            :x2="left + plotW"
            :y1="sy(v)"
            :y2="sy(v)"
            stroke="var(--color-outline-variant)"
            stroke-width="1"
            :stroke-dasharray="v === 0 ? undefined : '2 3'"
          />
        </g>
        <g v-if="axes" class="fill-on-surface-variant text-label-small tabular-nums">
          <text v-for="v in yAxis.ticks" :key="'y' + v" :x="left - 8" :y="sy(v)" text-anchor="end" dominant-baseline="middle">{{ fmtY(v) }}</text>
          <text v-for="tk in xTicks" :key="'x' + tk.v" :x="tk.x" :y="baseY + 16" text-anchor="middle">{{ tk.text }}</text>
        </g>
        <path
          v-for="(b, i) in bars"
          :key="i"
          :d="b.d"
          :fill="fill"
          :opacity="active === null || active === i ? 1 : 0.5"
          data-histogram-bar
          class="transition-opacity duration-150"
        />
        <path v-if="curvePath" :d="curvePath" fill="none" :stroke="curveStroke" stroke-width="2" stroke-linejoin="round" data-histogram-curve />
        <g v-for="m in markers" :key="m.key" :data-histogram-marker="m.key">
          <line :x1="m.x" :x2="m.x" :y1="top" :y2="baseY" stroke="var(--color-on-surface)" stroke-width="1.5" stroke-dasharray="4 3" />
          <text :x="m.x + m.dx" :y="top - 6" :text-anchor="m.anchor" class="fill-on-surface text-label-small">{{ m.text }}</text>
        </g>
      </template>
      <text v-else :x="W / 2" :y="H / 2" text-anchor="middle" dominant-baseline="middle" class="fill-on-surface-variant text-body-medium">
        {{ t.statsNoData }}
      </text>
    </svg>

    <div
      v-if="interactive && activeBin && tooltipPos"
      class="pointer-events-none absolute z-[1] -translate-x-1/2 -translate-y-full"
      :style="{ left: `${tooltipPos.left}px`, top: `${tooltipPos.top}px` }"
      data-histogram-tooltip
    >
      <slot name="tooltip" :bin="activeBin" :index="active!" :value="valueOf(activeBin)" :range="rangeText(activeBin)">
        <div class="whitespace-nowrap rounded-xs bg-inverse-surface px-2 py-1 text-body-small text-inverse-on-surface shadow-elevation-2">
          <div class="font-medium tabular-nums">{{ rangeText(activeBin) }}</div>
          <div class="tabular-nums">
            {{ t.statsCount }}: {{ activeBin.count }} · {{ percentFormat.format(activeBin.fraction) }}
            <template v-if="measure === 'density'"> · {{ t.statsDensity }}: {{ densityFormat.format(activeBin.density) }}</template>
          </div>
        </div>
      </slot>
    </div>

    <ul class="sr-only">
      <li v-for="(b, i) in bins" :key="i">{{ binText(b) }}</li>
    </ul>
    <span class="sr-only" aria-live="polite">{{ activeBin ? binText(activeBin) : '' }}</span>
  </div>
</template>

<style>
/* Defaults in the base layer so a size class on the component wins (see MShape). */
@layer base {
  .m3-histogram {
    display: block;
    position: relative;
    height: 15rem;
  }
}
</style>

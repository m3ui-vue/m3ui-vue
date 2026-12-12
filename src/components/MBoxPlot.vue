<script lang="ts">
/** One box of an MBoxPlot */
export interface BoxPlotGroup {
  /** The name under (or beside) its box */
  label: string
  /** The sample; non-finite values are ignored */
  data: number[]
  /** This box's color: an M3 role or any CSS color (otherwise the plot's `color`) */
  color?: string
}
</script>

<script setup lang="ts">
/**
 * Box-and-whisker plots of one or several samples, drawn as SVG with no chart library (the `/math` entry): the box
 * spans the quartiles with the median across it, whiskers reach the farthest values within 1.5 × IQR (Tukey, or
 * `whisker` for another factor or the min and max), the values beyond them are drawn as outliers, and a marker shows
 * the mean. Vertical or horizontal. Hovering or the arrow keys show a box's numbers; screen readers get them as a
 * list. It fills its box (240px tall by default; size it with classes) and springs to new data. Axes stay left to
 * right in right-to-left pages, like other charts. Not an M3 component.
 *
 * @slot tooltip The hovered box's tooltip, drawn your way: `{ group, stats, index }` (`stats` from `boxPlotStats`)
 * @event hover The box under the pointer or the keyboard focus (`group`, `index`), or null when it leaves
 * @event select A box was clicked or chosen with Enter: `(group, index)`
 */
import { computed, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { colorOf, isColorRole } from '../composables/_colorRole'
import { useContentBox } from '../composables/_useContentBox'
import { useSpring, DEFAULT_SPATIAL } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'
import { labelWidth, linearAxis, stepDecimals } from '../composables/_chartAxis'
import { boxPlotStats, type BoxPlotStats } from '../composables/stats'

const props = withDefaults(
  defineProps<{
    /** One sample (a single box) or several labeled groups */
    data: number[] | BoxPlotGroup[]
    /** Boxes standing up (values on the vertical axis) or lying down */
    orientation?: 'vertical' | 'horizontal'
    /** Tukey's factor for the whiskers (1.5), or `minmax` to reach the extremes with no outliers */
    whisker?: number | 'minmax'
    /** A marker at the mean */
    showMean?: boolean
    /** Draw the values beyond the whiskers */
    showOutliers?: boolean
    /** Box color: an M3 role (`primary`, `tertiary`…) or any CSS color; groups can set their own */
    color?: string
    /** Fix the start of the value axis */
    min?: number
    /** Fix the end of the value axis */
    max?: number
    /** Value and group labels */
    axes?: boolean
    /** Grid lines at the value ticks */
    grid?: boolean
    /** A box's thickness, as a fraction of the space each group gets */
    boxWidth?: number
    /** Intl.NumberFormat options for the values (axis and tooltip) */
    format?: Intl.NumberFormatOptions
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Hover and keyboard tooltips, `hover` / `select` events */
    interactive?: boolean
    /** Accessible name; defaults to "Box plot" in the app's language */
    label?: string
    /** Spring the boxes to new data; false (or reduced motion) jumps */
    animate?: boolean
  }>(),
  {
    orientation: 'vertical',
    whisker: 1.5,
    showMean: true,
    showOutliers: true,
    color: 'primary',
    axes: true,
    grid: true,
    boxWidth: 0.5,
    interactive: true,
    animate: true,
  },
)

const emit = defineEmits<{
  hover: [group: BoxPlotGroup | null, index: number | null]
  select: [group: BoxPlotGroup, index: number]
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const root = ref<HTMLElement>()
const { width: W, height: H } = useContentBox(root, { width: 320, height: 240 })
const vertical = computed(() => props.orientation !== 'horizontal')

const groups = computed<BoxPlotGroup[]>(() => {
  const d = props.data as unknown[]
  if (!d.length || typeof d[0] === 'number' || d[0] == null) return [{ label: '', data: d as number[] }]
  return d as BoxPlotGroup[]
})
const stats = computed(() => groups.value.map((g) => boxPlotStats(g.data, props.whisker)))
const hasLabels = computed(() => groups.value.some((g) => g.label))

const axis = computed(() => {
  let lo = Infinity
  let hi = -Infinity
  for (const s of stats.value) {
    if (!s.n) continue
    const out = props.showOutliers ? s.outliers : []
    lo = Math.min(lo, s.lowerWhisker, ...out)
    hi = Math.max(hi, s.upperWhisker, ...out)
  }
  if (lo === Infinity) {
    lo = 0
    hi = 1
  }
  const a = linearAxis(props.min ?? lo, props.max ?? hi, vertical.value ? 4 : 5)
  return { ...a, lo: props.min ?? a.lo, hi: props.max ?? a.hi, ticks: a.ticks.filter((v) => v >= (props.min ?? -Infinity) && v <= (props.max ?? Infinity)) }
})
const frac = (v: number) => (v - axis.value.lo) / (axis.value.hi - axis.value.lo || 1)

// [lowerWhisker, q1, median, q3, upperWhisker, mean] per group as thousandths of the axis: what springs
const targets = computed(() =>
  stats.value.flatMap((s) => (s.n ? [s.lowerWhisker, s.q1, s.median, s.q3, s.upperWhisker, s.mean] : [0, 0, 0, 0, 0, 0]).map((v) => frac(v) * 1000)),
)
const shown = ref<number[]>([...targets.value])
const { snap } = useSpring(() => targets.value, (v) => (shown.value = [...v]), DEFAULT_SPATIAL)
watch(targets, () => {
  if (!props.animate || shouldReduceMotion()) snap()
})

// ─── Formatting ─────────────────────────────────────────────────────────────────────────────────────────────────
const numberFormat = computed(() =>
  new Intl.NumberFormat(lang.value, props.format ?? { maximumFractionDigits: Math.min(4, stepDecimals(axis.value.step) + 1) }),
)
const tickFormat = computed(() => new Intl.NumberFormat(lang.value, props.format ?? { maximumFractionDigits: stepDecimals(axis.value.step) }))
const fmt = (v: number) => (Number.isFinite(v) ? numberFormat.value.format(v) : '—')
const fmtTick = (v: number) => tickFormat.value.format(v)

// ─── Geometry ───────────────────────────────────────────────────────────────────────────────────────────────────
const PAD = 8
const valueLabelW = computed(() => Math.max(...axis.value.ticks.map((v) => labelWidth(fmtTick(v)))))
const groupLabelW = computed(() => Math.max(0, ...groups.value.map((g) => Math.ceil(g.label.length * 7.4))))
const left = computed(() => {
  if (!props.axes) return PAD
  return vertical.value ? valueLabelW.value + 8 : hasLabels.value ? Math.min(groupLabelW.value, W.value * 0.4) + 12 : PAD
})
const bottom = computed(() => (!props.axes ? PAD : vertical.value ? (hasLabels.value ? 24 : PAD) : 22))
const top = computed(() => PAD)
const end = computed(() => (vertical.value ? PAD : Math.max(PAD, valueLabelW.value / 2)))
const plotW = computed(() => Math.max(1, W.value - left.value - end.value))
const plotH = computed(() => Math.max(1, H.value - top.value - bottom.value))
const n = computed(() => groups.value.length)
const slot = computed(() => (vertical.value ? plotW.value : plotH.value) / Math.max(1, n.value))
const catPx = (i: number) => (vertical.value ? left.value : top.value) + (i + 0.5) * slot.value
const valPx = (f: number) => (vertical.value ? top.value + plotH.value - f * plotH.value : left.value + f * plotW.value)
/** A point from (category px, value fraction) */
const pt = (c: number, f: number): [number, number] => (vertical.value ? [c, valPx(f)] : [valPx(f), c])

const fillFor = (c: string) => {
  const r = c.trim()
  if (/^(primary|secondary|tertiary|error|success|warning|info)$/.test(r)) return `var(--color-${r}-container)`
  return `color-mix(in srgb, ${isColorRole(r) ? `var(--color-${r})` : r} 24%, transparent)`
}

const boxes = computed(() =>
  groups.value.map((g, i) => {
    const s = stats.value[i]!
    const color = g.color ?? props.color
    const [lw, q1, med, q3, uw, mean] = shown.value.slice(i * 6, i * 6 + 6).map((v) => v / 1000)
    const c = catPx(i)
    const half = (slot.value * Math.min(1, Math.max(0.05, props.boxWidth))) / 2
    const cap = half * 0.5
    const [ax, ay] = pt(c - half, q1!)
    const [bx, by] = pt(c + half, q3!)
    const line = (a: [number, number], b: [number, number]) => ({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] })
    return {
      key: i,
      empty: !s.n,
      stroke: colorOf(color) ?? 'var(--color-primary)',
      fill: fillFor(color),
      box: { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) },
      median: line(pt(c - half, med!), pt(c + half, med!)),
      whiskers: [line(pt(c, lw!), pt(c, q1!)), line(pt(c, q3!), pt(c, uw!))],
      caps: [line(pt(c - cap, lw!), pt(c + cap, lw!)), line(pt(c - cap, uw!), pt(c + cap, uw!))],
      mean: pt(c, mean!),
      outliers: props.showOutliers ? s.outliers.map((v) => pt(c, frac(v))) : [],
    }
  }),
)

const ticks = computed(() =>
  props.axes || props.grid ? axis.value.ticks.map((v) => ({ v, p: valPx(frac(v)), text: fmtTick(v) })) : [],
)

// ─── Interaction ────────────────────────────────────────────────────────────────────────────────────────────────
const active = ref<number | null>(null)
function setActive(i: number | null) {
  if (i === active.value) return
  active.value = i
  emit('hover', i === null ? null : groups.value[i]!, i)
}
watch(groups, (g) => {
  if (active.value !== null && active.value >= g.length) setActive(null)
})
function groupAt(e: MouseEvent): number | null {
  if (!root.value) return null
  const r = root.value.getBoundingClientRect()
  const cs = getComputedStyle(root.value)
  const p = vertical.value ? e.clientX - r.left - (parseFloat(cs.paddingLeft) || 0) : e.clientY - r.top - (parseFloat(cs.paddingTop) || 0)
  const start = vertical.value ? left.value : top.value
  const i = Math.floor((p - start) / slot.value)
  return i >= 0 && i < n.value && stats.value[i]!.n ? i : null
}
function onMove(e: PointerEvent) {
  if (props.interactive) setActive(groupAt(e))
}
function onLeave() {
  if (props.interactive && document.activeElement !== root.value) setActive(null)
}
function onClick(e: MouseEvent) {
  if (!props.interactive) return
  const i = groupAt(e)
  if (i !== null) emit('select', groups.value[i]!, i)
}
function onKey(e: KeyboardEvent) {
  if (!props.interactive || !n.value) return
  const cur = active.value
  const fwd = vertical.value ? 'ArrowRight' : 'ArrowDown'
  const back = vertical.value ? 'ArrowLeft' : 'ArrowUp'
  let next: number | null = cur
  if (e.key === fwd) next = cur === null ? 0 : Math.min(n.value - 1, cur + 1)
  else if (e.key === back) next = cur === null ? n.value - 1 : Math.max(0, cur - 1)
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = n.value - 1
  else if (e.key === 'Escape' && cur !== null) next = null
  else if ((e.key === 'Enter' || e.key === ' ') && cur !== null) {
    e.preventDefault()
    emit('select', groups.value[cur]!, cur)
    return
  } else return
  e.preventDefault()
  setActive(next)
}

function rows(s: BoxPlotStats) {
  return [
    [t.boxPlotUpperWhisker, fmt(s.upperWhisker)],
    [t.statsQ3, fmt(s.q3)],
    [t.statsMedian, fmt(s.median)],
    [t.statsQ1, fmt(s.q1)],
    [t.boxPlotLowerWhisker, fmt(s.lowerWhisker)],
    [t.statsMean, fmt(s.mean)],
    [t.statsCount, String(s.n)],
    ...(s.outliers.length ? [[t.statsOutlier, s.outliers.map(fmt).join(', ')]] : []),
  ] as [string, string][]
}
const describe = (i: number) => {
  const s = stats.value[i]!
  const g = groups.value[i]!
  return `${g.label ? `${g.label}: ` : ''}${s.n ? rows(s).map(([k, v]) => `${k} ${v}`).join(', ') : t.statsNoData}`
}
const activeStats = computed(() => (active.value === null ? null : stats.value[active.value] ?? null))
const tooltipPos = computed(() => {
  const i = active.value
  if (i === null || !boxes.value[i]) return null
  const b = boxes.value[i]!.box
  if (vertical.value) return { left: Math.min(Math.max(b.x + b.w / 2, 80), W.value - 80), top: Math.max(b.y - 8, 8), below: false }
  return { left: Math.min(Math.max(b.x + b.w / 2, 80), W.value - 80), top: b.y + b.h + 8, below: true }
})
const ariaLabel = computed(() => props.label ?? t.boxPlotLabel)
</script>

<template>
  <div
    ref="root"
    class="m3-box-plot rounded-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-secondary"
    role="group"
    :aria-label="ariaLabel"
    :tabindex="interactive ? 0 : undefined"
    @pointermove="onMove"
    @pointerleave="onLeave"
    @click="onClick"
    @keydown="onKey"
    @blur="setActive(null)"
  >
    <svg class="block overflow-visible select-none" :width="W" :height="H" :viewBox="`0 0 ${W} ${H}`" aria-hidden="true">
      <g v-if="grid">
        <line
          v-for="tk in ticks"
          :key="'g' + tk.v"
          :x1="vertical ? left : tk.p"
          :x2="vertical ? left + plotW : tk.p"
          :y1="vertical ? tk.p : top"
          :y2="vertical ? tk.p : top + plotH"
          stroke="var(--color-outline-variant)"
          stroke-width="1"
          stroke-dasharray="2 3"
        />
      </g>
      <g v-if="axes" class="fill-on-surface-variant text-label-small tabular-nums">
        <template v-if="vertical">
          <text v-for="tk in ticks" :key="'v' + tk.v" :x="left - 8" :y="tk.p" text-anchor="end" dominant-baseline="middle">{{ tk.text }}</text>
        </template>
        <template v-else>
          <text v-for="tk in ticks" :key="'v' + tk.v" :x="tk.p" :y="top + plotH + 16" text-anchor="middle">{{ tk.text }}</text>
        </template>
      </g>
      <g v-if="axes && hasLabels" class="fill-on-surface text-label-medium">
        <template v-for="(g, i) in groups" :key="'l' + i">
          <text v-if="vertical" :x="catPx(i)" :y="top + plotH + 18" text-anchor="middle">{{ g.label }}</text>
          <text v-else :x="left - 12" :y="catPx(i)" text-anchor="end" dominant-baseline="middle">{{ g.label }}</text>
        </template>
      </g>

      <g
        v-for="b in boxes"
        :key="b.key"
        data-box
        :opacity="active === null || active === b.key ? 1 : 0.5"
        class="transition-opacity duration-150"
      >
        <template v-if="!b.empty">
          <line v-for="(w, j) in b.whiskers" :key="'w' + j" v-bind="w" :stroke="b.stroke" stroke-width="1.5" />
          <line v-for="(c, j) in b.caps" :key="'c' + j" v-bind="c" :stroke="b.stroke" stroke-width="1.5" stroke-linecap="round" />
          <rect :x="b.box.x" :y="b.box.y" :width="b.box.w" :height="Math.max(1, b.box.h)" rx="4" :fill="b.fill" :stroke="b.stroke" stroke-width="1.5" />
          <line v-bind="b.median" :stroke="b.stroke" stroke-width="3" stroke-linecap="round" data-box-median />
          <path
            v-if="showMean"
            :d="`M${b.mean[0]},${b.mean[1] - 5}L${b.mean[0] + 5},${b.mean[1]}L${b.mean[0]},${b.mean[1] + 5}L${b.mean[0] - 5},${b.mean[1]}Z`"
            fill="var(--color-surface)"
            :stroke="b.stroke"
            stroke-width="1.5"
            data-box-mean
          />
          <circle
            v-for="(o, j) in b.outliers"
            :key="'o' + j"
            :cx="o[0]"
            :cy="o[1]"
            r="3.5"
            fill="none"
            :stroke="b.stroke"
            stroke-width="1.5"
            data-box-outlier
          />
        </template>
      </g>
    </svg>

    <div
      v-if="interactive && activeStats && tooltipPos && active !== null"
      class="pointer-events-none absolute z-[1] -translate-x-1/2"
      :class="tooltipPos.below ? '' : '-translate-y-full'"
      :style="{ left: `${tooltipPos.left}px`, top: `${tooltipPos.top}px` }"
      data-box-tooltip
    >
      <slot name="tooltip" :group="groups[active]!" :stats="activeStats" :index="active">
        <div class="rounded-xs bg-inverse-surface px-2 py-1.5 text-body-small text-inverse-on-surface shadow-elevation-2">
          <div v-if="groups[active]!.label" class="mb-0.5 font-medium">{{ groups[active]!.label }}</div>
          <div class="grid grid-cols-[auto_auto] gap-x-3 tabular-nums">
            <template v-for="[k, v] in rows(activeStats)" :key="k">
              <span class="opacity-80">{{ k }}</span>
              <span class="max-w-40 truncate text-end">{{ v }}</span>
            </template>
          </div>
        </div>
      </slot>
    </div>

    <ul class="sr-only">
      <li v-for="(g, i) in groups" :key="i">{{ describe(i) }}</li>
    </ul>
    <span class="sr-only" aria-live="polite">{{ active !== null ? describe(active) : '' }}</span>
  </div>
</template>

<style>
/* Defaults in the base layer so a size class on the component wins (see MShape). */
@layer base {
  .m3-box-plot {
    display: block;
    position: relative;
    height: 15rem;
  }
}
</style>

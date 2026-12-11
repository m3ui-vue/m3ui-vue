<script setup lang="ts">
/**
 * MGauge — a value on a scale, for dashboards and engineering UIs: an arc (240° by default), a semicircle speedometer,
 * a full ring, a horizontal or vertical bar (a thermometer with `bulb`), or signal-strength bars. Not an M3 spec
 * component (a plus): it's built from M3's progress indicators, so the indicator, the tonal track, the 4dp gap between
 * them, the round caps and the stop indicator match `MCircleProgressBar` / `MProgressBar`, and colors are M3 roles.
 * Colored `ranges` either tint the indicator by the range the value is in, or split the track into colored segments.
 * Optional needle, major/minor ticks with labels, a formatted value (Intl, the app's language) in the center, and the
 * library's spring (DefaultSpatial of the app's motion scheme) when the value changes; reduced motion jumps.
 * Arcs and needles stay physical in right-to-left pages (like charts); a horizontal bar fills from the start side.
 * Assistive technology gets `role="meter"` with the value, its bounds and a text (value, unit, range label).
 *
 * @slot value Replaces the value text; receives `{ value, displayValue, formatted, fraction, color, range }`
 * @slot label Replaces the label under the value (or above a bar)
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { schemeSpring, useSpring } from '../composables/_useSpring'
import { isRtl, useDocumentRtl } from '../composables/_rtl'
import { wavePath } from '../composables/_wavePath'
import {
  arcPath, gaugeAngles, gaugeColor, gaugeFraction, gaugePieces, minorTickValues, normalizeRanges, polar, rangeAt,
  signalLevel, tickValues, trackColorFor, wavyArcPath, type GaugeRange, type GaugeVariant,
} from '../composables/_gauge'

const props = withDefaults(
  defineProps<{
    /** The value; shown clamped to `min`–`max` on the scale, as it is in the text */
    value: number
    /** Start of the scale */
    min?: number
    /** End of the scale */
    max?: number
    /**
     * `arc` (240°, open at the bottom), `semicircle` (180°, a speedometer), `full` (a ring), `linear` (a bar; with
     * `orientation="vertical"` and `bulb`, a thermometer) or `signal` (signal-strength bars)
     */
    variant?: GaugeVariant
    /** Circular variants: where the scale starts, in degrees clockwise from 12 o'clock (arc −120, semicircle −90, full 0) */
    startAngle?: number
    /** Circular variants: how many degrees the scale sweeps (arc 240, semicircle 180, full 360) */
    sweep?: number
    /** linear: the bar's direction; horizontal fills from the start side (mirrored right to left), vertical from the bottom */
    orientation?: 'horizontal' | 'vertical'
    /** linear: a round bulb at the start that the indicator grows out of, like a thermometer's */
    bulb?: boolean
    /** Colored stretches of the scale: `[{ to: 60, color: 'success' }, { to: 85, color: 'warning' }, { color: 'error' }]` */
    ranges?: GaugeRange[]
    /**
     * How ranges show: `indicator` colors the indicator (and needle) with the range the value is in; `track` splits the
     * scale into colored segments (tonal containers under a filled indicator, the colors themselves with only a needle)
     */
    rangeDisplay?: 'indicator' | 'track'
    /** A filled indicator up to the value, a needle pointing at it, or both. Circular variants only take a needle */
    indicator?: 'fill' | 'needle' | 'both'
    /** Indicator color: an M3 role (`primary`, `success`, `warning`, `info`…) or any CSS color; ranges override it */
    color?: string
    /** Track color: an M3 role or CSS color. Default secondary-container for primary (the M3 token), else the color's container */
    trackColor?: string
    /** Needle color; defaults to the indicator's color at the value */
    needleColor?: string
    /** Major ticks: a number of equal steps (5 → 6 ticks) or the values to mark */
    ticks?: number | number[]
    /** Minor ticks between each pair of major ticks */
    minorTicks?: number
    /** Labels at the major ticks */
    tickLabels?: boolean
    /** Formats a tick label; defaults to the value's `format` with at most one decimal */
    tickFormat?: (value: number) => string
    /** Show the value (in the center, or beside a bar). Default true, false for `signal` */
    showValue?: boolean
    /** Unit after the value ("km/h", "°C", "%") */
    unit?: string
    /** Intl.NumberFormat options for the value; defaults to the value's own decimals */
    format?: Intl.NumberFormatOptions
    /** Formats the value; overrides `format` and `unit` */
    formatValue?: (value: number) => string
    /** BCP-47 language for numbers; defaults to the app's locale */
    locale?: string
    /** What it measures: shown under the value (above a bar) and the meter's accessible name */
    label?: string
    /** Keep `label` as the accessible name only, without showing it */
    hideLabel?: boolean
    /**
     * Circular: the diameter in px (default 200). linear: the bar's length (default 240). signal: the height
     * (default 24). `'fill'` (circular, linear): as wide as its container (a vertical bar: as tall; give it a height)
     */
    size?: number | 'fill'
    /** Stroke width of the indicator and the track, px. Default 7% of the size (circular, at least 4) or 12 (linear); about half that when `wavy` */
    thickness?: number
    /** Space between the indicator, the track and range segments, px (TrackActiveSpace: 4dp) */
    gapSize?: number
    /** Diameter of the stop indicator at the end of the track, px; never wider than `thickness`; 0 hides it (StopSize: 4dp) */
    stopSize?: number
    /** Draw the filled indicator as M3 Expressive's wave */
    wavy?: boolean
    /** wavy: length of one wave, px. Default 4.5 times the thickness (at least 20) */
    wavelength?: number
    /** wavy: how far the wave swings from the track's center line, px. Default 0.6 of the thickness (at least 2) */
    amplitude?: number
    /** signal: how many bars */
    bars?: number
    /** Spring to new values; false (or the system's reduced motion) jumps */
    animate?: boolean
    /** The spring's scheme: the app's (`createM3UI({ motionScheme })`, Standard by default), or pinned. Expressive overshoots */
    motionScheme?: 'app' | 'standard' | 'expressive'
  }>(),
  {
    min: 0,
    max: 100,
    variant: 'arc',
    orientation: 'horizontal',
    rangeDisplay: 'indicator',
    indicator: 'fill',
    color: 'primary',
    minorTicks: 0,
    tickLabels: true,
    showValue: undefined,
    gapSize: 4,
    stopSize: 4,
    bars: 4,
    animate: true,
    motionScheme: 'app',
  },
)

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)

const isCircular = computed(() => props.variant === 'arc' || props.variant === 'semicircle' || props.variant === 'full')
const isLinear = computed(() => props.variant === 'linear')
const isSignal = computed(() => props.variant === 'signal')
const labelShown = computed(() => !!props.label && !props.hideLabel)
const vertical = computed(() => isLinear.value && props.orientation === 'vertical')

// `size="fill"` (circular, linear): the diameter or the bar's length follows the root's own box, measured with a ResizeObserver
const fill = computed(() => props.size === 'fill' && (isLinear.value || isCircular.value))
const measured = ref(0)
const S = computed(() => {
  if (typeof props.size === 'number') return props.size
  if (fill.value && measured.value > 0) return measured.value
  return isCircular.value ? 200 : isSignal.value ? 24 : 240
})
// A wave reads as a wave on a thinner stroke (M3's is 4dp with a 3dp amplitude), so wavy defaults thinner
const th = computed(() =>
  props.thickness ??
  (isCircular.value ? Math.max(4, Math.round(S.value * (props.wavy ? 0.035 : 0.07))) : props.wavy ? 6 : 12),
)
const hasFill = computed(() => props.indicator !== 'needle' || !isCircular.value)
const hasNeedle = computed(() => isCircular.value && props.indicator !== 'fill')
const amp = computed(() => (props.wavy && hasFill.value ? Math.max(0, props.amplitude ?? Math.max(2, Math.round(th.value * 0.6))) : 0))
const wavelength = computed(() => props.wavelength ?? Math.max(20, Math.round(th.value * 4.5)))

// ── Value and its spring ──────────────────────────────────────────────────
const fraction = computed(() => gaugeFraction(props.value, props.min, props.max))
const shown = ref(fraction.value)
// Springs in thousandths, so useSpring's settle threshold is fine-grained enough for the fraction
const { snap } = useSpring(
  () => [fraction.value * 1000],
  ([v]) => { shown.value = v! / 1000 },
  schemeSpring('defaultSpatial', () => props.motionScheme),
)
watch(fraction, () => { if (!props.animate) snap() })

const drawn = computed(() => Math.min(1, Math.max(0, shown.value)))
const settled = computed(() => Math.abs(shown.value - fraction.value) < 1e-4)
const span = computed(() => props.max - props.min)
const displayValue = computed(() => (settled.value ? props.value : props.min + drawn.value * span.value))

const ranges = computed(() => normalizeRanges(props.ranges, props.min, props.max))
const clampedValue = computed(() => Math.min(props.max, Math.max(props.min, props.value)))
const rangeNow = computed(() => rangeAt(ranges.value, Math.min(props.max, Math.max(props.min, displayValue.value))))
const targetRange = computed(() => rangeAt(ranges.value, clampedValue.value))
/** The indicator's color at the value shown: its range's color (rangeDisplay indicator) or `color` */
const activeColor = computed(() => gaugeColor(props.rangeDisplay === 'indicator' && rangeNow.value ? rangeNow.value.color : props.color))
const trackColor = computed(() => (props.trackColor ? gaugeColor(props.trackColor) : trackColorFor(props.color)))
const segmented = computed(() => props.rangeDisplay === 'track' && ranges.value.length > 0)

// ── Formatting ────────────────────────────────────────────────────────────
const decimals = (v: number) => {
  const s = String(v)
  const i = s.indexOf('.')
  return i < 0 || s.includes('e') ? 0 : Math.min(3, s.length - i - 1)
}
const nf = computed(() => {
  const d = decimals(props.value)
  return new Intl.NumberFormat(lang.value, props.format ?? { minimumFractionDigits: d, maximumFractionDigits: d })
})
const fmt = (v: number) => (props.formatValue ? props.formatValue(v) : nf.value.format(v))
const formatted = computed(() => fmt(displayValue.value))
const unitShown = computed(() => (props.formatValue ? '' : props.unit ?? ''))
const tf = computed(() => new Intl.NumberFormat(lang.value, { ...props.format, minimumFractionDigits: 0, maximumFractionDigits: Math.min(props.format?.maximumFractionDigits ?? 1, 1) }))
const tickText = (v: number) => (props.tickFormat ? props.tickFormat(v) : tf.value.format(v))
const valueText = computed(() =>
  [fmt(props.value) + (unitShown.value ? ` ${unitShown.value}` : ''), targetRange.value?.label].filter(Boolean).join(', '),
)
const valueVisible = computed(() => props.showValue ?? !isSignal.value)

// ── Ticks ─────────────────────────────────────────────────────────────────
const majors = computed(() => tickValues(props.ticks, props.min, props.max))
const minors = computed(() => minorTickValues(majors.value, props.minorTicks))
const labelFont = computed(() => (isCircular.value && S.value < 160 ? 10 : 11))
const labelWidth = computed(() =>
  props.tickLabels && majors.value.length ? Math.max(...majors.value.map((v) => tickText(v).length)) * labelFont.value * 0.6 : 0,
)

// ── Circular geometry ─────────────────────────────────────────────────────
const angles = computed(() => gaugeAngles(isCircular.value ? (props.variant as 'arc') : 'arc', props.startAngle, props.sweep))
const closed = computed(() => angles.value.sweep >= 360)
const circle = computed(() => {
  const size = S.value, w = th.value, a = amp.value
  const cx = size / 2, cy = size / 2
  const r = size / 2 - w / 2 - a - 2
  const inner = r - w / 2 - a
  const tickOuter = inner - 4
  const labelR = tickOuter - 8 - 4 - labelFont.value * 0.7
  const hub = Math.max(5, Math.round(w * 0.55))
  return { cx, cy, r, inner, tickOuter, labelR, hub, needle: inner - 2 }
})
const scaleLength = computed(() => (circle.value.r * angles.value.sweep * Math.PI) / 180)
const angleAt = (pos: number) => angles.value.start + (pos / scaleLength.value) * angles.value.sweep
const valueAngle = (v: number) => angles.value.start + gaugeFraction(v, props.min, props.max) * angles.value.sweep
const needleAngle = computed(() => angles.value.start + drawn.value * angles.value.sweep)

/** Where the value text sits: under the needle's hub, above the center of an open-bottomed arc, or centered */
const anchor = computed<'below' | 'above' | 'center'>(() => {
  if (hasNeedle.value) return 'below'
  const { start, sweep } = angles.value
  const bottomCovered = sweep >= 360 || ((180 - start) % 360 + 360) % 360 <= sweep
  return !bottomCovered && sweep <= 200 ? 'above' : 'center'
})
const valueFont = computed(() => Math.min(57, Math.max(14, Math.round(S.value * 0.16))))

const box = computed(() => {
  const { cx, cy, r, hub, labelR } = circle.value
  const { start, sweep } = angles.value
  const outer = r + th.value / 2 + amp.value
  const xs: number[] = [], ys: number[] = []
  const add = (x: number, y: number) => { xs.push(x); ys.push(y) }
  if (closed.value) { add(cx - outer, cy - outer); add(cx + outer, cy + outer) }
  for (const a of [start, start + sweep]) {
    const p = polar(cx, cy, r, a)
    add(p.x - outer + r, p.y - outer + r)
    add(p.x + outer - r, p.y + outer - r)
  }
  for (let k = Math.ceil(start / 90); k * 90 < start + sweep; k++) {
    const p = polar(cx, cy, outer, k * 90)
    add(p.x, p.y)
  }
  if (props.tickLabels) {
    for (const v of majors.value) {
      const p = polar(cx, cy, labelR, valueAngle(v))
      const hw = (tickText(v).length * labelFont.value * 0.6) / 2
      add(p.x - hw, p.y - labelFont.value / 2 - 2)
      add(p.x + hw, p.y + labelFont.value / 2 + 2)
    }
  }
  const textH = valueVisible.value || labelShown.value ? valueFont.value * 1.15 + (labelShown.value ? 20 : 0) : 0
  if (hasNeedle.value) { add(cx - hub, cy - hub); add(cx + hub, cy + hub + (textH ? 6 + textH : 0)) }
  else if (anchor.value === 'above') add(cx, cy + th.value / 2)
  const x0 = Math.floor(Math.min(...xs)) - 1, y0 = Math.floor(Math.min(...ys)) - 1
  const x1 = Math.ceil(Math.max(...xs)) + 1, y1 = Math.ceil(Math.max(...ys)) + 1
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
})

const overlayStyle = computed(() => {
  const { cx, cy, hub } = circle.value
  const b = box.value
  const left = `${((cx - b.x) / b.w) * 100}%`
  if (anchor.value === 'below') return { left, top: `${((cy + hub + 6 - b.y) / b.h) * 100}%`, transform: 'translateX(-50%)' }
  if (anchor.value === 'above') return { left, top: `${((cy - b.y) / b.h) * 100}%`, transform: 'translate(-50%, -100%)' }
  return { left, top: `${((cy - b.y) / b.h) * 100}%`, transform: 'translate(-50%, -50%)' }
})

// ── Linear geometry: drawn along x, then mirrored (rtl) or turned (vertical) by one transform ──
const docRtl = useDocumentRtl()
const rootEl = ref<HTMLElement | null>(null)
const mounted = ref(false)
onMounted(() => { mounted.value = true })
let observer: ResizeObserver | undefined
watch([fill, rootEl], ([on, el]) => {
  observer?.disconnect()
  observer = undefined
  if (!on || !el || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(([entry]) => {
    if (!entry) return
    const box = entry.contentRect
    measured.value = Math.round(vertical.value ? box.height : box.width)
  })
  observer.observe(el)
}, { immediate: true })
onBeforeUnmount(() => observer?.disconnect())
const rtl = computed(() => {
  void docRtl.value
  return mounted.value ? isRtl(rootEl.value) : docRtl.value
})
const bar = computed(() => {
  const size = S.value, w = th.value, a = amp.value
  const bulbR = props.bulb ? w : 0
  const cross = Math.max(w + 2 * a, 2 * bulbR) + 2
  const cy = cross / 2
  const cap = w / 2 + a + 1
  const fontPad = props.tickLabels && majors.value.length ? (vertical.value ? labelFont.value / 2 + 1 : labelWidth.value / 2) : 0
  const xs = props.bulb ? 2 * bulbR + 1 : Math.max(cap, fontPad)
  const xe = size - Math.max(cap, fontPad)
  const tickTop = cy + Math.max(w / 2 + a, bulbR ? w / 2 : 0) + 4
  const hasTicks = majors.value.length > 0
  const labelAt = tickTop + 8 + 4
  const extent = hasTicks ? labelAt + (props.tickLabels ? (vertical.value ? labelWidth.value + 2 : labelFont.value + 2) : 0) : cross
  return { bulbR, cross, cy, xs, xe, tickTop, labelAt, extent }
})
const linearLength = computed(() => bar.value.xe - bar.value.xs)
const xAt = (v: number) => bar.value.xs + gaugeFraction(v, props.min, props.max) * linearLength.value
const linearTransform = computed(() => {
  if (vertical.value) return `matrix(0 -1 1 0 0 ${S.value})`
  return rtl.value ? `matrix(-1 0 0 1 ${S.value} 0)` : undefined
})
/** A tick label's position in the svg (after the transform the shapes get) */
function linearLabel(v: number) {
  const x = xAt(v)
  if (vertical.value) return { x: bar.value.labelAt, y: S.value - x, anchor: 'start' }
  return { x: rtl.value ? S.value - x : x, y: bar.value.labelAt + labelFont.value / 2, anchor: 'middle' }
}

// ── Pieces (indicator, track, range segments) as paths ────────────────────
const pieces = computed(() =>
  gaugePieces({
    length: isCircular.value ? scaleLength.value : linearLength.value,
    fraction: drawn.value,
    fill: hasFill.value,
    segmented: segmented.value,
    ranges: ranges.value,
    min: props.min,
    max: props.max,
    activeColor: activeColor.value,
    trackColor: trackColor.value,
    tonalSegments: hasFill.value,
    gap: props.gapSize,
    thickness: th.value,
    closed: isCircular.value && closed.value,
  }),
)

function piecePath(s: number, e: number, wavy: boolean): string {
  if (isCircular.value) {
    const { cx, cy, r } = circle.value
    return wavy ? wavyArcPath(cx, cy, r, angleAt(s), angleAt(e), wavelength.value, amp.value) : arcPath(cx, cy, r, angleAt(s), angleAt(e))
  }
  const x0 = bar.value.xs + s, x1 = bar.value.xs + e
  if (wavy && x1 > x0) return wavePath(x0, x1, { wavelength: wavelength.value, amplitude: amp.value, base: bar.value.cy })
  return `M${x0.toFixed(2)},${bar.value.cy}L${x1.toFixed(2)},${bar.value.cy}`
}
const paths = computed(() =>
  pieces.value.map((p) => ({
    kind: p.kind,
    color: p.color,
    d: piecePath(p.s, p.e, p.kind === 'active' && amp.value > 0),
  })),
)
/** The bulb's mercury: from its center to the start of the scale, in the indicator's color */
const bulbColor = computed(() => (segmented.value && ranges.value[0] ? gaugeColor(ranges.value[0].color) : activeColor.value))

// M3's stop indicator: a dot at the end of the track, in the indicator's color (not on a closed ring or needle-only)
const stop = computed(() => {
  if (!hasFill.value || closed.value || props.stopSize <= 0 || drawn.value >= 1) return null
  const size = Math.min(props.stopSize, th.value)
  const last = segmented.value ? ranges.value[ranges.value.length - 1] : undefined
  const color = last && last.to >= props.max ? gaugeColor(last.color) : activeColor.value
  if (isCircular.value) {
    const p = polar(circle.value.cx, circle.value.cy, circle.value.r, angles.value.start + angles.value.sweep)
    return { x: p.x, y: p.y, r: size / 2, color }
  }
  return { x: bar.value.xe, y: bar.value.cy, r: size / 2, color }
})

// ── Ticks as paths ────────────────────────────────────────────────────────
function tickLine(v: number, major: boolean) {
  const len = major ? 8 : 4
  if (isCircular.value) {
    const { cx, cy, tickOuter } = circle.value
    const a = valueAngle(v)
    const p0 = polar(cx, cy, tickOuter, a), p1 = polar(cx, cy, tickOuter - len, a)
    return `M${p0.x.toFixed(2)},${p0.y.toFixed(2)}L${p1.x.toFixed(2)},${p1.y.toFixed(2)}`
  }
  const x = xAt(v), y = bar.value.tickTop
  return `M${x.toFixed(2)},${y}L${x.toFixed(2)},${y + len}`
}
const majorPath = computed(() => majors.value.map((v) => tickLine(v, true)).join(''))
const minorPath = computed(() => minors.value.map((v) => tickLine(v, false)).join(''))
const labels = computed(() => {
  if (!props.tickLabels) return []
  return majors.value.map((v) => {
    if (isCircular.value) {
      const p = polar(circle.value.cx, circle.value.cy, circle.value.labelR, valueAngle(v))
      return { v, text: tickText(v), x: p.x, y: p.y, anchor: 'middle' }
    }
    return { v, text: tickText(v), ...linearLabel(v) }
  })
})

// ── Signal bars ───────────────────────────────────────────────────────────
const signal = computed(() => {
  const n = Math.max(1, Math.round(props.bars))
  const h = S.value
  const w = Math.max(3, Math.round(h / (n * 1.5)))
  const gap = Math.max(2, Math.round(w / 2))
  const lit = signalLevel(drawn.value, n)
  return {
    width: n * w + (n - 1) * gap,
    height: h,
    bars: Array.from({ length: n }, (_, i) => {
      const bh = Math.max(w, (h * (i + 1)) / n)
      return { x: i * (w + gap), y: h - bh, w, h: bh, lit: i < lit }
    }),
  }
})

const slotProps = computed(() => ({
  value: props.value,
  displayValue: displayValue.value,
  formatted: formatted.value,
  fraction: drawn.value,
  color: activeColor.value,
  range: rangeNow.value,
}))
</script>

<template>
  <div
    ref="rootEl"
    class="m3-gauge"
    :class="[`m3-gauge-${variant}`, vertical && 'm3-gauge-vertical', fill && 'm3-gauge-fill-size']"
    role="meter"
    :aria-valuenow="clampedValue"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuetext="valueText"
    :aria-label="label"
  >
    <!-- ── Circular: arc, semicircle, ring ───────────────────────────────── -->
    <template v-if="isCircular">
      <svg
        :width="box.w" :height="box.h" :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`"
        fill="none" aria-hidden="true" class="block overflow-visible"
      >
        <path
          v-for="(p, i) in paths" :key="i" :data-gauge-piece="p.kind" :d="p.d"
          :stroke-width="th" stroke-linecap="round" stroke-linejoin="round" class="m3-gauge-stroke" :style="{ stroke: p.color }"
        />
        <circle v-if="stop" data-gauge-stop :cx="stop.x" :cy="stop.y" :r="stop.r" class="m3-gauge-fill" :style="{ fill: stop.color }" />
        <path v-if="minorPath" data-gauge-minor :d="minorPath" stroke-width="1.5" stroke-linecap="round" class="stroke-outline-variant" />
        <path v-if="majorPath" data-gauge-major :d="majorPath" stroke-width="2" stroke-linecap="round" class="stroke-on-surface-variant" />
        <text
          v-for="l in labels" :key="l.v" data-gauge-label :x="l.x" :y="l.y" text-anchor="middle" dominant-baseline="central"
          class="fill-on-surface-variant tabular-nums" :style="{ fontSize: `${labelFont}px`, fontFamily: 'var(--font-sans, Roboto, sans-serif)' }"
        >{{ l.text }}</text>
        <g v-if="hasNeedle" data-gauge-needle :transform="`rotate(${needleAngle.toFixed(2)} ${circle.cx} ${circle.cy})`">
          <path
            :d="`M${circle.cx - circle.hub * 0.5},${circle.cy}L${circle.cx - 1.25},${circle.cy - circle.needle}L${circle.cx + 1.25},${circle.cy - circle.needle}L${circle.cx + circle.hub * 0.5},${circle.cy}Z`"
            stroke-width="2" stroke-linejoin="round" class="m3-gauge-needle" :style="{ fill: needleColor ? gaugeColor(needleColor) : activeColor, stroke: needleColor ? gaugeColor(needleColor) : activeColor }"
          />
          <circle :cx="circle.cx" :cy="circle.cy" :r="circle.hub" class="m3-gauge-needle" :style="{ fill: needleColor ? gaugeColor(needleColor) : activeColor }" />
        </g>
      </svg>
      <div
        v-if="valueVisible || labelShown || $slots.value || $slots.label"
        class="pointer-events-none absolute flex flex-col items-center text-center whitespace-nowrap"
        :style="overlayStyle"
      >
        <span v-if="valueVisible || $slots.value" data-gauge-value class="leading-none font-medium text-on-surface tabular-nums" :style="{ fontSize: `${valueFont}px` }">
          <slot name="value" v-bind="slotProps">{{ formatted }}<span v-if="unitShown" class="ms-0.5 text-on-surface-variant" :style="{ fontSize: `${Math.max(12, Math.round(valueFont * 0.45))}px` }">{{ unitShown }}</span></slot>
        </span>
        <span v-if="labelShown || $slots.label" class="mt-1 text-label-large text-on-surface-variant"><slot name="label">{{ label }}</slot></span>
      </div>
    </template>

    <!-- ── Linear: bar, thermometer ──────────────────────────────────────── -->
    <template v-else-if="isLinear">
      <div v-if="!vertical && (labelShown || $slots.label || valueVisible || $slots.value)" class="mb-1 flex items-baseline justify-between gap-4">
        <span class="text-label-large text-on-surface-variant"><slot name="label">{{ labelShown ? label : "" }}</slot></span>
        <span v-if="valueVisible || $slots.value" data-gauge-value class="text-title-medium font-medium text-on-surface tabular-nums">
          <slot name="value" v-bind="slotProps">{{ formatted }}<span v-if="unitShown" class="ms-0.5 text-body-medium text-on-surface-variant">{{ unitShown }}</span></slot>
        </span>
      </div>
      <span v-if="vertical && (valueVisible || $slots.value)" data-gauge-value class="mb-2 text-title-medium font-medium text-on-surface tabular-nums">
        <slot name="value" v-bind="slotProps">{{ formatted }}<span v-if="unitShown" class="ms-0.5 text-body-medium text-on-surface-variant">{{ unitShown }}</span></slot>
      </span>
      <svg
        :width="vertical ? bar.extent : S" :height="vertical ? S : bar.extent"
        fill="none" aria-hidden="true" class="block overflow-visible"
      >
        <g :transform="linearTransform">
          <circle v-if="bulb" data-gauge-bulb :cx="bar.bulbR + 1" :cy="bar.cy" :r="bar.bulbR" class="m3-gauge-fill" :style="{ fill: bulbColor }" />
          <path
            v-if="bulb" :d="`M${bar.bulbR + 1},${bar.cy}L${bar.xs},${bar.cy}`" :stroke-width="th" stroke-linecap="round"
            class="m3-gauge-stroke" :style="{ stroke: bulbColor }"
          />
          <path
            v-for="(p, i) in paths" :key="i" :data-gauge-piece="p.kind" :d="p.d"
            :stroke-width="th" stroke-linecap="round" stroke-linejoin="round" class="m3-gauge-stroke" :style="{ stroke: p.color }"
          />
          <circle v-if="stop" data-gauge-stop :cx="stop.x" :cy="stop.y" :r="stop.r" class="m3-gauge-fill" :style="{ fill: stop.color }" />
          <path v-if="minorPath" data-gauge-minor :d="minorPath" stroke-width="1.5" stroke-linecap="round" class="stroke-outline-variant" />
          <path v-if="majorPath" data-gauge-major :d="majorPath" stroke-width="2" stroke-linecap="round" class="stroke-on-surface-variant" />
        </g>
        <text
          v-for="l in labels" :key="l.v" data-gauge-label :x="l.x" :y="l.y" :text-anchor="l.anchor" dominant-baseline="central"
          class="fill-on-surface-variant tabular-nums" :style="{ fontSize: `${labelFont}px`, fontFamily: 'var(--font-sans, Roboto, sans-serif)' }"
        >{{ l.text }}</text>
      </svg>
      <span v-if="vertical && (labelShown || $slots.label)" class="mt-2 text-label-large text-on-surface-variant"><slot name="label">{{ label }}</slot></span>
    </template>

    <!-- ── Signal bars ───────────────────────────────────────────────────── -->
    <template v-else>
      <svg :width="signal.width" :height="signal.height" aria-hidden="true" class="block">
        <rect
          v-for="(b, i) in signal.bars" :key="i" :data-gauge-bar="b.lit ? 'lit' : 'off'"
          :x="b.x" :y="b.y" :width="b.w" :height="b.h" :rx="Math.min(b.w / 2, 3)"
          class="m3-gauge-fill" :style="{ fill: b.lit ? activeColor : trackColor }"
        />
      </svg>
      <span v-if="valueVisible || $slots.value" data-gauge-value class="text-label-large text-on-surface tabular-nums">
        <slot name="value" v-bind="slotProps">{{ formatted }}<span v-if="unitShown" class="ms-0.5 text-on-surface-variant">{{ unitShown }}</span></slot>
      </span>
      <span v-if="labelShown || $slots.label" class="text-label-large text-on-surface-variant"><slot name="label">{{ label }}</slot></span>
    </template>
  </div>
</template>

<style>
/* Defaults in the base layer so the consumer's classes on the root win */
@layer base {
  .m3-gauge {
    position: relative;
    display: inline-flex;
    flex-direction: column;
  }
  .m3-gauge-vertical {
    align-items: center;
  }
  /* size="fill": the root spans its container (measured for the bar's length); min-width 0 lets it shrink in flex */
  .m3-gauge-fill-size {
    display: flex;
    width: 100%;
    min-width: 0;
  }
  .m3-gauge-fill-size.m3-gauge-vertical {
    width: auto;
    height: 100%;
    min-height: 0;
  }
  .m3-gauge-signal {
    flex-direction: row;
    align-items: flex-end;
    gap: 8px;
  }
}
.m3-gauge-stroke {
  transition: stroke 200ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-gauge-fill,
.m3-gauge-needle {
  transition:
    fill 200ms cubic-bezier(0.2, 0, 0, 1),
    stroke 200ms cubic-bezier(0.2, 0, 0, 1);
}
</style>

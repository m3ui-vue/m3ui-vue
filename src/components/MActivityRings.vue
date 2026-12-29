<script lang="ts">
export interface ActivityRing {
  /** Tells the ring apart when the list changes; defaults to its label */
  id?: string | number
  label: string
  value: number
  /** What makes a full lap; 100 by default */
  goal?: number
  /** An M3 color role or any CSS color; by default the next one of `colors` */
  color?: string
  /** Color of the unfilled ring; by default the color's own container */
  trackColor?: string
  /** Material Symbol at the ring's start */
  icon?: string
  /** After the values: "kcal", "min" */
  unit?: string
  /** Fade from this color to the ring's own, or from a lighter one with `true` */
  gradient?: boolean | string
}
</script>

<script setup lang="ts">
/**
 * Concentric progress rings, one per goal: steps, focus time, a budget, tasks. Any number of them, or a single one. A
 * ring laps its goal past 100%, its round end casting a shadow over the start so a second lap can be told from the
 * first. Icons sit at the start of the rings, the middle takes a figure or your own content, and a legend lists the
 * values. The rings fill on mount and spring to new values.
 *
 * With `interactive`, pointing at a ring shows its value; the rings are one tab stop, and the arrows go from one to the
 * next. They fill clockwise in right-to-left pages too, like MGauge. Not an M3 component.
 *
 * @slot default The middle: `{ ring, index, fraction, percent }`, of the ring being pointed at, the selected one or the
 *   first
 * @slot legend An entry of the legend: `{ ring, index, fraction, percent, formatted, color }`
 * @slot tooltip The tooltip's content: `{ ring, index, fraction, percent, formatted }`
 * @event select A ring was picked with a click, Enter or Space (with `selectable`): `(ring, index)`
 * @event hover The ring under the pointer or the keyboard focus (`ring`, `index`), or null when it leaves
 * @event complete A ring's value reached its goal (not on mount): `(ring, index)`
 */
import { computed, ref, useId, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { useSpringMap } from '../composables/_useSpringMap'
import { SLOW_SPATIAL } from '../composables/_useSpring'
import { useChartMarks } from '../composables/_useChartMarks'
import { SERIES_ROLES, seriesColor, seriesStyle } from '../composables/_chartSeries'
import { colorOf } from '../composables/_colorRole'
import { trackColorFor } from '../composables/_gauge'
import { chartFormatter, percentText, type ChartNumberFormat } from '../composables/_chartFormat'
import { logicalKey } from '../composables/_rtl'
import { ringArcs, ringBand, ringSizes } from '../composables/_activityRings'
import MChartTip from './_MChartTip.vue'
import MIcon from './MIcon.vue'

const props = withDefaults(
  defineProps<{
    /** The rings, the first one outside: `{ label, value, goal?, color?, icon?, unit?, gradient? }` */
    rings: ActivityRing[]
    /** Diameter in px, or `sm` (96), `md` (160), `lg` (240) */
    size?: 'sm' | 'md' | 'lg' | number
    /** Thickness of the rings, in px; by default it follows the size and how many there are */
    thickness?: number
    /** Space between rings, in px */
    gap?: number
    /** Colors for the rings without one of their own, in order: M3 roles or CSS colors */
    colors?: readonly string[]
    /** Fade every ring from a lighter tone to its color (a ring's own `gradient` wins) */
    gradient?: boolean
    /** Lists the rings with their values: under them (`bottom`) or beside them (`end`; it wraps under when there's no room) */
    legend?: false | 'bottom' | 'end'
    /** The percentage in the middle: of the ring being pointed at, the selected one or the first */
    showValue?: boolean
    /** Intl.NumberFormat options for the values, or a function */
    format?: ChartNumberFormat
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Tooltips and keyboard focus */
    interactive?: boolean
    /** Rings are buttons: a click, Enter or Space emits `select` and toggles `v-model:selected` */
    selectable?: boolean
    /** Accessible name of the group; "Progress rings" in the app's language */
    label?: string
    /** Fill the rings on mount and spring to new values; false (or reduced motion) jumps */
    animate?: boolean
  }>(),
  {
    size: 'md',
    gap: 3,
    colors: () => SERIES_ROLES.slice(0, 3),
    legend: false,
    interactive: true,
    animate: true,
  },
)

const emit = defineEmits<{
  select: [ring: ActivityRing, index: number]
  hover: [ring: ActivityRing | null, index: number | null]
  complete: [ring: ActivityRing, index: number]
}>()

/** The id (or label, without ids) of the ring that stays highlighted, with `selectable` */
const selected = defineModel<string | number | null>('selected', { default: null })

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const fmt = computed(() => chartFormatter(props.format, lang.value))
const uid = useId()

const px = computed(() => (typeof props.size === 'number' ? Math.max(8, props.size) : { sm: 96, md: 160, lg: 240 }[props.size]))
const sizes = computed(() => ringSizes(props.rings.length, px.value, props.thickness, props.gap))

const valueOf = (r: ActivityRing) => (Number.isFinite(r.value) ? r.value : 0)
const fractionOf = (r: ActivityRing) => {
  const goal = r.goal ?? 100
  // A goal of 0 is met by anything, and by nothing
  const f = goal > 0 ? valueOf(r) / goal : valueOf(r) > 0 ? 1 : 0
  return Number.isFinite(f) ? Math.max(0, f) : 0
}
const items = computed(() => {
  const seen = new Set<string>()
  return props.rings.map((ring, index) => {
    let key = String(ring.id ?? ring.label)
    if (seen.has(key)) key = `${key}#${index}`
    seen.add(key)
    const color = seriesColor(index, ring.color, props.colors)
    const fraction = fractionOf(ring)
    return { ring, index, key, fraction, color, fill: colorOf(color)!, on: seriesStyle(color).content, radius: sizes.value.radii[index]! }
  })
})
type Item = (typeof items.value)[number]

// Thousandths of a lap
const { shown } = useSpringMap(() => new Map(items.value.map((i) => [i.key, [i.fraction * 1000]])), {
  spec: SLOW_SPATIAL,
  animate: () => props.animate,
  enter: () => [0],
  appear: () => props.animate,
})

const drawn = computed(() =>
  items.value.map((i) => {
    const fade = i.ring.gradient ?? props.gradient
    const from = typeof fade === 'string' ? colorOf(fade)! : `color-mix(in oklab, ${i.fill} 45%, var(--color-surface))`
    const arcs = ringArcs(px.value, i.radius, sizes.value.thickness, Math.max(0, (shown.value.get(i.key)?.[0] ?? i.fraction * 1000) / 1000), !!fade)
    const paint = (at: number) => (fade ? `color-mix(in oklab, ${i.fill} ${(at * 100).toFixed(1)}%, ${from})` : i.fill)
    return { ...i, arcs, paint, track: i.ring.trackColor ? colorOf(i.ring.trackColor)! : trackColorFor(i.color), band: ringBand(px.value, i.radius, sizes.value.thickness) }
  }),
)

// ─── Words ──────────────────────────────────────────────────────────────────────────────────────────────────────
const percent = (i: Item) => percentText(i.fraction, lang.value)
const amount = (v: number, r: ActivityRing) => (r.unit ? `${fmt.value(v)} ${r.unit}` : fmt.value(v))
const valueText = (i: Item) => {
  const vars: Record<string, string> = { value: fmt.value(valueOf(i.ring)), goal: amount(i.ring.goal ?? 100, i.ring), percent: percent(i) }
  return t.activityRingsValue.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all)
}
const scope = (i: Item) => ({ ring: i.ring, index: i.index, fraction: i.fraction, percent: percent(i) })

// ─── Interaction ────────────────────────────────────────────────────────────────────────────────────────────────
const box = ref<HTMLElement>()
const marks = useChartMarks(box, () => items.value.map((i) => i.key), () => props.interactive)
const active = computed(() => items.value.find((i) => i.key === marks.active.value))
watch(() => active.value?.index ?? null, (i) => emit('hover', i === null ? null : props.rings[i]!, i))

const idOf = (i: Item) => i.ring.id ?? i.ring.label
const isSelected = (i: Item) => props.selectable && selected.value !== null && String(selected.value) === String(idOf(i))
const emphasized = computed(() => active.value ?? items.value.find(isSelected))
const current = computed(() => emphasized.value ?? items.value[0])

const tip = computed(() => (active.value ? { x: px.value / 2, y: px.value / 2 - active.value.radius - sizes.value.thickness / 2 } : null))

function pick(key: string | null) {
  const i = items.value.find((x) => x.key === key)
  if (!props.interactive || !props.selectable || !i) return
  selected.value = isSelected(i) ? null : idOf(i)
  emit('select', i.ring, i.index)
}
function onKeydown(e: KeyboardEvent) {
  const key = marks.keyOf(e)
  const at = items.value.findIndex((i) => i.key === key)
  if (!props.interactive || at < 0 || e.ctrlKey || e.metaKey || e.altKey) return
  const k = logicalKey(e, box.value)
  if (k === 'Enter' || k === ' ') {
    if (!props.selectable) return
    pick(key)
  } else if (k === 'Escape') {
    if (!marks.clear()) return
    e.stopPropagation()
  } else {
    const to = k === 'ArrowRight' || k === 'ArrowDown' ? at + 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? at - 1 : k === 'Home' ? 0 : k === 'End' ? items.value.length - 1 : null
    if (to === null) return
    marks.focus(items.value[to]?.key)
  }
  e.preventDefault()
}

// By key, so a ring added or moved isn't mistaken for one that got there
watch(() => new Map(items.value.map((i) => [i.key, i.fraction])), (now, before) => {
  for (const i of items.value) {
    const was = before.get(i.key)
    if (was !== undefined && was < 1 && now.get(i.key)! >= 1) emit('complete', i.ring, i.index)
  }
})

const iconSize = computed(() => Math.round(sizes.value.thickness * 0.72))
/** The square inside the innermost ring's circle */
const middle = computed(() => {
  const inner = sizes.value.radii.at(-1)
  return inner === undefined ? px.value : Math.max(0, 2 * (inner - sizes.value.thickness / 2))
})

defineExpose({
  /** Moves the keyboard focus to a ring, by its index */
  focusRing: (index: number) => marks.focus(items.value[index]?.key),
})
</script>

<template>
  <div class="m3-activity-rings" :class="legend === 'end' ? 'm3-activity-rings-end' : 'm3-activity-rings-bottom'" role="group" :aria-label="label ?? t.activityRingsLabel">
    <div ref="box" class="relative shrink-0" :style="{ width: `${px}px`, height: `${px}px` }" @click="pick(marks.keyOf($event))" @keydown="onKeydown">
      <svg class="block select-none overflow-visible" :width="px" :height="px" :viewBox="`0 0 ${px} ${px}`" role="none">
        <defs>
          <radialGradient :id="`${uid}-shadow`">
            <stop offset="0.45" stop-color="var(--color-shadow)" stop-opacity="0.5" />
            <stop offset="1" stop-color="var(--color-shadow)" stop-opacity="0" />
          </radialGradient>
          <clipPath v-for="r in drawn" :id="`${uid}-${r.index}`" :key="r.key">
            <path :d="r.band" clip-rule="evenodd" />
          </clipPath>
        </defs>
        <g
          v-for="r in drawn"
          :key="r.key"
          class="m3-chart-mark transition-opacity duration-200"
          :class="selectable && interactive && 'cursor-pointer'"
          :opacity="emphasized && emphasized.key !== r.key ? 0.4 : 1"
          :role="selectable && interactive ? 'button' : 'progressbar'"
          :aria-label="selectable && interactive ? `${r.ring.label}: ${valueText(r)}` : r.ring.label"
          :aria-pressed="selectable && interactive ? isSelected(r) : undefined"
          v-bind="{
            ...(selectable && interactive
              ? {}
              : { 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(Math.min(1, r.fraction) * 100), 'aria-valuetext': valueText(r) }),
            ...marks.mark(r.key),
          }"
          data-activity-ring
        >
          <circle :cx="px / 2" :cy="px / 2" :r="r.radius" fill="none" :stroke="r.track" :stroke-width="sizes.thickness" data-activity-track />
          <template v-if="r.arcs">
            <circle v-if="r.arcs.start" :cx="r.arcs.start.x" :cy="r.arcs.start.y" :r="sizes.thickness / 2" :fill="r.paint(0)" />
            <path v-for="(p, i) in r.arcs.body" :key="i" :d="p.d" fill="none" :stroke="r.paint(p.at)" :stroke-width="sizes.thickness" data-activity-arc />
            <g v-if="r.arcs.shadow" :clip-path="`url(#${uid}-${r.index})`" data-activity-shadow>
              <circle :cx="r.arcs.shadow.x" :cy="r.arcs.shadow.y" :r="sizes.thickness * 0.85" :fill="`url(#${uid}-shadow)`" />
            </g>
            <path v-for="(p, i) in r.arcs.tip" :key="`t${i}`" :d="p.d" fill="none" :stroke="r.paint(p.at)" :stroke-width="sizes.thickness" />
            <circle :cx="r.arcs.end.x" :cy="r.arcs.end.y" :r="sizes.thickness / 2" :fill="r.paint(1)" />
          </template>
          <g class="m3-chart-focus" fill="none" pointer-events="none">
            <circle :cx="px / 2" :cy="px / 2" :r="r.radius + sizes.thickness / 2" />
            <circle :cx="px / 2" :cy="px / 2" :r="Math.max(0, r.radius - sizes.thickness / 2)" />
          </g>
        </g>
      </svg>

      <template v-if="iconSize >= 8">
        <template v-for="r in items" :key="r.key">
          <MIcon
            v-if="r.ring.icon"
            :name="r.ring.icon"
            :size="iconSize"
            :mirror="false"
            class="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-200"
            :class="emphasized && emphasized.key !== r.key && 'opacity-40'"
            :style="{ top: `${px / 2 - r.radius}px`, color: r.fraction > 0 ? r.on : r.fill }"
          />
        </template>
      </template>

      <div
        v-if="current && ($slots.default || showValue)"
        class="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full text-center text-on-surface"
        :style="{ width: `${middle}px`, height: `${middle}px` }"
        data-activity-center
      >
        <slot v-bind="scope(current)">
          <span class="font-medium leading-none tabular-nums" :style="{ fontSize: `${Math.max(10, middle * 0.27)}px` }" aria-hidden="true">{{ percent(current) }}</span>
        </slot>
      </div>

      <MChartTip v-if="tip && active" :x="tip.x" :y="tip.y" :width="px">
        <slot name="tooltip" v-bind="scope(active)" :formatted="valueText(active)">
          <div class="font-medium">{{ active.ring.label }}</div>
          <div class="tabular-nums"><bdi>{{ valueText(active) }}</bdi></div>
        </slot>
      </MChartTip>
    </div>

    <!-- The rings already say all this to a screen reader -->
    <ul v-if="legend" class="flex min-w-0 flex-col gap-2" :aria-hidden="$slots.legend ? undefined : 'true'" data-activity-legend>
      <li v-for="r in items" :key="r.key" class="flex min-w-0 items-center gap-3 transition-opacity duration-200" :class="emphasized && emphasized.key !== r.key && 'opacity-40'">
        <slot name="legend" v-bind="scope(r)" :formatted="valueText(r)" :color="r.fill">
          <span class="flex size-6 shrink-0 items-center justify-center rounded-full" :style="{ backgroundColor: r.fill, color: r.on }">
            <MIcon v-if="r.ring.icon" :name="r.ring.icon" :size="16" />
          </span>
          <span class="min-w-0">
            <span class="block truncate text-label-large text-on-surface">{{ r.ring.label }}</span>
            <span class="block truncate text-body-small tabular-nums text-on-surface-variant"><bdi>{{ fmt(valueOf(r.ring)) }}</bdi> / <bdi>{{ amount(r.ring.goal ?? 100, r.ring) }}</bdi></span>
          </span>
        </slot>
      </li>
    </ul>
  </div>
</template>

<style>
/* Defaults in the base layer so a display or gap class on the component wins (see MShape). */
@layer base {
  .m3-activity-rings {
    display: inline-flex;
    max-width: 100%;
    align-items: center;
    justify-content: center;
    gap: 1.25rem;
  }
  .m3-activity-rings-bottom {
    flex-direction: column;
  }
  .m3-activity-rings-end {
    flex-flow: row wrap;
  }
}

/* The keyboard's focus on a mark (see MSankey) */
.m3-chart-mark {
  outline: none;
}
.m3-chart-focus {
  stroke: none;
}
.m3-chart-mark:focus-visible .m3-chart-focus {
  stroke: var(--color-secondary);
  stroke-width: 3px;
}
</style>

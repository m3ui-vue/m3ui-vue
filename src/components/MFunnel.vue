<script lang="ts">
export type { FunnelStage, FunnelSegment, FunnelShape } from '../composables/_funnel'
</script>

<script setup lang="ts">
/**
 * A conversion funnel: how many make it from each stage to the next. Drawn as SVG with no chart library, tapering
 * from stage to stage, as one smooth curve or as straight bars, top to bottom or along the reading direction. Between
 * stages it says the conversion from the one before and how many dropped off; next to each value, its share of the
 * first stage. Stages can be split into segments (devices, channels) and compared with a previous period, drawn as a
 * dashed outline.
 *
 * It fills its box (68px per stage by default, 288px tall when horizontal; size it with classes) and springs to new
 * data. The stages are one tab stop: the arrows along the funnel go from stage to stage, the ones across it through
 * the segments. In right-to-left pages it's mirrored. Not an M3 component.
 *
 * @slot label A stage's label: `{ stage, index, value, formatted, fromFirst, fromPrevious }` (shares as fractions, or
 *   null)
 * @slot conversion What's between two stages: `{ stage, index, from, fromPrevious, dropOff }` (`from` the stage before)
 * @slot tooltip The tooltip's content: `{ stage, index, segment, value, formatted, fromFirst, fromPrevious, dropOff }`
 *   (`segment` when it's about one)
 * @slot empty Shown when there are no stages
 * @event select A stage was picked with a click, Enter or Space (with `selectable`): `(stage, index, segment)`, the
 *   segment when it was one of them
 * @event hover The stage under the pointer or the keyboard focus (`stage`, `index`), or null when it leaves
 */
import { computed, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { useContentBox } from '../composables/_useContentBox'
import { useSpringMap } from '../composables/_useSpringMap'
import { useChartMarks } from '../composables/_useChartMarks'
import { seriesColor } from '../composables/_chartSeries'
import { colorOf } from '../composables/_colorRole'
import { chartFormatter, percentText, type ChartNumberFormat } from '../composables/_chartFormat'
import { isRtl, logicalKey } from '../composables/_rtl'
import {
  funnelBands, funnelData, funnelPath, funnelSeries, funnelStacks, funnelWidths,
  type FunnelSegment, type FunnelShape, type FunnelStage, type FunnelStageData,
} from '../composables/_funnel'
import MChartTip from './_MChartTip.vue'
import MIcon from './MIcon.vue'

const props = withDefaults(
  defineProps<{
    /** The stages in order: `{ label, value, segments?, previous?, color?, icon?, id? }` */
    stages: FunnelStage[]
    /**
     * `vertical` goes top to bottom with the labels beside it, `horizontal` along the reading direction with the labels
     * above, `auto` horizontal from 560px of width
     */
    orientation?: 'vertical' | 'horizontal' | 'auto'
    /** `tapered` narrows in straight lines to the next stage, `smooth` in a curve, `bars` draws each stage straight */
    shape?: FunnelShape
    /** Color of the stages: an M3 role or any CSS color */
    color?: string
    /** Colors for the stages in order, instead of one for all; with segments, the segments' colors */
    colors?: readonly string[]
    /** Space between stages, in px (`bars` leaves more for the conversion) */
    gap?: number
    /** What to say about conversion: from the `previous` stage (between stages), from the `first` (by the value), both or none */
    conversion?: 'both' | 'previous' | 'first' | 'none'
    /** How many were lost between two stages, next to the conversion */
    dropOff?: boolean
    /** Names and values of the stages */
    labels?: boolean
    /** Room for the labels, in px: their width when vertical, their height when horizontal */
    labelSize?: number
    /** Names the segments, and the two periods when stages have a `previous` */
    legend?: boolean
    /** Name of the period shown, for the legend; "This period" in the app's language */
    currentLabel?: string
    /** Name of the period compared with; "Previous period" in the app's language */
    previousLabel?: string
    /** Intl.NumberFormat options for the values, or a function */
    format?: ChartNumberFormat
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
    /** Tooltips and keyboard focus; without it, it's a picture with a text list for screen readers */
    interactive?: boolean
    /** Stages and segments are buttons: a click, Enter or Space emits `select` and toggles `v-model:selected` */
    selectable?: boolean
    /** Accessible name; defaults to the number of stages, in the app's language */
    label?: string
    /** Spring to new data; false (or reduced motion) jumps */
    animate?: boolean
  }>(),
  {
    orientation: 'vertical',
    shape: 'tapered',
    color: 'primary',
    gap: 4,
    conversion: 'both',
    dropOff: true,
    labels: true,
    legend: true,
    interactive: true,
    animate: true,
  },
)

const emit = defineEmits<{
  select: [stage: FunnelStage, index: number, segment: FunnelSegment | null]
  hover: [stage: FunnelStage | null, index: number | null]
}>()

/** The id (or index, without ids) of the stage that stays highlighted, with `selectable` */
const selected = defineModel<string | number | null>('selected', { default: null })

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const fmt = computed(() => chartFormatter(props.format, lang.value))
const pct = (v: number | null) => (v === null ? '–' : percentText(v, lang.value))

const root = ref<HTMLElement>()
const box = ref<HTMLElement>()
const { width: W, height: H } = useContentBox(box, { width: 320, height: 320 })
const vertical = computed(() => props.orientation === 'vertical' || (props.orientation === 'auto' && W.value < 560))

// ─── Geometry ───────────────────────────────────────────────────────────────────────────────────────────────────
const data = computed(() => funnelData(props.stages))
const compared = computed(() => data.value.some((s) => s.previous !== null))
const max = computed(() => Math.max(0, ...data.value.map((s) => Math.max(s.value, s.previous ?? 0))))
const series = computed(() => funnelSeries(data.value))

const between = computed(() => props.conversion === 'both' || props.conversion === 'previous')
const room = computed(() => {
  if (!props.labels) return 0
  if (props.labelSize != null) return props.labelSize
  return vertical.value ? Math.min(176, Math.max(92, W.value * 0.36)) : 44
})
const length = computed(() => (vertical.value ? H.value : W.value))
const breadth = computed(() => Math.max(1, (vertical.value ? W.value : H.value) - (room.value ? room.value + 8 : 0)))
const bands = computed(() => {
  const n = data.value.length
  // Bars leave a third of each step to the conversion between them
  return funnelBands(n, length.value, props.shape === 'bars' && n ? Math.max(props.gap, (length.value / n) * 0.34) : props.gap)
})

// Everything springs in thousandths of the widest stage, so resizing the chart moves nothing on its own
const target = computed(() => {
  const m = new Map<string, number[]>()
  const now = funnelWidths(data.value.map((s) => s.value), max.value, props.shape)
  const then = funnelWidths(data.value.map((s) => s.previous ?? s.value), max.value, props.shape)
  data.value.forEach((s, i) => {
    m.set(`s:${s.key}`, [...now[i]!, ...then[i]!].map((v) => v * 1000))
    for (const [key, at] of funnelStacks(s, data.value[i + 1], props.shape)) m.set(`g:${key}`, at.map((v) => v * 1000))
  })
  return m
})
const { shown } = useSpringMap(() => target.value, {
  animate: () => props.animate,
  // New stages open from the middle
  enter: (key, v) => (key.startsWith('s:') ? v.map(() => 0) : v),
})
const at = (key: string) => shown.value.get(key) ?? target.value.get(key)!

const stageColor = (s: FunnelStageData) =>
  s.stage.color ?? (props.colors?.length && !series.value.length ? seriesColor(s.index, null, props.colors) : props.color)
const seriesPaint = computed(() => new Map(series.value.map((x, i) => [x.label, colorOf(seriesColor(i, x.color, props.colors))!])))

const drawn = computed(() => {
  const middle = breadth.value / 2
  // Vertical: past the labels, which are at the start edge. Horizontal: under them
  const off = room.value ? room.value + 8 : 0
  const across = (size: number, f: number) => off + middle + (f - 0.5) * Math.max(2, size * breadth.value)
  const smooth = props.shape === 'smooth'
  const o = { smooth, vertical: vertical.value }
  return data.value.map((s, i) => {
    const [m0, m1] = bands.value[i]!
    const [w0, w1, p0, p1] = at(`s:${s.key}`).map((v) => Math.max(0, v / 1000)) as [number, number, number, number]
    const next = data.value[i + 1]
    const nextWidth = next ? Math.max(0, at(`s:${next.key}`)[0]! / 1000) : 0
    return {
      s,
      key: `s:${s.key}`,
      m0,
      m1,
      width: Math.max(w0, w1),
      d: funnelPath(m0, m1, across(w0, 0), across(w0, 1), across(w1, 0), across(w1, 1), { ...o, radius: 6 }),
      previous: s.previous === null ? null : funnelPath(m0, m1, across(p0, 0), across(p0, 1), across(p1, 0), across(p1, 1), { ...o, radius: 6 }),
      connector: props.shape === 'bars' && next
        ? funnelPath(m1, bands.value[i + 1]![0], across(w1, 0), across(w1, 1), across(nextWidth, 0), across(nextWidth, 1), { vertical: vertical.value })
        : null,
      color: colorOf(stageColor(s))!,
      // Its segments fill it: its own color would only show through at their seams
      covered: s.segments.length > 0 && s.segments.reduce((sum, g) => sum + g.share, 0) > 0.999,
      segments: s.segments.map((g) => {
        const [a0, a1, b0, b1] = at(`g:${g.key}`).map((v) => v / 1000) as [number, number, number, number]
        return {
          g,
          key: `g:${g.key}`,
          color: g.segment.color ? colorOf(g.segment.color)! : seriesPaint.value.get(g.segment.label)!,
          d: funnelPath(m0, m1, across(w0, a0), across(w0, a1), across(w1, b0), across(w1, b1), { ...o, radius: 2 }),
        }
      }),
    }
  })
})

/** What sits between two stages, centered on the funnel; left out where a step is too short to hold it */
const chips = computed(() => {
  const step = data.value.length ? length.value / data.value.length : 0
  if (!between.value || step < (vertical.value ? 36 : 44)) return []
  const middle = (room.value ? room.value + 8 : 0) + breadth.value / 2
  return data.value.slice(1).map((s, i) => {
    const m = (bands.value[i]![1] + bands.value[i + 1]![0]) / 2
    return {
      s,
      from: data.value[i]!,
      drop: props.dropOff && s.dropOff !== 0 && (vertical.value ? breadth.value >= 120 : step >= 64),
      style: vertical.value ? { insetInlineStart: `${middle}px`, top: `${m}px` } : { insetInlineStart: `${m}px`, top: `${middle}px` },
    }
  })
})
const labelStyle = (m0: number, m1: number) =>
  vertical.value
    ? { insetInlineStart: '0', top: `${m0}px`, height: `${m1 - m0}px`, width: `${room.value}px` }
    : { insetInlineStart: `${m0}px`, top: '0', width: `${m1 - m0}px`, height: `${room.value}px` }

// ─── Words ──────────────────────────────────────────────────────────────────────────────────────────────────────
const say = (text: string, value: string) => text.replace(/\{\w+\}/, () => value)
const signed = (dropOff: number) => `${dropOff > 0 ? '−' : '+'}${fmt.value(Math.abs(dropOff))}`
const dropText = (dropOff: number) => say(dropOff < 0 ? t.funnelGain : t.funnelDropOff, fmt.value(Math.abs(dropOff)))
const details = (s: FunnelStageData) => {
  const out: string[] = []
  if (s.fromPrevious !== null) out.push(say(t.funnelFromPrevious, pct(s.fromPrevious)))
  if (s.index > 1 && s.fromFirst !== null) out.push(say(t.funnelFromFirst, pct(s.fromFirst)))
  if (s.dropOff !== 0) out.push(dropText(s.dropOff))
  if (s.previous !== null) out.push(`${props.previousLabel ?? t.funnelPrevious}: ${fmt.value(s.previous)}`)
  return out
}
const stageText = (s: FunnelStageData) => [`${s.stage.label}: ${fmt.value(s.value)}`, ...details(s)].join(', ')
const segmentText = (s: FunnelStageData, g: FunnelStageData['segments'][number]) =>
  `${s.stage.label}, ${g.segment.label}: ${fmt.value(g.value)} (${pct(g.share)})`
const ariaLabel = computed(() => props.label ?? say(t.funnelLabel, String(data.value.length)))

// ─── Interaction ────────────────────────────────────────────────────────────────────────────────────────────────
const keys = computed(() => [...data.value.map((s) => `s:${s.key}`), ...data.value.flatMap((s) => s.segments.map((g) => `g:${g.key}`))])
const marks = useChartMarks(root, () => keys.value, () => props.interactive)

function find(key: string | null) {
  for (const s of data.value) {
    if (key === `s:${s.key}`) return { s, g: undefined }
    const g = s.segments.find((x) => key === `g:${x.key}`)
    if (g) return { s, g }
  }
  return undefined
}
const active = computed(() => find(marks.active.value))
watch(() => active.value?.s.index ?? null, (i) => emit('hover', i === null ? null : data.value[i]!.stage, i))

const idOf = (s: FunnelStageData) => s.stage.id ?? s.index
const isSelected = (s: FunnelStageData) => props.selectable && selected.value !== null && String(selected.value) === String(idOf(s))
const dimmed = (s: FunnelStageData) => {
  if (active.value) return active.value.s !== s
  return data.value.some(isSelected) && !isSelected(s)
}

const tip = computed(() => {
  const a = active.value
  const d = a && drawn.value[a.s.index]
  if (!d || !box.value) return null
  const middle = (room.value ? room.value + 8 : 0) + breadth.value / 2
  const x = vertical.value ? middle : (d.m0 + d.m1) / 2
  return {
    x: isRtl(box.value) ? W.value - x : x,
    y: vertical.value ? d.m0 : middle - (d.width * breadth.value) / 2,
  }
})

function pick(key: string | null) {
  const hit = find(key)
  if (!props.interactive || !props.selectable || !hit) return
  selected.value = isSelected(hit.s) ? null : idOf(hit.s)
  emit('select', hit.s.stage, hit.s.index, hit.g?.segment ?? null)
}
function onKeydown(e: KeyboardEvent) {
  const key = marks.keyOf(e)
  const hit = find(key)
  if (!props.interactive || !hit || e.ctrlKey || e.metaKey || e.altKey) return
  const { s, g } = hit
  const k = logicalKey(e, root.value)
  const [prev, next, before, after] = vertical.value
    ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
    : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
  // Along the funnel a segment goes on to the same segment of the next stage
  const stage = (to: FunnelStageData | undefined) => {
    if (!to) return
    const same = g && to.segments.find((x) => x.segment.label === g.segment.label)
    marks.focus(same ? `g:${same.key}` : `s:${to.key}`)
  }
  if (k === 'Enter' || k === ' ') {
    if (!props.selectable) return
    pick(key)
  } else if (k === 'Escape') {
    if (!marks.clear()) return
    e.stopPropagation()
  } else if (k === next || k === prev) stage(data.value[s.index + (k === next ? 1 : -1)])
  else if (k === 'Home') stage(data.value[0])
  else if (k === 'End') stage(data.value.at(-1))
  else if ((k === before || k === after) && s.segments.length) {
    // The whole stage comes before its first segment
    const i = (g ? s.segments.indexOf(g) : -1) + (k === after ? 1 : -1)
    if (i < s.segments.length && i >= -1) marks.focus(i < 0 ? `s:${s.key}` : `g:${s.segments[i]!.key}`)
  } else return
  e.preventDefault()
}

defineExpose({
  /** Moves the keyboard focus to a stage, by its index */
  focusStage: (index: number) => marks.focus(data.value[index] && `s:${data.value[index]!.key}`),
})
</script>

<template>
  <div
    ref="root"
    class="m3-funnel"
    :class="!vertical && 'm3-funnel-horizontal'"
    :style="{ '--m3-funnel-stages': Math.max(1, stages.length) }"
    role="group"
    :aria-label="ariaLabel"
    @click="pick(marks.keyOf($event))"
    @keydown="onKeydown"
  >
    <div ref="box" class="relative min-h-0 w-full flex-1">
      <!-- Mirrored whole in a right-to-left page; there's no text in it -->
      <svg
        v-if="data.length"
        class="block select-none overflow-visible m3-rtl:-scale-x-100"
        :width="W"
        :height="H"
        :viewBox="`0 0 ${W} ${H}`"
        :role="interactive ? 'none' : undefined"
        :aria-hidden="interactive ? undefined : 'true'"
      >
        <template v-for="d in drawn" :key="d.key">
          <path v-if="d.connector" :d="d.connector" :fill="d.color" opacity="0.16" data-funnel-connector />
        </template>
        <template v-for="d in drawn" :key="d.key">
          <g
            class="m3-chart-mark transition-opacity duration-200"
            :class="selectable && 'cursor-pointer'"
            :opacity="dimmed(d.s) ? 0.4 : 1"
            :role="interactive ? (selectable ? 'button' : 'img') : undefined"
            :aria-label="interactive ? stageText(d.s) : undefined"
            :aria-pressed="interactive && selectable ? isSelected(d.s) : undefined"
            data-funnel-stage
            v-bind="marks.mark(d.key)"
          >
            <path class="m3-chart-ring" :d="d.d" :fill="d.covered ? 'transparent' : d.color" />
          </g>
          <g
            v-for="g in d.segments"
            :key="g.key"
            class="m3-chart-mark transition-opacity duration-200"
            :class="selectable && 'cursor-pointer'"
            :opacity="dimmed(d.s) || (active?.g && active.g !== g.g) ? 0.4 : 1"
            :role="interactive ? (selectable ? 'button' : 'img') : undefined"
            :aria-label="interactive ? segmentText(d.s, g.g) : undefined"
            data-funnel-segment
            v-bind="marks.mark(g.key)"
          >
            <path class="m3-chart-ring" :d="g.d" :fill="g.color" />
          </g>
          <!-- Dashes over a light line, to be seen on the stage as well as around it -->
          <g v-if="d.previous" fill="none" pointer-events="none" data-funnel-previous>
            <path :d="d.previous" stroke="var(--color-surface)" stroke-width="3" stroke-opacity="0.7" />
            <path :d="d.previous" stroke="var(--color-on-surface)" stroke-width="1.5" stroke-dasharray="4 3" />
          </g>
        </template>
      </svg>
      <div v-else class="flex h-full items-center justify-center text-body-medium text-on-surface-variant">
        <slot name="empty">{{ t.statsNoData }}</slot>
      </div>

      <template v-if="labels">
        <div
          v-for="d in drawn"
          :key="d.key"
          class="pointer-events-none absolute flex flex-col overflow-hidden transition-opacity duration-200"
          :class="[vertical ? 'justify-center' : 'items-center justify-end text-center', dimmed(d.s) && 'opacity-50']"
          :style="labelStyle(d.m0, d.m1)"
          aria-hidden="true"
          data-funnel-label
        >
          <slot name="label" :stage="d.s.stage" :index="d.s.index" :value="d.s.value" :formatted="fmt(d.s.value)" :from-first="d.s.fromFirst" :from-previous="d.s.fromPrevious">
            <div class="flex max-w-full items-center gap-1 text-label-large text-on-surface">
              <MIcon v-if="d.s.stage.icon" :name="d.s.stage.icon" :size="18" class="shrink-0 text-on-surface-variant" />
              <span class="truncate" dir="auto">{{ d.s.stage.label }}</span>
            </div>
            <div class="max-w-full truncate text-body-small tabular-nums text-on-surface-variant">
              <bdi>{{ fmt(d.s.value) }}</bdi><template v-if="d.s.index && (conversion === 'both' || conversion === 'first')"> · {{ pct(d.s.fromFirst) }}</template>
            </div>
          </slot>
        </div>
      </template>

      <div
        v-for="c in chips"
        :key="c.s.key"
        class="pointer-events-none absolute w-max -translate-y-1/2 -translate-x-1/2 m3-rtl:translate-x-1/2"
        :style="c.style"
        aria-hidden="true"
        data-funnel-conversion
      >
        <slot name="conversion" :stage="c.s.stage" :index="c.s.index" :from="c.from.stage" :from-previous="c.s.fromPrevious" :drop-off="c.s.dropOff">
          <div
            class="flex items-center whitespace-nowrap bg-surface-container-highest text-label-medium tabular-nums text-on-surface"
            :class="vertical ? 'gap-1.5 rounded-full px-2 py-0.5' : 'flex-col rounded-sm px-1.5 py-0.5'"
          >
            <span>{{ pct(c.s.fromPrevious) }}</span>
            <span v-if="c.drop" class="text-label-small text-on-surface-variant" dir="ltr">{{ signed(c.s.dropOff) }}</span>
          </div>
        </slot>
      </div>

      <MChartTip v-if="tip && active" :x="tip.x" :y="tip.y" :width="W">
        <slot
          name="tooltip"
          :stage="active.s.stage"
          :index="active.s.index"
          :segment="active.g?.segment"
          :value="(active.g ?? active.s).value"
          :formatted="fmt((active.g ?? active.s).value)"
          :from-first="active.s.fromFirst"
          :from-previous="active.s.fromPrevious"
          :drop-off="active.s.dropOff"
        >
          <div class="font-medium">{{ active.s.stage.label }}</div>
          <div v-if="active.g" class="tabular-nums">{{ active.g.segment.label }}: <bdi>{{ fmt(active.g.value) }}</bdi> · {{ pct(active.g.share) }}</div>
          <template v-else>
            <div class="tabular-nums"><bdi>{{ fmt(active.s.value) }}</bdi></div>
            <div v-for="line in details(active.s)" :key="line" class="tabular-nums">{{ line }}</div>
          </template>
        </slot>
      </MChartTip>
    </div>

    <ul v-if="legend && data.length && (series.length || compared)" class="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-label-medium text-on-surface-variant" data-funnel-legend>
      <li v-for="x in series" :key="x.label" class="flex items-center gap-1.5">
        <span class="size-2.5 rounded-full" :style="{ backgroundColor: seriesPaint.get(x.label) }" />{{ x.label }}
      </li>
      <template v-if="compared">
        <li v-if="!series.length" class="flex items-center gap-1.5">
          <span class="size-2.5 rounded-full" :style="{ backgroundColor: colorOf(color) }" />{{ currentLabel ?? t.funnelCurrent }}
        </li>
        <li class="flex items-center gap-1.5">
          <span class="size-2.5 rounded-full border-[1.5px] border-dashed border-on-surface" />{{ previousLabel ?? t.funnelPrevious }}
        </li>
      </template>
    </ul>

    <ul v-if="!interactive && data.length" class="sr-only">
      <li v-for="s in data" :key="s.key">{{ stageText(s) }}</li>
    </ul>
  </div>
</template>

<style>
/* Defaults in the base layer so a size class on the component wins (see MShape). */
@layer base {
  .m3-funnel {
    display: flex;
    flex-direction: column;
    height: calc(var(--m3-funnel-stages, 4) * 4.25rem);
  }
  .m3-funnel-horizontal {
    height: 18rem;
  }
}

/* The keyboard's focus on a mark (see MSankey) */
.m3-chart-mark {
  outline: none;
}
.m3-chart-mark:focus-visible .m3-chart-ring:not([stroke]) {
  stroke: var(--color-secondary);
  stroke-width: 3px;
}
</style>

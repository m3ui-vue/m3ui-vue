<script lang="ts">
/** A category's share of the spending in an `MBudgetBar` */
export interface BudgetSegment {
  label: string
  value: number
  /** An M3 color role (`primary`, `tertiary`...) or any CSS color; defaults to the next of a set of roles */
  color?: string
  /** Material Symbol shown in the legend instead of the color dot */
  icon?: string
}
</script>

<script setup lang="ts">
/**
 * Spending against a budget, as in a banking or budgeting app: a bar filled up to what's been spent, optionally split
 * into categories, with "spent of budget" above and what's left below. Nearing the budget (`warnAt`) the fill turns to
 * the warning color; past it the bar fills completely, a tick marks where the budget ended, the overspent stretch is
 * hatched and the text says how far over it went, in the error color. Amounts are formatted with Intl for `currency`.
 *
 * Not an M3 component: built on M3's linear progress geometry (rounded track, 4dp gaps between the parts and before
 * the track, secondary-container track) like MMeterGroup.
 *
 * @slot label Replaces the title on the left of the header
 * @slot summary Replaces "spent of budget" on the right of the header. Slot props: `{ spent, budget, over }`
 * @slot footer Replaces the line under the bar. Slot props: `{ spent, budget, remaining, over, percent }`
 * @event select A segment or legend entry was clicked: `(segment, index)`
 */
import { computed, onMounted, ref } from 'vue'
import MIcon from './MIcon.vue'
import { shouldReduceMotion } from '../composables/motion'
import { useLocale, formatMessage } from '../composables/useLocale'
import { segmentColor, colorOf } from '../composables/_colorRole'

const props = withDefaults(defineProps<{
  /** The budget */
  budget: number
  /** What's been spent; defaults to the sum of the segments */
  spent?: number
  /** Spending by category, drawn as parts of the fill */
  segments?: BudgetSegment[]
  /** Title above the bar */
  label?: string
  /** ISO 4217 code for the amounts */
  currency?: string
  /** Formats an amount; overrides `currency` */
  format?: (value: number) => string
  /** Share of the budget (0–1) from which a plain fill turns to the warning color; `false` never */
  warnAt?: number | false
  /** The plain fill's color (an M3 role or CSS color) while under `warnAt` */
  color?: string
  /** Bar thickness */
  size?: 'sm' | 'md' | 'lg'
  /** Shows "spent of budget" in the header */
  summary?: boolean
  /** Shows what's left (or how far over) under the bar */
  showRemaining?: boolean
  /** Lists the segments under the bar */
  legend?: boolean
  /** Grows the fill in on mount (off with reduced motion) */
  animate?: boolean
  /** BCP 47 language for amounts; defaults to the app's locale */
  locale?: string
}>(), {
  warnAt: 0.8,
  color: 'primary',
  currency: 'USD',
  size: 'md',
  summary: true,
  showRemaining: true,
  legend: true,
  animate: true,
})

const emit = defineEmits<{ select: [segment: BudgetSegment, index: number] }>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)

const nf = computed(() => {
  try { return new Intl.NumberFormat(lang.value, { style: 'currency', currency: props.currency }) } catch { return new Intl.NumberFormat(lang.value) }
})
const fmt = (v: number) => (props.format ? props.format(v) : nf.value.format(v))

const segs = computed(() => props.segments ?? [])
const spentTotal = computed(() => props.spent ?? segs.value.reduce((s, x) => s + Math.max(0, x.value), 0))
const budget = computed(() => Math.max(0, props.budget))
const over = computed(() => spentTotal.value > budget.value)
const warn = computed(() => !over.value && props.warnAt !== false && budget.value > 0 && spentTotal.value / budget.value >= props.warnAt)
const remaining = computed(() => budget.value - spentTotal.value)
const percent = computed(() => (budget.value > 0 ? spentTotal.value / budget.value : spentTotal.value > 0 ? Infinity : 0))
/** The bar's whole: the budget, or what was spent once it's past it */
const whole = computed(() => Math.max(budget.value, spentTotal.value) || 1)

// The parts of the fill: the segments, or one plain fill colored by the state
const parts = computed(() => {
  if (segs.value.length) {
    return segs.value
      .map((s, index) => ({ index, share: Math.max(0, s.value) / whole.value, color: segmentColor(s.color, index) }))
      .filter((p) => p.share > 0)
  }
  const role = over.value ? 'error' : warn.value ? 'warning' : props.color
  return spentTotal.value > 0 ? [{ index: -1, share: spentTotal.value / whole.value, color: colorOf(role)! }] : []
})

const thickness = computed(() => ({ sm: 4, md: 12, lg: 20 })[props.size])
const gapPx = computed(() => (props.size === 'sm' ? 2 : 4))
const hasTrack = computed(() => spentTotal.value < whole.value)
const totalGap = computed(() => Math.max(0, parts.value.length + (hasTrack.value ? 1 : 0) - 1) * gapPx.value)
const widthOf = (share: number) => `calc((100% - ${totalGap.value}px) * ${share})`
/** Where the budget ends along the bar, once it's been passed */
const budgetAt = computed(() => budget.value / whole.value)

const reduced = shouldReduceMotion()
const shown = ref(!props.animate || reduced)
onMounted(() => {
  if (!shown.value) requestAnimationFrame(() => requestAnimationFrame(() => { shown.value = true }))
})

const hovered = ref<number | null>(null)

const summaryText = computed(() => formatMessage(t.budgetSpentOf, { spent: fmt(spentTotal.value), budget: fmt(budget.value) }, lang.value))
const remainingText = computed(() =>
  over.value
    ? formatMessage(t.budgetOver, { amount: fmt(-remaining.value) }, lang.value)
    : formatMessage(t.budgetLeft, { amount: fmt(remaining.value) }, lang.value),
)
const percentText = computed(() =>
  Number.isFinite(percent.value) ? new Intl.NumberFormat(lang.value, { style: 'percent', maximumFractionDigits: 0 }).format(percent.value) : '',
)
</script>

<template>
  <div class="m3-budget-bar flex flex-col gap-2" role="group" :aria-label="label" :data-state="over ? 'over' : warn ? 'warning' : 'ok'">
    <div v-if="label || $slots.label || summary || $slots.summary" class="flex items-baseline justify-between gap-4">
      <span class="min-w-0 truncate text-title-small font-medium text-on-surface"><slot name="label">{{ label }}</slot></span>
      <span v-if="summary || $slots.summary" class="shrink-0 text-body-medium tabular-nums text-on-surface-variant">
        <slot name="summary" :spent="spentTotal" :budget="budget" :over="over">{{ summaryText }}</slot>
      </span>
    </div>

    <div class="relative">
      <div
        class="flex w-full rounded-full"
        :class="size !== 'sm' && 'overflow-hidden'"
        :style="{ height: `${thickness}px`, gap: `${gapPx}px` }"
        role="meter"
        aria-valuemin="0"
        :aria-valuemax="budget"
        :aria-valuenow="Math.min(spentTotal, budget)"
        :aria-valuetext="`${summaryText}, ${remainingText}`"
        :aria-label="label"
      >
        <div
          v-for="p in parts"
          :key="p.index"
          data-budget-part
          class="m3-budget-part h-full shrink-0"
          :class="[p.index >= 0 && 'cursor-pointer', hovered !== null && hovered !== p.index && 'opacity-40', size === 'sm' && 'rounded-full']"
          :style="{ width: shown ? widthOf(p.share) : '0px', backgroundColor: p.color }"
          @mouseenter="p.index >= 0 && (hovered = p.index)"
          @mouseleave="hovered = null"
          @click="p.index >= 0 && emit('select', segs[p.index]!, p.index)"
        />
        <div v-if="hasTrack || !shown" class="h-full min-w-0 flex-1 bg-secondary-container" :class="size === 'sm' && 'rounded-full'" />
      </div>
      <!-- Past the budget: the overspent stretch hatched, and a tick where the budget ended -->
      <template v-if="over && shown">
        <div
          data-budget-overflow
          aria-hidden="true"
          class="m3-budget-overflow pointer-events-none absolute inset-y-0 end-0 rounded-e-full"
          :style="{ width: `${(1 - budgetAt) * 100}%` }"
        />
        <div
          data-budget-marker
          aria-hidden="true"
          class="pointer-events-none absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-on-surface m3-rtl:translate-x-1/2"
          :style="{ insetInlineStart: `${budgetAt * 100}%` }"
        />
      </template>
    </div>

    <div v-if="showRemaining || $slots.footer" class="flex items-center justify-between gap-4 text-body-medium">
      <slot name="footer" :spent="spentTotal" :budget="budget" :remaining="remaining" :over="over" :percent="percent">
        <span class="inline-flex min-w-0 items-center gap-1" :class="over ? 'text-error' : warn ? 'text-on-surface' : 'text-on-surface-variant'">
          <MIcon v-if="over" name="error" :size="18" class="shrink-0" />
          <MIcon v-else-if="warn" name="warning" :size="18" class="shrink-0 text-warning" />
          <span class="truncate">{{ remainingText }}</span>
        </span>
        <span class="shrink-0 tabular-nums" :class="over ? 'text-error' : 'text-on-surface-variant'">{{ percentText }}</span>
      </slot>
    </div>

    <ul v-if="legend && segs.length" class="mt-1 flex flex-wrap gap-x-5 gap-y-2" aria-hidden="true">
      <li
        v-for="(s, i) in segs"
        :key="i"
        class="flex cursor-pointer items-center gap-2 text-body-medium transition-opacity"
        :class="hovered !== null && hovered !== i && 'opacity-40'"
        @mouseenter="hovered = i"
        @mouseleave="hovered = null"
        @click="emit('select', s, i)"
      >
        <MIcon v-if="s.icon" :name="s.icon" :size="18" :style="{ color: segmentColor(s.color, i) }" />
        <span v-else class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: segmentColor(s.color, i) }" />
        <span class="text-on-surface">{{ s.label }}</span>
        <span class="tabular-nums text-on-surface-variant">{{ fmt(s.value) }}</span>
      </li>
    </ul>
  </div>
</template>

<style>
.m3-budget-part {
  transition:
    width 700ms cubic-bezier(0.2, 0, 0, 1),
    opacity 150ms,
    background-color 300ms;
}
/* The overspent stretch: on-error stripes over whatever fills it */
.m3-budget-overflow {
  background-image: repeating-linear-gradient(
    -45deg,
    color-mix(in srgb, var(--color-on-error) 45%, transparent) 0 3px,
    transparent 3px 7px
  );
}
@media (prefers-reduced-motion: reduce) {
  .m3-budget-part {
    transition: none;
  }
}
:root[data-m3-motion='reduce'] .m3-budget-part {
  transition: none;
}
</style>

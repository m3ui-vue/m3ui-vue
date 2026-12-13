<script lang="ts">
/** One part of the context window */
export interface TokenSegment {
  /** `system`, `history`, `attachments`, `output` get a built-in label and color; anything else needs `label` */
  key?: 'system' | 'history' | 'attachments' | 'output' | (string & {})
  /** The name shown (default: the locale's for a built-in `key`) */
  label?: string
  /** Tokens it takes */
  tokens: number
  /** An M3 color role (`primary`, `tertiary`…) or any CSS color */
  color?: string
}
</script>

<script setup lang="ts">
/**
 * How full a model's context window is. Not an M3 component (built from M3 pieces). Pass `limit` and either the
 * `segments` it's made of (system prompt, history, attachments, room kept for the output, each in its own color) or
 * just `used`. The `bar` variant is an MMeterGroup with a legend; the `ring` variant is a compact MCircleProgressBar
 * with the percentage, for a composer's toolbar, that opens the breakdown in a rich tooltip on hover, focus or tap.
 * Past `warnAt` the summary turns to the error color with a warning, and past the limit it says by how much.
 * Numbers are compact and localized (`45K of 200K tokens`).
 *
 * @slot summary Replaces the bar's "used of limit" text; `used`, `limit`, `ratio`, `state`
 */
import { computed, ref } from 'vue'
import MIcon from './MIcon.vue'
import MMeterGroup from './MMeterGroup.vue'
import MTooltip from './MTooltip.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import type { MeterItem } from './MMeterGroup.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatCompact } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** The context window, in tokens */
    limit: number
    /** What fills it, part by part */
    segments?: TokenSegment[]
    /** Tokens used, when there are no `segments` */
    used?: number
    /** A bar with a legend, or a compact ring */
    variant?: 'bar' | 'ring'
    /** The share (0–1) from which it warns */
    warnAt?: number
    /** A title above the bar; the ring's accessible name and tooltip title (default: the "used of limit" text) */
    label?: string
    /** The bar's thickness */
    size?: 'sm' | 'md' | 'lg'
    /** The bar's legend */
    legend?: boolean
    /** Ring diameter in px */
    ringSize?: number
    /** BCP-47 language for the numbers (default: the app's locale) */
    locale?: string
  }>(),
  { variant: 'bar', warnAt: 0.8, size: 'sm', legend: true, ringSize: 24 },
)

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)

const BUILT_IN: Record<string, { key: 'aiTokenSystem' | 'aiTokenHistory' | 'aiTokenAttachments' | 'aiTokenOutput'; color: string }> = {
  system: { key: 'aiTokenSystem', color: 'secondary' },
  history: { key: 'aiTokenHistory', color: 'primary' },
  attachments: { key: 'aiTokenAttachments', color: 'tertiary' },
  output: { key: 'aiTokenOutput', color: 'outline' },
}

const items = computed<MeterItem[]>(() =>
  (props.segments ?? []).map((s) => {
    const b = s.key ? BUILT_IN[s.key] : undefined
    return { label: s.label ?? (b ? t[b.key] : s.key ?? ''), value: s.tokens, color: s.color ?? b?.color }
  }),
)
const used = computed(() => (props.segments ? props.segments.reduce((n, s) => n + Math.max(0, s.tokens), 0) : Math.max(0, props.used ?? 0)))
const ratio = computed(() => (props.limit > 0 ? used.value / props.limit : 0))
const state = computed<'ok' | 'warn' | 'over'>(() => (ratio.value > 1 ? 'over' : ratio.value >= props.warnAt ? 'warn' : 'ok'))

const fmt = (n: number) => formatCompact(n, lang.value)
const pf = computed(() => new Intl.NumberFormat(lang.value, { style: 'percent', maximumFractionDigits: 0 }))
const summaryText = computed(() => formatMessage(t.aiTokensUsed, { used: fmt(used.value), limit: fmt(props.limit) }, lang.value))
const statusText = computed(() => {
  if (state.value === 'over') return formatMessage(t.aiTokensOver, { count: fmt(used.value - props.limit) }, lang.value)
  if (state.value === 'warn') return `${t.aiContextNearLimit} · ${formatMessage(t.aiTokensLeft, { count: fmt(props.limit - used.value) }, lang.value)}`
  return formatMessage(t.aiTokensLeft, { count: fmt(props.limit - used.value) }, lang.value)
})
const meterItems = computed<MeterItem[]>(() => (props.segments ? items.value : [{ label: summaryText.value, value: used.value, color: 'primary' }]))

const tipOpen = ref(false)
</script>

<template>
  <div v-if="variant === 'bar'" class="m3-token-meter flex flex-col gap-1" :data-state="state">
    <MMeterGroup
      :items="meterItems"
      :max="Math.max(limit, used)"
      :label="label"
      :size="size"
      :legend="legend && !!segments"
      :show-remaining="false"
      :format="fmt"
      :locale="lang"
    >
      <template #summary>
        <slot name="summary" :used="used" :limit="limit" :ratio="ratio" :state="state">
          <span :class="state !== 'ok' && 'text-error'">{{ summaryText }}</span>
        </slot>
      </template>
    </MMeterGroup>
    <p
      class="flex items-center gap-1 text-body-small tabular-nums"
      :class="state === 'ok' ? 'text-on-surface-variant' : 'text-error'"
      aria-live="polite"
    >
      <MIcon v-if="state !== 'ok'" name="warning" :size="16" filled class="shrink-0" />
      {{ statusText }}
    </p>
  </div>

  <MTooltip v-else v-model="tipOpen" rich :delay="300" class="m3-token-meter m3-token-meter--ring" :data-state="state">
    <button
      type="button"
      class="m3-token-meter__ring relative inline-flex h-8 items-center gap-1.5 rounded-full pe-2 ps-1 text-label-medium tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-secondary"
      :class="state === 'ok' ? 'text-on-surface-variant' : 'text-error'"
      :aria-label="`${label ?? summaryText}, ${pf.format(Math.min(ratio, 9.99))}. ${statusText}`"
      @click="tipOpen = !tipOpen"
    >
      <span class="m3-token-meter__layer pointer-events-none absolute inset-0 rounded-full bg-on-surface opacity-0 transition-opacity duration-150" aria-hidden="true" />
      <MCircleProgressBar
        :value="Math.min(100, ratio * 100)"
        :size="ringSize"
        :thickness="3"
        :gap-size="2"
        :color="state === 'ok' ? 'primary' : 'error'"
        hide-label
        aria-hidden="true"
      />
      <span aria-hidden="true">{{ pf.format(Math.min(ratio, 9.99)) }}</span>
    </button>
    <template #content>
      <div class="flex w-64 flex-col gap-2 py-1">
        <p class="text-title-small text-on-surface">{{ label ?? summaryText }}</p>
        <MMeterGroup
          v-if="segments"
          :items="items"
          :max="Math.max(limit, used)"
          size="sm"
          :summary="false"
          :show-remaining="false"
          :format="fmt"
          :locale="lang"
        />
        <p v-if="label" class="text-body-small tabular-nums text-on-surface-variant">{{ summaryText }}</p>
        <p class="flex items-center gap-1 text-body-small tabular-nums" :class="state === 'ok' ? 'text-on-surface-variant' : 'text-error'">
          <MIcon v-if="state !== 'ok'" name="warning" :size="16" filled class="shrink-0" />
          {{ statusText }}
        </p>
      </div>
    </template>
  </MTooltip>
</template>

<style>
.m3-token-meter__ring:hover .m3-token-meter__layer { opacity: 0.08; }
.m3-token-meter__ring:active .m3-token-meter__layer { opacity: 0.1; }
</style>

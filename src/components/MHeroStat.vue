<script setup lang="ts">
/**
 * The one number a screen is about (today's sales, active users), big: an amount that rolls in with
 * MAnimatedNumber (`format` / `locale` for currency, percent, compact), its label, a trend chip, an optional
 * sparkline and M3 Expressive shapes in the background, on a tonal (or filled) color container. Same props as
 * MStatCard (`title`, `value`, `icon`, `trend`, `trendLabel`, `animated`, `format`, `locale`, `color`, `loading`),
 * plus `size`, `variant`, `sparkline` and `shapes`. Not an M3 spec component: built from M3 Expressive pieces
 * (MaterialShapes, color containers, the type scale).
 *
 * @slot value The value, drawn your way: `{ value }` (replaces the rolling number)
 * @slot actions Buttons at the top end (an icon button, a period menu); standard icon buttons take the card's content
 *   color
 * @slot footer Extra content under the trend row and the sparkline
 */
import { computed, useId } from 'vue'
import { useLocale } from '../composables/useLocale'
import { formatStatValue, trendDirection, TREND_ICON } from '../composables/_statValue'
import MIcon from './MIcon.vue'
import MAnimatedNumber from './MAnimatedNumber.vue'
import MSparkline from './MSparkline.vue'
import MShape, { type ShapeName } from './MShape.vue'

type HeroColor = 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info'

const props = withDefaults(
  defineProps<{
    /** What the number is ("Sales today") */
    title: string
    /** The amount */
    value: string | number
    /** A Material Symbol in an expressive shape before the title */
    icon?: string
    /** Percentage change, shown in a chip: positive up (success), negative down (error), 0 flat */
    trend?: number
    /** Text next to the trend chip ("vs yesterday"); shown only with a `trend` */
    trendLabel?: string
    /** A down trend is the good one (costs, wait times): down gets the success color, up the error color */
    invertTrend?: boolean
    /**
     * A numeric value rolls in from 0 when it appears and rolls to each new value (MAnimatedNumber, with `format`
     * and `locale`). Reduced motion shows it at once
     */
    animated?: boolean
    /** Intl.NumberFormat options for a numeric value (currency, percent, compact…) */
    format?: Intl.NumberFormatOptions
    /** BCP-47 language for the value and the trend; defaults to the app's locale */
    locale?: string
    /** The color role: the container is its tonal container (or the role itself with `variant="filled"`) */
    color?: HeroColor
    /** `tonal`: the role's container color; `filled`: the role color itself, for the one card that must stand out */
    variant?: 'tonal' | 'filled'
    /** Small (a dashboard row), medium, large (a screen's headline) */
    size?: 'sm' | 'md' | 'lg'
    /** Values for a sparkline under the number, oldest first */
    sparkline?: number[]
    /** The sparkline's kind */
    sparklineType?: 'line' | 'area' | 'bar'
    /** The decorative M3 shapes in the background (one or two names, big first); false draws none */
    shapes?: ShapeName[] | false
    /** Show a skeleton placeholder instead of the value */
    loading?: boolean
  }>(),
  {
    animated: true,
    color: 'primary',
    variant: 'tonal',
    size: 'md',
    sparklineType: 'area',
    shapes: () => ['Cookie9Sided', 'Sunny'] as ShapeName[],
  },
)

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)
const titleId = `m3-hero-stat-${useId()}`

// Literal classes per role, so Tailwind sees each one
const TONAL: Record<HeroColor, string> = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  error: 'bg-error-container text-on-error-container',
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  info: 'bg-info-container text-on-info-container',
}
const FILLED: Record<HeroColor, string> = {
  primary: 'bg-primary text-on-primary',
  secondary: 'bg-secondary text-on-secondary',
  tertiary: 'bg-tertiary text-on-tertiary',
  error: 'bg-error text-on-error',
  success: 'bg-success text-on-success',
  warning: 'bg-warning text-on-warning',
  info: 'bg-info text-on-info',
}
const ICON_TONAL: Record<HeroColor, string> = {
  primary: 'bg-primary text-on-primary',
  secondary: 'bg-secondary text-on-secondary',
  tertiary: 'bg-tertiary text-on-tertiary',
  error: 'bg-error text-on-error',
  success: 'bg-success text-on-success',
  warning: 'bg-warning text-on-warning',
  info: 'bg-info text-on-info',
}
const ICON_FILLED: Record<HeroColor, string> = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  error: 'bg-error-container text-on-error-container',
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  info: 'bg-info-container text-on-info-container',
}

const filled = computed(() => props.variant === 'filled')
const surface = computed(() => (filled.value ? FILLED : TONAL)[props.color])
const iconSurface = computed(() => (filled.value ? ICON_FILLED : ICON_TONAL)[props.color])
/** The shapes and the sparkline: the role itself on its container, the on-role over the role */
const accent = computed(() => (filled.value ? `on-${props.color}` : props.color))
const shapeFill = computed(() => `var(--color-${accent.value})`)

const SIZES = {
  sm: { pad: 'p-4 gap-2', title: 'text-title-small', value: 'text-headline-large', icon: 'h-9 w-9', iconSize: 20, spark: 'h-10', big: 'h-36 w-36', small: 'h-16 w-16' },
  md: { pad: 'p-6 gap-3', title: 'text-title-medium', value: 'text-display-small', icon: 'h-11 w-11', iconSize: 24, spark: 'h-14', big: 'h-52 w-52', small: 'h-24 w-24' },
  lg: { pad: 'p-8 gap-4', title: 'text-title-large', value: 'text-display-medium', icon: 'h-14 w-14', iconSize: 28, spark: 'h-20', big: 'h-72 w-72', small: 'h-32 w-32' },
} as const
const sz = computed(() => SIZES[props.size] ?? SIZES.md)

const formatted = computed(() => formatStatValue(props.value, props.format, lang.value))

const direction = computed(() => trendDirection(props.trend))
const trendGood = computed(() => (direction.value === 'flat' ? null : (direction.value === 'up') !== props.invertTrend))
const trendChip = computed(() =>
  trendGood.value === null
    ? 'bg-surface-container-highest text-on-surface-variant'
    : trendGood.value
      ? 'bg-success-container text-on-success-container'
      : 'bg-error-container text-on-error-container',
)
const trendText = computed(() =>
  props.trend == null
    ? ''
    : new Intl.NumberFormat(lang.value, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(props.trend / 100),
)
const shapeList = computed(() => (props.shapes === false ? [] : props.shapes.slice(0, 2)))
</script>

<template>
  <div
    class="m3-hero-stat rounded-xl"
    :class="[surface, sz.pad]"
    role="group"
    :aria-labelledby="titleId"
    :data-variant="variant"
  >
    <div v-if="shapeList.length" class="pointer-events-none absolute inset-0 -z-10" aria-hidden="true" data-hero-shapes>
      <div v-if="shapeList[0]" class="absolute -end-[12%] -top-[30%] rotate-12 opacity-[0.14]" :class="sz.big">
        <MShape :shape="shapeList[0]" :fill="shapeFill" class="block h-full w-full" />
      </div>
      <div v-if="shapeList[1]" class="absolute -bottom-[18%] end-[22%] -rotate-12 opacity-[0.1]" :class="sz.small">
        <MShape :shape="shapeList[1]" :fill="shapeFill" class="block h-full w-full" />
      </div>
    </div>

    <div class="flex items-center gap-3">
      <MShape v-if="icon" shape="Cookie7Sided" class="shrink-0" :class="sz.icon">
        <div class="flex h-full w-full items-center justify-center" :class="iconSurface">
          <MIcon :name="icon" :size="sz.iconSize" />
        </div>
      </MShape>
      <span :id="titleId" class="min-w-0 flex-1 truncate font-medium opacity-90" :class="sz.title">{{ title }}</span>
      <div v-if="$slots.actions" class="-me-2 flex shrink-0 items-center gap-1" style="--m3-content-color: currentColor">
        <slot name="actions" />
      </div>
    </div>

    <div v-if="loading" class="h-12 w-40 max-w-full animate-pulse rounded-lg bg-current opacity-10" data-hero-skeleton />
    <div v-else class="truncate font-medium tabular-nums" :class="sz.value" data-hero-value>
      <slot name="value" :value="value">
        <MAnimatedNumber v-if="animated && typeof value === 'number'" :value="value" :from="0" :format="format" :locale="locale" />
        <template v-else>{{ formatted }}</template>
      </slot>
    </div>

    <div v-if="trend != null" class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span class="inline-flex h-7 items-center gap-1 rounded-full ps-2 pe-3 text-label-large font-medium tabular-nums" :class="trendChip" data-hero-trend>
        <MIcon :name="TREND_ICON[direction!]" :size="18" />
        {{ trendText }}
      </span>
      <span v-if="trendLabel" class="text-label-large opacity-80">{{ trendLabel }}</span>
    </div>

    <MSparkline
      v-if="sparkline && sparkline.length"
      :data="sparkline"
      :type="sparklineType"
      :color="accent"
      class="mt-1 w-full"
      :class="sz.spark"
    />

    <slot name="footer" />
  </div>
</template>

<style>
/* Layout defaults in the base layer so a consumer's position / display class wins (see MShape) */
@layer base {
  .m3-hero-stat {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
}
</style>

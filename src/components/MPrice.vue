<script setup lang="ts">
/**
 * A price: the amount in the app's language and the given currency, optionally the previous price struck through
 * with the discount as a chip, a unit (`/kg`, `/month`), the cents raised small, and "Free" for 0. It can roll to a
 * new amount (`animated`, for totals that change). Every commerce component draws its prices with it, so
 * `createM3UI({ defaults: { MPrice: { currency: 'ARS' } } })` sets the currency of a whole store. Not an M3 spec
 * component: built from the type scale and a tertiary chip.
 *
 * @slot start Before the amount (e.g. "From")
 * @slot end After everything (e.g. a tax note)
 */
import { computed } from 'vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { globalDefault } from '../composables/_useDefaults'
import { formatMoney, formatPercent, moneyFormat, moneyParts, type MoneyOptions } from '../composables/_money'
import MAnimatedNumber from './MAnimatedNumber.vue'

const props = withDefaults(defineProps<{
  /** The amount */
  value: number
  /** The price before a discount: struck through, and the discount shown when it's higher than `value` */
  compareAt?: number
  /** ISO 4217 code (`USD`, `ARS`, `EUR`…); `''` for a plain number. App-wide with `defaults.MPrice.currency` */
  currency?: string
  /** `auto`: the dollar-sign currencies say their country (AR$, MX$); else Intl's (`narrowSymbol`: a plain $ for any dollar or peso) */
  currencyDisplay?: 'auto' | 'symbol' | 'narrowSymbol' | 'code' | 'name'
  /** Drop the decimals of whole amounts (1.500 instead of 1.500,00) */
  trimZeros?: boolean
  /** The discount chip, when `compareAt` is higher: as a percentage, as an amount, or none */
  discount?: 'percent' | 'amount' | 'none'
  /** After the amount, smaller: `/kg`, `/month`, `per person` */
  unit?: string
  /** The cents raised and small, as price tags write them */
  superscript?: boolean
  /** "Free" for an amount of 0 */
  free?: boolean
  /** Rolls its digits to a new amount (cart totals); the cents stay inline */
  animated?: boolean
  /** Title-small to headline-medium */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** `inline`: one row; `stacked`: the previous price above the amount */
  layout?: 'inline' | 'stacked'
}>(), {
  compareAt: undefined,
  currency: () => globalDefault('MPrice', 'currency', ''),
  currencyDisplay: () => globalDefault('MPrice', 'currencyDisplay', 'auto'),
  trimZeros: () => globalDefault('MPrice', 'trimZeros', false),
  discount: 'percent',
  unit: undefined,
  superscript: false,
  free: false,
  animated: false,
  size: 'md',
  layout: 'inline',
})

const locale = useLocale()

const money = computed<MoneyOptions>(() => ({
  currency: props.currency || undefined,
  currencyDisplay: props.currencyDisplay === 'auto' ? undefined : props.currencyDisplay,
  trimZeros: props.trimZeros,
}))
const isFree = computed(() => props.free && props.value === 0)
const parts = computed(() => moneyParts(props.value, locale.lang, money.value))
const text = computed(() => (isFree.value ? locale.commerceFree : parts.value.map((p) => p.value).join('')))
const animatedFormat = computed(() => moneyFormat(props.value, money.value))

const onSale = computed(() => props.compareAt !== undefined && props.compareAt > props.value)
const compareText = computed(() => (props.compareAt === undefined ? '' : formatMoney(props.compareAt, locale.lang, money.value)))
const offText = computed(() => {
  if (!onSale.value || props.discount === 'none') return ''
  const before = props.compareAt!
  const n = props.discount === 'amount'
    ? formatMoney(before - props.value, locale.lang, money.value)
    : formatPercent(Math.round(((before - props.value) / before) * 100) / 100, locale.lang)
  return formatMessage(locale.commerceOff, { n }, locale.lang)
})

/** What assistive technology reads: the amount, its unit, the previous price, the discount */
const spoken = computed(() =>
  [
    `${text.value}${props.unit ? ` ${props.unit}` : ''}`,
    props.compareAt !== undefined && props.compareAt !== props.value ? `${locale.commercePreviousPrice} ${compareText.value}` : '',
    offText.value,
  ].filter(Boolean).join(', '),
)

const SIZES = {
  sm: { value: 'text-title-small', other: 'text-body-small' },
  md: { value: 'text-title-medium', other: 'text-body-medium' },
  lg: { value: 'text-title-large', other: 'text-body-medium' },
  xl: { value: 'text-headline-medium', other: 'text-body-large' },
} as const
const sz = computed(() => SIZES[props.size])
const raised = (type: string) => props.superscript && (type === 'decimal' || type === 'fraction')
</script>

<template>
  <span
    class="m3-price inline-flex flex-wrap gap-x-2"
    :class="layout === 'stacked' ? 'flex-col items-start gap-y-0' : 'items-baseline gap-y-0.5'"
    :data-on-sale="onSale || undefined"
  >
    <span class="sr-only">{{ spoken }}</span>
    <s
      v-if="layout === 'stacked' && compareAt !== undefined && compareAt !== value"
      aria-hidden="true"
      class="m3-price-before text-on-surface-variant tabular-nums"
      :class="sz.other"
    >{{ compareText }}</s>
    <span class="inline-flex items-baseline gap-x-2" aria-hidden="true">
      <slot name="start" />
      <span class="m3-price-value font-medium tabular-nums text-on-surface" :class="sz.value">
        <template v-if="isFree">{{ locale.commerceFree }}</template>
        <MAnimatedNumber v-else-if="animated" :value="value" :format="animatedFormat" :locale="locale.lang" />
        <template v-else>
          <!-- Raised cents drop the separator, as price tags do (the spoken text above keeps it) -->
          <template v-for="(p, i) in parts" :key="i">
            <template v-if="p.type === 'decimal' && superscript" />
            <span v-else-if="raised(p.type)" class="m3-price-cents">{{ p.value }}</span>
            <template v-else>{{ p.value }}</template>
          </template>
        </template>
        <span v-if="unit" class="m3-price-unit ms-0.5 font-normal text-on-surface-variant">{{ unit }}</span>
      </span>
      <s
        v-if="layout === 'inline' && compareAt !== undefined && compareAt !== value"
        class="m3-price-before text-on-surface-variant tabular-nums"
        :class="sz.other"
      >{{ compareText }}</s>
      <span
        v-if="offText"
        class="m3-price-off self-center rounded-sm bg-tertiary-container px-1.5 py-0.5 text-label-medium whitespace-nowrap text-on-tertiary-container"
      >{{ offText }}</span>
      <slot name="end" />
    </span>
  </span>
</template>

<style>
@layer base {
  .m3-price-cents {
    font-size: 0.6em;
    vertical-align: 0.7em;
    line-height: 0;
    margin-inline-start: 0.05em;
  }
  .m3-price-unit {
    font-size: 0.75em;
  }
}
</style>

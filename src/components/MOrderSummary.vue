<script lang="ts">
/** An extra line of an MOrderSummary: a fee, a gift wrap, a tip. A negative amount lowers the total */
export interface OrderSummaryLine {
  label: string
  amount: number
  /** Smaller text under the label */
  hint?: string
}
</script>

<script setup lang="ts">
/**
 * The totals of an order, for a cart or a checkout: subtotal (with the item count), discount, shipping ("Free" at 0),
 * taxes, your own lines, and the total, which rolls to its new amount as the order changes. Optionally a coupon field
 * that turns into a removable chip once a code is applied, and the checkout button. The component only adds up and
 * shows: applying a coupon is yours (`apply-coupon`, then set `coupon` or `couponError`). Not an M3 spec component.
 *
 * @slot title A heading above the lines
 * @slot lines More lines, after taxes: `{ money }` (formats an amount as the summary does)
 * @slot before-total Between the lines and the total: a free-shipping progress, a note
 * @slot actions Replaces the checkout button: `{ total }`
 * @event apply-coupon A code was entered and applied (trimmed)
 * @event update:coupon The applied code was removed (null)
 * @event checkout The checkout button was pressed
 */
import { computed, ref } from 'vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatMoney } from '../composables/_money'
import { globalDefault } from '../composables/_useDefaults'
import MButton from './MButton.vue'
import MChip from './MChip.vue'
import MDivider from './MDivider.vue'
import MPrice from './MPrice.vue'
import MTextField from './MTextField.vue'

const props = withDefaults(defineProps<{
  subtotal: number
  /** How many items the subtotal is for, shown next to it */
  items?: number
  /** Taken off the subtotal (a positive amount) */
  discount?: number
  /** 0 shows "Free"; unset, no shipping line (not calculated yet) */
  shipping?: number
  tax?: number
  /** Lines of yours, after taxes */
  lines?: OrderSummaryLine[]
  /** The total; unset, subtotal − discount + shipping + tax + your lines */
  total?: number
  /** ISO 4217 code; unset, MPrice's (app-wide with `defaults.MPrice.currency`) */
  currency?: string
  /** A coupon field */
  couponField?: boolean
  /** The applied coupon's code (v-model:coupon): shown as a chip that removes it */
  coupon?: string | null
  /** The coupon was refused: the message under the field */
  couponError?: string
  /** The coupon is being checked */
  couponLoading?: boolean
  /** The checkout button (its text: `checkoutLabel`, default the locale's "Check out") */
  checkoutButton?: boolean
  checkoutLabel?: string
  checkoutDisabled?: boolean
  /** The checkout is in progress: the button shows a spinner */
  loading?: boolean
}>(), {
  discount: 0,
  shipping: undefined,
  tax: undefined,
  lines: () => [],
  total: undefined,
  couponField: false,
  coupon: null,
  checkoutButton: true,
  checkoutDisabled: false,
  loading: false,
  couponLoading: false,
})
const emit = defineEmits<{ 'apply-coupon': [code: string]; 'update:coupon': [code: string | null]; checkout: [] }>()
const locale = useLocale()

const computedTotal = computed(() => {
  if (props.total !== undefined) return props.total
  const sum = props.subtotal - props.discount + (props.shipping ?? 0) + (props.tax ?? 0) + props.lines.reduce((s, l) => s + l.amount, 0)
  return Math.round(sum * 100) / 100
})
const itemsText = computed(() => (props.items === undefined ? '' : formatMessage(locale.commerceItems, { count: props.items }, locale.lang)))

// For the #lines slot: an amount written as the summary's prices are (read in setup: globalDefault needs the instance)
const appCurrency = globalDefault('MPrice', 'currency', '')
const display = globalDefault('MPrice', 'currencyDisplay', 'auto')
const trimZeros = globalDefault('MPrice', 'trimZeros', false)
function money(v: number) {
  return formatMoney(v, locale.lang, {
    currency: (props.currency ?? appCurrency) || undefined,
    currencyDisplay: display === 'auto' ? undefined : display,
    trimZeros,
  })
}

const code = ref('')
function apply() {
  const c = code.value.trim()
  if (!c || props.couponLoading) return
  emit('apply-coupon', c)
}
function removeCoupon() {
  code.value = ''
  emit('update:coupon', null)
}
</script>

<template>
  <section class="m3-order-summary flex flex-col gap-3 text-on-surface">
    <slot name="title" />

    <dl class="flex flex-col gap-2 text-body-medium">
      <div class="flex items-baseline justify-between gap-3">
        <dt class="text-on-surface-variant">
          {{ locale.receiptSubtotal }}<template v-if="itemsText">{{ ` (${itemsText})` }}</template>
        </dt>
        <dd><MPrice :value="subtotal" :currency="currency" size="sm" class="[&_.m3-price-value]:font-normal" /></dd>
      </div>
      <div v-if="discount" class="m3-order-summary-discount flex items-baseline justify-between gap-3">
        <dt class="text-on-surface-variant">{{ locale.commerceDiscount }}<template v-if="coupon">{{ ` (${coupon})` }}</template></dt>
        <dd class="text-tertiary"><span aria-hidden="true">−</span><MPrice :value="discount" :currency="currency" size="sm" class="[&_.m3-price-value]:text-tertiary" /></dd>
      </div>
      <div v-if="shipping !== undefined" class="flex items-baseline justify-between gap-3">
        <dt class="text-on-surface-variant">{{ locale.commerceShipping }}</dt>
        <dd><MPrice :value="shipping" :currency="currency" size="sm" free /></dd>
      </div>
      <div v-if="tax !== undefined" class="flex items-baseline justify-between gap-3">
        <dt class="text-on-surface-variant">{{ locale.commerceTax }}</dt>
        <dd><MPrice :value="tax" :currency="currency" size="sm" /></dd>
      </div>
      <div v-for="(l, i) in lines" :key="i" class="flex items-baseline justify-between gap-3">
        <dt class="text-on-surface-variant">
          {{ l.label }}
          <span v-if="l.hint" class="block text-body-small">{{ l.hint }}</span>
        </dt>
        <dd><span v-if="l.amount < 0" aria-hidden="true">−</span><MPrice :value="Math.abs(l.amount)" :currency="currency" size="sm" /></dd>
      </div>
      <slot name="lines" :money="money" />
    </dl>

    <div v-if="couponField" class="m3-order-summary-coupon">
      <div v-if="coupon" class="flex flex-wrap items-center gap-2">
        <MChip type="input" icon="sell" removable selected :aria-label="formatMessage(locale.commerceRemoveCoupon, { code: coupon }, locale.lang)" @remove="removeCoupon">{{ coupon }}</MChip>
      </div>
      <form v-else class="flex items-start gap-2" @submit.prevent="apply">
        <MTextField
          v-model="code"
          :label="locale.commerceCoupon"
          :error="couponError || false"
          class="min-w-0 flex-1"
          autocomplete="off"
          autocapitalize="characters"
          enterkeyhint="done"
        />
        <MButton type="submit" variant="tonal" class="mt-2" :loading="couponLoading" :disabled="!code.trim()">{{ locale.commerceApply }}</MButton>
      </form>
    </div>

    <slot name="before-total" />

    <MDivider />
    <div class="flex items-baseline justify-between gap-3">
      <span class="text-title-medium">{{ locale.receiptTotal }}</span>
      <MPrice :value="computedTotal" :currency="currency" size="lg" animated class="m3-order-summary-total" />
    </div>

    <slot name="actions" :total="computedTotal">
      <MButton
        v-if="checkoutButton"
        size="md"
        class="m3-order-summary-checkout w-full"
        :disabled="checkoutDisabled"
        :loading="loading"
        @click="emit('checkout')"
      >{{ checkoutLabel ?? locale.commerceCheckout }}</MButton>
    </slot>
  </section>
</template>

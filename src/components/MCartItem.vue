<script setup lang="ts">
/**
 * A line of a cart: the product's thumbnail, name and chosen options ("M · Blue"), a quantity stepper, and the line's
 * total, which rolls to its new amount as the quantity changes, with the unit price below it when there are several.
 * A remove button and an optional "Save for later". `readonly` shows the quantity as text, for an order review. Not
 * an M3 spec component: a list-item-like row with MQuantityStepper and MPrice. Put it in your own list (`<li>`).
 *
 * @slot media Replaces the thumbnail
 * @slot title The name: `{ title }`
 * @slot default Below the options: a stock or delivery note
 * @slot actions More actions next to "Save for later"
 * @event update:quantity The stepper changed the quantity (v-model:quantity)
 * @event remove The remove button, or the stepper's delete at the minimum
 * @event save-for-later "Save for later" was pressed (`saveForLater`)
 */
import { computed } from 'vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatMoney } from '../composables/_money'
import { globalDefault } from '../composables/_useDefaults'
import { useItemLink, type ItemLink } from '../composables/_useItemLink'
import MButton from './MButton.vue'
import MIconButton from './MIconButton.vue'
import MPrice from './MPrice.vue'
import MQuantityStepper from './MQuantityStepper.vue'

const props = withDefaults(defineProps<{
  title: string
  image?: string
  imageAlt?: string
  /** The chosen options: a line of text, or a list joined with " · " */
  options?: string | string[]
  /** The unit price */
  price: number
  /** The unit price before a discount: the line total shows it struck through */
  compareAt?: number
  quantity: number
  min?: number
  /** The most the stepper allows (the stock) */
  max?: number
  step?: number
  /** ISO 4217 code; unset, MPrice's (app-wide with `defaults.MPrice.currency`) */
  currency?: string
  /** The name links to the product */
  to?: ItemLink
  /** The quantity as text and no remove button: an order review */
  readonly?: boolean
  /** A remove button at the end */
  removable?: boolean
  /** A "Save for later" button */
  saveForLater?: boolean
  /** Dims the line while a change is being saved */
  pending?: boolean
}>(), {
  min: 1,
  step: 1,
  readonly: false,
  removable: true,
  saveForLater: false,
  pending: false,
})
const emit = defineEmits<{ 'update:quantity': [value: number]; remove: []; 'save-for-later': [] }>()
const locale = useLocale()
const linkFor = useItemLink()

const optionsText = computed(() => (Array.isArray(props.options) ? props.options.filter(Boolean).join(' · ') : props.options ?? ''))
const total = computed(() => Math.round(props.price * props.quantity * 100) / 100)
const totalBefore = computed(() => (props.compareAt === undefined ? undefined : Math.round(props.compareAt * props.quantity * 100) / 100))
// The unit price for "… each": written as MPrice writes the total (same currency and defaults)
// (read in setup: globalDefault needs the component instance)
const appCurrency = globalDefault('MPrice', 'currency', '')
const display = globalDefault('MPrice', 'currencyDisplay', 'auto')
const trimZeros = globalDefault('MPrice', 'trimZeros', false)
const eachText = computed(() =>
  formatMessage(locale.commerceEach, {
    price: formatMoney(props.price, locale.lang, {
      currency: (props.currency ?? appCurrency) || undefined,
      currencyDisplay: display === 'auto' ? undefined : display,
      trimZeros,
    }),
  }, locale.lang),
)
const link = computed(() => (props.to ? linkFor({ to: props.to }) : null))
</script>

<template>
  <div
    class="m3-cart-item flex gap-3 text-on-surface transition-opacity duration-150"
    :class="pending ? 'opacity-60' : ''"
    :aria-busy="pending || undefined"
  >
    <div class="m3-cart-item-media size-18 shrink-0 overflow-hidden rounded-md bg-surface-container-high sm:size-20">
      <slot name="media">
        <img v-if="image" :src="image" :alt="imageAlt ?? ''" loading="lazy" class="h-full w-full object-cover" />
      </slot>
    </div>

    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <div class="flex items-start gap-2">
        <div class="min-w-0 flex-1">
          <h3 class="text-title-small line-clamp-2">
            <component
              :is="link?.tag ?? 'span'"
              v-bind="link?.attrs ?? {}"
              :class="link ? 'rounded-xs outline-none hover:underline focus-visible:outline-2 focus-visible:outline-secondary' : ''"
            >
              <slot name="title" :title="title">{{ title }}</slot>
            </component>
          </h3>
          <p v-if="optionsText" class="truncate text-body-small text-on-surface-variant">{{ optionsText }}</p>
        </div>
        <div class="flex shrink-0 flex-col items-end">
          <MPrice :value="total" :compare-at="totalBefore" discount="none" :currency="currency" size="sm" animated />
          <span v-if="quantity > 1" class="text-body-small text-on-surface-variant">{{ eachText }}</span>
        </div>
      </div>

      <slot />

      <div class="mt-auto flex flex-wrap items-center gap-x-1 gap-y-1 pt-1">
        <span v-if="readonly" class="text-body-medium text-on-surface-variant">
          {{ locale.commerceQuantity }}: <span class="tabular-nums text-on-surface">{{ quantity }}</span>
        </span>
        <MQuantityStepper
          v-else
          :model-value="quantity"
          :min="min"
          :max="max"
          :step="step"
          removable
          size="sm"
          variant="outlined"
          :label="title"
          :disabled="pending"
          @update:model-value="emit('update:quantity', $event)"
          @remove="emit('remove')"
        />
        <MButton v-if="saveForLater && !readonly" variant="text" size="xs" :disabled="pending" class="m3-cart-item-later" @click="emit('save-for-later')">
          {{ locale.commerceSaveForLater }}
        </MButton>
        <slot name="actions" />
        <MIconButton
          v-if="removable && !readonly"
          icon="close"
          :label="`${locale.remove}: ${title}`"
          size="xs"
          :disabled="pending"
          class="m3-cart-item-remove ms-auto"
          @click="emit('remove')"
        />
      </div>
    </div>
  </div>
</template>

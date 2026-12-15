<script lang="ts">
/** A label over a product's picture: text, or text with an M3 color role */
export type ProductBadge = string | { label: string; color?: 'primary' | 'secondary' | 'tertiary' | 'error' }
</script>

<script setup lang="ts">
/**
 * A product in a shop grid or list: its picture (a second one on hover), badges, brand, name, rating, price with the
 * previous one and the discount, a favorite toggle, and an add-to-cart button that turns into a quantity stepper
 * once the product is in the cart (`v-model:quantity`). With `to` (or `clickable`) the whole card opens the product,
 * while its buttons keep working. Not an M3 spec component: an M3 card (or a plain picture-and-text layout, the
 * default) with MPrice, MRating, MQuantityStepper and icon buttons.
 *
 * @slot media Replaces the picture (a carousel, a video): `{ soldOut }`
 * @slot badges More badges over the picture
 * @slot title The name: `{ title }`
 * @slot default Below the rating, above the price: swatches, a delivery note
 * @slot price Replaces the price
 * @slot actions Replaces the cart button / stepper: `{ quantity, add, soldOut }`
 * @event add The add button was pressed (with `v-model:quantity`, the quantity also goes to 1)
 * @event remove The stepper's delete button was pressed at 1 (the quantity also goes to 0)
 * @event open The card was clicked with `clickable` (with `to` it's a link)
 */
import { computed } from 'vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useItemLink, type ItemLink } from '../composables/_useItemLink'
import MCard from './MCard.vue'
import MIconButton from './MIconButton.vue'
import MPrice from './MPrice.vue'
import MQuantityStepper from './MQuantityStepper.vue'
import MRating from './MRating.vue'
import MSkeleton from './MSkeleton.vue'

const props = withDefaults(defineProps<{
  /** The product's name */
  title: string
  /** A line above the name: brand or category */
  brand?: string
  /** Up to two lines below the name */
  description?: string
  image?: string
  imageAlt?: string
  /** A second picture shown while hovered (the product in use, its back) */
  hoverImage?: string
  /** The picture's aspect ratio (CSS `aspect-ratio`): `1`, `4 / 5`, `400 / 330` */
  aspect?: string | number
  price?: number
  /** The price before a discount (MPrice `compareAt`) */
  compareAt?: number
  /** MPrice `discount`: the chip as a percentage, an amount, or none */
  discount?: 'percent' | 'amount' | 'none'
  /** After the price: `/kg`, `/month` */
  unit?: string
  /** ISO 4217 code; unset, MPrice's (app-wide with `defaults.MPrice.currency`) */
  currency?: string
  /** Stars out of 5, shown read-only */
  rating?: number
  /** How many reviews the rating comes from */
  reviews?: number
  /** Labels over the picture: `'New'`, `{ label: 'Eco', color: 'tertiary' }` */
  badges?: ProductBadge[]
  /** Out of stock: the picture dims, a "Sold out" label shows and the add button is disabled */
  soldOut?: boolean
  /**
   * How many are in the cart (v-model:quantity). 0 shows the add button, more the stepper. Unbound, the add button
   * only emits `add`
   */
  quantity?: number
  /** The most the stepper allows (the stock) */
  max?: number
  /** In the favorites (v-model:favorite). Unbound, no favorite button */
  favorite?: boolean
  /** Opens the product: a vue-router location or a URL. The whole card is the link */
  to?: ItemLink
  /** The whole card emits `open` when clicked (without `to`) */
  clickable?: boolean
  /** `plain`: the picture and the text, no container (a shop grid); else an M3 card */
  variant?: 'plain' | 'filled' | 'outlined' | 'elevated'
  /** `vertical`: picture above; `horizontal`: picture at the start (a list, search results) */
  layout?: 'vertical' | 'horizontal'
  /** Placeholders in the card's shape while the product loads */
  loading?: boolean
}>(), {
  aspect: 1,
  discount: 'percent',
  badges: () => [],
  soldOut: false,
  quantity: undefined,
  favorite: undefined,
  clickable: false,
  variant: 'plain',
  layout: 'vertical',
  loading: false,
})
const emit = defineEmits<{
  'update:quantity': [value: number]
  'update:favorite': [value: boolean]
  add: []
  remove: []
  open: [event: MouseEvent]
}>()
const locale = useLocale()
const linkFor = useItemLink()

const horizontal = computed(() => props.layout === 'horizontal')
const plain = computed(() => props.variant === 'plain')
const interactive = computed(() => !!props.to || props.clickable)
const link = computed(() => (props.to ? linkFor({ to: props.to }) : { tag: 'button', attrs: { type: 'button' } }))
const inCart = computed(() => (props.quantity ?? 0) > 0)
const reviewsText = computed(() => (props.reviews === undefined ? '' : formatMessage(locale.commerceReviews, { count: props.reviews }, locale.lang)))

const BADGE_COLORS = {
  primary: 'bg-primary text-on-primary',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary text-on-tertiary',
  error: 'bg-error text-on-error',
} as const
const badgeList = computed(() =>
  props.badges.map((b) => (typeof b === 'string' ? { label: b, cls: BADGE_COLORS.secondary } : { label: b.label, cls: BADGE_COLORS[b.color ?? 'secondary'] })),
)

function add() {
  if (props.soldOut) return
  emit('add')
  if (props.quantity !== undefined) emit('update:quantity', 1)
}
function remove() {
  emit('remove')
  emit('update:quantity', 0)
}
function onLinkClick(e: MouseEvent) {
  if (!props.to) emit('open', e)
}
</script>

<template>
  <component
    :is="plain ? 'div' : MCard"
    v-bind="plain ? {} : { variant }"
    class="m3-product-card group/product relative flex isolate"
    :class="[horizontal ? 'flex-row items-stretch' : 'flex-col', plain ? 'text-on-surface' : '']"
    :data-sold-out="soldOut || undefined"
    :aria-busy="loading || undefined"
  >
    <!-- Hover / press state layer for a card that opens; the stretched link below takes the clicks -->
    <span
      v-if="interactive && !plain && !loading"
      class="pointer-events-none absolute inset-0 z-[1] bg-on-surface opacity-0 transition-opacity duration-150 group-hover/product:opacity-8 group-active/product:opacity-10"
    />

    <!-- Picture -->
    <div
      class="m3-product-card-media relative shrink-0 overflow-hidden bg-surface-container-high"
      :class="[horizontal ? 'w-28 sm:w-36' : 'w-full', plain ? 'rounded-xl' : '', horizontal && !plain ? 'self-stretch' : '']"
      :style="{ aspectRatio: String(aspect) }"
    >
      <MSkeleton v-if="loading" variant="rectangular" width="100%" height="100%" radius="none" class="absolute inset-0" />
      <slot v-else name="media" :sold-out="soldOut">
        <img
          v-if="image"
          :src="image"
          :alt="imageAlt ?? title"
          loading="lazy"
          class="m3-product-card-img absolute inset-0 h-full w-full object-cover"
          :class="[hoverImage ? 'group-hover/product:opacity-0' : '', soldOut ? 'opacity-60 grayscale' : '']"
        />
        <img
          v-if="hoverImage && !soldOut"
          :src="hoverImage"
          alt=""
          loading="lazy"
          class="m3-product-card-img absolute inset-0 h-full w-full object-cover opacity-0 group-hover/product:opacity-100"
        />
      </slot>

      <div v-if="!loading && (badgeList.length || $slots.badges)" class="absolute start-2 top-2 z-[2] flex flex-wrap gap-1">
        <span v-for="(b, i) in badgeList" :key="i" class="rounded-full px-2.5 py-0.5 text-label-medium font-medium" :class="b.cls">{{ b.label }}</span>
        <slot name="badges" />
      </div>
      <span
        v-if="soldOut && !loading"
        class="absolute inset-x-2 bottom-2 z-[2] rounded-full bg-inverse-surface/85 py-1 text-center text-label-medium text-inverse-on-surface"
      >{{ locale.commerceSoldOut }}</span>
      <MIconButton
        v-if="favorite !== undefined && !loading"
        icon="favorite"
        checked-icon="favorite"
        :checked="favorite"
        :label="favorite ? locale.commerceUnfavorite : locale.commerceFavorite"
        size="sm"
        class="m3-product-card-favorite !absolute end-1 top-1 z-[2]"
        data-product-action
        @click="emit('update:favorite', !favorite)"
      />
    </div>

    <!-- Text -->
    <div class="flex min-w-0 flex-1 flex-col gap-0.5" :class="plain ? (horizontal ? 'ps-3' : 'px-1 pt-3') : 'p-4'">
      <template v-if="loading">
        <MSkeleton variant="text" width="40%" />
        <MSkeleton variant="text" :lines="2" class="mt-1" />
        <MSkeleton variant="text" width="30%" height="20px" class="mt-3" />
      </template>
      <template v-else>
        <p v-if="brand" class="truncate text-label-medium text-on-surface-variant">{{ brand }}</p>
        <h3 class="text-title-medium line-clamp-2">
          <component
            :is="interactive ? link.tag : 'span'"
            v-bind="interactive ? link.attrs : {}"
            class="m3-product-card-link text-start outline-none after:absolute after:inset-0 after:z-[1] after:rounded-[inherit]"
            :class="interactive ? 'cursor-pointer focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-secondary' : ''"
            @click="interactive ? onLinkClick($event) : undefined"
          >
            <slot name="title" :title="title">{{ title }}</slot>
          </component>
        </h3>
        <p v-if="description" class="text-body-small line-clamp-2 text-on-surface-variant">{{ description }}</p>
        <p v-if="rating !== undefined" class="mt-0.5 flex items-center gap-1 text-body-small text-on-surface-variant">
          <MRating :model-value="rating" readonly half-increments :size="16" color="tertiary" />
          <span v-if="reviews !== undefined" aria-hidden="true">({{ reviews }})</span>
          <span v-if="reviews !== undefined" class="sr-only">{{ reviewsText }}</span>
        </p>
        <div v-if="$slots.default" class="relative z-[2] mt-1"><slot /></div>

        <div class="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-2">
          <slot name="price">
            <MPrice
              v-if="price !== undefined"
              :value="price"
              :compare-at="compareAt"
              :discount="discount"
              :unit="unit"
              :currency="currency"
            />
          </slot>
          <div class="relative z-[2] ms-auto" data-product-action>
            <slot name="actions" :quantity="quantity" :add="add" :sold-out="soldOut">
              <Transition name="m3-product-card-cart" mode="out-in">
                <MQuantityStepper
                  v-if="inCart"
                  :model-value="quantity!"
                  :max="max"
                  removable
                  size="sm"
                  :label="title"
                  @update:model-value="emit('update:quantity', $event)"
                  @remove="remove"
                />
                <MIconButton
                  v-else
                  icon="add_shopping_cart"
                  variant="tonal"
                  :label="`${locale.commerceAddToCart}: ${title}`"
                  :disabled="soldOut"
                  @click="add"
                />
              </Transition>
            </slot>
          </div>
        </div>
      </template>
    </div>
  </component>
</template>

<style>
@layer base {
  /* The picture eases in a little on hover, and the hover picture crossfades: M3's emphasized curve */
  .m3-product-card-img {
    transition: opacity 300ms cubic-bezier(0.2, 0, 0, 1), scale 500ms cubic-bezier(0.2, 0, 0, 1);
  }
  .m3-product-card:hover .m3-product-card-img {
    scale: 1.04;
  }
  .m3-product-card-cart-enter-active,
  .m3-product-card-cart-leave-active {
    transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1), scale 200ms cubic-bezier(0.2, 0, 0, 1);
  }
  .m3-product-card-cart-enter-from,
  .m3-product-card-cart-leave-to {
    opacity: 0;
    scale: 0.85;
  }
  @media (prefers-reduced-motion: reduce) {
    .m3-product-card:hover .m3-product-card-img {
      scale: none;
    }
  }
}
</style>

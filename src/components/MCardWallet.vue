<script lang="ts">
import type { ShapeName } from 'shape-morph'
import type { CardBrand } from '../composables/cardBrand'

/** A payment card in an `MCardWallet`. Only what a wallet shows: never pass a full number or security code you don't need */
export interface WalletCard {
  id: string | number
  /** The card number, or enough of its start to detect the network; only its last four digits are shown */
  number?: string
  /** Last four digits, when `number` isn't given */
  last4?: string
  /** Network; detected from `number` when left out */
  brand?: CardBrand
  /** Cardholder name */
  holder?: string
  /** `MM/YY` */
  expiry?: string
  /** A name of the user's for the card ("Personal", "Travel") */
  label?: string
  /** M3 key role (`primary`, `tertiary`…: drawn as its tonal container) or any role or CSS color */
  color?: string
  /** M3 expressive shape decorating the front; it morphs from a circle when the card comes to the front */
  shape?: ShapeName
}
</script>

<script setup lang="ts">
/**
 * A wallet of payment cards, like Google Wallet or a banking app's cards screen: the cards in a stack (or a carousel)
 * with the selected one in front, swiped through sideways, each showing its network, the last four digits, the holder
 * and the expiry on a tonal surface decorated with an M3 expressive shape. Tapping the front card turns it over (the
 * back's signature band, or the `back` slot), and dots under it jump between cards.
 *
 * Keyboard: the cards are one radio group, the arrows move between them; Enter or Space turns the front card over.
 *
 * Not an M3 component: built from M3 pieces, tonal container colors, the extra-large shape, MaterialShapes and the
 * DefaultSpatial spring (the cards follow the finger and spring to their place).
 *
 * @slot brand Replaces a card's network wordmark (e.g. with a logo). Slot props: `{ card, brand, name }`
 * @slot front Replaces a card's whole front. Slot props: `{ card, selected, brand, masked }`
 * @slot back Replaces the back. Slot props: `{ card }`
 * @event update:modelValue The selected card's id — powers v-model
 * @event update:flipped Whether the front card shows its back — powers v-model:flipped
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MPaymentCard from './_MPaymentCard.vue'
import MShape from './MShape.vue'
import { detectCardBrand } from '../composables/cardBrand'
import { useSpring, DEFAULT_SPATIAL } from '../composables/_useSpring'
import { tonalStyle } from '../composables/_colorRole'
import { isRtl, logicalKey } from '../composables/_rtl'
import { useLocale, formatMessage } from '../composables/useLocale'

const props = withDefaults(defineProps<{
  cards: WalletCard[]
  /** The selected card's id (v-model); the first card when unset */
  modelValue?: string | number | null
  /** The front card shows its back (v-model:flipped) */
  flipped?: boolean
  /** `stack`: the others peek out behind the front card; `carousel`: side by side, the neighbors peeking at the edges */
  layout?: 'stack' | 'carousel'
  /** Tapping the front card (or Enter / Space) turns it over */
  flippable?: boolean
  /** Dots under the cards */
  indicators?: boolean
  /** Accessible name of the group; defaults to the locale's "Payment cards" */
  label?: string
}>(), {
  modelValue: null,
  flipped: false,
  layout: 'stack',
  flippable: true,
  indicators: true,
})

const emit = defineEmits<{
  'update:modelValue': [id: string | number]
  'update:flipped': [flipped: boolean]
}>()

const t = useLocale()

const TONES = ['primary', 'tertiary', 'secondary']
const SHAPES: ShapeName[] = ['Cookie9Sided', 'Clover4Leaf', 'Sunny', 'Flower', 'SoftBurst', 'Cookie6Sided']

const info = computed(() =>
  props.cards.map((card, i) => {
    const digits = (card.number ?? '').replace(/\D/g, '')
    const detected = detectCardBrand(digits)
    const brand = card.brand ?? detected.brand
    const name = card.brand ? (detectName(card.brand) ?? '') : detected.name
    const last4 = card.last4 ?? digits.slice(-4)
    // Masked as the network groups it: •••• •••• •••• 4242, •••• •••••• •1005 for American Express
    const len = Math.max(digits.length, brand === 'amex' ? 15 : brand === 'diners' ? 14 : 16)
    const gaps = card.brand && !digits ? (brand === 'amex' || brand === 'diners' ? [4, 10] : [4, 8, 12]) : detected.gaps
    let masked = ''
    for (let k = 0; k < len; k++) {
      if (k > 0 && gaps.includes(k)) masked += ' '
      masked += k >= len - last4.length ? last4[k - (len - last4.length)] : '•'
    }
    const cvc = '•'.repeat(brand === 'amex' ? 4 : 3)
    return { card, brand, name, last4, masked, cvc, tone: card.color ?? TONES[i % TONES.length]!, shape: card.shape ?? SHAPES[i % SHAPES.length]! }
  }),
)
// The network's display name for a brand given without a number (detectCardBrand works from digits)
const SAMPLE: Partial<Record<CardBrand, string>> = {
  visa: '4', mastercard: '51', amex: '34', discover: '6011', diners: '36', jcb: '3528', unionpay: '62', maestro: '5018', naranja: '589562', cabal: '604201',
}
function detectName(brand: CardBrand) {
  const s = SAMPLE[brand]
  return s ? detectCardBrand(s).name : undefined
}

// Kept here too, so the wallet works without v-model
const current = ref(props.modelValue)
watch(() => props.modelValue, (v) => { current.value = v })
const isFlipped = ref(props.flipped)
watch(() => props.flipped, (v) => { isFlipped.value = v })

const selectedIndex = computed(() => {
  const i = props.cards.findIndex((c) => c.id === current.value)
  return i >= 0 ? i : 0
})

function setFlipped(v: boolean) {
  isFlipped.value = v
  emit('update:flipped', v)
}

function select(i: number) {
  const card = props.cards[Math.max(0, Math.min(props.cards.length - 1, i))]
  if (!card || (card.id === props.cards[selectedIndex.value]?.id && current.value != null)) return
  if (isFlipped.value) setFlipped(false)
  current.value = card.id
  emit('update:modelValue', card.id)
}

function toggleFlip() {
  if (props.flippable) setFlipped(!isFlipped.value)
}

function cardName(i: number) {
  const x = info.value[i]!
  const parts = [x.card.label, formatMessage(t.cardWalletCard, { brand: x.name || x.card.label || '', last4: x.last4 })]
  if (x.card.expiry) parts.push(formatMessage(t.cardWalletExpires, { date: x.card.expiry }))
  return parts.filter(Boolean).join(', ')
}

// --- Motion: one spring of the position (the selected index, fractional while dragging), written to the cards ------

const root = ref<HTMLElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const cardEls = ref<HTMLElement[]>([])
const dragging = ref(false)
const dragPos = ref(0)
let width = 0
let dir = 1
let lastPos = selectedIndex.value

const GAP = 16
const PEEK = 14

function apply(values: readonly number[]) {
  const p = values[0]!
  lastPos = p
  const w = width || stage.value?.offsetWidth || 320
  cardEls.value.forEach((el, i) => {
    if (!el) return
    const d = i - p
    let transform: string
    let z: number
    let opacity = 1
    if (props.layout === 'carousel') {
      const a = Math.min(Math.abs(d), 1)
      transform = `translateX(${d * (w + GAP) * dir}px) scale(${1 - a * 0.08})`
      z = 100 - Math.round(Math.abs(d) * 10)
    } else if (d >= 0) {
      // Behind the front card: higher up and smaller, the ones past the third hidden
      transform = `translateY(${-d * PEEK}px) scale(${1 - d * 0.06})`
      z = 100 - Math.round(d * 10)
      opacity = Math.max(0, Math.min(1, 3.5 - d))
    } else {
      // Swiped away: off to the side, turning a little, fading
      transform = `translateX(${d * w * 1.1 * dir}px) rotate(${d * -6 * dir}deg)`
      z = 200 + Math.round(d * 10)
      opacity = Math.max(0, 1 + d)
    }
    el.style.transform = transform
    el.style.zIndex = String(z)
    el.style.opacity = String(opacity)
  })
}

const spring = useSpring(() => [dragging.value ? dragPos.value : selectedIndex.value], apply, DEFAULT_SPATIAL)

// --- Drag ------------------------------------------------------------------------------------------------------

let startX = 0
let startY = 0
let startPos = 0
let pointerId = -1
let moved = false
let samples: { x: number; t: number }[] = []

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  pointerId = e.pointerId
  startX = e.clientX
  startY = e.clientY
  startPos = lastPos
  moved = false
  samples = [{ x: e.clientX, t: e.timeStamp }]
  width = stage.value?.offsetWidth || width
  dir = isRtl(root.value) ? -1 : 1
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(e: PointerEvent) {
  if (e.pointerId !== pointerId) return
  const dx = e.clientX - startX
  if (!moved) {
    if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - startY)) {
      // A vertical move first: the page scrolls, no drag
      if (Math.abs(e.clientY - startY) > 10) cleanup()
      return
    }
    moved = true
    dragging.value = true
  }
  const unit = (width || 320) + (props.layout === 'carousel' ? GAP : 0)
  let p = startPos - (dx * dir) / unit
  // Resists past the first and last card
  const max = props.cards.length - 1
  if (p < 0) p = p / 3
  else if (p > max) p = max + (p - max) / 3
  dragPos.value = p
  spring.snap()
  samples.push({ x: e.clientX, t: e.timeStamp })
  if (samples.length > 5) samples.shift()
}

function onPointerUp(e: PointerEvent) {
  if (e.pointerId !== pointerId) return
  const wasDrag = moved
  cleanup()
  if (!wasDrag) return
  const first = samples[0]!
  const last = samples[samples.length - 1]!
  const v = last.t > first.t ? ((last.x - first.x) * dir) / (last.t - first.t) : 0
  const base = Math.round(startPos)
  // A fling (over 0.3px/ms) goes one card on; otherwise the closest card
  let target = Math.abs(v) > 0.3 ? base - Math.sign(v) : Math.round(dragPos.value)
  target = Math.max(0, Math.min(props.cards.length - 1, target))
  dragging.value = false
  if (target !== selectedIndex.value) select(target)
  // Suppress the click the pointerup ends in
  suppressClick = true
  setTimeout(() => { suppressClick = false })
}

let suppressClick = false
function cleanup() {
  pointerId = -1
  moved = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  if (dragging.value) dragging.value = false
}

function onCardClick(i: number) {
  if (suppressClick) return
  if (i === selectedIndex.value) toggleFlip()
  else select(i)
}

// --- Keyboard --------------------------------------------------------------------------------------------------

async function onKeydown(e: KeyboardEvent, i: number) {
  const key = logicalKey(e, e.currentTarget as Element)
  let to = -1
  if (key === 'ArrowRight' || key === 'ArrowDown') to = Math.min(props.cards.length - 1, i + 1)
  else if (key === 'ArrowLeft' || key === 'ArrowUp') to = Math.max(0, i - 1)
  else if (key === 'Home') to = 0
  else if (key === 'End') to = props.cards.length - 1
  else if ((key === 'Enter' || key === ' ') && i === selectedIndex.value) {
    e.preventDefault()
    toggleFlip()
    return
  }
  if (to < 0) return
  e.preventDefault()
  if (to === i) return
  select(to)
  await nextTick()
  cardEls.value[to]?.focus()
}

// --- Layout ----------------------------------------------------------------------------------------------------

let observer: ResizeObserver | undefined
onMounted(() => {
  width = stage.value?.offsetWidth ?? 0
  dir = isRtl(root.value) ? -1 : 1
  apply([lastPos])
  if (typeof ResizeObserver !== 'undefined' && stage.value) {
    observer = new ResizeObserver(() => {
      width = stage.value?.offsetWidth ?? 0
      apply([lastPos])
    })
    observer.observe(stage.value)
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cleanup()
})
// New cards or another layout: place them again where they belong
watch([() => props.cards.length, () => props.layout], () => nextTick(() => spring.snap()))
</script>

<template>
  <div
    ref="root"
    class="m3-card-wallet flex flex-col items-center gap-4"
    :class="layout === 'stack' ? 'pt-11' : ''"
    :data-layout="layout"
  >
    <div
      ref="stage"
      class="m3-card-wallet__stage relative aspect-[1.586] w-full max-w-[22rem] touch-pan-y select-none"
      role="radiogroup"
      :aria-label="label ?? t.cardWalletLabel"
      @pointerdown="onPointerDown"
    >
      <div
        v-for="(x, i) in info"
        :key="x.card.id"
        ref="cardEls"
        role="radio"
        :aria-checked="i === selectedIndex"
        :aria-label="cardName(i)"
        :aria-description="i === selectedIndex && flippable ? t.cardWalletFlip : undefined"
        :tabindex="i === selectedIndex ? 0 : -1"
        :data-card-id="x.card.id"
        class="m3-card-wallet__card absolute inset-0 cursor-pointer rounded-[28px] outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2"
        @click="onCardClick(i)"
        @keydown="onKeydown($event, i)"
      >
        <MPaymentCard
          aria-hidden="true"
          :flipped="isFlipped && i === selectedIndex"
          front-class="rounded-[28px] shadow-elevation-1"
          :front-style="tonalStyle(x.tone)"
          back-class="rounded-[28px] shadow-elevation-1"
          :back-style="tonalStyle(x.tone)"
          :cvc="x.cvc"
        >
          <slot name="front" :card="x.card" :selected="i === selectedIndex" :brand="x.brand" :masked="x.masked">
            <MShape
              :shape="i === selectedIndex ? x.shape : 'Circle'"
              class="pointer-events-none absolute -end-10 -bottom-14 size-48 opacity-15"
              :style="{ color: 'currentColor' }"
            />
            <div class="relative flex h-full flex-col justify-between p-5">
              <div class="flex items-start justify-between gap-3">
                <div class="flex min-w-0 items-center gap-3">
                  <div class="h-8 w-11 shrink-0 rounded-md bg-current/20 ring-1 ring-current/25" />
                  <span v-if="x.card.label" class="truncate text-title-small font-medium">{{ x.card.label }}</span>
                </div>
                <slot name="brand" :card="x.card" :brand="x.brand" :name="x.name">
                  <span class="shrink-0 text-title-medium font-bold italic tracking-wide">{{ x.name }}</span>
                </slot>
              </div>
              <div class="m3-cc-mono text-title-large tracking-[0.12em] tabular-nums whitespace-nowrap">{{ x.masked }}</div>
              <div class="flex items-end justify-between gap-3 text-label-large uppercase">
                <span class="min-w-0 truncate">{{ x.card.holder }}</span>
                <span v-if="x.card.expiry" class="m3-cc-mono shrink-0 tabular-nums">{{ x.card.expiry }}</span>
              </div>
            </div>
          </slot>
          <template v-if="$slots.back" #back>
            <slot name="back" :card="x.card" />
          </template>
        </MPaymentCard>
      </div>
    </div>

    <div v-if="indicators && cards.length > 1" class="flex items-center gap-1">
      <button
        v-for="(x, i) in info"
        :key="x.card.id"
        type="button"
        tabindex="-1"
        class="flex size-6 cursor-pointer items-center justify-center"
        :aria-label="formatMessage(t.cardWalletGoTo, { index: i + 1 })"
        :aria-current="i === selectedIndex || undefined"
        @click="select(i)"
      >
        <span
          class="h-2 rounded-full transition-[width,background-color] duration-300"
          :class="i === selectedIndex ? 'w-6 bg-primary' : 'w-2 bg-outline-variant'"
        />
      </button>
    </div>
  </div>
</template>

<style>
.m3-card-wallet__card {
  transform-origin: 50% 0;
  will-change: transform;
}
.m3-card-wallet[data-layout='carousel'] {
  overflow-x: clip;
}
.m3-card-wallet[data-layout='carousel'] .m3-card-wallet__card {
  transform-origin: 50% 50%;
}
</style>

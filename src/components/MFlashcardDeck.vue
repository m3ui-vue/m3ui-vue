<script lang="ts">
export interface FlashcardItem {
  id: string | number
  /** Front text (or use `#front`) */
  front?: string
  /** Back text (or use `#back`) */
  back?: string
  frontCaption?: string
  backCaption?: string
}
/** Anki's four answers: forgot it, hard, good, easy */
export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy'
export interface FlashcardRateEvent<T = FlashcardItem> {
  card: T
  rating: FlashcardRating
  /** Milliseconds from the card showing to the answer */
  ms: number
  /** How many times this card was answered in this session, this one included */
  attempt: number
}
export interface FlashcardDeckSummary {
  /** Cards in the deck */
  total: number
  /** Answers given, by rating (an `again` card answered later counts again) */
  counts: Record<FlashcardRating, number>
  /** Milliseconds spent answering */
  ms: number
}
</script>

<script setup lang="ts" generic="T extends FlashcardItem = FlashcardItem">
/**
 * A study session over a deck of MFlashcards: a stack (the next cards peek out behind), a progress bar, "Show
 * answer", then the answer buttons of spaced repetition (Again / Hard / Good / Easy, or any subset), each with an
 * optional hint of when the card comes back. `rate` hands every answer to your scheduler (SM-2, FSRS…); `again`
 * puts the card back a few places later in this session. Swipe right for Good, left for Again; keys 1–4 answer,
 * Space flips. Shuffle and undo included; a summary when the deck is done.
 *
 * Not an M3 component: built from MFlashcard, MProgressBar and M3 buttons.
 *
 * @slot front A card's front: `{ card, flipped }`
 * @slot back A card's back: `{ card, flipped }`
 * @slot done Replaces the summary at the end: `{ summary, restart }`
 * @event rate An answer: `{ card, rating, ms, attempt }`
 * @event complete Every card answered (none left to repeat): the summary
 * @event restart The session started over
 * @event update:index How many cards are finished (v-model:index)
 */
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import MFlashcard from './MFlashcard.vue'
import MButton from './MButton.vue'
import MIconButton from './MIconButton.vue'
import MIcon from './MIcon.vue'
import MProgressBar from './MProgressBar.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { FAST_SPATIAL } from '../composables/_useSpring'
import { playSamples, prefersReducedMotion, sampleSpring } from '../composables/_springAnimation'

const props = withDefaults(
  defineProps<{
    cards?: T[]
    /** The answer buttons, in order (e.g. `['again', 'good']` for a pass / fail deck) */
    ratings?: FlashcardRating[]
    /** A hint under each answer button, e.g. when the card comes back ("10 min", "4 d"); undefined for none */
    hint?: (rating: FlashcardRating, card: T) => string | undefined
    /** Shuffle the cards when the session starts */
    shuffle?: boolean
    /** `again` puts the card back in this session, `requeueGap` cards later */
    requeue?: boolean
    requeueGap?: number
    /** Cards peeking out behind the current one */
    stack?: number
    /** Swipe the card: right = Good, left = Again */
    swipeable?: boolean
    /** Progress bar and count */
    showProgress?: boolean
    /** Shuffle and undo buttons */
    toolbar?: boolean
    variant?: 'elevated' | 'filled' | 'outlined'
    backColor?: 'surface' | 'primary' | 'secondary' | 'tertiary'
    axis?: 'x' | 'y'
  }>(),
  {
    cards: () => [],
    ratings: () => ['again', 'hard', 'good', 'easy'],
    hint: undefined,
    shuffle: false,
    requeue: true,
    requeueGap: 3,
    stack: 2,
    swipeable: true,
    showProgress: true,
    toolbar: true,
    variant: 'elevated',
    backColor: 'secondary',
    axis: 'y',
  },
)

const emit = defineEmits<{
  rate: [FlashcardRateEvent<T>]
  complete: [FlashcardDeckSummary]
  restart: []
  'update:index': [number]
}>()

defineSlots<{
  front?: (p: { card: T; flipped: boolean }) => unknown
  back?: (p: { card: T; flipped: boolean }) => unknown
  done?: (p: { summary: FlashcardDeckSummary; restart: () => void }) => unknown
}>()

const locale = useLocale()
const cardRef = ref<InstanceType<typeof MFlashcard> | null>(null)
const stage = ref<HTMLElement | null>(null)

function shuffled<X>(list: X[]): X[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

const emptyCounts = (): Record<FlashcardRating, number> => ({ again: 0, hard: 0, good: 0, easy: 0 })
interface Snapshot { queue: T[]; finished: number; counts: Record<FlashcardRating, number>; ms: number; attempts: Map<T['id'], number> }
const queue = shallowRef<T[]>([])
const finished = ref(0)
const counts = ref(emptyCounts())
const spent = ref(0)
let attempts = new Map<T['id'], number>()
const history = shallowRef<Snapshot[]>([])
const flipped = ref(false)
const turn = ref(0) // re-keys the card each time one comes up
let shownAt = Date.now()
let pending: FlashcardRating | null = null

function start(doShuffle = props.shuffle) {
  queue.value = doShuffle ? shuffled(props.cards) : [...props.cards]
  finished.value = 0
  counts.value = emptyCounts()
  spent.value = 0
  attempts = new Map()
  history.value = []
  flipped.value = false
  turn.value++
  shownAt = Date.now()
}
start()
// A different deck (by ids) starts over; the same cards edited in place keep the session
watch(() => props.cards.map((c) => c.id).join('\u0000'), () => start())

const total = computed(() => props.cards.length)
const current = computed(() => queue.value[0] ?? null)
const behind = computed(() => Math.min(props.stack, Math.max(0, queue.value.length - 1)))
const done = computed(() => total.value > 0 && !current.value)
const summary = computed<FlashcardDeckSummary>(() => ({ total: total.value, counts: { ...counts.value }, ms: spent.value }))

function snapshot(): Snapshot {
  return { queue: [...queue.value], finished: finished.value, counts: { ...counts.value }, ms: spent.value, attempts: new Map(attempts) }
}

function apply(rating: FlashcardRating) {
  const card = current.value
  if (!card) return
  history.value = [...history.value.slice(-49), snapshot()]
  const ms = Date.now() - shownAt
  const attempt = (attempts.get(card.id) ?? 0) + 1
  attempts.set(card.id, attempt)
  counts.value = { ...counts.value, [rating]: counts.value[rating] + 1 }
  spent.value += ms
  const rest = queue.value.slice(1)
  if (rating === 'again' && props.requeue) {
    rest.splice(Math.min(props.requeueGap, rest.length), 0, card)
  } else {
    finished.value++
    emit('update:index', finished.value)
  }
  queue.value = rest
  emit('rate', { card, rating, ms, attempt })
  next()
  if (!rest.length) emit('complete', summary.value)
}

function next() {
  const hadFocus = !!stage.value?.contains(document.activeElement)
  flipped.value = false
  turn.value++
  shownAt = Date.now()
  nextTick(() => {
    promote()
    if (hadFocus) (stage.value?.querySelector('.m3-flashcard') as HTMLElement | null)?.focus()
  })
}

/** The new top card rises from the first stack slot */
function promote() {
  const el = stage.value?.querySelector<HTMLElement>('[data-deck-top]')
  if (!el || prefersReducedMotion() || !behind.value && !queue.value.length) return
  const samples = sampleSpring(0, 1, 0, FAST_SPATIAL, 0.002)
  playSamples(el, samples, (p) => ({ transform: `translateY(${(1 - p) * 12}px) scale(${0.95 + 0.05 * p})` }))
}

/** Answers the current card (animated off the table) */
function rate(rating: FlashcardRating) {
  if (!current.value) return
  if (!cardRef.value) { apply(rating); return }
  pending = rating
  cardRef.value.mark(rating === 'again' ? 'unknown' : 'known')
}
function onMark(dir: 'known' | 'unknown') {
  const rating = pending ?? (dir === 'known' ? (props.ratings.includes('good') ? 'good' : props.ratings[props.ratings.length - 1]!) : 'again')
  pending = null
  apply(rating)
}

function undo() {
  const prev = history.value[history.value.length - 1]
  if (!prev) return
  history.value = history.value.slice(0, -1)
  queue.value = prev.queue
  finished.value = prev.finished
  counts.value = prev.counts
  spent.value = prev.ms
  attempts = prev.attempts
  emit('update:index', finished.value)
  next()
}

function doShuffle() {
  if (!current.value) return
  history.value = [...history.value.slice(-49), snapshot()]
  queue.value = shuffled(queue.value)
  next()
}

function restart() {
  start()
  emit('restart')
  nextTick(promote)
}

function onKey(e: KeyboardEvent) {
  if (!current.value || (e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return
  const n = Number(e.key)
  if (flipped.value && n >= 1 && n <= props.ratings.length) { e.preventDefault(); rate(props.ratings[n - 1]!) }
}

const RATING_STYLE: Record<FlashcardRating, { color: string; icon: string }> = {
  again: { color: 'error', icon: 'replay' },
  hard: { color: 'tertiary', icon: 'sentiment_neutral' },
  good: { color: 'primary', icon: 'check' },
  easy: { color: 'var(--color-success)', icon: 'bolt' },
}
const ratingName = (r: FlashcardRating) => ({ again: locale.deckAgain, hard: locale.deckHard, good: locale.deckGood, easy: locale.deckEasy })[r]
const progressText = computed(() => formatMessage(locale.deckProgress, { n: finished.value, total: total.value }, locale.lang))

defineExpose({ rate, undo, shuffle: doShuffle, restart, flip: () => cardRef.value?.flip(), summary })
</script>

<template>
  <div class="m3-flashcard-deck flex flex-col gap-4" @keydown="onKey">
    <div v-if="showProgress || toolbar" class="flex items-center gap-3">
      <template v-if="showProgress">
        <MProgressBar class="min-w-0 flex-1" :value="total ? (finished / total) * 100 : 0" hide-label :label="progressText" />
        <span class="shrink-0 text-label-large text-on-surface-variant tabular-nums">{{ progressText }}</span>
      </template>
      <div v-if="toolbar" class="flex shrink-0 items-center gap-0.5" :class="!showProgress && 'ms-auto'">
        <MIconButton icon="shuffle" size="sm" :disabled="queue.length < 2" :label="locale.deckShuffle" :title="locale.deckShuffle" @click="doShuffle" />
        <MIconButton icon="undo" size="sm" :disabled="!history.length" :label="locale.deckUndo" :title="locale.deckUndo" @click="undo" />
      </div>
    </div>

    <div v-if="!done" ref="stage" class="m3-flashcard-deck-stage relative" :style="{ marginBottom: `${behind * 10}px` }">
      <div
        v-for="i in behind"
        :key="'b' + i"
        class="absolute inset-0 rounded-xl"
        :class="variant === 'outlined' ? 'border border-outline-variant bg-surface' : i === 1 ? 'bg-surface-container' : 'bg-surface-container-high'"
        :style="{ transform: `translateY(${i * 10}px) scale(${1 - i * 0.05})`, zIndex: -i, opacity: 1 - i * 0.15 }"
        aria-hidden="true"
      />
      <div v-if="current" :key="String(current.id) + ':' + turn" data-deck-top class="relative">
        <MFlashcard
          ref="cardRef"
          v-model:flipped="flipped"
          class="m3-flashcard-deck-card"
          :front="current.front"
          :back="current.back"
          :front-caption="current.frontCaption"
          :back-caption="current.backCaption"
          :swipeable="swipeable"
          :return-after-swipe="false"
          :variant="variant"
          :back-color="backColor"
          :axis="axis"
          @mark="onMark"
        >
          <template v-if="$slots.front" #front="{ flipped: f }"><slot name="front" :card="current" :flipped="f" /></template>
          <template v-if="$slots.back" #back="{ flipped: f }"><slot name="back" :card="current" :flipped="f" /></template>
        </MFlashcard>
      </div>
    </div>

    <div v-if="!done && current" class="flex min-h-14 flex-wrap items-start justify-center gap-2">
      <MButton v-if="!flipped" variant="tonal" icon="flip" class="min-w-48" @click="cardRef?.flip()">{{ locale.deckShowAnswer }}</MButton>
      <template v-else>
        <div v-for="(r, i) in ratings" :key="r" class="flex min-w-20 flex-1 basis-20 flex-col items-center gap-1" :style="{ maxWidth: '10rem' }">
          <MButton
            class="w-full"
            :variant="r === 'good' ? 'filled' : 'tonal'"
            :color="RATING_STYLE[r].color"
            :icon="RATING_STYLE[r].icon"
            :aria-keyshortcuts="String(i + 1)"
            @click="rate(r)"
          >{{ ratingName(r) }}</MButton>
          <span v-if="hint?.(r, current)" class="text-label-small text-on-surface-variant">{{ hint(r, current) }}</span>
        </div>
      </template>
    </div>

    <div v-if="done" class="flex flex-col items-center gap-4 rounded-xl bg-surface-container-low px-6 py-8 text-center">
      <slot name="done" :summary="summary" :restart="restart">
        <span class="flex size-16 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
          <MIcon name="celebration" :size="32" />
        </span>
        <div>
          <div class="text-headline-small text-on-surface">{{ locale.deckDone }}</div>
          <div class="mt-1 text-body-medium text-on-surface-variant">{{ formatMessage(locale.deckDoneText, { n: total }, locale.lang) }}</div>
        </div>
        <div class="flex flex-wrap justify-center gap-2">
          <span v-for="r in ratings" :key="r" class="rounded-full bg-surface-container-high px-3 py-1 text-label-large text-on-surface">
            {{ ratingName(r) }} · <span class="tabular-nums">{{ summary.counts[r] }}</span>
          </span>
        </div>
        <MButton variant="filled" icon="restart_alt" @click="restart">{{ locale.deckRestart }}</MButton>
      </slot>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-flashcard.m3-flashcard-deck-card {
    min-height: 260px;
  }
}
.m3-flashcard-deck-stage {
  isolation: isolate;
}
</style>

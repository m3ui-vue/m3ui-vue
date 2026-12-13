<script lang="ts">
/** A player on `MLeaderboard` */
export interface LeaderboardEntry {
  id: string | number
  name: string
  score: number
  /** Avatar image URL (initials from `name` without one) */
  avatar?: string
  /** A second line: team, title, country… */
  subtitle?: string
  /** Material Symbols icon after the name (a class, a platform) */
  icon?: string
}

/** A period tab of `MLeaderboard` */
export interface LeaderboardPeriod {
  value: string | number
  label: string
}
</script>

<script setup lang="ts">
/**
 * MLeaderboard — ranked players: rank, avatar, name and score, sorted by score (ties share a rank). The top three get
 * medals, or stand on an M3-shaped podium with `podium`. The current player (`currentId`) is highlighted, and when their
 * row is scrolled out of the list it stays pinned to the top or bottom edge, so they always see where they stand. When
 * the scores change, rows glide to their new places (FLIP on the Standard DefaultSpatial spring), scores roll, and
 * players who climbed or fell show an arrow with how many places. `periods` adds tabs (this week, all time…) bound to
 * `v-model:period`. Sizes to its container. Not an M3 component.
 *
 * @slot row Content of a row after the avatar (`{ entry, rank, current }`), instead of the name and subtitle
 * @slot score The score of a row (`{ entry, rank, formatted }`)
 * @slot empty Shown when there are no entries
 * @event update:period The picked period tab (v-model:period)
 * @event select Emitted with `{ entry, rank }` when a row is clicked (only with `selectable`)
 */
import { computed, nextTick, onBeforeUnmount, onBeforeUpdate, onMounted, onUpdated, ref, watch } from 'vue'
import MAvatar from './MAvatar.vue'
import MIcon from './MIcon.vue'
import MShape from './MShape.vue'
import MTabs from './MTabs.vue'
import MAnimatedNumber from './MAnimatedNumber.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'
import { playSamples, sampleSpring } from '../composables/_springAnimation'

const props = withDefaults(
  defineProps<{
    entries: LeaderboardEntry[]
    /** Id of the player looking at it: highlighted, and pinned when scrolled away */
    currentId?: string | number
    /** Period tabs; none hides the tabs */
    periods?: LeaderboardPeriod[]
    /** The picked period (v-model:period) */
    period?: string | number
    /** Medals for the top three in the list */
    medals?: boolean
    /** The top three on a podium above the list (and not repeated in it) */
    podium?: boolean
    /** Max height of the list in px before it scrolls (the current player then pins); unset: no scroll */
    maxHeight?: number
    /** Intl number format of the scores */
    scoreFormat?: Intl.NumberFormatOptions
    /** Unit after the score (`'pts'`, `'XP'`) */
    scoreSuffix?: string
    /** Rows are buttons emitting `select` */
    selectable?: boolean
    /** Show climbed / fell arrows when the scores change */
    showChange?: boolean
    /** Accessible name (default: the locale's "Leaderboard") */
    label?: string
  }>(),
  { medals: true, podium: false, showChange: true, selectable: false },
)

const emit = defineEmits<{
  'update:period': [period: string | number]
  select: [e: { entry: LeaderboardEntry; rank: number }]
}>()

defineSlots<{
  row?: (p: { entry: LeaderboardEntry; rank: number; current: boolean }) => unknown
  score?: (p: { entry: LeaderboardEntry; rank: number; formatted: string }) => unknown
  empty?: () => unknown
}>()

const t = useLocale()

/** Sorted by score with competition ranks (1, 2, 2, 4) */
const ranked = computed(() => {
  const sorted = [...props.entries].sort((a, b) => b.score - a.score)
  let rank = 0
  return sorted.map((entry, i) => {
    if (i === 0 || entry.score !== sorted[i - 1]!.score) rank = i + 1
    return { entry, rank }
  })
})
const top3 = computed(() => (props.podium ? ranked.value.slice(0, 3) : []))
const listed = computed(() => (props.podium ? ranked.value.slice(3) : ranked.value))
const isCurrent = (e: LeaderboardEntry) => props.currentId !== undefined && e.id === props.currentId

const fmt = computed(() => new Intl.NumberFormat(t.lang, props.scoreFormat))
const formatted = (n: number) => fmt.value.format(n) + (props.scoreSuffix ? ` ${props.scoreSuffix}` : '')

const MEDALS = ['#e8b931', '#a7b0bd', '#c47f45']
const medalOf = (rank: number) => (props.medals && rank <= 3 ? MEDALS[rank - 1] : null)

// ── Rank changes: the arrow after a reorder ──────────────────────────────

const changes = ref(new Map<string | number, number>())
let changeTimer: ReturnType<typeof setTimeout> | undefined
watch(ranked, (now, before) => {
  if (!props.showChange || !before) return
  const prev = new Map(before.map((r) => [r.entry.id, r.rank]))
  const next = new Map<string | number, number>()
  for (const r of now) {
    const p = prev.get(r.entry.id)
    if (p !== undefined && p !== r.rank) next.set(r.entry.id, p - r.rank)
  }
  if (!next.size) return
  changes.value = next
  clearTimeout(changeTimer)
  changeTimer = setTimeout(() => (changes.value = new Map()), 4000)
})

function rowLabel(r: { entry: LeaderboardEntry; rank: number }) {
  const parts = [formatMessage(t.leaderboardRow, { rank: r.rank, name: r.entry.name, score: formatted(r.entry.score) }, t.lang)]
  if (isCurrent(r.entry)) parts.push(t.leaderboardYou)
  const c = changes.value.get(r.entry.id)
  if (c) parts.push(formatMessage(c > 0 ? t.leaderboardUp : t.leaderboardDown, { count: Math.abs(c) }, t.lang))
  return parts.join(', ')
}

// ── FLIP: rows glide to their new places ────────────────────────────────

const listEl = ref<HTMLElement | null>(null)
const rowEls = new Map<string | number, HTMLElement>()
const before = new Map<string | number, number>()
const running = new Map<HTMLElement, Animation>()

onBeforeUpdate(() => {
  before.clear()
  for (const [id, el] of rowEls) before.set(id, el.getBoundingClientRect().top)
})
onUpdated(() => {
  if (shouldReduceMotion() || !before.size) return
  for (const [id, el] of rowEls) {
    const top = before.get(id)
    if (top === undefined) continue
    const dy = top - el.getBoundingClientRect().top
    if (Math.abs(dy) < 0.5) continue
    running.get(el)?.cancel()
    const samples = sampleSpring(dy, 0, 0, DEFAULT_SPATIAL, 0.5)
    const anim = playSamples(el, samples, (v) => ({ transform: `translateY(${v}px)` }))
    if (anim) running.set(el, anim)
  }
  before.clear()
})

// ── The current player pinned when their row is out of view ─────────────

const pinned = ref<'top' | 'bottom' | null>(null)
let observer: IntersectionObserver | undefined
function observe() {
  observer?.disconnect()
  pinned.value = null
  if (!props.maxHeight || props.currentId === undefined || typeof IntersectionObserver === 'undefined' || !listEl.value) return
  const el = rowEls.get(props.currentId)
  if (!el) return
  observer = new IntersectionObserver(([e]) => {
    if (!e) return
    if (e.intersectionRatio >= 0.99) pinned.value = null
    else {
      const root = e.rootBounds ?? listEl.value!.getBoundingClientRect()
      pinned.value = e.boundingClientRect.top < root.top ? 'top' : 'bottom'
    }
  }, { root: listEl.value, threshold: [0, 0.99] })
  observer.observe(el)
}
onMounted(observe)
watch(() => [props.currentId, props.maxHeight, listed.value.length, listed.value.findIndex((r) => isCurrent(r.entry))], () => nextTick(observe))
onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(changeTimer)
  running.forEach((a) => a.cancel())
})
const currentRow = computed(() => listed.value.find((r) => isCurrent(r.entry)))

function scrollToCurrent() {
  const el = props.currentId !== undefined ? rowEls.get(props.currentId) : undefined
  el?.scrollIntoView?.({ block: 'center', behavior: shouldReduceMotion() ? 'auto' : 'smooth' })
}

const tabs = computed(() => (props.periods ?? []).map((p) => ({ value: p.value, label: p.label })))
const periodValue = computed(() => props.period ?? props.periods?.[0]?.value ?? '')

// Podium order: second, first, third
const podiumOrder = computed(() => [top3.value[1], top3.value[0], top3.value[2]].filter(Boolean) as { entry: LeaderboardEntry; rank: number }[])
const PODIUM_HEIGHT: Record<number, number> = { 1: 96, 2: 68, 3: 48 }
const PODIUM_SHAPE = { 1: 'Sunny', 2: 'Cookie9Sided', 3: 'Cookie7Sided' } as const
</script>

<template>
  <section class="m3-leaderboard" :aria-label="label ?? t.leaderboardLabel">
    <MTabs
      v-if="tabs.length"
      class="mb-2"
      :model-value="periodValue"
      :tabs="tabs"
      variant="secondary"
      @update:model-value="emit('update:period', $event)"
    />

    <!-- Podium -->
    <ol v-if="podium && top3.length" class="mb-3 flex items-end justify-center gap-2 px-2 pt-4" data-podium>
      <li
        v-for="r in podiumOrder"
        :key="r.entry.id"
        class="flex min-w-0 max-w-40 flex-1 flex-col items-center gap-1"
        :aria-label="rowLabel(r)"
        :data-rank="r.rank"
      >
        <span class="relative grid place-items-center" aria-hidden="true">
          <MShape :shape="PODIUM_SHAPE[r.rank as 1 | 2 | 3] ?? 'Circle'" :fill="MEDALS[r.rank - 1]" :style="{ width: `${r.rank === 1 ? 84 : 68}px`, height: `${r.rank === 1 ? 84 : 68}px` }" />
          <MAvatar class="absolute" :name="r.entry.name" :src="r.entry.avatar" :size="r.rank === 1 ? 60 : 48" />
          <span class="absolute -bottom-1 grid size-6 place-items-center rounded-full text-label-medium font-bold text-[#1d1b20] shadow-elevation-1" :style="{ background: MEDALS[r.rank - 1] }">{{ r.rank }}</span>
        </span>
        <span class="mt-1 w-full truncate text-center text-title-small" :class="isCurrent(r.entry) ? 'text-primary' : 'text-on-surface'">{{ r.entry.name }}</span>
        <span class="text-label-large tabular-nums text-on-surface-variant">
          <MAnimatedNumber :value="r.entry.score" :format="scoreFormat" />
          <template v-if="scoreSuffix"> {{ scoreSuffix }}</template>
        </span>
        <span
          aria-hidden="true"
          class="w-full rounded-t-lg"
          :class="r.rank === 1 ? 'bg-primary-container' : 'bg-surface-container-highest'"
          :style="{ height: `${PODIUM_HEIGHT[r.rank] ?? 40}px` }"
        />
      </li>
    </ol>

    <div class="relative">
      <!-- The current player, pinned while their row is scrolled away -->
      <button
        v-if="pinned && currentRow"
        type="button"
        class="absolute inset-x-0 z-10 mx-1 flex items-center gap-3 rounded-xl bg-primary-container px-3 py-2 text-start text-on-primary-container shadow-elevation-2 outline-none focus-visible:outline-3 focus-visible:outline-secondary"
        :class="pinned === 'top' ? 'top-1' : 'bottom-1'"
        :aria-label="rowLabel(currentRow)"
        data-pinned
        @click="scrollToCurrent"
      >
        <span class="w-8 shrink-0 text-center text-title-medium font-bold tabular-nums">{{ currentRow.rank }}</span>
        <MAvatar :name="currentRow.entry.name" :src="currentRow.entry.avatar" :size="36" />
        <span class="min-w-0 flex-1 truncate text-title-small">{{ currentRow.entry.name }} · {{ t.leaderboardYou }}</span>
        <span class="shrink-0 text-title-small tabular-nums">{{ formatted(currentRow.entry.score) }}</span>
        <MIcon :name="pinned === 'top' ? 'arrow_upward' : 'arrow_downward'" :size="18" />
      </button>

      <ol
        ref="listEl"
        class="relative flex flex-col gap-1"
        :class="maxHeight ? 'overflow-y-auto overscroll-contain' : ''"
        :style="maxHeight ? { maxHeight: `${maxHeight}px` } : undefined"
      >
        <li
          v-for="r in listed"
          :key="r.entry.id"
          :ref="(el) => (el ? rowEls.set(r.entry.id, el as HTMLElement) : rowEls.delete(r.entry.id))"
          :data-id="r.entry.id"
          :data-current="isCurrent(r.entry) || undefined"
        >
          <component
            :is="selectable ? 'button' : 'div'"
            :type="selectable ? 'button' : undefined"
            class="group relative flex w-full items-center gap-3 overflow-hidden rounded-xl px-3 py-2 text-start outline-none focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-secondary"
            :class="isCurrent(r.entry) ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-low text-on-surface'"
            :aria-label="rowLabel(r)"
            @click="selectable && emit('select', { entry: r.entry, rank: r.rank })"
          >
            <span v-if="selectable" aria-hidden="true" class="pointer-events-none absolute inset-0 bg-current opacity-0 transition-opacity group-hover:opacity-[0.08] group-active:opacity-[0.12]" />
            <span class="relative grid w-8 shrink-0 place-items-center" aria-hidden="true">
              <template v-if="medalOf(r.rank)">
                <MShape shape="Cookie9Sided" :fill="medalOf(r.rank)!" class="size-8" />
                <span class="absolute text-label-large font-bold text-[#1d1b20]">{{ r.rank }}</span>
              </template>
              <span v-else class="text-title-medium font-medium tabular-nums" :class="isCurrent(r.entry) ? '' : 'text-on-surface-variant'">{{ r.rank }}</span>
            </span>
            <MAvatar :name="r.entry.name" :src="r.entry.avatar" :size="40" aria-hidden="true" />
            <span class="flex min-w-0 flex-1 flex-col" aria-hidden="true">
              <slot name="row" :entry="r.entry" :rank="r.rank" :current="isCurrent(r.entry)">
                <span class="flex min-w-0 items-center gap-1">
                  <span class="truncate text-title-small">{{ r.entry.name }}</span>
                  <MIcon v-if="r.entry.icon" :name="r.entry.icon" :size="16" class="shrink-0 opacity-80" />
                  <span v-if="isCurrent(r.entry)" class="shrink-0 rounded-full bg-primary px-1.5 text-label-small text-on-primary">{{ t.leaderboardYou }}</span>
                </span>
                <span v-if="r.entry.subtitle" class="m3-leaderboard-subtitle truncate text-body-small" :class="isCurrent(r.entry) ? 'opacity-80' : 'text-on-surface-variant'">{{ r.entry.subtitle }}</span>
              </slot>
            </span>
            <span
              v-if="changes.get(r.entry.id)"
              aria-hidden="true"
              class="flex shrink-0 items-center text-label-medium font-medium tabular-nums"
              :class="changes.get(r.entry.id)! > 0 ? 'text-success' : 'text-error'"
              data-change
            >
              <MIcon :name="changes.get(r.entry.id)! > 0 ? 'arrow_drop_up' : 'arrow_drop_down'" :size="20" />{{ Math.abs(changes.get(r.entry.id)!) }}
            </span>
            <span class="shrink-0 text-end text-title-small tabular-nums" aria-hidden="true">
              <slot name="score" :entry="r.entry" :rank="r.rank" :formatted="formatted(r.entry.score)">
                <MAnimatedNumber :value="r.entry.score" :format="scoreFormat" />
                <span v-if="scoreSuffix" class="ms-1 text-label-medium opacity-70">{{ scoreSuffix }}</span>
              </slot>
            </span>
          </component>
        </li>
        <li v-if="!ranked.length" class="px-3 py-8 text-center text-body-medium text-on-surface-variant">
          <slot name="empty">{{ t.leaderboardEmpty }}</slot>
        </li>
      </ol>
    </div>
  </section>
</template>

<style>
@layer base {
  .m3-leaderboard {
    container-type: inline-size;
    display: block;
    width: 100%;
  }
  @container (max-width: 300px) {
    .m3-leaderboard-subtitle { display: none; }
  }
}
</style>

<script lang="ts">
export type AchievementRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'
</script>

<script setup lang="ts">
/**
 * MAchievementCard — an achievement: an M3 expressive-shape badge in its rarity's color, the title, description,
 * points and either the unlock date or the progress toward it (a bar and `3 / 10`). Locked achievements are greyed out
 * with a lock on the badge, and `secret` ones hide their title and description until unlocked. When `unlocked` turns
 * true the card celebrates once: the badge springs and bursts, a shine sweeps across it, confetti flies in the rarity
 * color (`celebrate`), `unlock` is emitted and it's announced. `layout="tile"` stacks it for a grid of trophies.
 * Rarity colors are the games family's (`INVENTORY_RARITY_COLORS`). Not an M3 component.
 *
 * @slot badge The badge content (`{ unlocked }`), instead of the icon
 * @slot default Extra content under the description
 * @event unlock Emitted when `unlocked` turns true (after the first render)
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import MShape, { type ShapeName } from './MShape.vue'
import MIcon from './MIcon.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { RARITY_COLORS } from '../composables/_inventoryGrid'
import { resolveColor } from '../composables/_gameMotion'
import { playBurst } from '../composables/_gameBurst'
import { fireConfetti } from '../composables/useConfetti'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    /** Material Symbols icon on the badge */
    icon?: string
    /** Rarity: picks the color and the label (or pass `color`) */
    rarity?: AchievementRarity
    /** Badge color instead of the rarity's: an M3 role or any CSS color */
    color?: string
    /** Badge shape (M3 expressive shapes) */
    shape?: ShapeName
    unlocked?: boolean
    /** Progress so far, for a counted achievement */
    progress?: number
    /** Count needed (with `progress`) */
    target?: number
    /** Points it's worth */
    points?: number
    /** When it was unlocked */
    unlockedAt?: Date | string | number
    /** Hide the title and description until unlocked */
    secret?: boolean
    /** Confetti when it unlocks */
    celebrate?: boolean
    /** `row`: badge beside the text; `tile`: stacked, for grids */
    layout?: 'row' | 'tile'
    /** Percent of players who have it (shown as "12.4% of players") */
    percent?: number
  }>(),
  { rarity: 'common', shape: 'Cookie9Sided', unlocked: false, secret: false, celebrate: true, layout: 'row' },
)

const emit = defineEmits<{ unlock: [] }>()

const t = useLocale()
const RARITY_KEYS = { common: 'achievementCommon', uncommon: 'achievementUncommon', rare: 'achievementRare', epic: 'achievementEpic', legendary: 'achievementLegendary' } as const
const badgeColor = computed(() => resolveColor(props.color ?? RARITY_COLORS[props.rarity] ?? RARITY_COLORS.common)!)
const rarityText = computed(() => t[RARITY_KEYS[props.rarity] ?? 'achievementCommon'])
const hidden = computed(() => props.secret && !props.unlocked)
const shownTitle = computed(() => (hidden.value ? t.achievementSecret : props.title))
const shownDescription = computed(() => (hidden.value ? t.achievementSecretHint : props.description))
const hasProgress = computed(() => !props.unlocked && props.target !== undefined && props.target > 0)
const pct = computed(() => (hasProgress.value ? Math.min(100, ((props.progress ?? 0) / props.target!) * 100) : 0))
const fmt = (n: number) => new Intl.NumberFormat(t.lang).format(n)
const dateText = computed(() => {
  if (!props.unlocked || props.unlockedAt === undefined) return ''
  const d = new Date(props.unlockedAt)
  return Number.isNaN(d.getTime()) ? '' : formatMessage(t.achievementUnlockedOn, { date: new Intl.DateTimeFormat(t.lang, { dateStyle: 'medium' }).format(d) }, t.lang)
})
const label = computed(() => {
  const parts = [shownTitle.value, props.unlocked ? t.achievementUnlocked : t.achievementLocked, rarityText.value]
  if (shownDescription.value) parts.push(shownDescription.value)
  if (hasProgress.value) parts.push(`${fmt(props.progress ?? 0)} / ${fmt(props.target!)}`)
  if (props.points !== undefined) parts.push(formatMessage(t.achievementPoints, { count: props.points }, t.lang))
  if (dateText.value) parts.push(dateText.value)
  return parts.join('. ')
})

const rootEl = ref<HTMLElement | null>(null)
const badgeEl = ref<HTMLElement | null>(null)
const shineEl = ref<HTMLElement | null>(null)
const announcement = ref('')
let anims: Animation[] = []

watch(() => props.unlocked, (now, was) => {
  if (!now || was) return
  emit('unlock')
  announcement.value = formatMessage(t.achievementUnlockedMsg, { name: props.title }, t.lang)
  nextTick(() => {
    anims.push(...playBurst(badgeEl.value, { distance: props.layout === 'tile' ? 44 : 34 }))
    if (!shouldReduceMotion() && shineEl.value?.animate) {
      const a = shineEl.value.animate([{ transform: 'translateX(-120%)', opacity: 1 }, { transform: 'translateX(120%)', opacity: 1 }], { duration: 900, delay: 150, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
      a.finished.catch(() => {})
      anims.push(a)
    }
    if (props.celebrate && badgeEl.value) fireConfetti(badgeEl.value, { count: props.rarity === 'legendary' || props.rarity === 'epic' ? 90 : 50, // The canvas takes real colors: the rarity's with a gold accent, or the theme's for a role color
        ...(badgeColor.value.fill.startsWith('var(') ? {} : { colors: [badgeColor.value.fill, '#ffd54f', badgeColor.value.fill] }) })
  })
})
onBeforeUnmount(() => anims.forEach((a) => a.cancel()))

const badgeSize = computed(() => (props.layout === 'tile' ? 72 : 56))
</script>

<template>
  <article
    ref="rootEl"
    class="m3-achievement-card relative isolate overflow-hidden rounded-xl transition-colors duration-500"
    :class="[
      layout === 'tile' ? 'flex flex-col items-center gap-2 px-4 pb-4 pt-5 text-center' : 'flex items-center gap-4 p-4',
      unlocked ? 'bg-surface-container-high text-on-surface' : 'bg-surface-container-low text-on-surface-variant',
    ]"
    :aria-label="label"
    :data-unlocked="unlocked || undefined"
    :data-rarity="rarity"
  >
    <!-- The rarity's tint behind an unlocked card -->
    <span
      v-if="unlocked"
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 -z-10"
      :style="{ background: `radial-gradient(circle at ${layout === 'tile' ? '50% 0%' : '0% 50%'}, color-mix(in srgb, ${badgeColor.fill} 22%, transparent), transparent 70%)` }"
    />
    <span ref="shineEl" aria-hidden="true" class="pointer-events-none absolute inset-0 -z-[5] -translate-x-[120%] bg-[linear-gradient(100deg,transparent_30%,rgb(255_255_255/0.35)_50%,transparent_70%)] opacity-0" />

    <span ref="badgeEl" class="relative grid shrink-0 place-items-center" :style="{ width: `${badgeSize}px`, height: `${badgeSize}px` }" aria-hidden="true">
      <span data-burst-ring class="absolute inset-0 rounded-full border-[3px] opacity-0" :style="{ borderColor: badgeColor.fill }" />
      <span data-burst-ring class="absolute inset-0 rounded-full border-2 opacity-0" :style="{ borderColor: badgeColor.fill }" />
      <span v-for="i in 12" :key="i" data-burst-spark class="absolute size-2 rounded-full opacity-0" :style="{ background: badgeColor.fill }" />
      <span data-burst-pop class="relative grid size-full place-items-center transition-[filter] duration-500" :style="{ filter: unlocked ? undefined : 'grayscale(1) opacity(0.55)' }">
        <MShape :shape="shape" :fill="badgeColor.fill" class="absolute inset-0 size-full" />
        <span class="relative grid place-items-center" :style="{ color: badgeColor.text }">
          <slot name="badge" :unlocked="unlocked">
            <MIcon :name="hidden ? 'question_mark' : icon ?? 'trophy'" :size="Math.round(badgeSize * 0.46)" filled />
          </slot>
        </span>
      </span>
      <span v-if="!unlocked" class="absolute -bottom-0.5 -end-0.5 grid size-6 place-items-center rounded-full bg-surface-container-highest text-on-surface-variant shadow-elevation-1" data-lock>
        <MIcon name="lock" :size="14" filled />
      </span>
    </span>

    <span class="flex min-w-0 flex-1 flex-col gap-1" :class="layout === 'tile' ? 'items-center' : ''" aria-hidden="true">
      <span class="flex w-full min-w-0 items-baseline gap-2" :class="layout === 'tile' ? 'justify-center' : ''">
        <span class="truncate text-title-medium" :class="unlocked ? 'text-on-surface' : ''">{{ shownTitle }}</span>
        <span v-if="points !== undefined && layout !== 'tile'" class="ms-auto shrink-0 text-label-large tabular-nums">{{ fmt(points) }}</span>
      </span>
      <span v-if="shownDescription" class="line-clamp-2 text-body-medium">{{ shownDescription }}</span>
      <span v-if="hasProgress" class="mt-1 flex w-full items-center gap-2">
        <span class="block h-1.5 flex-1 overflow-hidden rounded-full bg-surface-container-highest">
          <span class="block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.2,0,0,1)]" :style="{ width: `${pct}%`, background: badgeColor.fill }" data-progress />
        </span>
        <span class="shrink-0 text-label-medium tabular-nums">{{ fmt(Math.min(progress ?? 0, target!)) }} / {{ fmt(target!) }}</span>
      </span>
      <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-label-medium" :class="layout === 'tile' ? 'justify-center' : ''">
        <span class="font-medium" :style="{ color: unlocked ? badgeColor.fill : undefined }">{{ rarityText }}</span>
        <span v-if="percent !== undefined">· {{ formatMessage(t.achievementPercent, { percent: new Intl.NumberFormat(t.lang, { maximumFractionDigits: 1 }).format(percent) }, t.lang) }}</span>
        <span v-if="points !== undefined && layout === 'tile'">· {{ formatMessage(t.achievementPoints, { count: points }, t.lang) }}</span>
        <span v-if="dateText">· {{ dateText }}</span>
      </span>
      <slot />
    </span>
    <span class="sr-only" aria-live="polite">{{ announcement }}</span>
  </article>
</template>

<style>
@layer base {
  .m3-achievement-card {
    min-width: 0;
  }
}
</style>

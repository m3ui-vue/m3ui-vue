<script setup lang="ts">
/**
 * An experience bar: the level in a badge, the progress toward the next one in a bar. When the XP crosses a level
 * (the parent raises `level`, or passes more `xp` than the level needs) the bar fills up, the badge bursts, the bar
 * starts again from empty and goes on to the new progress, once per level gained, emitting `level-up` each time.
 * XP within a level that needs `xpForLevel(level)`; a lower level or XP just jumps there. With `v-model:level` and
 * `v-model:xp` the carried-over values are written back, so the parent's state matches the bar: pass the XP gained
 * as `xp += 250` and read the new level from `level`. Not an M3 spec component.
 *
 * @slot badge The level badge; replaces the shape. Scope: `{ level, levelingUp }`
 * @event level-up Emitted with the new level each time the bar passes one
 * @event update:level The level after carrying surplus XP over (for `v-model:level`), when it differs from `level`
 * @event update:xp The XP left within that level (for `v-model:xp`), when it differs from `xp`
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MShape, { type ShapeName } from './MShape.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { resolveColor } from '../composables/_gameMotion'

const props = withDefaults(
  defineProps<{
    /** XP earned within the current level (more than the level needs carries over into the next ones) */
    xp: number
    /** Current level */
    level?: number
    /** XP a level needs to reach the next one: a number for every level, or a function of the level */
    xpForLevel?: number | ((level: number) => number)
    /** Bar and badge color: an M3 role or any CSS color */
    color?: string
    /** Badge shape, one of M3's expressive shapes */
    badgeShape?: ShapeName
    /** Show the level and `xp / max XP` texts next to the bar */
    showLabel?: boolean
    /** Bar thickness: 6, 12 or 20 px */
    size?: 'sm' | 'md' | 'lg'
    /** Levels animated one by one when several are gained at once; the rest are skipped over */
    maxAnimatedLevels?: number
  }>(),
  { level: 1, xpForLevel: 100, color: 'primary', badgeShape: 'Cookie9Sided', showLabel: true, size: 'md', maxAnimatedLevels: 3 },
)

const emit = defineEmits<{ 'level-up': [level: number]; 'update:level': [level: number]; 'update:xp': [xp: number] }>()

const locale = useLocale()
const need = (level: number) => {
  const n = typeof props.xpForLevel === 'function' ? props.xpForLevel(level) : props.xpForLevel
  return n > 0 && Number.isFinite(n) ? n : 1
}

/** `level` and `xp` with any surplus XP carried into the following levels */
const target = computed(() => {
  let level = Math.max(0, Math.floor(props.level || 0))
  let xp = Math.max(0, props.xp || 0)
  for (let guard = 0; xp >= need(level) && guard < 1000; guard++) {
    xp -= need(level)
    level++
  }
  return { level, xp }
})

// XP past the level rolled over: hand the carried values back (v-model:level / v-model:xp). The parent writing them
// leaves `target` unchanged, so the level-up animation below goes on undisturbed.
watch(target, ({ level, xp }) => {
  if (level !== props.level) emit('update:level', level)
  if (xp !== props.xp) emit('update:xp', xp)
}, { immediate: true })

const colors = computed(() => resolveColor(props.color)!)
const thickness = computed(() => ({ sm: 6, md: 12, lg: 20 })[props.size])

// ── What's on screen: the level shown and the fill, stepped level by level ─
const shownLevel = ref(target.value.level)
const fillTarget = ref((target.value.xp / need(target.value.level)) * 100)
const shownPct = ref(fillTarget.value)
const levelingUp = ref(false)
const announcement = ref('')

const fillEl = ref<HTMLElement | null>(null)
const badgeEl = ref<HTMLElement | null>(null)
const burstEl = ref<HTMLElement | null>(null)
const sparksEl = ref<HTMLElement | null>(null)
const trackEl = ref<HTMLElement | null>(null)

/** Called once when the fill reaches `fillTarget` */
let onArrive: (() => void) | null = null
const spring = useSpring(
  () => [fillTarget.value],
  ([v]) => {
    if (fillEl.value) fillEl.value.style.width = `${Math.max(0, v!)}%`
    shownPct.value = v!
    if (onArrive && v === fillTarget.value) {
      const next = onArrive
      onArrive = null
      // After useSpring's frame, so the next step starts its own animation
      queueMicrotask(next)
    }
  },
  FAST_SPATIAL,
)

let anims: Animation[] = []
function burst() {
  const play = (el: Element | null | undefined, keys: Keyframe[], duration: number) => {
    const a = el?.animate?.(keys, { duration, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
    if (a) { a.finished.catch(() => {}); anims.push(a) }
  }
  play(badgeEl.value, [{ transform: 'scale(1)' }, { transform: 'scale(1.25)', offset: 0.35 }, { transform: 'scale(1)' }], 520)
  play(burstEl.value, [{ transform: 'scale(0.6)', opacity: 0.7 }, { transform: 'scale(1.9)', opacity: 0 }], 600)
  sparksEl.value?.querySelectorAll('[data-xp-spark]').forEach((el, i, all) => {
    const a = (i / all.length) * Math.PI * 2
    const d = 26 + (i % 2) * 8
    play(el, [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(0.3)`, opacity: 0 },
    ], 650)
  })
  play(trackEl.value, [{ filter: 'brightness(1.5)' }, { filter: 'brightness(1)' }], 450)
}

function settle(level: number, xp: number) {
  onArrive = null
  shownLevel.value = level
  fillTarget.value = (xp / need(level)) * 100
  spring.snap()
}

let run = 0
watch(
  () => [target.value.level, target.value.xp, need(target.value.level)] as const,
  ([level, xp]) => {
    const id = ++run
    const from = shownLevel.value
    // Fewer levels, or nothing gained: no ceremony
    if (level < from || (level === from && shouldReduceMotion())) return settle(level, xp)
    if (level === from) {
      onArrive = null
      fillTarget.value = (xp / need(level)) * 100
      return
    }
    const gained = level - from
    if (shouldReduceMotion()) {
      for (let l = from + 1; l <= level; l++) emit('level-up', l)
      settle(level, xp)
      announcement.value = formatMessage(locale.xpBarLevelUp, { level }, locale.lang)
      return
    }
    // Levels past maxAnimatedLevels are passed at once, before the animated ones
    const skip = Math.max(0, gained - Math.max(1, props.maxAnimatedLevels))
    for (let l = from + 1; l <= from + skip; l++) emit('level-up', l)
    if (skip) shownLevel.value = from + skip
    const step = () => {
      if (id !== run) return
      if (shownLevel.value >= level) {
        levelingUp.value = false
        fillTarget.value = (xp / need(level)) * 100
        return
      }
      // Fill up, burst, empty, next level
      levelingUp.value = true
      fillTarget.value = 100
      onArrive = () => {
        if (id !== run) return
        shownLevel.value++
        emit('level-up', shownLevel.value)
        announcement.value = formatMessage(locale.xpBarLevelUp, { level: shownLevel.value }, locale.lang)
        burst()
        fillTarget.value = 0
        spring.snap()
        setTimeout(step, 180)
      }
      // Already full (it can't move): arrive now
      if (shownPct.value >= 100) { const f = onArrive; onArrive = null; f() }
    }
    step()
  },
)

onBeforeUnmount(() => {
  run++
  anims.forEach((a) => a.cancel())
})

const shownXp = computed(() => Math.round((Math.min(100, Math.max(0, shownPct.value)) / 100) * need(shownLevel.value)))
const shownMax = computed(() => need(shownLevel.value))
const fmt = (n: number) => new Intl.NumberFormat(locale.lang).format(n)
const levelText = computed(() => formatMessage(locale.xpBarLevel, { level: shownLevel.value }, locale.lang))
const progressText = computed(() => formatMessage(locale.xpBarProgress, { xp: fmt(shownXp.value), max: fmt(shownMax.value) }, locale.lang))
const valueText = computed(() =>
  `${formatMessage(locale.xpBarLevel, { level: target.value.level }, locale.lang)}, ${formatMessage(locale.xpBarProgress, {
    xp: fmt(Math.round(target.value.xp)), max: fmt(need(target.value.level)),
  }, locale.lang)}`,
)
const badgeSize = computed(() => ({ sm: 32, md: 40, lg: 52 })[props.size])
</script>

<template>
  <div
    class="m3-experience-bar"
    role="meter"
    :aria-label="locale.xpBarLabel"
    aria-valuemin="0"
    :aria-valuemax="need(target.level)"
    :aria-valuenow="Math.round(target.xp)"
    :aria-valuetext="valueText"
    :data-leveling-up="levelingUp || undefined"
  >
    <span class="relative inline-grid shrink-0 place-items-center" aria-hidden="true">
      <span ref="burstEl" class="pointer-events-none absolute inset-0 grid place-items-center opacity-0" data-xp-burst>
        <span class="absolute inset-0 rounded-full border-2" :style="{ borderColor: colors.fill }" />
      </span>
      <span ref="sparksEl" class="pointer-events-none absolute inset-0 grid place-items-center">
        <span v-for="i in 8" :key="i" data-xp-spark class="absolute size-1.5 rounded-full opacity-0" :style="{ background: colors.fill }" />
      </span>
      <span ref="badgeEl" class="relative grid place-items-center">
        <slot name="badge" :level="shownLevel" :leveling-up="levelingUp">
          <MShape :shape="badgeShape" :fill="colors.fill" :style="{ width: `${badgeSize}px`, height: `${badgeSize}px` }" />
          <span
            class="absolute font-bold tabular-nums"
            :class="size === 'lg' ? 'text-title-medium' : 'text-label-large'"
            :style="{ color: colors.text }"
            data-xp-level
          >{{ shownLevel }}</span>
        </slot>
      </span>
    </span>
    <span class="flex min-w-0 flex-1 flex-col gap-1">
      <span v-if="showLabel" class="flex items-baseline justify-between gap-2 text-label-medium" aria-hidden="true">
        <span class="truncate font-medium text-on-surface">{{ levelText }}</span>
        <span class="shrink-0 tabular-nums text-on-surface-variant" data-xp-progress>{{ progressText }}</span>
      </span>
      <span ref="trackEl" class="relative block overflow-hidden rounded-full bg-surface-container-highest" :style="{ height: `${thickness}px` }">
        <span ref="fillEl" data-xp-fill class="absolute inset-y-0 start-0 rounded-full" :style="{ backgroundColor: colors.fill }" />
      </span>
    </span>
    <span class="sr-only" aria-live="polite">{{ announcement }}</span>
  </div>
</template>

<style>
@layer base {
  .m3-experience-bar {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
}
</style>

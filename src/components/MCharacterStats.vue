<script lang="ts">
/** An attribute of `MCharacterStats` */
export interface CharacterStat {
  id: string
  label: string
  value: number
  /** Top of the scale (default the component's `max`) */
  max?: number
  /** Points added by equipment or buffs, drawn as a lighter extension and shown as +n */
  bonus?: number
  /** Material Symbols icon */
  icon?: string
  /** Bar color: an M3 role or any CSS color */
  color?: string
}

/** A line of the equipment summary */
export interface CharacterEquipment {
  slot: string
  name: string
  icon?: string
  /** Named rarity, M3 role or CSS color */
  rarity?: string
}
</script>

<script setup lang="ts">
/**
 * MCharacterStats — a character sheet: portrait, name, class and level (with an optional MExperienceBar), the
 * attributes as bars and / or a radar chart, and a summary of the equipment. Bonuses from gear show as a lighter end on
 * each bar and on the radar. With `points` (v-model:points) and `allocatable`, each attribute gets a + button that
 * spends a point (v-model:stats), and − to take back the ones spent in this session. Bars and the radar spring to new
 * values. The radar is a plain SVG (no chart dependency) and lays out beside the bars when the container is wide
 * enough. Not an M3 component.
 *
 * @slot header Replaces the portrait / name / level header
 * @slot stat Content after a stat's bar (`{ stat }`)
 * @slot equipment Replaces the equipment summary
 * @event update:stats The stats after spending or taking back a point (v-model:stats)
 * @event update:points The points left (v-model:points)
 * @event update:xp Forwarded from the experience bar (v-model:xp)
 * @event update:level Forwarded from the experience bar (v-model:level)
 * @event level-up Forwarded from the experience bar
 */
import { computed, ref } from 'vue'
import MAvatar from './MAvatar.vue'
import MIcon from './MIcon.vue'
import MExperienceBar from './MExperienceBar.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { resolveColor } from '../composables/_gameMotion'
import { DEFAULT_SPATIAL, useSpring } from '../composables/_useSpring'
import { rarityColor } from '../composables/_inventoryGrid'

const props = withDefaults(
  defineProps<{
    stats: CharacterStat[]
    name?: string
    /** Class, title or role under the name */
    subtitle?: string
    avatar?: string
    level?: number
    /** XP within the level: shows an MExperienceBar */
    xp?: number
    xpForLevel?: number | ((level: number) => number)
    /** Top of the scale for stats without their own */
    max?: number
    /** How to draw the stats */
    display?: 'bars' | 'radar' | 'both'
    /** Points left to spend (v-model:points) */
    points?: number
    /** Show + / − to spend points on stats */
    allocatable?: boolean
    equipment?: CharacterEquipment[]
    /** Color of the bars and radar: an M3 role or any CSS color */
    color?: string
  }>(),
  { max: 100, display: 'bars', allocatable: false, color: 'primary' },
)

const emit = defineEmits<{
  'update:stats': [stats: CharacterStat[]]
  'update:points': [points: number]
  'update:xp': [xp: number]
  'update:level': [level: number]
  'level-up': [level: number]
}>()

defineSlots<{
  header?: () => unknown
  stat?: (p: { stat: CharacterStat }) => unknown
  equipment?: () => unknown
}>()

const t = useLocale()
const maxOf = (s: CharacterStat) => Math.max(1, s.max ?? props.max)
const colorOf = (s: CharacterStat) => resolveColor(s.color ?? props.color)!.fill
const fmt = (n: number) => new Intl.NumberFormat(t.lang).format(n)

// ── Springing values (bars and radar share them) ────────────────────────

const shown = ref<number[]>(props.stats.flatMap((s) => [s.value, s.value + (s.bonus ?? 0)]))
useSpring(
  () => props.stats.flatMap((s) => [s.value, s.value + (s.bonus ?? 0)]),
  (v) => { shown.value = [...v] },
  DEFAULT_SPATIAL,
)
const base = (i: number) => shown.value[i * 2] ?? props.stats[i]?.value ?? 0
const total = (i: number) => shown.value[i * 2 + 1] ?? base(i)
const pct = (v: number, s: CharacterStat) => Math.max(0, Math.min(100, (v / maxOf(s)) * 100))

// ── Allocating points ───────────────────────────────────────────────────

const spent = ref<Record<string, number>>({})
function add(s: CharacterStat, by: 1 | -1) {
  if (by > 0 && (!props.points || s.value >= maxOf(s))) return
  if (by < 0 && !(spent.value[s.id] ?? 0)) return
  spent.value = { ...spent.value, [s.id]: (spent.value[s.id] ?? 0) + by }
  emit('update:stats', props.stats.map((x) => (x.id === s.id ? { ...x, value: x.value + by } : x)))
  emit('update:points', (props.points ?? 0) - by)
}

// ── Radar geometry ──────────────────────────────────────────────────────

const R = 80
const C = 110
function point(i: number, frac: number) {
  const n = props.stats.length
  const a = (i / n) * Math.PI * 2 - Math.PI / 2
  return [C + Math.cos(a) * R * frac, C + Math.sin(a) * R * frac] as const
}
const poly = (fn: (i: number) => number) => props.stats.map((s, i) => point(i, Math.min(1, Math.max(0, fn(i) / maxOf(s)))).join(',')).join(' ')
const rings = [0.25, 0.5, 0.75, 1]
const ringPoly = (f: number) => props.stats.map((_, i) => point(i, f).join(',')).join(' ')
const radarColor = computed(() => resolveColor(props.color)!.fill)

const statLabel = (s: CharacterStat) =>
  `${s.label}: ${fmt(s.value)}${s.bonus ? ` (+${fmt(s.bonus)})` : ''} / ${fmt(maxOf(s))}`
</script>

<template>
  <section class="m3-character-stats" :aria-label="name ?? t.characterStatsLabel">
    <slot name="header">
      <header v-if="name || avatar || level !== undefined" class="flex items-center gap-3">
        <MAvatar v-if="name || avatar" :name="name" :src="avatar" :size="56" />
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex items-baseline gap-2">
            <h3 v-if="name" class="m-0 truncate text-title-large text-on-surface">{{ name }}</h3>
            <span v-if="level !== undefined && xp === undefined" class="shrink-0 rounded-full bg-primary-container px-2 text-label-large text-on-primary-container">
              {{ formatMessage(t.xpBarLevel, { level }, t.lang) }}
            </span>
          </div>
          <p v-if="subtitle" class="m-0 truncate text-body-medium text-on-surface-variant">{{ subtitle }}</p>
          <MExperienceBar
            v-if="xp !== undefined"
            :xp="xp"
            :level="level ?? 1"
            :xp-for-level="xpForLevel"
            :color="color"
            size="sm"
            @update:xp="emit('update:xp', $event)"
            @update:level="emit('update:level', $event)"
            @level-up="emit('level-up', $event)"
          />
        </div>
      </header>
    </slot>

    <div v-if="allocatable" class="flex items-center gap-2 text-label-large" :class="points ? 'text-primary' : 'text-on-surface-variant'" data-points>
      <MIcon name="add_circle" :size="18" :filled="!!points" />
      {{ formatMessage(t.characterStatsPoints, { count: points ?? 0 }, t.lang) }}
    </div>

    <div class="m3-character-stats-body">
      <svg
        v-if="display !== 'bars' && stats.length >= 3"
        viewBox="0 0 220 220"
        class="m3-character-stats-radar"
        role="img"
        :aria-label="stats.map(statLabel).join(', ')"
        data-radar
      >
        <polygon v-for="f in rings" :key="f" :points="ringPoly(f)" fill="none" stroke="var(--color-outline-variant)" stroke-width="1" />
        <line v-for="(s, i) in stats" :key="s.id" :x1="C" :y1="C" :x2="point(i, 1)[0]" :y2="point(i, 1)[1]" stroke="var(--color-outline-variant)" stroke-width="1" />
        <polygon :points="poly(total)" :fill="radarColor" fill-opacity="0.16" :stroke="radarColor" stroke-opacity="0.45" stroke-width="1.5" stroke-dasharray="3 3" />
        <polygon :points="poly(base)" :fill="radarColor" fill-opacity="0.32" :stroke="radarColor" stroke-width="2" stroke-linejoin="round" data-radar-value />
        <circle v-for="(s, i) in stats" :key="s.id" :cx="point(i, Math.min(1, base(i) / maxOf(s)))[0]" :cy="point(i, Math.min(1, base(i) / maxOf(s)))[1]" r="3" :fill="radarColor" />
        <text
          v-for="(s, i) in stats"
          :key="s.id"
          :x="point(i, 1.2)[0]"
          :y="point(i, 1.2)[1]"
          text-anchor="middle"
          dominant-baseline="middle"
          class="fill-on-surface-variant text-[10px] font-medium"
        >{{ s.label }}</text>
      </svg>

      <ul v-if="display !== 'radar'" class="flex min-w-0 flex-1 flex-col gap-2.5">
        <li v-for="(s, i) in stats" :key="s.id" class="flex items-center gap-2" :data-stat="s.id">
          <MIcon v-if="s.icon" :name="s.icon" :size="20" class="shrink-0" :style="{ color: colorOf(s) }" aria-hidden="true" />
          <span class="w-24 shrink-0 truncate text-label-large text-on-surface" aria-hidden="true">{{ s.label }}</span>
          <span
            class="relative block h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-container-highest"
            role="meter"
            :aria-label="s.label"
            aria-valuemin="0"
            :aria-valuemax="maxOf(s)"
            :aria-valuenow="s.value + (s.bonus ?? 0)"
            :aria-valuetext="statLabel(s)"
          >
            <span class="absolute inset-y-0 start-0 rounded-full opacity-40" :style="{ width: `${pct(total(i), s)}%`, background: colorOf(s) }" />
            <span class="absolute inset-y-0 start-0 rounded-full" :style="{ width: `${pct(base(i), s)}%`, background: colorOf(s) }" data-bar />
          </span>
          <span class="w-14 shrink-0 text-end text-label-large tabular-nums text-on-surface" aria-hidden="true">
            {{ fmt(s.value) }}<span v-if="s.bonus" class="text-label-small text-success"> +{{ fmt(s.bonus) }}</span>
          </span>
          <slot name="stat" :stat="s" />
          <span v-if="allocatable" class="flex shrink-0">
            <button
              type="button"
              class="grid size-8 place-items-center rounded-full text-on-surface-variant outline-none hover:bg-on-surface/8 focus-visible:outline-3 focus-visible:outline-secondary disabled:opacity-38"
              :aria-label="formatMessage(t.characterStatsDecrease, { name: s.label }, t.lang)"
              :disabled="!(spent[s.id] ?? 0)"
              @click="add(s, -1)"
            ><MIcon name="remove" :size="18" /></button>
            <button
              type="button"
              class="grid size-8 place-items-center rounded-full bg-primary-container text-on-primary-container outline-none hover:brightness-95 focus-visible:outline-3 focus-visible:outline-secondary disabled:bg-transparent disabled:text-on-surface-variant disabled:opacity-38"
              :aria-label="formatMessage(t.characterStatsIncrease, { name: s.label }, t.lang)"
              :disabled="!points || s.value >= maxOf(s)"
              data-stat-up
              @click="add(s, 1)"
            ><MIcon name="add" :size="18" /></button>
          </span>
        </li>
      </ul>
    </div>

    <slot name="equipment">
      <div v-if="equipment?.length">
        <h4 class="mb-2 mt-0 text-title-small text-on-surface">{{ t.characterStatsEquipment }}</h4>
        <ul class="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2">
          <li v-for="(e, i) in equipment" :key="i" class="flex min-w-0 items-center gap-2 rounded-lg bg-surface-container-low p-2">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-md bg-surface-container-highest text-on-surface"
              :style="rarityColor(e) ? { boxShadow: `inset 0 0 0 2px ${rarityColor(e)}` } : undefined"
              aria-hidden="true"
            ><MIcon :name="e.icon ?? 'shield'" :size="20" /></span>
            <span class="flex min-w-0 flex-col">
              <span class="truncate text-label-small text-on-surface-variant">{{ e.slot }}</span>
              <span class="truncate text-body-medium" :style="rarityColor(e) ? { color: rarityColor(e)! } : undefined">{{ e.name }}</span>
            </span>
          </li>
        </ul>
      </div>
    </slot>
  </section>
</template>

<style>
@layer base {
  .m3-character-stats {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
  }
  .m3-character-stats-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
  }
  .m3-character-stats-body > ul { align-self: stretch; }
  .m3-character-stats-radar {
    width: 100%;
    max-width: 260px;
    overflow: visible;
  }
  @container (min-width: 560px) {
    .m3-character-stats-body { flex-direction: row; align-items: center; }
    .m3-character-stats-body > ul { align-self: center; }
    .m3-character-stats-radar { width: 240px; flex-shrink: 0; }
  }
}
</style>

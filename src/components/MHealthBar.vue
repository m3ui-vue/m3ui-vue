<script lang="ts">
/** Which band the value is in: above `lowAt`, at or below it, or at or below `criticalAt` (always healthy with `thresholds` false) */
export type HealthBarState = 'healthy' | 'low' | 'critical'
</script>

<script setup lang="ts">
/**
 * A game health bar (HP, shield, mana, stamina). Damage drops the bar at once and leaves the lost chunk behind in a
 * lighter color, which drains away on a spring after a short pause, like a fighting game; healing shows the gained
 * chunk lit up and the bar springs up into it. An optional `shield` adds a segment after the health (pulled back over
 * it when the two don't fit), `segments` draws tick marks every N points, and the color follows the health
 * (healthy / low / critical, M3 primary / tertiary / error by default; `thresholds` false keeps one color for mana or
 * stamina). A meter for assistive technology. Not an M3
 * spec component.
 *
 * @slot label The label above the bar; replaces `label`. Scope: `{ value, max, state }`
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MAnimatedNumber from './MAnimatedNumber.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'
import { DEFAULT_SPATIAL, SLOW_EFFECTS, useSpring } from '../composables/_useSpring'
import { resolveColor } from '../composables/_gameMotion'

const props = withDefaults(
  defineProps<{
    /** Current health, 0 to `max` */
    value: number
    /** Full health */
    max?: number
    /** Shield points, drawn as a segment after the health */
    shield?: number
    /** Tick marks every this many points (e.g. 25 on a 100-point bar); 0 for none */
    segments?: number
    /** Fraction of `max` at or below which the bar turns `lowColor` */
    lowAt?: number
    /** Fraction of `max` at or below which the bar turns `criticalColor` */
    criticalAt?: number
    /** Healthy color: an M3 role or any CSS color */
    color?: string
    /** Low-health color: an M3 role or any CSS color */
    lowColor?: string
    /** Critical-health color: an M3 role or any CSS color */
    criticalColor?: string
    /** Shield color: an M3 role or any CSS color */
    shieldColor?: string
    /** Color of the lost chunk while it lingers; unset, a lighter tone of the bar's color */
    trailColor?: string
    /** Color of the gained chunk on a heal; unset, a lit-up tone of the bar's color */
    healColor?: string
    /** Milliseconds the lost chunk stays before it drains */
    trailDelay?: number
    /** Label above the bar (also the meter's accessible name) */
    label?: string
    /** Show the numbers (`value / max`, rolling) above the bar */
    showValue?: boolean
    /** Bar thickness: 6, 12 or 20 px */
    size?: 'sm' | 'md' | 'lg'
    /** Horizontal fills from the start edge; vertical from the bottom (give the root a height) */
    orientation?: 'horizontal' | 'vertical'
    /** Pulse the bar while critical (never under reduced motion) */
    pulseCritical?: boolean
    /** Recolor at `lowAt`/`criticalAt`; false keeps one `color` (mana, stamina), the state stays healthy and never pulses */
    thresholds?: boolean
  }>(),
  {
    max: 100, shield: 0, segments: 0, lowAt: 0.5, criticalAt: 0.25,
    color: 'primary', lowColor: 'tertiary', criticalColor: 'error', shieldColor: 'secondary',
    trailDelay: 450, showValue: false, size: 'md', orientation: 'horizontal', pulseCritical: true, thresholds: true,
  },
)

const locale = useLocale()
const vertical = computed(() => props.orientation === 'vertical')
const max = computed(() => (props.max > 0 ? props.max : 1))
const hp = computed(() => Math.min(max.value, Math.max(0, props.value || 0)))
const pct = (v: number) => (v / max.value) * 100
const hpPct = computed(() => pct(hp.value))
const shieldPct = computed(() => Math.min(100, pct(Math.max(0, props.shield || 0))))

const state = computed<HealthBarState>(() => {
  if (!props.thresholds) return 'healthy'
  const f = hp.value / max.value
  return f <= props.criticalAt ? 'critical' : f <= props.lowAt ? 'low' : 'healthy'
})
const fill = computed(() => resolveColor(state.value === 'critical' ? props.criticalColor : state.value === 'low' ? props.lowColor : props.color)!.fill)
const trail = computed(() => resolveColor(props.trailColor)?.fill ?? `color-mix(in srgb, ${fill.value} 45%, var(--color-surface-container-highest))`)
const heal = computed(() => resolveColor(props.healColor)?.fill ?? `color-mix(in srgb, ${fill.value} 55%, white)`)
const shieldFill = computed(() => resolveColor(props.shieldColor)!.fill)
const thickness = computed(() => ({ sm: 6, md: 12, lg: 20 })[props.size])

// ── Springs, written to the DOM in `apply` (never through :style) ────────
const fillEl = ref<HTMLElement | null>(null)
const trailEl = ref<HTMLElement | null>(null)
const shieldEl = ref<HTMLElement | null>(null)

/** Sets a segment's start and length along the bar, in % */
function place(el: HTMLElement | null, start: number, length: number) {
  if (!el) return
  if (vertical.value) {
    el.style.bottom = `${start}%`
    el.style.height = `${Math.max(0, length)}%`
  } else {
    el.style.insetInlineStart = `${start}%`
    el.style.width = `${Math.max(0, length)}%`
  }
}

const fillTarget = ref(hpPct.value)
const trailTarget = ref(hpPct.value)
let shownFill = hpPct.value
let shownShield = shieldPct.value
let shownTrail = hpPct.value
/** 'damage': the lost chunk lingers; 'heal': the gained chunk is lit up ahead of the bar */
const trailMode = ref<'damage' | 'heal'>('damage')

function placeShield() {
  // After the health; pulled back over it when both don't fit
  const start = Math.max(0, Math.min(shownFill, 100 - shownShield))
  place(shieldEl.value, start, shownShield)
}

const fillSpring = useSpring(
  () => [fillTarget.value, shieldPct.value],
  ([f, s]) => {
    shownFill = f!
    shownShield = s!
    place(fillEl.value, 0, f!)
    placeShield()
  },
  DEFAULT_SPATIAL,
)
const trailSpring = useSpring(
  () => [trailTarget.value],
  ([t]) => {
    shownTrail = t!
    place(trailEl.value, 0, t!)
  },
  SLOW_EFFECTS,
)

let drainTimer: ReturnType<typeof setTimeout> | undefined
let flash: Animation | undefined

watch(hpPct, (now, before) => {
  clearTimeout(drainTimer)
  if (shouldReduceMotion()) {
    fillTarget.value = trailTarget.value = now
    fillSpring.snap()
    trailSpring.snap()
    return
  }
  if (now < before) {
    // Damage: the bar drops at once; the lost chunk stays (from wherever it already was) and drains after a pause
    trailMode.value = 'damage'
    trailTarget.value = Math.max(shownTrail, shownFill, before)
    trailSpring.snap()
    fillTarget.value = now
    fillSpring.snap()
    drainTimer = setTimeout(() => { trailTarget.value = now }, props.trailDelay)
  } else {
    // Heal: the gained chunk lights up ahead of the bar, which springs into it
    trailMode.value = 'heal'
    trailTarget.value = now
    trailSpring.snap()
    fillTarget.value = now
    flash?.cancel()
    flash = trailEl.value?.animate?.([{ opacity: 1, filter: 'brightness(1.6)' }, { opacity: 1, filter: 'brightness(1)' }], { duration: 500, easing: 'ease-out' })
    flash?.finished.catch(() => {})
  }
})

// Switching orientation: drop the other axis' inline sizes, then lay the segments out again
watch(vertical, () => {
  for (const el of [fillEl.value, trailEl.value, shieldEl.value]) {
    for (const k of ['width', 'height', 'bottom', 'inset-inline-start']) el?.style.removeProperty(k)
  }
  fillSpring.snap()
  trailSpring.snap()
}, { flush: 'post' })

onBeforeUnmount(() => {
  clearTimeout(drainTimer)
  flash?.cancel()
})

// ── Ticks and a11y ───────────────────────────────────────────────────────
const ticks = computed(() => {
  const step = props.segments
  if (!step || step <= 0) return []
  const n = Math.min(200, Math.ceil(max.value / step) - 1)
  return Array.from({ length: Math.max(0, n) }, (_, i) => pct((i + 1) * step))
})

const valueText = computed(() =>
  props.shield > 0
    ? formatMessage(locale.healthBarValueShield, { value: Math.round(hp.value), max: Math.round(max.value), shield: Math.round(props.shield) }, locale.lang)
    : formatMessage(locale.healthBarValue, { value: Math.round(hp.value), max: Math.round(max.value) }, locale.lang),
)
const pulsing = computed(() => props.pulseCritical && state.value === 'critical' && hp.value > 0 && !shouldReduceMotion())
</script>

<template>
  <div
    class="m3-health-bar"
    :class="vertical && 'm3-health-bar--vertical'"
    role="meter"
    :aria-label="label || locale.healthBarLabel"
    aria-valuemin="0"
    :aria-valuemax="max"
    :aria-valuenow="hp"
    :aria-valuetext="valueText"
    :data-state="state"
  >
    <div v-if="label || showValue || $slots.label" class="flex items-baseline justify-between gap-2 text-label-medium text-on-surface-variant" :class="vertical ? 'order-last flex-col items-center' : ''">
      <span v-if="label || $slots.label" class="truncate font-medium text-on-surface">
        <slot name="label" :value="hp" :max="max" :state="state">{{ label }}</slot>
      </span>
      <span v-if="showValue" class="ms-auto tabular-nums" :class="vertical && 'ms-0'" aria-hidden="true">
        <MAnimatedNumber :value="Math.round(hp)" /><span class="opacity-70"> / {{ Math.round(max) }}</span>
      </span>
    </div>
    <div
      class="m3-health-bar__track relative overflow-hidden rounded-full bg-surface-container-highest"
      :class="pulsing && 'm3-health-bar--pulse'"
      :style="vertical ? { width: `${thickness}px` } : { height: `${thickness}px` }"
    >
      <div
        ref="trailEl"
        data-health-trail
        class="absolute"
        :class="vertical ? 'inset-x-0' : 'inset-y-0'"
        :style="{ backgroundColor: trailMode === 'heal' ? heal : trail }"
      />
      <div
        ref="fillEl"
        data-health-fill
        class="absolute transition-[background-color] duration-300"
        :class="vertical ? 'inset-x-0' : 'inset-y-0'"
        :style="{ backgroundColor: fill }"
      />
      <div
        v-if="shield > 0"
        ref="shieldEl"
        data-health-shield
        class="absolute opacity-90"
        :class="vertical ? 'inset-x-0' : 'inset-y-0'"
        :style="{ background: `repeating-linear-gradient(${vertical ? 0 : 135}deg, ${shieldFill} 0 6px, color-mix(in srgb, ${shieldFill} 70%, white) 6px 9px)` }"
      />
      <span
        v-for="(t, i) in ticks"
        :key="i"
        data-health-tick
        class="absolute bg-surface"
        :class="vertical ? 'inset-x-0 h-0.5 translate-y-1/2' : 'inset-y-0 w-0.5 -translate-x-1/2 m3-rtl:translate-x-1/2'"
        :style="vertical ? { bottom: `${t}%` } : { insetInlineStart: `${t}%` }"
      />
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-health-bar {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .m3-health-bar--vertical {
    display: inline-flex;
    align-items: center;
    min-height: 120px;
  }
  .m3-health-bar--vertical > .m3-health-bar__track {
    flex: 1;
  }
}
.m3-health-bar--pulse {
  animation: m3-health-pulse 1.1s ease-in-out infinite;
}
@keyframes m3-health-pulse {
  50% { filter: brightness(1.25); box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-error) 35%, transparent); }
}
@media (prefers-reduced-motion: reduce) {
  .m3-health-bar--pulse { animation: none; }
}
</style>

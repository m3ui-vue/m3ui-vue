<script setup lang="ts">
/**
 * MMascot — an animated character for empty states, onboarding, assistants and easter eggs: a body that is one of
 * M3's expressive shapes (`MShape`) and spring-morphs with the mood, a face whose eyes follow the pointer and blink
 * now and then, and a speech bubble. Moods: `idle`, `happy`, `thinking`, `sleeping`, `surprised`, each with its own
 * shape, eyes and mouth (a hop when it changes, floating z's asleep, dots while thinking). Not an M3 component (a
 * plus): the docs' Bambo grown into a library piece. Colors are M3 roles (the body, its on-color for the face); the
 * look follows the pointer on a spring (FastSpatial of the app's scheme), and reduced motion drops the hops, the
 * breathing and the floating.
 *
 * @slot bubble The speech bubble's content; the bubble shows while the slot renders something
 */
import { Comment, computed, Fragment, onBeforeUnmount, onMounted, reactive, ref, useSlots, watch, type VNode } from 'vue'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'
import MShape, { type ShapeName } from './MShape.vue'

export type MascotMood = 'idle' | 'happy' | 'thinking' | 'sleeping' | 'surprised'

const props = withDefaults(
  defineProps<{
    /** What it feels: picks the body shape, the eyes and the mouth */
    mood?: MascotMood
    /** Size in px (it's square) */
    size?: number
    /** The body's color role; the face takes its on-color */
    color?: 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info'
    /** The body shape, instead of the mood's */
    shape?: ShapeName
    /** The eyes follow the pointer anywhere on the page */
    followPointer?: boolean
    /** Where it looks, each axis −1…1 (`[1, 0]` = to the right); overrides the pointer */
    look?: [number, number] | null
    /** Blinks every few seconds */
    blink?: boolean
    /** Where the speech bubble sits */
    bubblePlacement?: 'top' | 'start' | 'end'
    /** Accessible name of the character (e.g. "Bambo, happy"); without one it's decorative */
    label?: string
  }>(),
  {
    mood: 'idle',
    size: 96,
    color: 'primary',
    followPointer: true,
    look: null,
    blink: true,
    bubblePlacement: 'top',
  },
)

type Eyes = 'open' | 'wide' | 'happy' | 'closed' | 'side'
type Mouth = 'smile' | 'grin' | 'o' | 'flat' | 'sleep'
const MOODS: Record<MascotMood, { shape: ShapeName; eyes: Eyes; mouth: Mouth; look?: [number, number]; blush?: boolean }> = {
  idle: { shape: 'Cookie9Sided', eyes: 'open', mouth: 'smile' },
  happy: { shape: 'Heart', eyes: 'happy', mouth: 'grin', blush: true },
  thinking: { shape: 'Clover4Leaf', eyes: 'side', mouth: 'flat', look: [0.7, -0.8] },
  sleeping: { shape: 'Bun', eyes: 'closed', mouth: 'sleep', look: [0, 0.3] },
  surprised: { shape: 'SoftBurst', eyes: 'wide', mouth: 'o' },
}
const face = computed(() => MOODS[props.mood] ?? MOODS.idle)
const bodyShape = computed(() => props.shape ?? face.value.shape)

const slots = useSlots()
// Whether the bubble slot renders anything (a `v-if` inside it hides the bubble), called during render so it stays reactive
const rendersSomething = (nodes: VNode[]): boolean =>
  nodes.some((n) => n.type !== Comment && (n.type !== Fragment || rendersSomething(n.children as VNode[])))
const hasBubble = () => !!slots.bubble && rendersSomething(slots.bubble())

// ---- Where it looks: the prop, the mood's own direction, or the pointer; sprung, written to the face directly ----
const root = ref<HTMLElement>()
const faceG = ref<SVGGElement>()
const eyesG = ref<SVGGElement>()
const pointer = reactive({ x: 0, y: 0 })
const target = computed<[number, number]>(() => props.look ?? face.value.look ?? (props.followPointer ? [pointer.x, pointer.y] : [0, 0]))
useSpring(
  () => target.value,
  ([x, y]) => {
    // The eyes move a little further than the face, which gives the look some depth
    faceG.value?.setAttribute('transform', `translate(${(x! * 3).toFixed(2)} ${(y! * 3).toFixed(2)})`)
    eyesG.value?.setAttribute('transform', `translate(${(x! * 4).toFixed(2)} ${(y! * 3).toFixed(2)})`)
  },
  FAST_SPATIAL,
)

let frame = 0
let last: PointerEvent | null = null
function onPointer(e: PointerEvent) {
  last = e
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const r = root.value?.getBoundingClientRect()
    if (!r || !last) return
    const dx = last.clientX - (r.left + r.width / 2)
    const dy = last.clientY - (r.top + r.height / 2)
    // Full look at about three body sizes away
    const reach = Math.max(120, props.size * 3)
    pointer.x = Math.max(-1, Math.min(1, dx / reach))
    pointer.y = Math.max(-1, Math.min(1, dy / reach))
  })
}
function listen(on: boolean) {
  if (typeof window === 'undefined') return
  if (on) window.addEventListener('pointermove', onPointer, { passive: true })
  else window.removeEventListener('pointermove', onPointer)
}
watch(() => props.followPointer, (on) => listen(on))
onMounted(() => props.followPointer && listen(true))

// ---- Blinking: a random beat every few seconds, only with open eyes ----
const blinking = ref(false)
let blinkTimer: ReturnType<typeof setTimeout> | undefined
function scheduleBlink() {
  clearTimeout(blinkTimer)
  if (!props.blink) return
  blinkTimer = setTimeout(() => {
    if (face.value.eyes === 'open' || face.value.eyes === 'side') {
      blinking.value = true
      setTimeout(() => { blinking.value = false }, 140)
    }
    scheduleBlink()
  }, 2500 + Math.random() * 3500)
}
watch(() => props.blink, scheduleBlink)
onMounted(scheduleBlink)

// ---- A hop when the mood changes (restarts the animation without remounting) ----
const hopper = ref<HTMLElement>()
watch(() => props.mood, () => {
  const el = hopper.value
  if (!el || shouldReduceMotion()) return
  el.classList.remove('m3-mascot-hop')
  void el.offsetWidth
  el.classList.add('m3-mascot-hop')
})

onBeforeUnmount(() => {
  listen(false)
  cancelAnimationFrame(frame)
  clearTimeout(blinkTimer)
})

const colors = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  '--m3-mascot-body': `var(--color-${props.color})`,
  '--m3-mascot-ink': `var(--color-on-${props.color})`,
}))
</script>

<template>
  <span ref="root" class="m3-mascot" :class="`m3-mascot-${mood}`" :style="colors">
    <Transition name="m3-mascot-bubble">
      <span
        v-if="hasBubble()"
        class="m3-mascot-bubble text-body-medium"
        :class="`m3-mascot-bubble-${bubblePlacement}`"
        aria-live="polite"
      >
        <slot name="bubble" />
      </span>
    </Transition>

    <span ref="hopper" class="m3-mascot-hopper" @animationend="hopper?.classList.remove('m3-mascot-hop')">
      <span class="m3-mascot-body" :role="label ? 'img' : undefined" :aria-label="label" :aria-hidden="label ? undefined : 'true'">
        <MShape :shape="bodyShape" class="m3-mascot-shape" />
        <svg class="m3-mascot-face" viewBox="0 0 100 100" aria-hidden="true">
          <g ref="faceG" stroke-width="3.5" stroke-linecap="round" style="fill: var(--m3-mascot-ink); stroke: var(--m3-mascot-ink)">
            <g v-if="face.blush" class="m3-mascot-blush" stroke="none">
              <ellipse cx="29" cy="57" rx="6" ry="3.5" />
              <ellipse cx="71" cy="57" rx="6" ry="3.5" />
            </g>
            <g ref="eyesG">
              <template v-for="cx in [39, 61]" :key="cx">
                <ellipse v-if="face.eyes === 'open'" class="m3-mascot-eye" :class="{ 'm3-mascot-eye-shut': blinking }" :cx="cx" cy="44" rx="4.5" ry="6.5" stroke="none" />
                <ellipse v-else-if="face.eyes === 'side'" class="m3-mascot-eye" :class="{ 'm3-mascot-eye-shut': blinking }" :cx="cx" cy="45" rx="4.5" ry="5" stroke="none" />
                <ellipse v-else-if="face.eyes === 'wide'" :cx="cx" cy="43" rx="5.5" ry="8" stroke="none" />
                <path v-else-if="face.eyes === 'happy'" :d="`M${cx - 6} 46 Q${cx} 38 ${cx + 6} 46`" fill="none" />
                <path v-else :d="`M${cx - 6} 44 Q${cx} 49 ${cx + 6} 44`" fill="none" />
              </template>
            </g>
            <path v-if="face.mouth === 'smile'" d="M41 59 Q50 68 59 59" fill="none" />
            <path v-else-if="face.mouth === 'grin'" d="M39 58 Q50 73 61 58 Z" stroke-linejoin="round" />
            <ellipse v-else-if="face.mouth === 'o'" cx="50" cy="62" rx="4" ry="5" stroke="none" />
            <path v-else-if="face.mouth === 'flat'" d="M45 62 L55 61" fill="none" />
            <ellipse v-else cx="50" cy="62" rx="2.5" ry="2" stroke="none" />
          </g>
        </svg>
      </span>
      <span v-if="mood === 'sleeping'" class="m3-mascot-zs" :style="{ fontSize: `${Math.max(10, Math.round(size * 0.18))}px` }" aria-hidden="true">
        <span v-for="i in 3" :key="i" class="m3-mascot-z" :style="{ animationDelay: `${(i - 1) * 0.8}s` }">z</span>
      </span>
      <span v-else-if="mood === 'thinking'" class="m3-mascot-dots" aria-hidden="true">
        <span v-for="i in 3" :key="i" class="m3-mascot-dot" :style="{ animationDelay: `${(i - 1) * 0.18}s` }" />
      </span>
    </span>
  </span>
</template>

<style>
@layer base {
  .m3-mascot {
    position: relative;
    display: inline-block;
    flex-shrink: 0;
    vertical-align: middle;
  }
}
.m3-mascot-hopper,
.m3-mascot-body {
  position: absolute;
  inset: 0;
  display: block;
}
.m3-mascot-body {
  transform-origin: 50% 100%;
  animation: m3-mascot-breathe 3.6s ease-in-out infinite;
}
.m3-mascot-sleeping .m3-mascot-body { animation-duration: 5s; }
.m3-mascot-shape {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--m3-mascot-body);
  transition: color 300ms;
}
.m3-mascot-face {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.m3-mascot-eye {
  transform-box: fill-box;
  transform-origin: center;
  transition: transform 70ms linear;
}
.m3-mascot-eye-shut { transform: scaleY(0.1); }
.m3-mascot-blush { fill: color-mix(in srgb, var(--color-error) 45%, transparent); }
.m3-mascot-hop { animation: m3-mascot-hop 420ms cubic-bezier(0.34, 1.56, 0.64, 1); }

.m3-mascot-zs {
  position: absolute;
  inset-inline-end: -8%;
  top: -6%;
  font-weight: 600;
  color: var(--m3-mascot-body);
  pointer-events: none;
}
.m3-mascot-z {
  position: absolute;
  inset-inline-end: 0;
  top: 0;
  opacity: 0;
  animation: m3-mascot-float 2.4s ease-out infinite;
}
.m3-mascot-dots {
  position: absolute;
  inset-inline-end: -10%;
  top: 2%;
  display: flex;
  gap: 3px;
  pointer-events: none;
}
.m3-mascot-dot {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--m3-mascot-body);
  animation: m3-mascot-dot 1.2s ease-in-out infinite;
}

.m3-mascot-bubble {
  position: absolute;
  z-index: 1;
  width: max-content;
  max-width: 16rem;
  padding: 8px 14px;
  border-radius: 20px;
  background: var(--color-surface-container-highest);
  color: var(--color-on-surface);
  box-shadow: var(--shadow-elevation-1);
}
.m3-mascot-bubble-top {
  bottom: calc(100% + 8px);
  inset-inline-start: 50%;
  border-end-start-radius: 6px;
  transform-origin: 0% 100%;
}
.m3-mascot-bubble-end {
  top: 0;
  inset-inline-start: calc(100% + 8px);
  border-start-start-radius: 6px;
  transform-origin: 0% 0%;
}
.m3-mascot-bubble-start {
  top: 0;
  inset-inline-end: calc(100% + 8px);
  border-start-end-radius: 6px;
  transform-origin: 100% 0%;
}
.m3-mascot-bubble-enter-active { transition: transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 150ms linear; }
.m3-mascot-bubble-leave-active { transition: transform 150ms cubic-bezier(0.3, 0, 0.8, 0.15), opacity 150ms linear; }
.m3-mascot-bubble-enter-from,
.m3-mascot-bubble-leave-to { transform: scale(0.6); opacity: 0; }

@keyframes m3-mascot-breathe {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.025, 0.975); }
}
@keyframes m3-mascot-hop {
  0% { transform: translateY(0) scale(1); }
  35% { transform: translateY(-14%) scale(0.96, 1.05); }
  70% { transform: translateY(0) scale(1.06, 0.94); }
  100% { transform: none; }
}
@keyframes m3-mascot-float {
  0% { opacity: 0; transform: translate(0, 0) scale(0.6); }
  25% { opacity: 1; }
  100% { opacity: 0; transform: translate(calc(var(--m3-dir, 1) * 60%), -180%) scale(1.2); }
}
@keyframes m3-mascot-dot {
  0%, 100% { transform: translateY(0); opacity: 0.5; }
  40% { transform: translateY(-5px); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .m3-mascot-body, .m3-mascot-hop, .m3-mascot-dot { animation: none; }
  .m3-mascot-z { animation: none; opacity: 1; }
  .m3-mascot-z:not(:first-child) { display: none; }
  .m3-mascot-bubble-enter-active, .m3-mascot-bubble-leave-active { transition: opacity 150ms linear; }
}
</style>

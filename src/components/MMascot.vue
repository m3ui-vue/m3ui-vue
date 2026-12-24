<script lang="ts">
export type MascotMood =
  | 'idle'
  | 'happy'
  | 'thinking'
  | 'sleeping'
  | 'surprised'
  | 'excited'
  | 'love'
  | 'sad'
  | 'cry'
  | 'angry'
  | 'scared'
  | 'dizzy'
  | 'curious'
  | 'playful'
  | 'music'
  | 'dance'
export type MascotEyes = 'open' | 'wide' | 'happy' | 'closed' | 'side' | 'wink' | 'star' | 'heart' | 'dizzy' | 'sad' | 'angry' | 'curious' | 'cry'
export type MascotMouth = 'smile' | 'grin' | 'o' | 'flat' | 'sleep' | 'wavy' | 'tongue' | 'frown' | 'smirk' | 'wail'
/** One-shot body animations, played by `play()`, `express()` or a mood change */
export type MascotAction = 'hop' | 'jump' | 'shake' | 'nod' | 'wiggle' | 'spin' | 'squish' | 'droop'
</script>

<script setup lang="ts">
/**
 * MMascot — an animated character for empty states, onboarding, assistants and easter eggs: a body that is one of
 * M3's expressive shapes (`MShape`) and spring-morphs with the mood, a face whose eyes follow the pointer and blink
 * now and then, and a speech bubble. Sixteen moods (`idle`, `happy`, `thinking`, `sleeping`, `surprised`, `excited`,
 * `love`, `sad`, `cry`, `angry`, `scared`, `dizzy`, `curious`, `playful`, `music`, `dance`), each with its own shape, eyes, mouth, entrance
 * (a hop, a shake, a spin…) and extras (floating z's, hearts or music notes, headphones, sparkles, a tear or streams of them, a sweat drop, a tremble, sobs). Eyes and
 * mouth can be set apart from the mood, a template ref plays reactions (`express()` a mood for a moment, `play()` an
 * action), `talking` moves the mouth, `lively` gives it small beats of its own, `sleepAfter` dozes it off when nothing
 * happens, `interactive` makes it a button that reacts to pokes. Not an M3 component (a plus): the docs' Bambo grown
 * into a library piece. Colors are M3 roles (the body, its on-color for the face); the look follows the pointer on a
 * spring (FastSpatial of the app's scheme), and reduced motion drops the hops, the breathing and the floating.
 *
 * @slot bubble The speech bubble's content; the bubble shows while the slot renders something
 * @event poke Clicked, or Enter/Space, while `interactive` (after its own reaction, so an `express()` from the handler wins)
 * @event doze Fell asleep after `sleepAfter` without activity
 * @event wake Woke up from a doze
 */
import { Comment, computed, Fragment, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useSlots, watch, type VNode } from 'vue'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { shouldReduceMotion } from '../composables/motion'
import MShape, { type ShapeName } from './MShape.vue'

const props = withDefaults(
  defineProps<{
    /** What it feels: picks the body shape, the eyes, the mouth, the entrance and the extras */
    mood?: MascotMood
    /** Size in px (it's square) */
    size?: number
    /** The body's color role; the face takes its on-color */
    color?: 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info'
    /** The body shape, instead of the mood's */
    shape?: ShapeName
    /** The eyes, instead of the mood's */
    eyes?: MascotEyes
    /** The mouth, instead of the mood's */
    mouth?: MascotMouth
    /** Blush on the cheeks, instead of the mood's */
    blush?: boolean | null
    /** The eyes follow the pointer anywhere on the page */
    followPointer?: boolean
    /** Where it looks, each axis −1…1 (`[1, 0]` = to the right); overrides the pointer */
    look?: [number, number] | null
    /** Blinks every few seconds */
    blink?: boolean
    /** Moves its mouth, in the mood's own shape, as if speaking (e.g. while the bubble types a line) */
    talking?: boolean
    /** Small beats of its own every few seconds: a glance aside, a wink, a yawn, a wiggle */
    lively?: boolean
    /** Dances (sways and bobs) until turned off */
    dancing?: boolean
    /** Dozes off after this many ms without pointer, key or scroll activity on the page, and wakes up with a start; 0 never */
    sleepAfter?: number
    /** A button: squishes when pressed and reacts to pokes (click, Enter, Space) with a random mood; give it a `label` */
    interactive?: boolean
    /** Where the speech bubble sits */
    bubblePlacement?: 'top' | 'start' | 'end'
    /** Accessible name of the character (e.g. "Bambo, happy"); without one it's decorative */
    label?: string
  }>(),
  {
    mood: 'idle',
    size: 96,
    color: 'primary',
    blush: null,
    followPointer: true,
    look: null,
    blink: true,
    sleepAfter: 0,
    bubblePlacement: 'top',
  },
)
const emit = defineEmits<{ poke: []; doze: []; wake: [] }>()

type Extra = 'tear' | 'tears' | 'sweat' | 'hearts' | 'sparkles' | 'notes'
interface MoodFace {
  shape: ShapeName
  eyes: MascotEyes
  mouth: MascotMouth
  look?: [number, number]
  blush?: boolean
  /** Played when the mood starts (default `hop`; `none` for nothing) */
  enter?: MascotAction | 'none'
  extra?: Extra
  headphones?: boolean
}
const MOODS: Record<MascotMood, MoodFace> = {
  idle: { shape: 'Cookie9Sided', eyes: 'open', mouth: 'smile' },
  happy: { shape: 'Heart', eyes: 'happy', mouth: 'grin', blush: true },
  thinking: { shape: 'Clover4Leaf', eyes: 'side', mouth: 'flat', look: [0.7, -0.8] },
  sleeping: { shape: 'Bun', eyes: 'closed', mouth: 'sleep', look: [0, 0.3] },
  surprised: { shape: 'SoftBurst', eyes: 'wide', mouth: 'o' },
  excited: { shape: 'Sunny', eyes: 'star', mouth: 'grin', enter: 'jump', extra: 'sparkles' },
  love: { shape: 'Heart', eyes: 'heart', mouth: 'smile', blush: true, enter: 'squish', extra: 'hearts' },
  sad: { shape: 'Ghostish', eyes: 'sad', mouth: 'frown', look: [0, 0.5], enter: 'droop', extra: 'tear' },
  cry: { shape: 'SoftBoom', eyes: 'cry', mouth: 'wail', look: [0, 0.3], enter: 'droop', extra: 'tears' },
  angry: { shape: 'Burst', eyes: 'angry', mouth: 'frown', enter: 'shake' },
  scared: { shape: 'Boom', eyes: 'wide', mouth: 'wavy', enter: 'shake', extra: 'sweat' },
  dizzy: { shape: 'Puffy', eyes: 'dizzy', mouth: 'wavy', enter: 'spin' },
  curious: { shape: 'Cookie6Sided', eyes: 'curious', mouth: 'o', look: [0.4, -0.2], enter: 'nod' },
  playful: { shape: 'Flower', eyes: 'wink', mouth: 'tongue', enter: 'wiggle', blush: true },
  music: { shape: 'Cookie12Sided', eyes: 'closed', mouth: 'smile', look: [0, -0.2], enter: 'nod', extra: 'notes', headphones: true },
  dance: { shape: 'Clover8Leaf', eyes: 'happy', mouth: 'grin', blush: true, enter: 'jump', extra: 'notes' },
}
const ACTIONS: MascotAction[] = ['hop', 'jump', 'shake', 'nod', 'wiggle', 'spin', 'squish', 'droop']

// ---- What it shows: a passing expression, a doze, or the mood prop; a beat of its own on top ----
const temp = shallowRef<MascotMood | null>(null)
const dozing = ref(false)
const shownMood = computed<MascotMood>(() => temp.value ?? (dozing.value ? 'sleeping' : props.mood))
const face = computed(() => MOODS[shownMood.value] ?? MOODS.idle)
const beat = shallowRef<{ eyes?: MascotEyes; mouth?: MascotMouth; look?: [number, number] }>({})
const eyes = computed(() => props.eyes ?? beat.value.eyes ?? face.value.eyes)
const mouth = computed(() => props.mouth ?? beat.value.mouth ?? face.value.mouth)
const blushing = computed(() => props.blush ?? face.value.blush ?? false)
const bodyShape = computed(() => props.shape ?? face.value.shape)

const slots = useSlots()
// Whether the bubble slot renders anything (a `v-if` inside it hides the bubble), called during render so it stays reactive
const rendersSomething = (nodes: VNode[]): boolean =>
  nodes.some((n) => n.type !== Comment && (n.type !== Fragment || rendersSomething(n.children as VNode[])))
const hasBubble = () => !!slots.bubble && rendersSomething(slots.bubble())

// ---- Where it looks: the prop, a beat, the mood's own direction, or the pointer; sprung, written to the face directly ----
const root = ref<HTMLElement>()
const faceG = ref<SVGGElement>()
const eyesG = ref<SVGGElement>()
const pointer = reactive({ x: 0, y: 0 })
const target = computed<[number, number]>(
  () => props.look ?? beat.value.look ?? face.value.look ?? (props.followPointer ? [pointer.x, pointer.y] : [0, 0]),
)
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

// ---- Blinking: a random beat every few seconds, only with eyes that can blink ----
const BLINKS = new Set<MascotEyes>(['open', 'side', 'sad', 'angry', 'curious'])
const blinking = ref(false)
let blinkTimer: ReturnType<typeof setTimeout> | undefined
let blinkEnd: ReturnType<typeof setTimeout> | undefined
function blinkOnce(then?: () => void) {
  blinking.value = true
  clearTimeout(blinkEnd)
  blinkEnd = setTimeout(() => {
    blinking.value = false
    then?.()
  }, 140)
}
function scheduleBlink() {
  clearTimeout(blinkTimer)
  if (!props.blink) return
  blinkTimer = setTimeout(() => {
    if (BLINKS.has(eyes.value)) blinkOnce()
    scheduleBlink()
  }, 2500 + Math.random() * 3500)
}
watch(() => props.blink, scheduleBlink)
onMounted(scheduleBlink)

// ---- One-shot actions (restart the animation without remounting) ----
const hopper = ref<HTMLElement>()
function play(action: MascotAction) {
  const el = hopper.value
  if (!el || shouldReduceMotion()) return
  for (const a of ACTIONS) el.classList.remove(`m3-mascot-${a}`)
  void el.offsetWidth
  el.classList.add(`m3-mascot-${action}`)
}
function onAnimationEnd(e: AnimationEvent) {
  // Ignore the face's and the extras' own animations bubbling up
  if (e.target !== hopper.value) return
  for (const a of ACTIONS) hopper.value!.classList.remove(`m3-mascot-${a}`)
}

// A mood change plays its entrance, unless `express()` asked for another one
let nextEnter: MascotAction | 'none' | null = null
watch(shownMood, (m) => {
  const a = nextEnter ?? MOODS[m]?.enter ?? 'hop'
  nextEnter = null
  if (a !== 'none') play(a)
})

// ---- Passing expressions: a mood for a moment, then back to the prop's ----
let tempTimer: ReturnType<typeof setTimeout> | undefined
/** Shows `mood` for `duration` ms (default 1500; 0 = until the next `express`), with its entrance or the `action` given; `null` ends it */
function express(mood: MascotMood | null, opts: { duration?: number; action?: MascotAction | 'none' } = {}) {
  clearTimeout(tempTimer)
  if (mood === null) {
    nextEnter = 'none'
    temp.value = null
    return
  }
  if (dozing.value) dozing.value = false
  beat.value = {}
  if (mood === shownMood.value) {
    if (opts.action && opts.action !== 'none') play(opts.action)
  } else nextEnter = opts.action ?? null
  temp.value = mood
  const d = opts.duration ?? 1500
  if (d > 0) {
    tempTimer = setTimeout(() => {
      // Back to the resting mood quietly
      nextEnter = 'none'
      temp.value = null
      armDoze()
    }, d)
  }
}

// ---- Lively: a small beat of its own every few seconds ----
const BEAT_MOODS = new Set<MascotMood>(['idle', 'happy', 'curious', 'excited', 'love', 'playful'])
let beatTimer: ReturnType<typeof setTimeout> | undefined
let beatEnd: ReturnType<typeof setTimeout> | undefined
function setBeat(b: typeof beat.value, ms: number) {
  beat.value = b
  clearTimeout(beatEnd)
  beatEnd = setTimeout(() => { beat.value = {} }, ms)
}
function doBeat() {
  if (temp.value || dozing.value || props.talking || !BEAT_MOODS.has(shownMood.value)) return
  const r = Math.random()
  const side = Math.random() < 0.5 ? -0.9 : 0.9
  if (r < 0.3) setBeat({ look: [side, (Math.random() - 0.5) * 0.6] }, 1300)
  else if (r < 0.45) setBeat({ eyes: 'wink' }, 450)
  else if (r < 0.57) setBeat({ eyes: 'closed', mouth: 'o', look: [0, -0.4] }, 1100)
  else if (r < 0.7) setBeat({ look: [side * 0.5, -0.9] }, 1100)
  else if (r < 0.82) play('wiggle')
  else if (BLINKS.has(eyes.value)) blinkOnce(() => setTimeout(() => blinkOnce(), 120))
  else play('nod')
}
function scheduleBeat() {
  clearTimeout(beatTimer)
  if (!props.lively) {
    beat.value = {}
    return
  }
  beatTimer = setTimeout(() => {
    doBeat()
    scheduleBeat()
  }, 3500 + Math.random() * 5000)
}
watch(() => props.lively, scheduleBeat)
onMounted(scheduleBeat)

// ---- Sleep after a while without activity; any activity wakes it with a start ----
let dozeTimer: ReturnType<typeof setTimeout> | undefined
let lastArm = 0
function armDoze() {
  clearTimeout(dozeTimer)
  lastArm = Date.now()
  if (!(props.sleepAfter > 0)) return
  dozeTimer = setTimeout(() => {
    if (temp.value || props.mood === 'sleeping') return armDoze()
    nextEnter = 'none'
    beat.value = {}
    dozing.value = true
    emit('doze')
  }, props.sleepAfter)
}
function wake() {
  if (!dozing.value) return
  express('surprised', { duration: 900, action: 'jump' })
  emit('wake')
  armDoze()
}
function onActivity(e: Event) {
  if (dozing.value) return wake()
  // A moving pointer re-arms at most every quarter second
  if (e.type === 'pointermove' && Date.now() - lastArm < 250) return
  armDoze()
}
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll'] as const
function watchActivity(on: boolean) {
  if (typeof window === 'undefined') return
  for (const t of ACTIVITY) {
    if (on) window.addEventListener(t, onActivity, { passive: true, capture: t === 'scroll' })
    else window.removeEventListener(t, onActivity, { capture: t === 'scroll' })
  }
}
watch(
  () => props.sleepAfter > 0,
  (on) => {
    watchActivity(on)
    if (on) armDoze()
    else {
      clearTimeout(dozeTimer)
      if (dozing.value) {
        nextEnter = 'none'
        dozing.value = false
      }
    }
  },
)
onMounted(() => {
  if (props.sleepAfter > 0) {
    watchActivity(true)
    armDoze()
  }
})

// ---- Pokes (interactive) ----
const POKES: [MascotMood, MascotAction][] = [
  ['happy', 'hop'],
  ['surprised', 'jump'],
  ['playful', 'wiggle'],
  ['love', 'squish'],
  ['excited', 'spin'],
]
let lastPoke = -1
/** Reacts as if poked: wakes it if dozing, else a random happy-ish mood for a moment */
function poke() {
  if (dozing.value) wake()
  else {
    let i = Math.floor(Math.random() * POKES.length)
    if (i === lastPoke) i = (i + 1) % POKES.length
    lastPoke = i
    express(POKES[i]![0], { duration: 1400, action: POKES[i]![1] })
  }
}
function onPoke() {
  if (!props.interactive) return
  poke()
  emit('poke')
}
function onKey(e: KeyboardEvent) {
  if (!props.interactive || (e.key !== 'Enter' && e.key !== ' ')) return
  e.preventDefault()
  onPoke()
}

defineExpose({ express, play, poke, wake, mood: shownMood })

onBeforeUnmount(() => {
  listen(false)
  watchActivity(false)
  cancelAnimationFrame(frame)
  for (const t of [blinkTimer, blinkEnd, tempTimer, beatTimer, beatEnd, dozeTimer]) clearTimeout(t)
})

const colors = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  '--m3-mascot-body': `var(--color-${props.color})`,
  '--m3-mascot-ink': `var(--color-on-${props.color})`,
}))

// ---- Drawing helpers (face units: a 100×100 box) ----
const star = (cx: number, cy: number, r: number, points = 5, inner = 0.45) =>
  Array.from({ length: points * 2 }, (_, i) => {
    const a = (Math.PI / points) * i - Math.PI / 2
    const d = i % 2 ? r * inner : r
    return `${i ? 'L' : 'M'}${(cx + Math.cos(a) * d).toFixed(2)} ${(cy + Math.sin(a) * d).toFixed(2)}`
  }).join(' ') + 'Z'
const heart = (cx: number, cy: number, s: number) =>
  `M${cx} ${cy + s * 0.9} C${cx - s * 1.3} ${cy} ${cx - s} ${cy - s} ${cx} ${cy - s * 0.35} C${cx + s} ${cy - s} ${cx + s * 1.3} ${cy} ${cx} ${cy + s * 0.9}Z`
const spiral = (cx: number, cy: number, r: number) =>
  Array.from({ length: 24 }, (_, i) => {
    const t = (i / 23) * Math.PI * 4
    const d = (r * i) / 23
    return `${i ? 'L' : 'M'}${(cx + Math.cos(t) * d).toFixed(2)} ${(cy + Math.sin(t) * d).toFixed(2)}`
  }).join(' ')
/** An eighth note: the head at (x, y), a stem and a flag */
const note = (x: number, y: number, s: number) =>
  `M${x - s * 0.55} ${y} a${s * 0.55} ${s * 0.4} -20 1 0 ${s * 1.1} 0 a${s * 0.55} ${s * 0.4} -20 1 0 ${-s * 1.1} 0Z` +
  `M${x + s * 0.5} ${y} v${-s * 2} q${s * 0.2} ${s * 0.7} ${s * 0.95} ${s * 1.15}`
const NOTES = [[-6, 34, 6, 0], [104, 22, 7, 0.55], [-2, 8, 5, 1.1], [100, 48, 5.5, 1.65]] as const
const EYE_X = [39, 61] as const
const blinkClass = computed(() => ({ 'm3-mascot-eye': true, 'm3-mascot-eye-shut': blinking.value }))
</script>

<template>
  <span
    ref="root"
    class="m3-mascot"
    :class="[`m3-mascot-${shownMood}`, { 'm3-mascot-dancing': dancing, 'm3-mascot-interactive': interactive }]"
    :style="colors"
  >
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

    <span ref="hopper" class="m3-mascot-hopper" @animationend="onAnimationEnd">
      <span
        class="m3-mascot-body"
        :class="interactive && 'outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2'"
        :role="interactive ? 'button' : label ? 'img' : undefined"
        :tabindex="interactive ? 0 : undefined"
        :aria-label="label"
        :aria-hidden="label || interactive ? undefined : 'true'"
        @click="onPoke"
        @keydown="onKey"
      >
        <MShape :shape="bodyShape" class="m3-mascot-shape" />
        <svg class="m3-mascot-face" viewBox="0 0 100 100" aria-hidden="true">
          <g ref="faceG" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" style="fill: var(--m3-mascot-ink); stroke: var(--m3-mascot-ink)">
            <g v-if="blushing" class="m3-mascot-blush" stroke="none">
              <ellipse cx="29" cy="57" rx="6" ry="3.5" />
              <ellipse cx="71" cy="57" rx="6" ry="3.5" />
            </g>
            <path v-if="face.extra === 'tear'" class="m3-mascot-tear" d="M31 50 Q27.5 56 31 58.5 Q34.5 56 31 50Z" stroke="none" />
            <template v-else-if="face.extra === 'tears'">
              <path
                v-for="(t, i) in [[33, 0], [67, 0.45], [33, 0.9], [67, 1.35]]"
                :key="i"
                class="m3-mascot-stream"
                :d="`M${t[0]} 50 Q${t[0]! - 3.5} 56 ${t[0]} 58.5 Q${t[0]! + 3.5} 56 ${t[0]} 50Z`"
                :style="{ animationDelay: `${t[1]}s` }"
                stroke="none"
              />
            </template>
            <path v-else-if="face.extra === 'sweat'" class="m3-mascot-sweat" d="M74 24 Q69.5 31 74 34 Q78.5 31 74 24Z" stroke="none" />
            <!-- Talking moves the mood's own mouth, whatever its shape -->
            <g class="m3-mascot-mouth" :class="talking && 'm3-mascot-talk'">
              <path v-if="mouth === 'smile'" d="M41 59 Q50 68 59 59" fill="none" />
              <path v-else-if="mouth === 'grin'" d="M39 58 Q50 73 61 58 Z" />
              <ellipse v-else-if="mouth === 'o'" cx="50" cy="62" rx="4" ry="5" stroke="none" />
              <path v-else-if="mouth === 'flat'" d="M45 62 L55 61" fill="none" />
              <path v-else-if="mouth === 'wavy'" d="M40 62 Q45 57 50 62 Q55 67 60 62" fill="none" />
              <path v-else-if="mouth === 'frown'" d="M42 65 Q50 57 58 65" fill="none" />
              <path v-else-if="mouth === 'wail'" class="m3-mascot-wail" d="M40 68 Q41 57 50 57 Q59 57 60 68 Q50 64 40 68Z" />
              <path v-else-if="mouth === 'smirk'" d="M43 62 Q52 65 59 58" fill="none" />
              <template v-else-if="mouth === 'tongue'">
                <path d="M39 58 Q50 73 61 58 Z" />
                <ellipse class="m3-mascot-tongue" cx="53" cy="66" rx="4" ry="3.2" stroke="none" />
              </template>
              <ellipse v-else cx="50" cy="62" rx="2.5" ry="2" stroke="none" />
            </g>
            <g ref="eyesG">
              <template v-for="(cx, i) in EYE_X" :key="cx">
                <ellipse v-if="eyes === 'open' || (eyes === 'wink' && i === 0)" :class="blinkClass" :cx="cx" cy="44" rx="4.5" ry="6.5" stroke="none" />
                <ellipse v-else-if="eyes === 'side'" :class="blinkClass" :cx="cx" cy="45" rx="4.5" ry="5" stroke="none" />
                <ellipse v-else-if="eyes === 'wide'" :cx="cx" cy="43" rx="5.5" ry="8" stroke="none" />
                <path v-else-if="eyes === 'happy' || eyes === 'wink'" :d="`M${cx - 6} 46 Q${cx} 38 ${cx + 6} 46`" fill="none" />
                <path v-else-if="eyes === 'star'" class="m3-mascot-pop" :d="star(cx, 44, 7.5)" stroke="none" />
                <path v-else-if="eyes === 'heart'" class="m3-mascot-pop m3-mascot-beat" :d="heart(cx, 44, 6.5)" stroke="none" />
                <path v-else-if="eyes === 'dizzy'" class="m3-mascot-spiral" :d="spiral(cx, 44, 6.5)" fill="none" stroke-width="2.2" />
                <template v-else-if="eyes === 'sad' || eyes === 'angry'">
                  <ellipse :class="blinkClass" :cx="cx" cy="46" rx="4.5" ry="5" stroke="none" />
                  <path
                    :d="(eyes === 'sad') === (i === 0) ? `M${cx - 6} 38 L${cx + 5} 34` : `M${cx - 5} 34 L${cx + 6} 38`"
                    fill="none"
                    stroke-width="3"
                  />
                </template>
                <template v-else-if="eyes === 'curious'">
                  <ellipse :class="blinkClass" :cx="cx" :cy="i ? 43 : 45" :rx="i ? 5.5 : 4" :ry="i ? 7.5 : 4.5" stroke="none" />
                  <path v-if="i" :d="`M${cx - 6} 32 Q${cx} 28 ${cx + 6} 32`" fill="none" stroke-width="3" />
                </template>
                <path
                  v-else-if="eyes === 'cry'"
                  :d="i === 0 ? `M${cx - 6} 42 Q${cx} 48 ${cx + 6} 44` : `M${cx - 6} 44 Q${cx} 48 ${cx + 6} 42`"
                  fill="none"
                />
                <path v-else :d="`M${cx - 6} 44 Q${cx} 49 ${cx + 6} 44`" fill="none" />
              </template>
            </g>
          </g>
        </svg>
        <!-- Inside the body, so the headphones and what floats move with it -->
        <svg v-if="face.headphones || face.extra === 'hearts' || face.extra === 'sparkles' || face.extra === 'notes'" class="m3-mascot-fx" viewBox="-25 -25 150 150" aria-hidden="true">
          <template v-if="face.headphones">
            <path class="m3-mascot-band" d="M10 52 C8 2 92 2 90 52" fill="none" stroke-width="6" stroke-linecap="round" />
            <rect class="m3-mascot-cup" x="1" y="40" width="15" height="27" rx="7" />
            <rect class="m3-mascot-cup" x="84" y="40" width="15" height="27" rx="7" />
          </template>
          <template v-if="face.extra === 'hearts'">
            <path
              v-for="(h, i) in [[88, 18, 7], [98, 40, 5], [80, 0, 4.5]]"
              :key="i"
              class="m3-mascot-heart"
              :d="heart(h[0]!, h[1]!, h[2]!)"
              :style="{ animationDelay: `${i * 0.7}s` }"
            />
          </template>
          <template v-else-if="face.extra === 'notes'">
            <path
              v-for="(n, i) in NOTES"
              :key="i"
              class="m3-mascot-note"
              :d="note(n[0], n[1], n[2])"
              stroke-width="1.8"
              stroke-linecap="round"
              :style="{ animationDelay: `${n[3]}s` }"
            />
          </template>
          <template v-else-if="face.extra === 'sparkles'">
            <path
              v-for="(s, i) in [[-8, 10, 8], [104, 4, 10], [100, 70, 6], [-4, 78, 6]]"
              :key="i"
              class="m3-mascot-sparkle"
              :d="star(s[0]!, s[1]!, s[2]!, 4, 0.3)"
              :style="{ animationDelay: `${i * 0.3}s` }"
            />
          </template>
        </svg>
      </span>
      <span v-if="shownMood === 'sleeping'" class="m3-mascot-zs" :style="{ fontSize: `${Math.max(10, Math.round(size * 0.18))}px` }" aria-hidden="true">
        <span v-for="i in 3" :key="i" class="m3-mascot-z" :style="{ animationDelay: `${(i - 1) * 0.8}s` }">z</span>
      </span>
      <span v-else-if="shownMood === 'thinking'" class="m3-mascot-dots" aria-hidden="true">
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
  transition: scale 380ms cubic-bezier(0.34, 1.56, 0.64, 1), rotate 400ms cubic-bezier(0.34, 1.56, 0.64, 1), translate 400ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-mascot-sleeping .m3-mascot-body { animation-duration: 5s; }

/* Moods that keep moving or hold a pose (individual properties, so they add to the breathing's transform) */
.m3-mascot-curious .m3-mascot-body { rotate: calc(var(--m3-dir, 1) * -8deg); }
.m3-mascot-sad .m3-mascot-body { translate: 0 4%; animation-duration: 5s; }
.m3-mascot-scared .m3-mascot-body { animation: m3-mascot-breathe 3.6s ease-in-out infinite, m3-mascot-tremble 0.11s linear infinite alternate; }
.m3-mascot-dizzy .m3-mascot-body { animation: m3-mascot-breathe 3.6s ease-in-out infinite, m3-mascot-sway 1.6s ease-in-out infinite alternate; }
.m3-mascot-cry .m3-mascot-body { animation: m3-mascot-breathe 3.6s ease-in-out infinite, m3-mascot-sob 1.3s ease-in-out infinite; }
.m3-mascot-music .m3-mascot-body { animation: m3-mascot-breathe 3.6s ease-in-out infinite, m3-mascot-groove 0.5s ease-in-out infinite alternate; }
.m3-mascot-dance .m3-mascot-body { animation: m3-mascot-breathe 3.6s ease-in-out infinite, m3-mascot-boogie 0.9s cubic-bezier(0.37, 0, 0.63, 1) infinite; }
.m3-mascot-excited .m3-mascot-body { animation: m3-mascot-breathe 3.6s ease-in-out infinite, m3-mascot-bob 0.5s cubic-bezier(0.37, 0, 0.63, 1) infinite alternate; }
.m3-mascot-dancing .m3-mascot-body { animation: m3-mascot-breathe 3.6s ease-in-out infinite, m3-mascot-dance 0.38s cubic-bezier(0.37, 0, 0.63, 1) infinite alternate; }

/* Interactive: a button that leans in on hover and squishes when pressed */
.m3-mascot-interactive .m3-mascot-body {
  cursor: pointer;
  border-radius: 50%;
  -webkit-tap-highlight-color: transparent;
}
@media (hover: hover) {
  .m3-mascot-interactive .m3-mascot-body:hover { scale: 1.05; }
}
.m3-mascot-interactive .m3-mascot-body:active { scale: 0.9; transition-duration: 120ms; }

.m3-mascot-shape {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--m3-mascot-body);
  transition: color 300ms;
}
.m3-mascot-face,
.m3-mascot-fx {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.m3-mascot-fx {
  inset: -25%;
  width: 150%;
  height: 150%;
}
.m3-mascot-eye,
.m3-mascot-pop,
.m3-mascot-spiral,
.m3-mascot-talk,
.m3-mascot-tear,
.m3-mascot-stream,
.m3-mascot-wail,
.m3-mascot-sweat,
.m3-mascot-heart,
.m3-mascot-note,
.m3-mascot-sparkle {
  transform-box: fill-box;
  transform-origin: center;
}
.m3-mascot-eye { transition: transform 70ms linear; }
.m3-mascot-eye-shut { transform: scaleY(0.1); }
.m3-mascot-pop { animation: m3-mascot-pop 600ms cubic-bezier(0.34, 1.56, 0.64, 1) both; }
.m3-mascot-beat { animation: m3-mascot-pop 600ms cubic-bezier(0.34, 1.56, 0.64, 1) both, m3-mascot-beat 1s 600ms ease-in-out infinite; }
.m3-mascot-spiral { animation: m3-mascot-spin 1.2s linear infinite; }
.m3-mascot-blush { fill: color-mix(in srgb, var(--color-error) 45%, transparent); }
.m3-mascot-tongue { fill: color-mix(in srgb, var(--color-error) 60%, var(--m3-mascot-body)); }
.m3-mascot-talk {
  animation: m3-mascot-talk 0.62s ease-in-out infinite;
}
.m3-mascot-tear { opacity: 0.8; animation: m3-mascot-tear 2.2s ease-in infinite; }
.m3-mascot-stream { opacity: 0; animation: m3-mascot-stream 1.8s ease-in infinite; }
.m3-mascot-wail { animation: m3-mascot-wail 1.3s ease-in-out infinite; }
.m3-mascot-sweat { opacity: 0.75; animation: m3-mascot-sweat 1.4s ease-in-out infinite alternate; }
.m3-mascot-heart {
  fill: color-mix(in srgb, var(--color-error) 70%, var(--m3-mascot-body));
  opacity: 0;
  animation: m3-mascot-heart-float 2.1s ease-out infinite;
}
/* The headphones in the face's ink, which always stands out against the body; the cups ringed in the body's color */
.m3-mascot-band { stroke: var(--m3-mascot-ink); }
.m3-mascot-cup { fill: var(--m3-mascot-ink); stroke: var(--m3-mascot-body); stroke-width: 2.5; }
.m3-mascot-note {
  fill: var(--m3-mascot-body);
  stroke: var(--m3-mascot-body);
  opacity: 0;
  animation: m3-mascot-note-float 2.2s ease-out infinite;
}
.m3-mascot-sparkle {
  fill: var(--m3-mascot-body);
  animation: m3-mascot-twinkle 1.2s ease-in-out infinite;
}

/* One-shot actions */
.m3-mascot-hop { animation: m3-mascot-hop 420ms cubic-bezier(0.34, 1.56, 0.64, 1); }
.m3-mascot-jump { animation: m3-mascot-jump 560ms cubic-bezier(0.34, 1.56, 0.64, 1); }
.m3-mascot-shake { animation: m3-mascot-shake 480ms linear; }
.m3-mascot-nod { animation: m3-mascot-nod 600ms ease-in-out; }
.m3-mascot-wiggle { animation: m3-mascot-wiggle 600ms ease-in-out; }
.m3-mascot-spin { animation: m3-mascot-spin-turn 700ms cubic-bezier(0.45, 0, 0.25, 1.12), m3-mascot-spin-lift 700ms ease-in-out; }
.m3-mascot-squish { animation: m3-mascot-squish 500ms cubic-bezier(0.34, 1.56, 0.64, 1); }
.m3-mascot-droop { animation: m3-mascot-droop 700ms cubic-bezier(0.2, 0, 0, 1); }
.m3-mascot-hopper { transform-origin: 50% 100%; }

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
@keyframes m3-mascot-jump {
  0% { transform: none; }
  18% { transform: scale(1.1, 0.86); }
  50% { transform: translateY(-28%) scale(0.92, 1.1); }
  80% { transform: translateY(0) scale(1.1, 0.9); }
  100% { transform: none; }
}
@keyframes m3-mascot-shake {
  0%, 100% { transform: none; }
  15%, 55% { transform: translateX(-7%) rotate(-4deg); }
  35%, 75% { transform: translateX(7%) rotate(4deg); }
  90% { transform: translateX(-2%) rotate(0deg); }
}
@keyframes m3-mascot-nod {
  0%, 100% { transform: none; }
  30% { transform: translateY(5%) rotate(4deg) scale(1.02, 0.96); }
  60% { transform: translateY(-2%) rotate(0deg) scale(1, 1); }
}
@keyframes m3-mascot-wiggle {
  0%, 100% { transform: none; }
  20% { transform: rotate(-12deg); }
  40% { transform: rotate(10deg); }
  60% { transform: rotate(-7deg); }
  80% { transform: rotate(4deg); }
}
/* One turn with one easing (keyframes in between would ease to a stop at each), the lift apart */
@keyframes m3-mascot-spin-turn {
  from { rotate: 0deg; }
  to { rotate: 360deg; }
}
@keyframes m3-mascot-spin-lift {
  0%, 100% { translate: 0 0; scale: 1; }
  45% { translate: 0 -12%; scale: 0.95; }
}
@keyframes m3-mascot-squish {
  0%, 100% { transform: none; }
  30% { transform: scale(1.18, 0.8); }
  60% { transform: scale(0.92, 1.1); }
}
@keyframes m3-mascot-droop {
  0% { transform: none; }
  40% { transform: translateY(8%) scale(1.06, 0.9); }
  100% { transform: none; }
}
@keyframes m3-mascot-tremble {
  from { translate: -1.5% 0; }
  to { translate: 1.5% 0.5%; }
}
@keyframes m3-mascot-sway {
  from { rotate: -10deg; translate: -3% 0; }
  to { rotate: 10deg; translate: 3% 0; }
}
@keyframes m3-mascot-sob {
  0%, 40%, 100% { translate: 0 0; }
  8%, 24% { translate: 0 -3%; }
  16%, 32% { translate: 0 1%; }
}
@keyframes m3-mascot-stream {
  0% { transform: translateY(0) scale(0.4); opacity: 0; }
  15% { transform: translateY(0) scale(1); opacity: 0.85; }
  100% { transform: translateY(26px) scale(0.8); opacity: 0; }
}
@keyframes m3-mascot-wail {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.08, 0.85); }
}
@keyframes m3-mascot-groove {
  from { rotate: -5deg; translate: 0 0; }
  to { rotate: 5deg; translate: 0 -2%; }
}
@keyframes m3-mascot-boogie {
  0%, 100% { rotate: -12deg; translate: -5% 0; }
  25% { rotate: 0deg; translate: 0 -13%; }
  50% { rotate: 12deg; translate: 5% 0; }
  75% { rotate: 0deg; translate: 0 -13%; }
}
@keyframes m3-mascot-note-float {
  0% { opacity: 0; transform: translate(0, 4px) rotate(-10deg) scale(0.6); }
  20% { opacity: 1; }
  50% { transform: translate(calc(var(--m3-dir, 1) * 5px), -14px) rotate(10deg) scale(1); }
  100% { opacity: 0; transform: translate(calc(var(--m3-dir, 1) * -3px), -30px) rotate(-8deg) scale(1.05); }
}
@keyframes m3-mascot-bob {
  from { translate: 0 0; }
  to { translate: 0 -6%; }
}
@keyframes m3-mascot-dance {
  from { rotate: -12deg; translate: -4% 0; }
  to { rotate: 12deg; translate: 4% -10%; }
}
@keyframes m3-mascot-pop {
  from { transform: scale(0.2) rotate(-90deg); }
  to { transform: none; }
}
@keyframes m3-mascot-beat {
  0%, 100% { transform: scale(1); }
  15% { transform: scale(1.22); }
  30% { transform: scale(1); }
  45% { transform: scale(1.14); }
}
@keyframes m3-mascot-spin {
  to { transform: rotate(360deg); }
}
@keyframes m3-mascot-talk {
  0%, 100% { transform: scale(1); }
  25% { transform: scale(0.88, 1.3); }
  45% { transform: scale(1.04, 0.85); }
  70% { transform: scale(0.92, 1.18); }
}
@keyframes m3-mascot-tear {
  0% { transform: translateY(0) scale(0.4); opacity: 0; }
  20% { transform: translateY(0) scale(1); opacity: 0.8; }
  80% { opacity: 0.8; }
  100% { transform: translateY(14px) scale(0.9); opacity: 0; }
}
@keyframes m3-mascot-sweat {
  from { transform: translateY(0); }
  to { transform: translateY(3px); }
}
@keyframes m3-mascot-heart-float {
  0% { opacity: 0; transform: translate(0, 0) scale(0.5); }
  25% { opacity: 1; }
  100% { opacity: 0; transform: translate(calc(var(--m3-dir, 1) * 8px), -30px) scale(1.15); }
}
@keyframes m3-mascot-twinkle {
  0%, 100% { transform: scale(0.3) rotate(0deg); opacity: 0.3; }
  50% { transform: scale(1) rotate(45deg); opacity: 1; }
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
  .m3-mascot-body,
  .m3-mascot-dot,
  .m3-mascot-pop,
  .m3-mascot-beat,
  .m3-mascot-spiral,
  .m3-mascot-talk,
  .m3-mascot-wail,
  .m3-mascot-sweat,
  .m3-mascot-sparkle { animation: none !important; }
  .m3-mascot-hopper { animation: none !important; }
  .m3-mascot-body { transition: none; }
  .m3-mascot-tear { animation: none; opacity: 0.8; }
  .m3-mascot-stream { animation: none; opacity: 0.85; }
  .m3-mascot-z, .m3-mascot-heart, .m3-mascot-note { animation: none; opacity: 1; }
  .m3-mascot-z:not(:first-child), .m3-mascot-heart:not(:first-of-type), .m3-mascot-note:not(:first-of-type) { display: none; }
  .m3-mascot-bubble-enter-active, .m3-mascot-bubble-leave-active { transition: opacity 150ms linear; }
}
</style>

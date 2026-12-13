<script setup lang="ts">
/**
 * A study card that turns over in 3D: a question on the front, the answer on the back. A tap, Enter or Space flips
 * it (on a spring, the app's DefaultSpatial); swiping it off to the right marks it known and to the left still
 * learning (or the arrow keys), with a stamp that fades in as it's dragged. The faces take any content through
 * `#front` / `#back`, or plain text through `front` / `back`. MFlashcardDeck stacks these into a study session.
 *
 * Not an M3 component: built from an M3 card (elevated, filled or outlined), its shape and elevation tokens and
 * the motion scheme's springs.
 *
 * @slot front The front face: `{ flipped }`
 * @slot back The back face: `{ flipped }`
 * @event update:flipped The card turned over (v-model:flipped)
 * @event mark Swiped (or arrow keys, or `mark()`) off the table: `'known'` (to the right) or `'unknown'` (to the left)
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { DEFAULT_SPATIAL, FAST_SPATIAL } from '../composables/_useSpring'
import { playSamples, prefersReducedMotion, sampleAt, sampleSpring, springTrack } from '../composables/_springAnimation'

export type FlashcardMark = 'known' | 'unknown'

const props = withDefaults(
  defineProps<{
    /** Text of the front face (or use `#front`) */
    front?: string
    /** Text of the back face (or use `#back`) */
    back?: string
    /** Small caption above the front's content, e.g. "Question" or the deck's name */
    frontCaption?: string
    /** Small caption above the back's content, e.g. "Answer" */
    backCaption?: string
    /** Showing the back (v-model:flipped) */
    flipped?: boolean
    /** Tapping the card flips it */
    flipOnClick?: boolean
    /** Swipe left / right (and the arrow keys) to mark it */
    swipeable?: boolean
    /** After a swipe, come back to the middle front side up (off for MFlashcardDeck, which shows the next card) */
    returnAfterSwipe?: boolean
    /** The axis it turns around: `y` (sideways, default) or `x` (top over bottom) */
    axis?: 'x' | 'y'
    /** M3 card style */
    variant?: 'elevated' | 'filled' | 'outlined'
    /** The back's color: the same surface, or a tonal container so the answer side reads apart */
    backColor?: 'surface' | 'primary' | 'secondary' | 'tertiary'
    disabled?: boolean
  }>(),
  {
    front: undefined,
    back: undefined,
    frontCaption: undefined,
    backCaption: undefined,
    flipped: false,
    flipOnClick: true,
    swipeable: true,
    returnAfterSwipe: true,
    axis: 'y',
    variant: 'elevated',
    backColor: 'secondary',
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:flipped': [boolean]
  mark: [FlashcardMark]
}>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)
const mover = ref<HTMLElement | null>(null)
const inner = ref<HTMLElement | null>(null)
const isFlipped = ref(props.flipped)

// ─── Flip: one spring on the angle, played on the compositor ───
const angleOf = (f: boolean) => (f ? 180 : 0)
const flipTrack = springTrack(angleOf(props.flipped), () => DEFAULT_SPATIAL, 0.3)
const rotate = (deg: number) => (props.axis === 'x' ? `rotateX(${-deg}deg)` : `rotateY(${deg}deg)`)
function writeAngle(deg: number) {
  if (inner.value) inner.value.style.transform = rotate(deg)
}
function animateFlip(to: boolean) {
  const target = angleOf(to)
  if (prefersReducedMotion() || !inner.value) {
    flipTrack.snap(target)
    writeAngle(target)
    return
  }
  const samples = flipTrack.to(target)
  writeAngle(target)
  flipTrack.playing(playSamples(inner.value, samples, (v) => ({ transform: rotate(v) })))
}
watch(() => props.flipped, (f) => {
  if (f === isFlipped.value) return
  isFlipped.value = f
  animateFlip(f)
})
watch(() => props.axis, () => writeAngle(flipTrack.target))

function flip(to = !isFlipped.value) {
  if (props.disabled || to === isFlipped.value) return
  isFlipped.value = to
  animateFlip(to)
  emit('update:flipped', to)
}

// ─── Swipe: the finger writes the offset; release springs it back or off the table (Web Animations) ───
let x = 0
let xAnim: Animation | null = null
let xSamples: number[] = [0]
const tilt = (v: number) => Math.max(-14, Math.min(14, v * 0.05))
const moveFrame = (v: number): Keyframe => ({ transform: `translateX(${v}px) rotate(${tilt(v)}deg)` })
function writeX(v: number) {
  x = v
  const el = mover.value
  if (!el) return
  el.style.transform = v ? `translateX(${v}px) rotate(${tilt(v)}deg)` : ''
  root.value?.style.setProperty('--m3-fc-swipe', String(Math.max(-1, Math.min(1, v / (width() * 0.35)))))
}
const width = () => root.value?.offsetWidth || 300
/** Where the card is now: mid-animation, where the animation has it */
function currentX() {
  if (xAnim && xAnim.playState === 'running') return sampleAt(xSamples, xAnim.currentTime)
  return x
}
function stopX() {
  const v = currentX()
  xAnim?.cancel()
  xAnim = null
  root.value?.querySelectorAll<HTMLElement>('[data-flashcard-stamp]').forEach((st) => st.getAnimations?.().forEach((an) => an.cancel()))
  writeX(v)
}
function playX(samples: number[], frame: (v: number) => Keyframe = moveFrame) {
  xSamples = samples
  writeX(samples[samples.length - 1]!)
  xAnim = playSamples(mover.value, samples, frame)
  // The stamps follow the card
  const w = width()
  root.value?.querySelectorAll<HTMLElement>('[data-flashcard-stamp]').forEach((st) => {
    const sign = st.dataset.flashcardStamp === 'known' ? 1 : -1
    playSamples(st, samples, (v) => ({ opacity: String(Math.max(0, Math.min(1, (sign * v) / (w * 0.35)))) }))
  })
  return xAnim
}

let press: { id: number; x0: number; y0: number; dragging: boolean; samples: { t: number; x: number }[] } | null = null
let suppressClick = false
const dragging = ref(false)
const flying = ref(false)

function onPointerDown(e: PointerEvent) {
  if (!props.swipeable || props.disabled || flying.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if ((e.target as Element | null)?.closest?.('input, textarea, select, button, a, [contenteditable], [data-flashcard-action]')) return
  press = { id: e.pointerId, x0: e.clientX - currentX(), y0: e.clientY, dragging: false, samples: [] }
}
function onPointerMove(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return
  const dx = e.clientX - press.x0
  const dy = e.clientY - press.y0
  if (!press.dragging) {
    const slop = e.pointerType === 'touch' ? 10 : 5
    if (Math.abs(dx) < slop) {
      if (Math.abs(dy) > slop) press = null // a vertical scroll
      return
    }
    if (Math.abs(dy) > Math.abs(dx)) { press = null; return }
    press.dragging = true
    dragging.value = true
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    stopX()
  }
  press.samples.push({ t: e.timeStamp, x: dx })
  if (press.samples.length > 6) press.samples.shift()
  writeX(dx)
}
function onPointerUp(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return
  const p = press
  press = null
  if (!p.dragging) return
  dragging.value = false
  suppressClick = true
  setTimeout(() => { suppressClick = false }, 0)
  const s = p.samples
  const a = s[0], b = s[s.length - 1]
  const v = a && b && b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0
  const w = width()
  if (e.type !== 'pointercancel' && (Math.abs(x) > w * 0.35 || (Math.abs(v) > 700 && Math.sign(v) === Math.sign(x)))) {
    flyOut(x > 0 ? 'known' : 'unknown', v)
  } else {
    settle(v)
  }
}

/** Back to the middle, keeping the finger's speed */
function settle(velocity = 0) {
  if (!mover.value || prefersReducedMotion()) { writeX(0); return }
  playX(sampleSpring(x, 0, velocity, FAST_SPATIAL, 0.5))
}

let flyTimer: ReturnType<typeof setTimeout> | null = null
function flyOut(dir: FlashcardMark, velocity = 0) {
  if (flying.value) return
  const el = mover.value
  const w = width()
  const to = (dir === 'known' ? 1 : -1) * w * 1.6
  flying.value = true
  const finish = () => {
    flying.value = false
    emit('mark', dir)
    if (props.returnAfterSwipe) comeBack()
  }
  if (!el || prefersReducedMotion()) { writeX(0); finish(); return }
  stopX()
  const samples = sampleSpring(x, to, velocity || (dir === 'known' ? 1200 : -1200), DEFAULT_SPATIAL, 1)
  const anim = playX(samples, (v) => ({ ...moveFrame(v), opacity: String(Math.max(0, 1 - Math.abs(v) / (w * 1.6))) }))
  if (anim) anim.finished.then(finish, () => {})
  else flyTimer = setTimeout(finish, 0)
}

function comeBack() {
  xAnim?.cancel()
  xAnim = null
  writeX(0)
  if (isFlipped.value) {
    isFlipped.value = false
    flipTrack.snap(0)
    writeAngle(0)
    emit('update:flipped', false)
  }
  if (!prefersReducedMotion()) mover.value?.animate?.([{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)' })
}

/** Marks the card as if swiped, with the fly-off animation */
function mark(dir: FlashcardMark) {
  if (props.disabled) return
  flyOut(dir)
}

function onClick() {
  if (suppressClick || !props.flipOnClick) return
  flip()
}

function onKey(e: KeyboardEvent) {
  if (e.target !== e.currentTarget) return
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); return }
  if (!props.swipeable || props.disabled) return
  if (e.key === 'ArrowRight') { e.preventDefault(); mark('known') }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); mark('unknown') }
}

// A non-passive touchmove that stops the page from scrolling sideways (or going back) while the card is dragged
function onTouchMove(e: TouchEvent) {
  if (dragging.value && e.cancelable) e.preventDefault()
}
onMounted(() => {
  writeAngle(flipTrack.target)
  root.value?.addEventListener('touchmove', onTouchMove, { passive: false })
})
onBeforeUnmount(() => {
  root.value?.removeEventListener('touchmove', onTouchMove)
  if (flyTimer) clearTimeout(flyTimer)
})

const surface = computed(() => ({
  elevated: 'bg-surface-container-low shadow-elevation-1',
  filled: 'bg-surface-container-highest',
  outlined: 'bg-surface border border-outline-variant',
})[props.variant])
const backSurface = computed(() => (props.backColor === 'surface' ? surface.value : {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
}[props.backColor] + (props.variant === 'elevated' ? ' shadow-elevation-1' : '')))

const ariaLabel = computed(() => (isFlipped.value ? locale.flashcardBack : locale.flashcardFront))

defineExpose({ flip, mark, flipped: isFlipped })
</script>

<template>
  <div
    ref="root"
    class="m3-flashcard relative select-none rounded-xl outline-offset-4 focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary"
    :class="[disabled ? 'opacity-[0.38]' : flipOnClick ? 'cursor-pointer' : '', swipeable ? 'touch-pan-y' : '']"
    :tabindex="disabled ? -1 : 0"
    role="button"
    :aria-roledescription="locale.flashcardLabel"
    :aria-label="ariaLabel"
    :aria-pressed="isFlipped"
    :aria-disabled="disabled || undefined"
    :aria-keyshortcuts="swipeable ? 'Space ArrowLeft ArrowRight' : 'Space'"
    @click="onClick"
    @keydown="onKey"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <div ref="mover" class="m3-flashcard-mover absolute inset-0" :class="dragging ? 'cursor-grabbing' : ''">
      <div ref="inner" class="m3-flashcard-inner absolute inset-0">
        <div class="m3-flashcard-face absolute inset-0 flex flex-col overflow-hidden rounded-xl text-on-surface" :class="surface" :aria-hidden="isFlipped || undefined">
          <div v-if="frontCaption" class="px-5 pt-4 text-label-large text-on-surface-variant">{{ frontCaption }}</div>
          <div class="flex min-h-0 flex-1 flex-col items-center justify-center overflow-auto p-5 text-center">
            <slot name="front" :flipped="isFlipped">
              <span class="text-headline-small">{{ front }}</span>
            </slot>
          </div>
        </div>
        <div
          class="m3-flashcard-face m3-flashcard-back absolute inset-0 flex flex-col overflow-hidden rounded-xl"
          :class="[backSurface, axis === 'x' ? 'is-x' : '']"
          :aria-hidden="!isFlipped || undefined"
        >
          <div v-if="backCaption" class="px-5 pt-4 text-label-large opacity-80">{{ backCaption }}</div>
          <div class="flex min-h-0 flex-1 flex-col items-center justify-center overflow-auto p-5 text-center">
            <slot name="back" :flipped="isFlipped">
              <span class="text-title-large">{{ back }}</span>
            </slot>
          </div>
        </div>
      </div>
      <template v-if="swipeable">
        <span data-flashcard-stamp="known" class="m3-flashcard-stamp start-4 border-success text-success" aria-hidden="true">{{ locale.flashcardKnown }}</span>
        <span data-flashcard-stamp="unknown" class="m3-flashcard-stamp end-4 border-error text-error" aria-hidden="true">{{ locale.flashcardUnknown }}</span>
      </template>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-flashcard {
    min-height: 220px;
  }
}
.m3-flashcard-mover {
  /* On the inner card's parent: perspective only reaches an element's own children */
  perspective: 1400px;
}
.m3-flashcard-inner {
  transform-style: preserve-3d;
}
.m3-flashcard-face {
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.m3-flashcard-back {
  transform: rotateY(180deg);
}
.m3-flashcard-back.is-x {
  transform: rotateX(180deg);
}
.m3-flashcard-stamp {
  position: absolute;
  top: 16px;
  padding: 2px 10px;
  border-width: 2px;
  border-style: solid;
  border-radius: var(--radius-sm, 8px);
  background-color: var(--color-surface-container-lowest);
  font-size: var(--text-label-large, 14px);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  pointer-events: none;
  opacity: 0;
}
.m3-flashcard-stamp[data-flashcard-stamp='known'] {
  opacity: clamp(0, var(--m3-fc-swipe, 0), 1);
  rotate: -8deg;
}
.m3-flashcard-stamp[data-flashcard-stamp='unknown'] {
  opacity: clamp(0, calc(var(--m3-fc-swipe, 0) * -1), 1);
  rotate: 8deg;
}
</style>

<script setup lang="ts">
/**
 * An endless ticker: logos, headlines, prices or cards scrolling past without a seam. The content is repeated as
 * many times as it takes to fill the box (plus one), and the strip moves by exactly one copy per loop, so the end
 * meets the start. Played as a Web Animation, which the compositor runs (no frame loop on the main thread);
 * horizontal (toward the reading direction's start or end, mirrored right to left) or vertical (give the box a
 * height). It pauses while hovered or focused, can show its own pause button, fades its edges, and with "reduce
 * motion" on it stops and becomes a plain scrollable strip. Not an M3 component.
 *
 * @slot default The items, repeated end to end (every copy after the first is hidden from assistive tech and
 *   can't be focused)
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'
import { isRtl } from '../composables/_rtl'

export type MarqueeDirection = 'start' | 'end' | 'up' | 'down'

const props = withDefaults(
  defineProps<{
    /**
     * Where the content moves: toward the start edge (left in a left-to-right page), the end edge, up or down.
     * Vertical needs a height on the marquee
     */
    direction?: MarqueeDirection
    /** Speed in px per second */
    speed?: number
    /** Space between the items, and between one copy and the next (px) */
    gap?: number
    /** Stop while the pointer is over it */
    pauseOnHover?: boolean
    /** Stop while something inside has focus (a link, a button in a card) */
    pauseOnFocus?: boolean
    /** Stopped (also toggled by the pause button) */
    paused?: boolean
    /** Fade the content out toward both edges; a CSS length sets how far in the fade reaches (default 48px) */
    fade?: boolean | string
    /** Show a small pause / play button at the end (lets anyone stop the motion, WCAG 2.2.2) */
    pauseButton?: boolean
    /** Accessible name of the region */
    label?: string
  }>(),
  {
    direction: 'start',
    speed: 40,
    gap: 32,
    pauseOnHover: true,
    pauseOnFocus: true,
    paused: false,
    fade: true,
    pauseButton: false,
  },
)

const emit = defineEmits<{ 'update:paused': [paused: boolean] }>()

const t = useLocale()
const root = ref<HTMLElement>()
const track = ref<HTMLElement>()
const firstCopy = ref<HTMLElement>()

const vertical = computed(() => props.direction === 'up' || props.direction === 'down')
// Copies rendered: enough to cover the box plus the one sliding in
const copies = ref(2)
const reduced = ref(false)
const hovered = ref(false)
const focused = ref(false)
const pausedLocal = ref(props.paused)
watch(() => props.paused, (v) => { pausedLocal.value = v })

const stopped = computed(() =>
  pausedLocal.value || (props.pauseOnHover && hovered.value) || (props.pauseOnFocus && focused.value),
)

const fadeSize = computed(() => (props.fade === true ? '48px' : props.fade || '0px'))
const maskStyle = computed(() => {
  if (!props.fade) return {}
  const side = vertical.value ? 'to bottom' : 'to right'
  const s = fadeSize.value
  const image = `linear-gradient(${side}, transparent, #000 ${s}, #000 calc(100% - ${s}), transparent)`
  return { maskImage: image, WebkitMaskImage: image }
})

let anim: Animation | null = null
let period = 0
let ro: ResizeObserver | null = null

function measure() {
  const box = root.value
  const copy = firstCopy.value
  if (!box || !copy) return
  const size = vertical.value ? copy.offsetHeight : copy.offsetWidth
  const view = vertical.value ? box.clientHeight : box.clientWidth
  const next = size > 0 ? Math.max(2, Math.ceil(view / size) + 1) : 2
  if (next !== copies.value) copies.value = next
  if (size !== period) {
    period = size
    restart()
  }
}

/** Starts (or restarts, keeping where it was in the loop) the strip's animation */
function restart() {
  const el = track.value
  if (!el || typeof el.animate !== 'function') return
  const progress = anim && anim.effect ? Number(anim.currentTime ?? 0) / Number(anim.effect.getTiming().duration || 1) : 0
  anim?.cancel()
  anim = null
  reduced.value = shouldReduceMotion()
  if (reduced.value || period <= 0 || props.speed <= 0) return
  // Moving toward the start: 0 → -period along the axis; toward the end: -period → 0. Right to left mirrors x
  const axis = vertical.value ? 'Y' : 'X'
  const sign = vertical.value ? 1 : (isRtl(el) ? -1 : 1)
  const backward = props.direction === 'end' || props.direction === 'down'
  const a = 0
  const b = -period * sign
  const [from, to] = backward ? [b, a] : [a, b]
  const duration = (period / props.speed) * 1000
  anim = el.animate(
    [{ transform: `translate${axis}(${from}px)` }, { transform: `translate${axis}(${to}px)` }],
    { duration, iterations: Infinity, easing: 'linear' },
  )
  anim.finished.catch(() => {})
  anim.currentTime = (progress % 1) * duration
  if (stopped.value) anim.pause()
}

watch(stopped, (s) => {
  if (!anim) return
  if (s) anim.pause()
  else anim.play()
})
watch(() => [props.speed, props.direction], () => nextTick(() => { period = 0; measure() }))
watch(() => props.gap, () => nextTick(measure))

let motionQuery: MediaQueryList | null = null
function onMotionChange() { restart() }

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => measure())
    if (root.value) ro.observe(root.value)
    if (firstCopy.value) ro.observe(firstCopy.value)
  }
  motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null
  motionQuery?.addEventListener?.('change', onMotionChange)
})

onBeforeUnmount(() => {
  ro?.disconnect()
  anim?.cancel()
  motionQuery?.removeEventListener?.('change', onMotionChange)
})

function togglePaused() {
  pausedLocal.value = !pausedLocal.value
  emit('update:paused', pausedLocal.value)
}

function onFocusOut(e: FocusEvent) {
  if (!root.value?.contains(e.relatedTarget as Node | null)) focused.value = false
}

defineExpose({
  /** Stops the strip */
  pause: () => { pausedLocal.value = true; emit('update:paused', true) },
  /** Starts it again */
  play: () => { pausedLocal.value = false; emit('update:paused', false) },
})
</script>

<template>
  <div
    ref="root"
    class="m3-marquee relative flex"
    :class="[vertical ? 'flex-col' : 'flex-row items-center', reduced ? (vertical ? 'overflow-y-auto' : 'overflow-x-auto') : 'overflow-hidden']"
    role="region"
    :aria-label="label || t.marqueeLabel"
    :data-paused="stopped || undefined"
    @pointerenter="(e) => { if (e.pointerType === 'mouse') hovered = true }"
    @pointerleave="hovered = false"
    @focusin="focused = true"
    @focusout="onFocusOut"
  >
    <div class="flex min-h-0 min-w-0 flex-1" :class="vertical ? 'flex-col' : 'flex-row'" :style="maskStyle">
      <div
        ref="track"
        class="flex shrink-0 will-change-transform"
        :class="vertical ? 'h-max w-full flex-col' : 'w-max flex-row'"
      >
        <div
          v-for="i in (reduced ? 1 : copies)"
          :key="i"
          :ref="i === 1 ? (el) => { firstCopy = el as HTMLElement } : undefined"
          class="flex shrink-0"
          :class="vertical ? 'flex-col' : 'flex-row items-center'"
          :style="{ gap: `${gap}px`, [vertical ? 'paddingBottom' : 'paddingInlineEnd']: `${gap}px` }"
          :aria-hidden="i > 1 ? 'true' : undefined"
          :inert="i > 1 ? true : undefined"
        >
          <slot />
        </div>
      </div>
    </div>
    <div v-if="pauseButton && !reduced" class="flex shrink-0 items-center justify-center" :class="vertical ? 'pt-1' : 'ps-1'">
      <MIconButton
        :icon="pausedLocal ? 'play_arrow' : 'pause'"
        :label="pausedLocal ? t.marqueePlay : t.marqueePause"
        size="xs"
        variant="tonal"
        @click="togglePaused"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * M3's snackbar host (Compose's `SnackbarHost`), usable anywhere: shows the snackbars of a `useSnackbarHost()` queue
 * one at a time, each fading and scaling in and out, and closes them after their duration (held while the pointer
 * is over one or focus is in it). The snackbar is M3's: inverse surface, a text action, an optional close button.
 * It places nothing itself, like Compose's: put it where snackbars go (`class="fixed inset-x-0 bottom-0 z-300"`
 * for a whole page). Without `state` it makes its own queue, reached through a template ref's `showSnackbar()`.
 * `MScaffold` draws its snackbars with this host.
 *
 * @slot snackbar Draws the snackbar instead of the default one (Compose's `SnackbarHost(snackbar = ...)`): `{ data,
 *   performAction, dismiss }`, where `data` is the shown one's `{ message, actionLabel, withDismissAction, duration,
 *   actionOnNewLine }`. It still appears one at a time, animated, in the same place
 * @event close Emitted when a snackbar closes, with how: `'action'` or `'dismissed'`
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { vRipple } from '../directives/vRipple'
import { createPausableTimers, usePauseOnHover } from '../composables/_pausableTimers'
import { playSamples, prefersReducedMotion, sampleAt, sampleSpring } from '../composables/_springAnimation'
import { FAST_EFFECTS, FAST_SPATIAL } from '../composables/_useSpring'
import {
  onSnackbarClose,
  snackbarDurationMs,
  snackbarKey,
  useSnackbarHost,
  type SnackbarData,
  type SnackbarHostState,
  type SnackbarOptions,
  type SnackbarResult,
} from '../composables/useSnackbarHost'

const props = defineProps<{
  /** The queue to show (Compose's `hostState`), from `useSnackbarHost()`. Without it the host makes its own */
  state?: SnackbarHostState
}>()

const emit = defineEmits<{ close: [result: SnackbarResult] }>()

defineSlots<{
  snackbar?: (props: { data: SnackbarData; performAction: () => void; dismiss: () => void }) => unknown
}>()

const t = useLocale()
const own = useSnackbarHost()
const host = computed(() => props.state ?? own)
const current = computed(() => host.value.current)

let unlisten = onSnackbarClose(host.value, (r) => emit('close', r))
watch(host, (s) => { unlisten(); unlisten = onSnackbarClose(s, (r) => emit('close', r)) })

// SnackbarHost.kt: a LaunchedEffect on the current one waits its duration, then dismisses it. Held while the
// pointer is over the snackbar or focus is in it: the web's stand-in for Android's accessibility-adjusted timeout
// (see _pausableTimers.ts)
const snackbarEl = ref<HTMLElement | null>(null)
const timer = createPausableTimers()
const hold = usePauseOnHover(snackbarEl, () => (current.value ? 1 : 0), timer.pause, timer.resume)
watch(current, (data) => {
  timer.clear(0)
  if (!data) return
  const ms = snackbarDurationMs(data)
  const state = host.value
  if (ms > 0) timer.set(0, ms, () => { if (state.current === data) state.dismiss() })
}, { immediate: true })

onBeforeUnmount(() => {
  unlisten()
  timer.clear(0)
})

const performAction = () => host.value.performAction()
const dismiss = () => host.value.dismiss()

// FadeInFadeOutWithScale: opacity on the FastEffects spring, scale between 0.8 and 1 on FastSpatial, both ways.
// Played as Web Animations (_springAnimation.ts); with reduced motion only the fade.
const SCALE_FROM = 0.8
const running = new WeakMap<Element, { opacity: number[]; scale: number[]; anims: (Animation | null)[] }>()

function animate(el: HTMLElement, show: boolean, done: () => void) {
  // Starts from wherever an interrupted one was
  const prev = running.get(el)
  let opacity = show ? 0 : 1
  let scale = show ? SCALE_FROM : 1
  if (prev) {
    const time = prev.anims[0]?.currentTime
    opacity = sampleAt(prev.opacity, time)
    if (prev.anims[1]) scale = sampleAt(prev.scale, prev.anims[1].currentTime)
    prev.anims.forEach((a) => a?.cancel())
  }
  const reduce = prefersReducedMotion()
  const o = sampleSpring(opacity, show ? 1 : 0, 0, FAST_EFFECTS, 0.001)
  const sc = reduce ? [] : sampleSpring(scale, show ? 1 : SCALE_FROM, 0, FAST_SPATIAL, 0.001)
  el.style.opacity = show ? '' : '0'
  if (!reduce) el.style.transform = show ? '' : `scale(${SCALE_FROM})`
  const anims = [
    playSamples(el, o, (v) => ({ opacity: String(v) })),
    reduce ? null : playSamples(el, sc, (v) => ({ transform: `scale(${v})` })),
  ]
  // Two animations on one element: opacity and transform don't fight, each keyframe sets only its own
  const entry = { opacity: o, scale: sc, anims }
  running.set(el, entry)
  Promise.all(anims.map((a) => a?.finished)).then(() => {
    if (running.get(el) !== entry) return
    running.delete(el)
    done()
  }, () => {})
}
const onEnter = (el: Element, done: () => void) => animate(el as HTMLElement, true, done)
const onLeave = (el: Element, done: () => void) => animate(el as HTMLElement, false, done)

defineExpose({
  /** Shows a snackbar on this host's queue (after any already showing); resolves with how it closed */
  showSnackbar: (message: string, options?: SnackbarOptions) => host.value.showSnackbar(message, options),
  /** Closes the snackbar on screen (it resolves with `'dismissed'`) */
  dismissSnackbar: dismiss,
  /** The snackbar element on screen, if any */
  snackbarEl,
})
</script>

<template>
  <!-- 12dp around the snackbar (Snackbar(data)'s own padding); the outgoing one fades out in the same spot as the
       next comes in -->
  <div class="m3-snackbar-host" aria-live="polite">
    <Transition :css="false" @enter="onEnter" @leave="onLeave">
      <div
        v-if="current"
        ref="snackbarEl"
        :key="snackbarKey(current)"
        class="m3-snackbar-host-item pointer-events-auto col-start-1 row-start-1 w-full max-w-[600px]"
        @mouseenter="hold.enter"
        @mouseleave="hold.leave"
        @focusin="hold.focusIn"
        @focusout="hold.focusOut"
      >
        <slot name="snackbar" :data="current" :perform-action="performAction" :dismiss="dismiss">
          <!-- SnackbarTokens: inverse-surface, 4dp corners, elevation 3, 48dp tall at least. Snackbar.kt: 16dp at
               the start, 14dp above and below the text; 8dp at the end, none beside the close button (its 48dp
               minimum interactive size spaces it, as MIconButton's margin does here) -->
          <div
            class="flex min-h-12 w-full rounded-xs bg-inverse-surface ps-4 text-inverse-on-surface shadow-elevation-3"
            :class="[
              current.actionOnNewLine && current.actionLabel ? 'flex-col' : 'items-center gap-2',
              current.withDismissAction ? '' : 'pe-2',
            ]"
            role="status"
          >
            <span
              class="min-w-0 py-3.5 text-body-medium"
              :class="current.actionOnNewLine && current.actionLabel ? 'pe-2' : 'flex-1'"
            >{{ current.message }}</span>
            <div
              v-if="current.actionLabel || current.withDismissAction"
              class="flex shrink-0 items-center"
              :class="current.actionOnNewLine && current.actionLabel ? 'self-end pb-1' : ''"
            >
              <button
                v-if="current.actionLabel"
                v-ripple
                type="button"
                data-m3-inset-ring="self"
                class="relative shrink-0 rounded-full px-3 py-2.5 text-label-large text-inverse-primary hover:bg-inverse-primary/8 m3-focus-layer:bg-inverse-primary/10 focus-visible:outline-none active:bg-inverse-primary/10"
                @click="performAction"
              >{{ current.actionLabel }}</button>
              <MIconButton
                v-if="current.withDismissAction"
                icon="close"
                :label="t.close"
                class="shrink-0 text-inverse-on-surface"
                @click="dismiss"
              />
            </div>
          </div>
        </slot>
      </div>
    </Transition>
  </div>
</template>

<style>
@layer base {
  /* Defaults a consumer's utilities override: it places nothing, only stacks the outgoing and incoming snackbars
     in one cell, with 12dp around them; clicks pass through everywhere but the snackbar */
  .m3-snackbar-host {
    display: grid;
    align-items: end;
    justify-items: center;
    padding: 0.75rem;
    pointer-events: none;
  }
}
</style>

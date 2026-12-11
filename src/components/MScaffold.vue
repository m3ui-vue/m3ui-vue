<script setup lang="ts">
/**
 * M3's app frame (Compose's `Scaffold`): a top app bar, the scrolling content, a bottom bar, a floating action
 * button and a snackbar host, each in its place. The content scrolls on its own between the bars, and its element
 * is handed to the `#topBar` slot as `scrollTarget`, so an `MTopAppBar` can react to it (`scroll-behavior`). The FAB
 * sits 16dp above the bottom bar (or over it with `fab-position="end-overlay"`). Snackbars shown with
 * `showSnackbar()` (a template ref) appear one at a time above the FAB (or the bottom bar when there's no FAB), and
 * the FAB stays put, as Compose places them; `snackbar-placement="above-bar"` keeps them just above the bottom bar
 * and moves the FAB up out of their way instead, as in Gmail. Without a bottom bar the FAB and the snackbar keep
 * clear of the gesture bar (`safe-area`). It has no size of its own: give it one (`class="h-dvh"`).
 *
 * @slot topBar The top app bar: `{ scrollTarget }`, the scrolling content element
 * @slot default The content, which scrolls between the bars: `{ scrollTarget }`
 * @slot bottomBar A bottom app bar, navigation bar or toolbar
 * @slot fab The floating action button
 * @slot snackbar Draws the snackbar instead of the default one (Compose's `SnackbarHost(snackbar = ...)`): `{ data,
 *   performAction, dismiss }`, where `data` is the shown one's `{ message, actionLabel, withDismissAction, duration,
 *   actionOnNewLine }`. It still appears one at a time, animated, in the same place
 * @event snackbar Emitted when a snackbar closes, with how: `'action'` or `'dismissed'`
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { vRipple } from '../directives/vRipple'
import { createPausableTimers, usePauseOnHover } from '../composables/_pausableTimers'
import { playSamples, prefersReducedMotion, sampleAt, sampleSpring } from '../composables/_springAnimation'
import { FAST_EFFECTS, FAST_SPATIAL } from '../composables/_useSpring'

export interface ScaffoldSnackbarOptions {
  /** A text button on the snackbar; pressing it resolves `showSnackbar()` with `'action'` */
  actionLabel?: string
  /** A close (✕) button */
  withDismissAction?: boolean
  /** `'short'` (4s), `'long'` (10s), `'indefinite'` (until acted on or dismissed) or ms. Defaults to short, or indefinite with an action */
  duration?: 'short' | 'long' | 'indefinite' | number
  /** Puts the action (and the close button) on its own line under the message, for a long action label or message */
  actionOnNewLine?: boolean
}
export type ScaffoldSnackbarResult = 'action' | 'dismissed'
/** The snackbar on screen, as the `#snackbar` slot gets it (Compose's `SnackbarVisuals`) */
export interface ScaffoldSnackbarData extends ScaffoldSnackbarOptions { message: string }

const props = withDefaults(defineProps<{
  /** Where the FAB sits: start, center or end 16dp above the bottom bar, or `end-overlay`, over the bottom bar */
  fabPosition?: 'start' | 'center' | 'end' | 'end-overlay'
  /**
   * Where snackbars show: `above-fab` (Compose's Scaffold) stacks them on top of the FAB, or of the bottom bar
   * without a FAB, and the FAB doesn't move; `above-bar` (Gmail, CoordinatorLayout) keeps them just above the
   * bottom bar and moves the FAB up out of their way
   */
  snackbarPlacement?: 'above-fab' | 'above-bar'
  /**
   * Keeps the FAB and the snackbar clear of the device's safe areas (`--m3-safe-*`: gesture bar, rounded corners)
   * where no bottom bar does it for them, as Compose's `contentWindowInsets` does
   */
  safeArea?: boolean
}>(), { fabPosition: 'end', snackbarPlacement: 'above-fab', safeArea: true })

const emit = defineEmits<{ snackbar: [result: ScaffoldSnackbarResult] }>()

defineSlots<{
  topBar?: (props: { scrollTarget: HTMLElement | null }) => unknown
  default?: (props: { scrollTarget: HTMLElement | null }) => unknown
  bottomBar?: () => unknown
  fab?: () => unknown
  snackbar?: (props: { data: ScaffoldSnackbarData; performAction: () => void; dismiss: () => void }) => unknown
}>()

const t = useLocale()
const scrollEl = ref<HTMLElement | null>(null)
const bottomBarEl = ref<HTMLElement | null>(null)
const fabEl = ref<HTMLElement | null>(null)
const bottomBarHeight = ref(0)
const fabHeight = ref(0)
const hasBottomBar = computed(() => !!bottomBarEl.value)

// Scaffold.kt (ScaffoldLayout): FabSpacing 16dp above the bottom bar, or above the bottom plus the bottom inset
// when there's no bar or with EndOverlay (over the bar). The snackbar sits on top of the FAB
// (snackbarOffsetFromBottom = snackbarHeight + (fabOffsetFromBottom ?: bottomBarHeight ?: bottomInset)) and the FAB
// never moves for it. The host's 12dp padding is Snackbar(data)'s own `padding(12.dp)`.
const FAB_SPACING = 16
const SNACKBAR_MARGIN = 12
const snackbarEl = ref<HTMLElement | null>(null)
const snackbarHeight = ref(0)
// The bottom inset, where no bottom bar takes care of it (Compose's contentWindowInsets.getBottom)
const inset = (px: number) => (props.safeArea ? `calc(${px}px + var(--m3-safe-bottom))` : `${px}px`)
const fabOverBar = computed(() => hasBottomBar.value && props.fabPosition !== 'end-overlay')
const fabBottom = computed(() => (fabOverBar.value ? `${bottomBarHeight.value + FAB_SPACING}px` : inset(FAB_SPACING)))
const hasFab = computed(() => !!fabEl.value && fabHeight.value > 0)
const snackbarBottom = computed(() => {
  if (props.snackbarPlacement === 'above-fab' && hasFab.value) {
    if (fabOverBar.value) return `${bottomBarHeight.value + FAB_SPACING + fabHeight.value}px`
    const top = FAB_SPACING + fabHeight.value
    // Plus: with EndOverlay, Compose stacks it on the FAB even when the FAB is shorter than the bar (a 56dp FAB
    // over an 80dp navigation bar); never let it go below the bar's top, where it would cover the bar's items
    if (!hasBottomBar.value) return inset(top)
    const safe = props.safeArea ? ' + var(--m3-safe-bottom)' : ''
    return `calc(max(${top}px${safe}, ${bottomBarHeight.value}px))`
  }
  return hasBottomBar.value ? `${bottomBarHeight.value}px` : inset(0)
})
// above-bar only: how far the FAB moves up while a snackbar shows, to 16dp above the snackbar
const fabLift = computed(() => {
  if (props.snackbarPlacement !== 'above-bar' || !snackbarHeight.value) return 0
  const top = bottomBarHeight.value + SNACKBAR_MARGIN + snackbarHeight.value
  const from = fabOverBar.value ? bottomBarHeight.value : 0
  return Math.max(0, top + FAB_SPACING - from - FAB_SPACING)
})

// The bottom bar can come and go (a navigation bar only on phones): follow whichever element is there; same for
// the FAB, whose height places the snackbar
let observer: ResizeObserver | undefined
onMounted(() => {
  const measure = () => {
    bottomBarHeight.value = bottomBarEl.value?.offsetHeight ?? 0
    fabHeight.value = fabEl.value?.offsetHeight ?? 0
  }
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(measure)
  watch([bottomBarEl, fabEl], (els, olds) => {
    olds?.forEach((el) => { if (el) observer?.unobserve(el) })
    els.forEach((el) => { if (el) observer?.observe(el) })
    measure()
  }, { immediate: true, flush: 'post' })
})

// ── Snackbars (SnackbarHostState): one at a time, the rest wait their turn ──
interface Shown extends ScaffoldSnackbarOptions { id: number; message: string; resolve: (r: ScaffoldSnackbarResult) => void }
const current = shallowRef<Shown | null>(null)
const queue: Shown[] = []
let nextId = 1
// Held while the pointer is over the snackbar or focus is in it: the web's stand-in for Android's
// accessibility-adjusted timeout (see _pausableTimers.ts)
const timer = createPausableTimers()
const hold = usePauseOnHover(snackbarEl, () => (current.value ? 1 : 0), timer.pause, timer.resume)
const currentData = computed<ScaffoldSnackbarData | null>(() => {
  const c = current.value
  if (!c) return null
  const { id: _id, resolve: _resolve, ...data } = c
  return data
})

function durationMs(s: Shown) {
  const d = s.duration ?? (s.actionLabel ? 'indefinite' : 'short')
  if (typeof d === 'number') return d
  return d === 'short' ? 4000 : d === 'long' ? 10000 : 0
}
function showNext() {
  if (current.value || !queue.length) return
  const next = queue.shift()!
  current.value = next
  nextTick(() => { snackbarHeight.value = snackbarEl.value?.offsetHeight ?? 0 })
  const ms = durationMs(next)
  if (ms > 0) timer.set(0, ms, () => close('dismissed'))
}
function close(result: ScaffoldSnackbarResult) {
  const s = current.value
  if (!s) return
  timer.clear(0)
  current.value = null
  snackbarHeight.value = 0
  s.resolve(result)
  emit('snackbar', result)
  // The next one comes in 100ms later, while this one still fades out (Compose cross-fades them in one Box)
  setTimeout(showNext, 100)
}

/** Shows a snackbar (after any already showing); resolves with how it closed */
function showSnackbar(message: string, options: ScaffoldSnackbarOptions = {}): Promise<ScaffoldSnackbarResult> {
  return new Promise((resolve) => {
    queue.push({ ...options, id: nextId++, message, resolve })
    showNext()
  })
}
/** Closes the snackbar on screen (it resolves with `'dismissed'`) */
function dismissSnackbar() { close('dismissed') }

onBeforeUnmount(() => {
  observer?.disconnect()
  timer.clear(0)
  current.value?.resolve('dismissed')
  queue.splice(0).forEach((s) => s.resolve('dismissed'))
})

// SnackbarHost's FadeInFadeOutWithScale: opacity on the FastEffects spring, scale between 0.8 and 1 on FastSpatial,
// both ways. Played as Web Animations (_springAnimation.ts); with reduced motion only the fade.
const SCALE_FROM = 0.8
const running = new WeakMap<Element, { opacity: number[]; scale: number[]; anims: (Animation | null)[] }>()

function animate(el: HTMLElement, show: boolean, done: () => void) {
  // Starts from wherever an interrupted one was
  const prev = running.get(el)
  let opacity = show ? 0 : 1
  let scale = show ? SCALE_FROM : 1
  if (prev) {
    const t = prev.anims[0]?.currentTime
    opacity = sampleAt(prev.opacity, t)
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
const onSnackbarEnter = (el: Element, done: () => void) => animate(el as HTMLElement, true, done)
const onSnackbarLeave = (el: Element, done: () => void) => animate(el as HTMLElement, false, done)

defineExpose({ showSnackbar, dismissSnackbar })
</script>

<template>
  <div class="m3-scaffold">
    <slot name="topBar" :scroll-target="scrollEl" />
    <div class="relative min-h-0 flex-1">
      <div ref="scrollEl" class="absolute inset-0 overflow-y-auto overscroll-contain">
        <slot :scroll-target="scrollEl" />
      </div>
    </div>
    <!-- Scaffold.kt's z-order: content, top bar, snackbar 2, bottom bar 3, FAB 4 -->
    <div v-if="$slots.bottomBar" ref="bottomBarEl" class="relative z-3 shrink-0">
      <slot name="bottomBar" />
    </div>

    <div
      v-if="$slots.fab"
      ref="fabEl"
      class="m3-scaffold-fab absolute z-4"
      :class="fabPosition === 'start'
        ? (safeArea ? 'start-[calc(1rem+var(--m3-safe-start))]' : 'start-4')
        : fabPosition === 'center' ? 'left-1/2 -translate-x-1/2'
        : (safeArea ? 'end-[calc(1rem+var(--m3-safe-end))]' : 'end-4')"
      :style="{ bottom: fabBottom, transform: `translateY(${-fabLift}px)` }"
    >
      <slot name="fab" />
    </div>

    <!-- SnackbarHost: 12dp around the snackbar; the outgoing one fades out in the same spot as the next comes in -->
    <div
      class="m3-scaffold-snackbar-host pointer-events-none absolute inset-x-0 z-2 grid items-end justify-items-center p-3"
      :class="safeArea ? 'ps-[calc(0.75rem+var(--m3-safe-start))] pe-[calc(0.75rem+var(--m3-safe-end))]' : ''"
      :style="{ bottom: snackbarBottom }"
      aria-live="polite"
    >
      <Transition :css="false" @enter="onSnackbarEnter" @leave="onSnackbarLeave">
        <div
          v-if="current && currentData"
          ref="snackbarEl"
          :key="current.id"
          class="m3-scaffold-snackbar pointer-events-auto col-start-1 row-start-1 w-full max-w-[600px]"
          @mouseenter="hold.enter"
          @mouseleave="hold.leave"
          @focusin="hold.focusIn"
          @focusout="hold.focusOut"
        >
          <slot name="snackbar" :data="currentData" :perform-action="() => close('action')" :dismiss="() => close('dismissed')">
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
                  @click="close('action')"
                >{{ current.actionLabel }}</button>
                <MIconButton
                  v-if="current.withDismissAction"
                  icon="close"
                  :label="t.close"
                  class="shrink-0 text-inverse-on-surface"
                  @click="close('dismissed')"
                />
              </div>
            </div>
          </slot>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style>
@layer base {
  /* Defaults a consumer's utilities override (no size of its own: give it a height) */
  .m3-scaffold {
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background-color: var(--color-surface);
  }
}
/* The FAB makes way for a snackbar with the emphasized easing; on its way down it waits for the fade out */
.m3-scaffold-fab {
  transition: transform 300ms cubic-bezier(0.2, 0, 0, 1);
}
</style>

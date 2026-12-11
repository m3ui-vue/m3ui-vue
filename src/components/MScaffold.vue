<script setup lang="ts">
/**
 * M3's app frame (Compose's `Scaffold`): a top app bar, the scrolling content, a bottom bar, a floating action
 * button and a snackbar host, each in its place. The content scrolls on its own between the bars, and its element
 * is handed to the `#topBar` slot as `scrollTarget`, so an `MTopAppBar` can react to it (`scroll-behavior`). The FAB
 * sits 16dp above the bottom bar (or over it with `fab-position="end-overlay"`). Snackbars shown with
 * `showSnackbar()` (a template ref) appear one at a time above the FAB (or the bottom bar when there's no FAB), and
 * the FAB stays put, as Compose places them (or pass a `useSnackbarHost()` queue as `snackbar-host-state` and show
 * them from anywhere); `snackbar-placement="above-bar"` keeps them just above the bottom bar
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
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MSnackbarHost from './MSnackbarHost.vue'
import {
  onSnackbarClose,
  useSnackbarHost,
  type SnackbarData,
  type SnackbarHostState,
  type SnackbarOptions,
  type SnackbarResult,
} from '../composables/useSnackbarHost'

/** Same as `SnackbarOptions` (`useSnackbarHost`) */
export type ScaffoldSnackbarOptions = SnackbarOptions
/** Same as `SnackbarResult` (`useSnackbarHost`) */
export type ScaffoldSnackbarResult = SnackbarResult
/** The snackbar on screen, as the `#snackbar` slot gets it (Compose's `SnackbarVisuals`); same as `SnackbarData` */
export type ScaffoldSnackbarData = SnackbarData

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
   * Keeps the content, the FAB and the snackbar clear of the device's safe areas (`--m3-safe-*`: notch, gesture
   * bar, rounded corners), as Compose's `contentWindowInsets` does: the content is padded on both sides, and at the
   * top / bottom only where no top / bottom bar handles the inset itself
   */
  safeArea?: boolean
  /**
   * The snackbar queue to show (Compose's `Scaffold(snackbarHost = { SnackbarHost(hostState) })`), from
   * `useSnackbarHost()`, so any code can call its `showSnackbar()`. Without it the scaffold has its own, reached
   * through a template ref's `showSnackbar()`
   */
  snackbarHostState?: SnackbarHostState
}>(), { fabPosition: 'end', snackbarPlacement: 'above-fab', safeArea: true })

const emit = defineEmits<{ snackbar: [result: ScaffoldSnackbarResult] }>()

defineSlots<{
  topBar?: (props: { scrollTarget: HTMLElement | null }) => unknown
  default?: (props: { scrollTarget: HTMLElement | null }) => unknown
  bottomBar?: () => unknown
  fab?: () => unknown
  snackbar?: (props: { data: ScaffoldSnackbarData; performAction: () => void; dismiss: () => void }) => unknown
}>()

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
const hostEl = ref<InstanceType<typeof MSnackbarHost> | null>(null)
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

// ── Snackbars: MSnackbarHost on its own queue, or the one passed in ──
const ownSnackbars = useSnackbarHost()
const snackbars = computed(() => props.snackbarHostState ?? ownSnackbars)
let unlisten = onSnackbarClose(snackbars.value, (r) => emit('snackbar', r))
watch(snackbars, (s) => { unlisten(); unlisten = onSnackbarClose(s, (r) => emit('snackbar', r)) })
// The FAB makes way for it (above-bar): the shown one's height, once it's in the DOM
watch(() => snackbars.value.current, (c) => {
  snackbarHeight.value = c ? (hostEl.value?.snackbarEl?.offsetHeight ?? 0) : 0
}, { flush: 'post' })

/** Shows a snackbar (after any already showing); resolves with how it closed */
function showSnackbar(message: string, options: SnackbarOptions = {}): Promise<SnackbarResult> {
  return snackbars.value.showSnackbar(message, options)
}
/** Closes the snackbar on screen (it resolves with `'dismissed'`) */
function dismissSnackbar() { snackbars.value.dismiss() }

onBeforeUnmount(() => {
  observer?.disconnect()
  unlisten()
})

defineExpose({ showSnackbar, dismissSnackbar })
</script>

<template>
  <div class="m3-scaffold">
    <slot name="topBar" :scroll-target="scrollEl" />
    <div class="relative min-h-0 flex-1">
      <!-- Compose's contentWindowInsets: the sides always, the top / bottom only where no bar handles them -->
      <div
        ref="scrollEl"
        class="absolute inset-0 overflow-y-auto overscroll-contain"
        :style="safeArea ? {
          paddingInlineStart: 'var(--m3-safe-start)',
          paddingInlineEnd: 'var(--m3-safe-end)',
          paddingTop: $slots.topBar ? undefined : 'var(--m3-safe-top)',
          paddingBottom: $slots.bottomBar ? undefined : 'var(--m3-safe-bottom)',
        } : undefined"
      >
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
        : fabPosition === 'center' ? (safeArea ? 'left-[calc(50%+(var(--m3-safe-left)-var(--m3-safe-right))/2)] -translate-x-1/2' : 'left-1/2 -translate-x-1/2')
        : (safeArea ? 'end-[calc(1rem+var(--m3-safe-end))]' : 'end-4')"
      :style="{ bottom: fabBottom, transform: `translateY(${-fabLift}px)` }"
    >
      <slot name="fab" />
    </div>

    <!-- SnackbarHost (12dp around the snackbar), placed above the FAB or the bottom bar -->
    <MSnackbarHost
      ref="hostEl"
      :state="snackbars"
      class="m3-scaffold-snackbar-host absolute inset-x-0 z-2"
      :class="safeArea ? 'ps-[calc(0.75rem+var(--m3-safe-start))] pe-[calc(0.75rem+var(--m3-safe-end))]' : ''"
      :style="{ bottom: snackbarBottom }"
    >
      <template v-if="$slots.snackbar" #snackbar="p">
        <slot name="snackbar" v-bind="p" />
      </template>
    </MSnackbarHost>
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

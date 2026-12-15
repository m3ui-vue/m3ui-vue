<script setup lang="ts">
/**
 * A top app bar in four M3 layouts — center-aligned, small, medium, and large — with a leading navigation icon
 * and trailing actions. Medium and large can be M3 Expressive's flexible bars (bigger titles, a subtitle), and
 * any of them can react to scrolling: change color, hide, or collapse to the small bar.
 *
 * @slot navigation Custom leading area (default: an MIconButton built from the navigationIcon prop)
 * @slot title Custom title content (default: renders the title prop). Props: `{ expanded }`, true in a medium/large
 *   bar's big bottom row and false in its small top row (and in a single-row bar), so each can show a different title
 *   (Compose's TwoRowsTopAppBar `title(expanded)`)
 * @slot subtitle Custom subtitle content (default: renders the subtitle prop). Props: `{ expanded }`, as #title's
 * @slot actions Trailing action buttons
 * @event navigation Emitted when the default navigation icon button is clicked (not emitted when the
 *   #navigation slot is overridden — that content is fully custom)
 */
import { computed, inject, onMounted, onUnmounted, ref, useSlots, watch } from 'vue'
import { colorOf } from '../composables/_colorRole'
import { SUITE_SCROLL_KEY } from '../composables/_suiteScroll'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import { DEFAULT_EFFECTS } from '../composables/_useSpring'
import { cubicBezier } from '../composables/motion'
import { useAppBarDrag } from '../composables/_useAppBarDrag'

const props = withDefaults(defineProps<{
  /** App bar title */
  title?: string
  /** A line below the title (Compose's `subtitle`): small, center-aligned and flexible medium/large bars */
  subtitle?: string
  /** 64dp small/center-aligned row, or a 112dp medium / 152dp large two-row layout with the title below */
  variant?: 'center' | 'small' | 'medium' | 'large'
  /**
   * Medium/large only: M3 Expressive's MediumFlexibleTopAppBar / LargeFlexibleTopAppBar, with a
   * headline-medium / display-small title and room for a subtitle (112/136dp and 120/152dp tall)
   */
  flexible?: boolean
  /**
   * Where the title sits (Compose's `titleHorizontalAlignment`), in a small or medium/large bar; the `center` variant
   * is always centered. Centered titles are centered on the whole bar, not between the navigation icon and the actions
   */
  titleAlignment?: 'start' | 'center'
  /** Leading icon (e.g. menu, arrow_back) */
  navigationIcon?: string
  /** Accessible label for the navigation icon button — defaults to the
   *  locale's generic "Menu" label; override when navigationIcon is
   *  actually a back arrow rather than a drawer toggle. */
  navigationLabel?: string
  /**
   * Swaps both container color (surface → surface-container) and elevation (level 0 → level 2), matching the
   * real M3 on-scroll container tokens rather than just adding a shadow
   */
  elevated?: boolean
  /** Add a bottom border (border-outline-variant) */
  bordered?: boolean
  /**
   * How the bar reacts to `scrollTarget` scrolling (Compose's TopAppBarDefaults scroll behaviors). `pinned`
   * stays put and takes the scrolled container color once the content moves under it; `enter-always` hides
   * (a medium/large bar collapses to the small one) while the content scrolls down and comes back as soon as
   * it scrolls up; `exit-until-collapsed` collapses a medium/large bar as the content scrolls and expands it
   * only back at the top. The last two make the bar sticky over the content: put it at the top of the
   * scrolling element (or of the page). A bar outside the element it follows (above it, as in MNavigationSuite's
   * `#top-bar`) isn't sticky: the element gets a top padding as large as the bar has collapsed, so the content
   * still moves one-to-one with the finger while the bar shrinks, as Compose's Scaffold does
   */
  scrollBehavior?: 'pinned' | 'enter-always' | 'exit-until-collapsed'
  /**
   * Caps the bar's content (navigation, titles, actions) to a centered column of this width (a number is px), while
   * the bar itself, its color and its shadow, still spans the whole width: for a page whose content is a centered
   * column on wide screens. Not in M3. Also settable as `--m3-app-bar-content-width` on the bar or any parent
   */
  contentWidth?: string | number
  /**
   * What `scrollBehavior` follows: an element or a CSS selector for it. Defaults to the content of the
   * MNavigationSuite it's in, or else the window
   */
  scrollTarget?: HTMLElement | string | null
  /**
   * The bar's container colors (Compose's `TopAppBarColors`): `containerColor` at rest and `scrolledContainerColor`
   * once content scrolls under it (a medium/large bar blends between them as it collapses). Each an M3 role
   * (`surface-container`) or any CSS color; unset ones keep surface / surface-container. Also settable as
   * `--m3-app-bar-container` / `--m3-app-bar-scrolled-container` on the bar or any parent
   */
  colors?: { containerColor?: string; scrolledContainerColor?: string }
  /**
   * Pads the bar by the top and side safe areas (status bar, notch), as Compose's `windowInsets` does, when the page
   * draws under them (viewport-fit=cover, Capacitor). Turn it off for a bar that doesn't sit at the top of the screen
   */
  safeArea?: boolean
  /**
   * Height in px of a medium/large bar's top row, the bar's height once collapsed (Compose's `collapsedHeight`).
   * Default 64
   */
  collapsedHeight?: number
  /**
   * Height in px of the bar expanded (Compose's `expandedHeight`): a medium/large bar's two rows together, or a
   * single-row bar's height. Default: the variant's (64, 112, 152; flexible 112/136, 120/152)
   */
  expandedHeight?: number
  /**
   * With an `enter-always` or `exit-until-collapsed` scroll behavior, dragging the bar itself collapses or expands
   * it (hides or shows a single-row bar), then flings and snaps it as a scroll does: Compose's `appBarDragModifier`.
   * The bar claims the gesture (a drag that starts on it doesn't scroll the page). Set false to turn it off
   */
  dragResize?: boolean
}>(), { variant: 'small', flexible: false, titleAlignment: 'start', scrollTarget: null, safeArea: true, dragResize: true })

defineEmits<{ navigation: [] }>()

const locale = useLocale()
const slots = useSlots()

const twoRow = computed(() => props.variant === 'medium' || props.variant === 'large')
const hasSubtitle = computed(() => !!(props.subtitle || slots.subtitle))
const COLLAPSED = 64
const collapsedH = computed(() => (twoRow.value ? props.collapsedHeight ?? COLLAPSED : expandedH.value))
// AppBarMedium/Large(Flexible)Tokens container heights, or the consumer's (never below the top row's, as Compose
// requires)
const expandedH = computed(() => {
  const own = props.expandedHeight
  if (!twoRow.value) return own ?? COLLAPSED
  if (own != null) return Math.max(own, props.collapsedHeight ?? COLLAPSED)
  if (!props.flexible) return props.variant === 'large' ? 152 : 112
  if (props.variant === 'large') return hasSubtitle.value ? 152 : 120
  return hasSubtitle.value ? 136 : 112
})
const titleClass = computed(() => {
  if (props.variant === 'large') return props.flexible ? 'text-display-small' : 'text-headline-medium'
  return props.flexible ? 'text-headline-medium' : 'text-headline-small'
})
const subtitleClass = computed(() => (props.variant === 'large' ? 'text-title-medium' : 'text-label-large'))
// The top row's title is centered on the whole bar (TopAppBarMeasurePolicy aligns it in the full width, then only
// pushes it aside if it would run into the navigation icon or the actions)
const centered = computed(() => props.variant === 'center' || props.titleAlignment === 'center')
// Compose measures MediumTitleBottomPadding (24dp) / LargeTitleBottomPadding (28dp) from the last line's baseline,
// not from the bottom of its line box: minus the text below the baseline (half the leading plus the font's descent,
// 0.244em for Roboto) that's 16 / 20px for the headline-small / headline-medium titles, 16 / 18px for the flexible
// headline-medium / display-small ones, and 19 / 21px when a label-large / title-medium subtitle is the last line.
// Compose then shrinks the padding when the row is too short for title + padding (the flexible bars): here the
// gap is a spacer that gives way first.
const titleBottomGap = computed(() => {
  const large = props.variant === 'large'
  if (props.flexible && hasSubtitle.value) return large ? 21 : 19
  if (props.flexible) return large ? 18 : 16
  return large ? 20 : 16
})

// ── Scroll behaviors ─────────────────────────────────────────────────────────────────────────────
// TopAppBarState: heightOffset from 0 (expanded) to heightOffsetLimit (the bottom row gone for a two-row bar,
// the whole bar for a single row). Compose shrinks the bar in the layout and consumes the scroll first (the
// nested scroll's pre-scroll), so the content doesn't move while the bar collapses. A web page scrolls
// natively, so instead the bar is sticky over the content and, as it shrinks, its bottom margin grows by the
// same amount: it keeps taking its expanded height in the layout, and its bottom edge stays on the content's
// top edge, one-to-one with the finger.
const dragOn = computed(() => props.dragResize && !!props.scrollBehavior && props.scrollBehavior !== 'pinned')
const overlay = computed(() => props.scrollBehavior === 'enter-always' || props.scrollBehavior === 'exit-until-collapsed')
const limit = () => -(twoRow.value ? expandedH.value - collapsedH.value : expandedH.value)

const barEl = ref<HTMLElement>()
const bottomRowEl = ref<HTMLElement>()
const smallTitleEl = ref<HTMLElement>()
const bigTitleEl = ref<HTMLElement>()
const scrolled = ref(false)
const collapsedHalf = ref(false)
/** A two-row bar fully collapsed: its color is the scrolled one (data-scrolled, for a layout around it) */
const collapsedFull = ref(false)
/** The bar sits outside the element it follows (above it): not sticky, the element is padded instead (write) */
const outside = ref(false)
// The followed element's own top padding and scroll anchoring, put back on detach
let savedPad: string | null = null
let basePad = 0
const suiteScroll = inject(SUITE_SCROLL_KEY, null)

let offset = 0
let vel = 0
let snapTarget: number | null = null
let raf = 0
let last = 0
let settleTimer = 0
let lastScroll = 0
let target: HTMLElement | Window | null = null
// What the snap spring moves (the bar's offset, or for exit-until-collapsed the scroll position) and how to apply it
let snapValue = 0
let snapApply: (v: number) => void = () => {}
// A finger on the screen: Compose settles the bar only after the fling ends, never under a finger that's holding still
let touching = false
// A reversed list (flex-direction: column-reverse, a chat) starts at its bottom and its scrollTop goes negative
// toward its top (Compose: reverseScrolling, EnterAlwaysTopAppBarWithReverseScrolling)
let reverse = false
// Chrome's scroll anchoring answers the list growing into the bar's room by moving scrollTop, which moves the bar
// again: off on a reversed list while it's followed (its content is anchored to its bottom anyway)
let savedAnchor: string | null = null
// The content's distance from its start at the last scroll event (exit-until-collapsed)
let lastDistance = 0

// TopTitleAlphaEasing = CubicBezierEasing(.8, 0, .8, .15); the container lerps on FastOutLinearInEasing
const topTitleAlpha = cubicBezier(0.8, 0, 0.8, 0.15)
const fastOutLinearIn = cubicBezier(0.4, 0, 1, 1)

// The safe area on top of the bar's own height: it stays while the bar collapses or hides (Compose keeps the insets)
let insetTop = 0
function measureInset() {
  insetTop = barEl.value && props.safeArea ? parseFloat(getComputedStyle(barEl.value).paddingTop) || 0 : 0
}

function write() {
  const f = offset === 0 ? 0 : offset / limit()
  collapsedHalf.value = f >= 0.5
  collapsedFull.value = f >= 1
  if (barEl.value) {
    barEl.value.style.height = props.scrollBehavior && offset !== 0 ? `${insetTop + expandedH.value + offset}px` : ''
    // A reversed list keeps no room for it: it takes the room itself, as Compose's Scaffold content does, and since
    // its content is anchored to its bottom, growing upward doesn't move what's on screen (a top-anchored list
    // would move twice as fast as the finger, so the others keep the room)
    barEl.value.style.marginBottom = overlay.value && !outside.value && !reverse && offset !== 0 ? `${-offset}px` : ''
  }
  // Outside its scroll element: the bar shrinking by d moves the element up by d, and d of padding moves its content
  // back down, so what's on screen follows the scroll alone and the scroll range doesn't change (no bounce)
  if (outside.value && !reverse && target instanceof HTMLElement && savedPad !== null) {
    target.style.paddingTop = offset !== 0 ? `${basePad - offset}px` : savedPad
  }
  if (!twoRow.value) return
  if (bottomRowEl.value) bottomRowEl.value.style.height = `${expandedH.value - collapsedH.value + offset}px`
  if (smallTitleEl.value) smallTitleEl.value.style.opacity = String(topTitleAlpha(f))
  if (bigTitleEl.value) bigTitleEl.value.style.opacity = String(1 - f)
  // A two-row bar's container follows the collapse continuously (TwoRowsTopAppBar's colorTransitionFraction)
  if (barEl.value) {
    barEl.value.style.backgroundColor = props.elevated || f === 0
      ? ''
      : `color-mix(in srgb, var(--m3-app-bar-scrolled-container, var(--color-surface-container)) ${(fastOutLinearIn(f) * 100).toFixed(1)}%, var(--m3-app-bar-container, var(--color-surface)))`
  }
}

const scrollTop = () => (target instanceof Window ? target.scrollY : target?.scrollTop ?? 0)

// How far the content can scroll (the bar's expanded height stays in the layout while it collapses, so this holds
// still as it does). Unknown without layout
function maxScroll() {
  const el = target instanceof Window ? document.scrollingElement : target
  if (!el || !el.scrollHeight) return Infinity
  return el.scrollHeight - (target instanceof Window ? window.innerHeight : el.clientHeight)
}
// exit-until-collapsed's collapse: none when the content can't scroll the whole way. Collapsing part way and
// settling would chase a position the content can't reach, and a layout that does take the bar's lost height
// (the content then fitting, the browser putting scrollTop back to 0) would expand it again: the bar bounced
const exitLimit = () => (maxScroll() + 1 < -limit() ? 0 : limit())

function stopSnap() {
  cancelAnimationFrame(raf)
  raf = 0
  snapTarget = null
  vel = 0
}

// The scroll position, clamped to the list's range (no overscroll bounce), and its distance from the list's start
const clampedScroll = () => (reverse ? Math.min(0, scrollTop()) : Math.max(0, scrollTop()))

function scheduleSettle() {
  clearTimeout(settleTimer)
  if (!touching) settleTimer = window.setTimeout(settle, 150)
}

function onScroll() {
  const raw = clampedScroll()
  const y = Math.abs(raw)
  // A finger moving up raises scrollTop in both directions: the bar hides on it either way
  const dy = raw - lastScroll
  lastScroll = raw
  // SingleRowTopAppBar: the scrolled color as soon as content sits under the bar (overlappedFraction)
  scrolled.value = y > 0
  if (props.scrollBehavior === 'exit-until-collapsed') {
    // Collapses with the content (exitUntilCollapsed's pre-scroll) and expands only as the content comes back to its
    // top (its post-scroll). A bar dragged open in the middle of the content stays open until the content scrolls on
    const dd = y - lastDistance
    lastDistance = y
    const lim = exitLimit()
    if (dd > 0) offset = Math.max(lim, offset - dd)
    offset = Math.max(offset, Math.max(lim, -y))
    write()
    // Our own snap scrolls the content too: that mustn't restart the settle
    if (!raf) scheduleSettle()
    return
  }
  if (props.scrollBehavior !== 'enter-always' || !dy) return
  stopSnap()
  offset = Math.min(0, Math.max(limit(), offset - dy))
  write()
  scheduleSettle()
}

// The content's scroll position, as a distance from its start (negative scrollTop on a reversed list)
function setScroll(y: number) {
  const top = reverse ? -y : y
  if (target instanceof Window) target.scrollTo({ top, behavior: 'instant' })
  else if (target) target.scrollTop = top
}

// Moves the bar to an offset (a drag, a fling, a snap) and returns where it got. exit-until-collapsed keeps the
// bar's bottom edge on the content's top: while the two move together near the top (or the bar would collapse past
// the content's top and open a gap), the content scrolls with the bar, as Compose's content moves with the bar's
// height. A bar dragged open further down the content just covers more of it, as enter-always's does
function moveTo(v: number) {
  v = Math.min(0, Math.max(props.scrollBehavior === 'exit-until-collapsed' ? exitLimit() : limit(), v))
  if (props.scrollBehavior === 'exit-until-collapsed') {
    const y = Math.abs(clampedScroll())
    if (v < -y || (y > 0 && Math.abs(offset + y) < 1)) {
      setScroll(Math.abs(v))
      lastScroll = clampedScroll()
      lastDistance = Math.abs(lastScroll)
      scrolled.value = lastDistance > 0
      // Content too short to scroll that far: the bar stops at its top
      v = Math.max(v, -lastDistance)
    }
  }
  offset = v
  write()
  return v
}

// settleAppBar: a bar left half-way snaps to the closer end (TopAppBarDefaults.snapAnimationSpec, DefaultEffects).
// exit-until-collapsed's bar follows the scroll position here, so the snap scrolls the content by what the bar
// still has to move: the bar ends up fully open or collapsed with the content's top right under it, as in Compose
// (where the content moves with the bar's height)
function settle(force = false) {
  if (!force && (touching || drag.busy() || raf)) return
  const lim = limit()
  if (offset === 0 || offset === lim) return
  const end = offset / lim < 0.5 ? 0 : lim
  springTo(offset, end, moveTo)
}

function springTo(from: number, to: number, apply: (v: number) => void) {
  stopSnap()
  snapValue = from
  snapTarget = to
  snapApply = apply
  last = performance.now()
  raf = requestAnimationFrame(frame)
}

function frame(now: number) {
  if (snapTarget === null) return
  let dt = Math.min((now - last) / 1000, 1 / 30)
  last = now
  const k = DEFAULT_EFFECTS.stiffness
  const c = 2 * DEFAULT_EFFECTS.dampingRatio * Math.sqrt(k)
  while (dt > 0) {
    const h = Math.min(dt, 0.004)
    dt -= h
    vel += (-k * (snapValue - snapTarget) - c * vel) * h
    snapValue += vel * h
  }
  // Marked running while it applies, so a scroll it causes doesn't schedule another settle
  raf = requestAnimationFrame(frame)
  if (Math.abs(snapValue - snapTarget) < 0.5 && Math.abs(vel) < 0.5) {
    const apply = snapApply
    const end = snapTarget
    apply(end)
    stopSnap()
    return
  }
  snapApply(snapValue)
}

// The user taking over (a finger, the wheel, a scrollbar drag) stops a snap in flight
function onTouchStart() {
  touching = true
  clearTimeout(settleTimer)
  stopSnap()
}

// appBarDragModifier: the bar's own drag moves heightOffset by the finger's delta, then settleAppBar
const drag = useAppBarDrag({
  el: barEl,
  enabled: () => dragOn.value && !!target,
  fraction: () => (offset === 0 ? 0 : offset / limit()),
  drag: (delta) => {
    const before = offset
    return moveTo(offset + delta) - before
  },
  start: () => {
    clearTimeout(settleTimer)
    stopSnap()
  },
  snap: () => settle(true),
})
function onTouchEnd() {
  touching = false
  scheduleSettle()
}

function resolveTarget(): HTMLElement | Window | null {
  if (typeof window === 'undefined') return null
  if (!props.scrollTarget) return suiteScroll?.value ?? window
  if (typeof props.scrollTarget === 'string') return document.querySelector<HTMLElement>(props.scrollTarget)
  return props.scrollTarget
}

function attach() {
  detach()
  if (!props.scrollBehavior) return
  target = resolveTarget()
  if (!target) return
  measureInset()
  window.addEventListener('resize', measureInset)
  reverse = target instanceof HTMLElement && getComputedStyle(target).flexDirection === 'column-reverse'
  outside.value = overlay.value && target instanceof HTMLElement && !!barEl.value && !target.contains(barEl.value)
  if (outside.value && !reverse) {
    const t = target as HTMLElement
    savedPad = t.style.paddingTop
    basePad = parseFloat(getComputedStyle(t).paddingTop) || 0
    // Chrome's scroll anchoring would answer the padding by moving scrollTop, which collapses the bar further: a loop
    savedAnchor = t.style.overflowAnchor
    t.style.overflowAnchor = 'none'
  }
  if (reverse && props.scrollBehavior === 'enter-always') {
    savedAnchor = (target as HTMLElement).style.overflowAnchor
    ;(target as HTMLElement).style.overflowAnchor = 'none'
  }
  lastScroll = clampedScroll()
  lastDistance = Math.abs(lastScroll)
  // Content already scrolled: the bar starts as collapsed as it would have scrolled there
  if (props.scrollBehavior === 'exit-until-collapsed') offset = Math.max(limit(), -lastDistance)
  target.addEventListener('scroll', onScroll, { passive: true })
  if (props.scrollBehavior !== 'pinned') {
    target.addEventListener('touchstart', onTouchStart, { passive: true })
    target.addEventListener('touchend', onTouchEnd, { passive: true })
    target.addEventListener('touchcancel', onTouchEnd, { passive: true })
    target.addEventListener('wheel', stopSnap, { passive: true })
    target.addEventListener('pointerdown', stopSnap, { passive: true })
  }
  onScroll()
}

function detach() {
  target?.removeEventListener('scroll', onScroll)
  target?.removeEventListener('touchstart', onTouchStart)
  target?.removeEventListener('touchend', onTouchEnd)
  target?.removeEventListener('touchcancel', onTouchEnd)
  target?.removeEventListener('wheel', stopSnap)
  target?.removeEventListener('pointerdown', stopSnap)
  touching = false
  if (savedAnchor !== null && target instanceof HTMLElement) target.style.overflowAnchor = savedAnchor
  savedAnchor = null
  if (savedPad !== null && target instanceof HTMLElement) target.style.paddingTop = savedPad
  savedPad = null
  outside.value = false
  if (typeof window !== 'undefined') window.removeEventListener('resize', measureInset)
  target = null
  clearTimeout(settleTimer)
  stopSnap()
  drag.stop()
  offset = 0
  scrolled.value = false
  write()
}

onMounted(() => {
  write()
  attach()
})
onUnmounted(detach)
watch(() => [props.scrollBehavior, props.scrollTarget, suiteScroll?.value], attach)
watch(() => props.safeArea, () => {
  measureInset()
  write()
}, { flush: 'post' })
watch(() => [props.variant, props.flexible, hasSubtitle.value, props.collapsedHeight, props.expandedHeight], () => {
  offset = Math.min(0, Math.max(limit(), offset))
  write()
}, { flush: 'post' })

// Single row: elevated, or scrolled under while a scroll behavior is set
const scrolledLook = computed(() => props.elevated || (!twoRow.value && scrolled.value))
// TopAppBarTitleInset: without a navigation icon the title box starts 12dp in (the row's 4dp + this 8dp)
const titleInset = computed(() => (props.navigationIcon || slots.navigation ? '' : 'ms-2'))
</script>

<template>
  <!-- Direct children are the rows (consumers target `header > div > button` for the navigation button) -->
  <header
    ref="barEl"
    :data-scrolled="elevated || (twoRow ? collapsedFull : scrolled) || undefined"
    class="flex w-full flex-col"
    :class="[
      // A two-row bar's color follows the collapse frame by frame in write(): a transition would make it lag
      twoRow ? '' : 'transition-[background-color,box-shadow]',
      // AppBarTokens: ContainerColor=Surface/Elevation=Level0 at rest, but
      // OnScrollContainerColor=SurfaceContainer/OnScrollContainerElevation=Level2 together once
      // scrolled — `elevated` swaps both, not just the shadow. Scrolling only changes the color, as
      // Compose's TopAppBarColors do.
      // Both through variables a parent can set too (MNavigationSuite's panel frame), surface / surface-container else
      scrolledLook ? 'bg-[var(--m3-app-bar-scrolled-container,var(--color-surface-container))]' : 'bg-[var(--m3-app-bar-container,var(--color-surface))]',
      elevated ? 'shadow-elevation-2' : '',
      bordered ? 'border-b border-outline-variant' : '',
      // Clipped only while it can shrink, so nothing that overflows a static bar today gets cut
      scrollBehavior ? 'overflow-hidden' : '',
      overlay && !outside ? 'sticky top-0 z-10' : '',
      // The bar's own drag is along the page's scroll axis: it takes the touch whole
      dragOn ? 'touch-none' : '',
      safeArea ? 'pt-(--m3-safe-top) ps-(--m3-safe-start) pe-(--m3-safe-end)' : '',
    ]"
    :style="{
      '--m3-app-bar-content-width': typeof contentWidth === 'number' ? `${contentWidth}px` : contentWidth,
      '--m3-app-bar-container': colorOf(colors?.containerColor),
      '--m3-app-bar-scrolled-container': colorOf(colors?.scrolledContainerColor),
    }"
  >
    <!-- Top row — 64dp per M3's TopAppBarSmall/collapsed-Medium/collapsed-Large tokens.
         px-1: TopAppBarHorizontalPadding (4dp) at both ends. IconButton()s take a 48dp box
         (Modifier.minimumInteractiveComponentSize()) around their 40dp container, and so does MIconButton (its
         minimum-interactive margin), which lands the navigation icon's glyph at 16dp and puts the actions 48dp
         apart with no gap (the actions are a plain Row in Compose).
         The title box starts after the navigation box (4dp + its content), or at TopAppBarTitleInset, 12dp, without
         one (max(TopAppBarTitleInset, navigation): an 8px start margin after the row's 4dp). The title box then has
         4dp of padding of its own, which puts the text at 56 / 16dp.
         A centered title is centered on the whole row: a grid with equal side columns, which give way only when the
         navigation icon or the actions need more room (as TopAppBarMeasurePolicy shifts the title then).
         A single-row bar's row is capped by the (shrinking) bar, keeping its content centered as it hides. -->
    <div
      class="mx-auto w-full max-w-(--m3-app-bar-content-width) shrink-0 items-center px-1"
      :class="[twoRow ? '' : 'max-h-full', centered ? 'grid grid-cols-[1fr_auto_1fr] justify-items-start' : 'flex']"
      :style="{ height: `${collapsedH}px` }"
    >
      <!-- Navigation -->
      <slot name="navigation">
        <MIconButton
          v-if="navigationIcon"
          :icon="navigationIcon"
          :label="navigationLabel ?? locale.menu"
          style="color: var(--color-on-surface)"
          @click="$emit('navigation')"
        />
      </slot>

      <!-- Title: center or small variant, with an optional subtitle -->
      <div
        v-if="!twoRow"
        class="flex min-w-0 flex-1 flex-col justify-center px-1"
        :class="centered ? 'col-start-2 row-start-1 items-center justify-self-stretch text-center' : titleInset"
      >
        <h1 class="w-full truncate text-title-large text-on-surface">
          <slot name="title" :expanded="false">{{ title }}</slot>
        </h1>
        <p v-if="hasSubtitle" class="w-full truncate text-label-medium text-on-surface-variant">
          <slot name="subtitle" :expanded="false">{{ subtitle }}</slot>
        </p>
      </div>

      <!-- Two-row bars: the small title fades in as the bar collapses (TopTitleAlphaEasing) -->
      <div
        v-else
        ref="smallTitleEl"
        class="flex min-w-0 flex-1 flex-col justify-center px-1"
        :class="centered ? 'col-start-2 row-start-1 items-center justify-self-stretch text-center' : titleInset"
        style="opacity: 0"
        :aria-hidden="!collapsedHalf || undefined"
      >
        <span class="w-full truncate text-title-large text-on-surface">
          <slot name="title" :expanded="false">{{ title }}</slot>
        </span>
        <span v-if="flexible && hasSubtitle" class="w-full truncate text-label-medium text-on-surface-variant">
          <slot name="subtitle" :expanded="false">{{ subtitle }}</slot>
        </span>
      </div>

      <!-- Trailing actions -->
      <!-- min-w-0: an MAppBarRow in here can shrink to the room left and collapse into its ⋮ menu -->
      <div
        v-if="$slots.actions"
        class="flex min-w-0 items-center"
        :class="centered ? 'col-start-3 row-start-1 justify-self-end' : ''"
      >
        <slot name="actions" />
      </div>
    </div>

    <!-- Large title row for medium/large variants — total container height
         112dp (medium) / 152dp (large) per M3's AppBarMedium/LargeTokens, 112/136dp and 120/152dp for the
         flexible ones (without/with a subtitle). Bottom padding is MediumTitleBottomPadding=24dp /
         LargeTitleBottomPadding=28dp, from the last line's baseline (titleBottomGap). It shrinks from the top
         while collapsing: the block inside keeps the expanded row's height, anchored to the bottom and clipped as
         it goes, so the title moves up with the bar's bottom edge. The row's height is only ever written by write():
         a reactive :style there would be re-applied on every re-render and undo the collapse. -->
    <div
      v-if="twoRow"
      ref="bottomRowEl"
      class="mx-auto flex w-full max-w-(--m3-app-bar-content-width) shrink-0 items-end overflow-hidden px-4"
      :class="centered ? 'justify-center text-center' : ''"
    >
      <!-- max-w-full: a long title or subtitle ends in "…" at the row's edge instead of widening the block past it -->
      <div class="flex min-w-0 max-w-full shrink-0 flex-col justify-end" :style="{ height: `${expandedH - collapsedH}px` }">
        <div ref="bigTitleEl" class="min-w-0 shrink-0" :aria-hidden="collapsedHalf || undefined">
          <h1 class="truncate text-on-surface" :class="titleClass">
            <slot name="title" :expanded="true">{{ title }}</slot>
          </h1>
          <p v-if="flexible && hasSubtitle" class="truncate text-on-surface-variant" :class="subtitleClass">
            <slot name="subtitle" :expanded="true">{{ subtitle }}</slot>
          </p>
        </div>
        <!-- Gives way first when the row is too short for the title and the padding -->
        <div data-title-gap :style="{ height: `${titleBottomGap}px` }" />
      </div>
    </div>
  </header>
</template>

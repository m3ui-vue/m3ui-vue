<script setup lang="ts">
/**
 * Vertical navigation for tablet and desktop layouts, after Material 3's `WideNavigationRail`: icons over labels
 * in a 96dp rail, an optional expanded state (labels beside the icons, 220 to 360dp wide) and an optional modal
 * (flyout) variant. `variant="classic"` keeps the 80dp `NavigationRail` look.
 *
 * @slot menu A menu button (an MIconButton that toggles `expanded`) at the very top, centered above the FAB as M3 draws
 *   it. `expanded`: whether this copy is in an expanded rail (with `modal` the slot renders twice: in the collapsed
 *   rail and in the panel)
 * @slot fab A FAB (or MFabMenu) at the top of the rail, above the items (and under `menu`). `expanded` as in `menu`:
 *   bind it to an extended MFab's `expanded` to show its label only where the rail is wide
 * @event update:modelValue Emitted when an item is clicked — powers v-model
 * @event update:expanded Emitted when the modal panel closes (modal mode only) — pair with :expanded for
 *   v-model:expanded. With `hideOnCollapse`, swiping the panel away closes it too
 */
import MPortal from './_MPortal.vue'
import MRailItem from './_MRailItem.vue'
import { computed, nextTick, onMounted, ref, watch, onUnmounted } from 'vue'
import type { ItemLink } from '../composables/_useItemLink'
import { sampleSpring, sampleAt, playSamples, prefersReducedMotion } from '../composables/_springAnimation'
import { useSpring, DEFAULT_SPATIAL, FAST_SPATIAL, DEFAULT_EFFECTS } from '../composables/_useSpring'
import { containWheel, useScrollLock } from '../composables/_useScrollLock'
import { useFocusTrap } from '../composables/_useFocusTrap'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { isRtl } from '../composables/_rtl'
import { useModalLayer } from '../composables/_useModalLayer'
import { containerColorStyle } from '../composables/_colorRole'

export interface NavRailItem {
  value: string | number
  label: string
  icon: string
  /** Icon shown while the item is selected, e.g. a filled glyph (Compose's samples swap an outlined icon for a filled one) */
  selectedIcon?: string
  /** Plus, not in Compose: overrides the component's `fillSelected` for this item */
  fillSelected?: boolean
  badge?: number
  badgeDot?: boolean
  disabled?: boolean
  /** Makes the item a link: a vue-router location (rendered as RouterLink), or a URL without vue-router. */
  to?: ItemLink
  /**
   * Where the item sits: with the items at the top, centered in the free space, or at the bottom of the rail. Items
   * of different sections show at the same time (e.g. destinations on top, settings at the bottom). Defaults to the
   * rail's `alignment`
   */
  section?: 'top' | 'center' | 'bottom'
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  /** Active item value, v-model */
  modelValue: string | number
  /** Array of rail items (see `NavRailItem`) */
  items: NavRailItem[]
  /** Vertical alignment of the items that have no `section` of their own */
  alignment?: 'top' | 'center' | 'bottom'
  /**
   * `wide` is M3's current `WideNavigationRail` (96dp collapsed, items 44dp from the top, 40dp under the header).
   * `classic` is the older `NavigationRail`: 80dp, items closer together and to the top
   */
  variant?: 'wide' | 'classic'
  /**
   * Widens the rail (to fit the longest label, 220 to 360px) and shows each item's icon beside its label in a full-width pill, instead of the icon
   * over the label. Toggle it from your own menu button.
   */
  // M3 `WideNavigationRail`'s expanded state: items become icon+label side by side in a full-width pill instead of icon-over-label in a narrow centered one.
  expanded?: boolean
  /**
   * Keeps the rail collapsed and opens the expanded rail as a panel over the app, with a scrim, instead of
   * widening in place. It closes on a scrim click, Escape or picking an item, emitting `update:expanded`.
   */
  // M3 `ModalWideNavigationRail` (default `hideOnCollapse = false` variant — not the
  // dismissible, slide-from-offscreen one). Instead of this rail itself resizing between
  // collapsed/expanded, the collapsed rail stays on screen exactly as-is (so it never
  // affects the app's layout grid — `ModalWideNavigationRail`'s whole point) and `expanded`
  // instead opens a Teleported, scrim-backed panel that floats above the rest of the app.
  modal?: boolean
  /**
   * With `modal`: no collapsed rail on screen; the expanded rail slides in from off-screen and can be swiped
   * away (Compose's `hideOnCollapse`). Open it from your own menu button
   */
  hideOnCollapse?: boolean
  /**
   * Pads the rail by the start, top and bottom safe areas (notch, status and gesture bars), as Compose's
   * `windowInsets` does, when the page draws under them (viewport-fit=cover, Capacitor); the modal panel too.
   * Turn it off for a rail that doesn't sit on the screen's edge
   */
  safeArea?: boolean
  /**
   * The outline-variant line on the rail's end edge, between it and the content. M3 (and Compose's
   * `WideNavigationRail`) draws none: turn it off for the spec's look, or when the content has its own edge
   */
  divider?: boolean
  /**
   * Draw the selected item's `icon` filled (the Material Symbols FILL axis, eased in over 200ms) instead of naming
   * a second `selectedIcon`. A plus, not in Compose (its samples swap to a filled icon). An item's `selectedIcon`
   * wins; an item's own `fillSelected` overrides this
   */
  fillSelected?: boolean
  /**
   * Container color of the rail, as Compose's `WideNavigationRailDefaults.colors(containerColor)`: an M3 role
   * (`surface-container`) or any CSS color (`transparent` for none). Defaults to surface
   */
  containerColor?: string
  /**
   * Content color of the rail (`colors(contentColor)`): the text color and `--m3-content-color` for the `menu`/`fab`
   * slots. Defaults to the role that goes on `containerColor` (`contentColorFor`); items keep their own item colors
   */
  contentColor?: string
  /** Container color of the modal panel (`colors(modalContainerColor)`), as `containerColor`. Defaults to surface-container */
  modalContainerColor?: string
  /** Content color of the modal panel (`colors(modalContentColor)`). Defaults to the role that goes on `modalContainerColor` */
  modalContentColor?: string
}>(), { alignment: 'top', variant: 'wide', expanded: false, modal: false, hideOnCollapse: false, safeArea: true, divider: true, fillSelected: false })

const emit = defineEmits<{
  'update:modelValue': [string | number]
  'update:expanded': [boolean]
}>()

// Only what the props set: without them the classes' defaults stay
const railColorStyle = computed(() => containerColorStyle(props.containerColor, props.contentColor))
const modalColorStyle = computed(() => containerColorStyle(props.modalContainerColor, props.modalContentColor))

// The inline rail never itself expands in modal mode — see `modal` prop doc above.
const railExpanded = computed(() => !props.modal && props.expanded)
const wide = computed(() => props.variant !== 'classic')

// Items by section, top → center → bottom (also the keyboard order). The center group takes the free space
// between the other two and centers its items in it; empty, it's the spacer that pushes the bottom group down
const groups = computed(() => {
  const by = { top: [] as NavRailItem[], center: [] as NavRailItem[], bottom: [] as NavRailItem[] }
  for (const item of props.items) by[item.section ?? props.alignment].push(item)
  return [
    { key: 'top', items: by.top, cls: '' },
    { key: 'center', items: by.center, cls: 'flex-1 justify-center' },
    { key: 'bottom', items: by.bottom, cls: '' },
  ]
})

function close() {
  emit('update:expanded', false)
}
function selectModal(item: NavRailItem) {
  if (item.disabled) return
  emit('update:modelValue', item.value)
  close()
}

// ── Widths ────────────────────────────────────────────────────────────────────────────────────
// WideNavigationRail.kt: CollapsedRailWidth 96dp (NavigationRailCollapsedTokens.ContainerWidth), the expanded rail
// fits its widest item between ExpandedRailMinWidth and MaxWidth (220 and 360dp). An expanded item is
// WNRItemHorizontalPadding (20dp, start only) + the indicator: 16dp + 24dp icon + 8dp + label + 16dp
// (NavigationRailHorizontalItemTokens). The classic rail is 80dp (NarrowContainerWidth) with its items 12px in.
// Labels still too long end in an ellipsis.
const RAIL_MIN = 220
const RAIL_MAX = 360
const collapsedWidth = computed(() => (wide.value ? 96 : 80))
const itemChrome = computed(() => (wide.value ? 20 + 16 + 24 + 8 + 16 : 12 + 16 + 24 + 8 + 16 + 12))
const labelMax = computed(() => RAIL_MAX - itemChrome.value)
const labelWidths = ref<Record<string, number>>({})
const longestLabel = computed(() => Math.max(0, ...Object.values(labelWidths.value)))
const expandedWidth = computed(() => Math.min(RAIL_MAX, Math.max(RAIL_MIN, longestLabel.value + itemChrome.value)))
// A label's natural width (scrollWidth: an ellipsis may clip it), measured in the rail or panel
function measureLabels(root: Element | null | undefined) {
  if (!root) return
  const widths: Record<string, number> = {}
  for (const el of root.querySelectorAll<HTMLElement>('[data-rail-label]')) widths[el.dataset.railLabel ?? ''] = el.scrollWidth
  if (Object.keys(widths).length) labelWidths.value = widths
}
const railEl = ref<HTMLElement>()

/*
 * WideNavigationRailLayout's width at spring progress `s`: its minWidth springs from the collapsed width to 220dp
 * and its "full range" width to 360dp, both on the same spec; expanding, the rail follows the full range until it
 * reaches the widest item, and collapsing it holds its width until the full range comes down to it, so neither way
 * jumps when the expanded rail is wider than 220dp.
 */
function widthAt(s: number, expanding: boolean, last: number) {
  const cw = collapsedWidth.value
  const target = expandedWidth.value
  const minW = cw + (RAIL_MIN - cw) * s
  if (target <= RAIL_MIN) return minW
  const full = cw + (RAIL_MAX - cw) * s
  return expanding ? Math.min(full, target) : Math.min(Math.max(full, minW), Math.max(last, minW))
}

// Compose's iconPositionProgress `p` as the custom properties the items lay out from (see _MRailItem.vue): the
// label under the icon fades out over the first half, the one beside it fades in over the second (alpha 4 (p − ½)²)
function writeItems(el: HTMLElement, p: number) {
  const top = Math.max(0, 1 - 2 * p)
  const start = Math.max(0, 2 * p - 1)
  el.style.setProperty('--rp', String(p))
  el.style.setProperty('--rta', String(top * top))
  el.style.setProperty('--rsa', String(start * start))
}

const px = (w: number, safe: boolean) => (safe ? `calc(${w}px + var(--m3-safe-start))` : `${w}px`)

// ── Inline rail: collapse ↔ expand ────────────────────────────────────────────────────────────
// One DefaultSpatial spring (WideNavigationRailLayout's animationSpec for the non-modal rail: width, item spacing
// 4dp → 0, item min height 64dp → 48dp, and the items' icon position), written once per frame. Width is layout, so
// this one stays on rAF rather than a Web Animation.
let railS = 0
let railLast = 0
function applyRail() {
  const el = railEl.value
  if (!el) return
  const w = widthAt(railS, railExpanded.value, railLast)
  railLast = w
  el.style.width = px(w, props.safeArea)
  writeItems(el, railS)
}
useSpring(() => [railExpanded.value ? 1 : 0], ([s]) => { railS = s!; applyRail() }, DEFAULT_SPATIAL)
onMounted(() => {
  measureLabels(railEl.value)
  applyRail()
  // Web fonts change the labels' widths once they load
  document.fonts?.ready.then(() => measureLabels(railEl.value)).catch(() => {})
})
watch(() => props.items.map((i) => i.label).join('\n'), () => nextTick(() => measureLabels(railEl.value)))
watch([expandedWidth, collapsedWidth, () => props.safeArea], () => applyRail(), { flush: 'post' })

// ── Modal panel (not hideOnCollapse) ──────────────────────────────────────────────────────────
// ModalWideNavigationRail: the panel is a WideNavigationRailLayout with isModal, opening from the collapsed rail's
// own width over it and closing back to it. Its width springs on FastSpatial, its items' icon position on
// DefaultSpatial, and the scrim's alpha on DefaultEffects, three springs started together both ways. (Compose
// starts the width and the scrim once its DefaultEffects positionProgress crosses 0.3, some 30-60ms after the
// items; here they start at once.)
const panelOpen = ref(false)
let panelEl: HTMLElement | null = null
let scrimEl: HTMLElement | null = null
let panelInset = 0
let panelW = 0
let panelP = 0
let panelO = 0
let panelLast = 0
let leaveDone: (() => void) | null = null

function applyPanel() {
  if (!panelEl) return
  const w = widthAt(panelW, panelOpen.value, panelLast)
  panelLast = w
  panelEl.style.width = `${panelInset + w}px`
  writeItems(panelEl, panelP)
  if (scrimEl) scrimEl.style.opacity = String(Math.min(1, Math.max(0, panelO)))
}
/*
 * The leave is over once the DefaultEffects progress is back to 0, as ModalWideNavigationRail drops its dialog when
 * its positionProgress (DefaultEffects) reaches 0 (`isCollapsed`), whatever the items' slower DefaultSpatial spring
 * is doing. Waiting for that one too kept the narrowed panel on screen until the labels had settled
 */
function checkLeave() {
  if (!leaveDone || panelOpen.value || panelO) return
  const done = leaveDone
  leaveDone = null
  panelEl = scrimEl = null
  done()
}
useSpring(() => [panelOpen.value ? 1 : 0], ([s]) => { panelW = s!; applyPanel(); checkLeave() }, FAST_SPATIAL)
useSpring(() => [panelOpen.value ? 1 : 0], ([p]) => { panelP = p!; applyPanel(); checkLeave() }, DEFAULT_SPATIAL)
useSpring(() => [panelOpen.value ? 1 : 0], ([o]) => { panelO = o!; applyPanel(); checkLeave() }, DEFAULT_EFFECTS)

// The panel's start safe area sits on top of its width (border-box: the padding is inside it)
const inset = (el: HTMLElement) => parseFloat(getComputedStyle(el).paddingInlineStart) || 0

// ── Dismissible panel (hideOnCollapse): slide + swipe ─────────────────────────────────────────
// The panel's x runs from -1 (off-screen, a fraction of its width) to 0, and the scrim's opacity follows it.
// Slides play as Web Animations (see _springAnimation.ts), on the compositor, so the open isn't janked by the
// panel mounting at the same moment; only the drag writes the transform directly.
let panelX = 0
let releaseVelocity = 0
let slideAnim: Animation | null = null
let slideScrimAnim: Animation | null = null
let slideSamples: number[] = []
let slidePanel: HTMLElement | null = null
let slideScrim: HTMLElement | null = null
let slideDone: (() => void) | null = null

// 1, or -1 when the rail sits at the right edge of a right-to-left page (x stays negative = hidden toward its edge)
let railDir = 1

function setSlide(panel: HTMLElement, scrim: HTMLElement | null, x: number) {
  panelX = x
  panel.style.transform = `translateX(${x * railDir * 100}%)`
  if (scrim) scrim.style.opacity = String(Math.min(1, Math.max(0, 1 + x)))
}

// Freezes the panel where the running slide has it
function stopSlide() {
  if (!slideAnim) return
  if (slidePanel) setSlide(slidePanel, slideScrim, sampleAt(slideSamples, slideAnim.currentTime))
  slideAnim.cancel()
  slideScrimAnim?.cancel()
  slideAnim = slideScrimAnim = null
}

function finishSlide() {
  const cb = slideDone
  slideDone = null
  cb?.()
}

// Without `done`, a pending Transition callback (an enter interrupted by a swipe) is kept for this slide
function slide(el: Element, to: number, done?: () => void) {
  const panel = (el as HTMLElement).querySelector<HTMLElement>('.wnr-panel')
  const scrim = (el as HTMLElement).querySelector<HTMLElement>('.wnr-scrim')
  if (done) {
    finishSlide()
    slideDone = done
  }
  if (!panel) return finishSlide()
  if (scrim) scrim.style.transition = 'none'
  stopSlide()
  railDir = isRtl(panel) ? -1 : 1
  const from = panelX
  const v = releaseVelocity
  releaseVelocity = 0
  // The end state goes inline underneath, so nothing jumps when the animation ends
  setSlide(panel, scrim, to)
  if (prefersReducedMotion() || from === to) return finishSlide()
  slideSamples = sampleSpring(from, to, v, DEFAULT_SPATIAL, 0.001)
  const dir = railDir
  const a = playSamples(panel, slideSamples, (x) => ({ transform: `translateX(${x * dir * 100}%)` }))
  if (!a) return finishSlide()
  slideScrimAnim = playSamples(scrim, slideSamples, (x) => ({ opacity: String(Math.min(1, Math.max(0, 1 + x))) }))
  slideAnim = a
  slidePanel = panel
  slideScrim = scrim
  a.onfinish = () => {
    if (slideAnim !== a) return
    slideAnim = slideScrimAnim = null
    finishSlide()
  }
}

// AnchoredDraggableDefaults: settles at the nearer anchor (positionalThreshold 50%) unless released faster
// than 125dp/s, which goes the way of the fling
const FLING_VELOCITY = 125
// x positions are along the reading direction (clientX times railDir)
let drag: { id: number; x: number; y: number; startX: number; width: number; active: boolean; samples: { t: number; x: number }[] } | null = null
let suppressClick = false

function onPanelPointerDown(e: PointerEvent) {
  if (!props.hideOnCollapse || e.button !== 0) return
  railDir = isRtl(e.currentTarget as Element) ? -1 : 1
  const x = e.clientX * railDir
  drag = { id: e.pointerId, x, y: e.clientY, startX: 0, width: 1, active: false, samples: [{ t: e.timeStamp, x }] }
}

function onPanelPointerMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  const dx = e.clientX * railDir - drag.x
  const dy = e.clientY - drag.y
  if (!drag.active) {
    if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { drag = null; return }
    if (Math.abs(dx) < 8) return
    drag.active = true
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    // Stop a running slide; the finger owns the panel from where it is
    stopSlide()
    drag.startX = panelX
    drag.width = (e.currentTarget as HTMLElement).offsetWidth || expandedWidth.value
  }
  const panel = e.currentTarget as HTMLElement
  const scrim = panel.parentElement?.querySelector<HTMLElement>('.wnr-scrim') ?? null
  if (scrim) scrim.style.transition = 'none'
  setSlide(panel, scrim, Math.min(0, Math.max(-1, drag.startX + dx / drag.width)))
  drag.samples.push({ t: e.timeStamp, x: e.clientX * railDir })
  drag.samples = drag.samples.filter((p) => e.timeStamp - p.t < 100)
}

function onPanelPointerUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  const wasActive = drag.active
  const first = drag.samples[0]!
  const lastSample = drag.samples[drag.samples.length - 1]!
  const dt = (lastSample.t - first.t) / 1000
  const velocity = dt > 0 ? (lastSample.x - first.x) / dt : 0
  const width = drag.width
  drag = null
  if (!wasActive) return
  suppressClick = true
  setTimeout(() => { suppressClick = false })
  const panel = e.currentTarget as HTMLElement
  const dismiss = Math.abs(velocity) > FLING_VELOCITY ? velocity < 0 : panelX < -0.5
  releaseVelocity = velocity / width
  if (dismiss) close()
  else slide(panel.parentElement!, 0)
}

// Belt and braces once a swipe has started: the browser must not scroll or navigate with it
function onPanelTouchMove(e: TouchEvent) {
  if (drag?.active && e.cancelable) e.preventDefault()
}

function onPanelClickCapture(e: MouseEvent) {
  if (!suppressClick) return
  e.preventDefault()
  e.stopPropagation()
}

function onPanelEnter(el: Element, done: () => void) {
  // The panel's own labels (the inline rail isn't there with hideOnCollapse)
  measureLabels(el)
  const panel = (el as HTMLElement).querySelector<HTMLElement>('.wnr-panel')
  const scrim = (el as HTMLElement).querySelector<HTMLElement>('.wnr-scrim')
  if (props.hideOnCollapse) {
    // Standalone modal: the items are expanded from the start (the panel's data-open), the panel slides in from
    // off-screen. Reopened mid-close: the old panel goes now
    finishSlide()
    slideAnim?.cancel()
    slideScrimAnim?.cancel()
    slideAnim = slideScrimAnim = null
    if (panel) setSlide(panel, scrim, -1)
    slide(el, 0, done)
    return
  }
  // Reopened mid-close: Vue has already dropped the closing panel, and the springs carry on from where it was
  leaveDone = null
  panelEl = panel
  scrimEl = scrim
  panelInset = panel ? inset(panel) : 0
  panelLast = collapsedWidth.value
  applyPanel()
  panelOpen.value = true
  done()
}
function onPanelLeave(el: Element, done: () => void) {
  if (props.hideOnCollapse) {
    slide(el, -1, done)
    return
  }
  leaveDone = done
  panelOpen.value = false
  checkLeave()
}

// The modal panel closes on Escape through the library's stack (a dialog or menu opened over it takes it first)
useEscapeStack(() => !!(props.modal && props.expanded), close)
const layer = useModalLayer(() => !!(props.modal && props.expanded))

onUnmounted(() => {
  slideAnim?.cancel()
  slideScrimAnim?.cancel()
  slideAnim = slideScrimAnim = null
  // A cancelled animation never finishes: unmounted while sliding out, the Transition is told it's done here, or
  // the teleported panel stays in the page
  finishSlide()
  const d = leaveDone
  leaveDone = null
  d?.()
})
useScrollLock(() => props.modal && props.expanded)
// Modal: focus moves into the panel on open, Tab stays inside, and closing returns it to the opener
const modalEl = ref<HTMLElement>()
useFocusTrap(() => modalEl.value, () => !!(props.modal && props.expanded))
</script>

<template>
  <!--
    Inline rail: stays collapsed and in-flow at all times when `modal` is true — the real
    ModalWideNavigationRail's collapsed rail is never affected by the modal panel opening,
    so this half of the template intentionally reads `railExpanded` (forced false under
    `modal`), not the raw `expanded` prop. The Teleported modal panel below is the part
    that actually reacts to `expanded` when `modal` is set.
    Its width and the items' progress are written by applyRail (never bound here, or a re-render would put
    them back); data-open only gives the first paint, before it runs, the right state.
  -->
  <nav
    v-if="!(modal && hideOnCollapse)"
    ref="railEl"
    v-bind="$attrs"
    class="m3-rail flex h-full flex-col overflow-x-clip bg-surface [--m3-content-color:var(--color-on-surface)]"
    :class="[
      wide ? 'm3-rail-wide' : 'm3-rail-classic',
      divider && 'border-e border-outline-variant',
      safeArea ? 'm3-rail-safe ps-(--m3-safe-start) pt-(--m3-safe-top) pb-(--m3-safe-bottom)' : '',
    ]"
    :data-open="railExpanded || undefined"
    :style="railColorStyle"
  >
    <div class="flex min-h-0 flex-1 flex-col" :class="wide && 'pt-11'">
      <!--
        Header: the menu-toggle button (#menu) over the FAB (#fab), each in its own box on the same axis as the
        items' indicators (centered on it while collapsed), start-anchored so nothing moves sideways while the rail
        widens. The box is a *minimum* (56×40): a regular or extended FAB grows it instead of overflowing it.
        Wide: WNRHeaderPadding (HeaderSpaceMinimum, 40dp) under it.
      -->
      <div v-if="$slots.menu || $slots.fab" data-rail-header class="flex shrink-0 flex-col items-start gap-2" :class="wide ? 'ps-5 pb-10' : 'px-3 pt-3 pb-2'">
        <div v-if="$slots.menu" class="flex min-h-10 min-w-14 shrink-0 items-center justify-center">
          <slot name="menu" :expanded="railExpanded" />
        </div>
        <div v-if="$slots.fab" class="flex min-h-10 min-w-14 shrink-0 items-center justify-center">
          <slot name="fab" :expanded="railExpanded" />
        </div>
      </div>

      <!-- Items: top, center (taking the free space) and bottom groups. They scroll under the header when they're
           taller than the rail, as the modal panel's do: a plus, Compose's WideNavigationRail/NavigationRail lay
           their items out in a plain column that clips. No scrollbar and no change while they fit. Room for the
           focus ring (3px at 2px offset) of an indicator touching the top or bottom, which the scroller would clip
           otherwise: -mt-2 pt-2 at the top, pb-2 inside at the bottom. A negative bottom margin would hang 8px below
           the rail and make a full-height rail's page scroll -->
      <div data-rail-scroll class="scrollbar-none -mt-2 min-h-0 flex-1 overflow-y-auto pt-2 pb-2">
        <div class="m3-rail-gap flex min-h-full flex-col" :class="!wide && 'py-3'">
          <div v-for="g in groups" :key="g.key" class="m3-rail-gap flex flex-col" :class="g.cls" :data-rail-section="g.key">
            <MRailItem
              v-for="item in g.items"
              :key="item.value"
              :item="item"
              :selected="item.value === modelValue"
              :label-width="labelWidths[String(item.value)] ?? 0"
              :label-max="labelMax"
              :fill-selected="fillSelected"
              @select="emit('update:modelValue', item.value)"
            />
          </div>
        </div>
      </div>
    </div>
  </nav>

  <!--
    Modal panel: ModalWideNavigationRail's expanded state. Floats above the app with its own scrim —
    `NavigationRailExpandedTokens`: ModalContainerColor = surface-container, ModalContainerElevation = Level2,
    ModalContainerShape = CornerLarge (only the far corners show: it's flush against the screen edge, like the
    collapsed rail and MNavigationDrawer). Without hideOnCollapse it grows out of the collapsed rail and shrinks back
    into it (applyPanel); with it, it slides in already expanded (data-open).
  -->
  <MPortal v-if="modal">
    <Transition :css="false" @enter="onPanelEnter" @leave="onPanelLeave">
      <div v-if="expanded" ref="modalEl" role="dialog" aria-modal="true" class="fixed inset-0" :style="{ zIndex: layer }" @wheel="containWheel">
        <div class="wnr-scrim absolute inset-0 bg-scrim/32" @click="close" />

        <nav
          class="wnr-panel m3-rail fixed inset-y-0 start-0 z-10 flex flex-col overflow-hidden rounded-e-lg bg-surface-container shadow-elevation-2 [--m3-content-color:var(--color-on-surface)]"
          :class="[
            wide ? 'm3-rail-wide' : 'm3-rail-classic',
            hideOnCollapse ? 'touch-pan-y' : '',
            safeArea ? 'ps-(--m3-safe-start) pt-(--m3-safe-top) pb-(--m3-safe-bottom)' : '',
          ]"
          :data-open="hideOnCollapse || undefined"
          :style="[modalColorStyle, hideOnCollapse ? { width: px(expandedWidth, safeArea) } : {}]"
          @pointerdown="onPanelPointerDown"
          @pointermove="onPanelPointerMove"
          @pointerup="onPanelPointerUp"
          @pointercancel="onPanelPointerUp"
          @touchmove="onPanelTouchMove"
          @click.capture="onPanelClickCapture"
        >
          <div class="flex min-h-0 flex-1 flex-col" :class="wide && 'pt-11'">
            <div v-if="$slots.menu || $slots.fab" data-rail-header class="flex shrink-0 flex-col items-start gap-2" :class="wide ? 'ps-5 pb-10' : 'px-3 pt-3 pb-2'">
              <div v-if="$slots.menu" class="flex min-h-10 min-w-14 shrink-0 items-center justify-center">
                <slot name="menu" :expanded="true" />
              </div>
              <div v-if="$slots.fab" class="flex min-h-10 min-w-14 shrink-0 items-center justify-center">
                <slot name="fab" :expanded="true" />
              </div>
            </div>

            <!-- touch-action stops at the nearest scroll container, so this one needs pan-y of its own or a
                 finger landing on an item lets the browser take the horizontal swipe -->
            <div class="scrollbar-none min-h-0 flex-1 overflow-y-auto" :class="{ 'touch-pan-y': hideOnCollapse }">
              <div class="m3-rail-gap flex min-h-full flex-col" :class="!wide && 'py-3'">
                <div v-for="g in groups" :key="g.key" class="m3-rail-gap flex flex-col" :class="g.cls" :data-rail-section="g.key">
                  <MRailItem
                    v-for="item in g.items"
                    :key="item.value"
                    :item="item"
                    :selected="item.value === modelValue"
                    :label-width="labelWidths[String(item.value)] ?? 0"
                    :label-max="labelMax"
                    :fill-selected="fillSelected"
                    @select="selectModal(item)"
                  />
                </div>
              </div>
            </div>
          </div>
        </nav>
      </div>
    </Transition>
  </MPortal>
</template>

<style>
/*
 * The items' progress (see _MRailItem.vue), written inline once per frame; these are the resting values for the
 * first paint. Per variant: the items' start inset, the under-icon label's box, the indicator's top, the item height
 * and the space between items.
 * Wide (WideNavigationRail.kt): items 20dp in (WNRItemHorizontalPadding), the indicator at the item's top; an item
 * is 64dp tall collapsed (TopIconItemMinHeight; its content is 52dp) and 56dp expanded (a 56dp indicator over the
 * 48dp a11y minimum), with ItemVerticalSpace (4dp) between items collapsed and none expanded.
 * Classic: the rail's previous metrics, a constant 64px row with 4px between rows.
 */
.m3-rail {
  --rp: 0;
  --rta: 1;
  --rsa: 0;
  --rail-safe: 0px;
  width: calc(var(--rail-cw) + var(--rail-safe));
}
.m3-rail[data-open] {
  --rp: 1;
  --rta: 0;
  --rsa: 1;
  width: calc(220px + var(--rail-safe));
}
.m3-rail-safe {
  --rail-safe: var(--m3-safe-start, 0px);
}
.m3-rail-wide {
  --rail-cw: 96px;
  --rail-ix: 20px;
  --rail-tlw: 96px;
  --rail-it: 0px;
  --rh: max(calc(64px - 16px * var(--rp)), calc(52px + 4px * var(--rp)));
  --rail-gap: calc(4px * max(0, 1 - var(--rp)));
}
.m3-rail-classic {
  --rail-cw: 80px;
  --rail-ix: 12px;
  --rail-tlw: 56px;
  --rail-it: calc(6px - 2px * var(--rp));
  --rh: 64px;
  --rail-gap: 4px;
}
.m3-rail-gap {
  gap: var(--rail-gap);
}
</style>

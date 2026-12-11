<script setup lang="ts">
/**
 * A container for grouping icon buttons and actions — docked to an edge or floating as a rounded pill,
 * horizontal or vertical, with an optional paired FAB. A floating toolbar collapses (`v-model:expanded`): with a
 * FAB, into the FAB, which grows to 80px; without one, to its center (the default slot), closing `#leading` and
 * `#trailing`. `collapseOnScroll` does it as the content scrolls; `hideOnScroll` slides the whole toolbar off an edge
 * instead (Compose's exitAlwaysScrollBehavior). Icon buttons inside take the toolbar's content color, as Compose's
 * LocalContentColor provider gives them.
 *
 * @slot fab A FAB rendered alongside the toolbar body, positioned by fabPosition. The toolbar sizes an MFab in it
 * @slot default Toolbar items — typically MIconButton/MButton, separated with MDivider. With #leading or #trailing,
 *   the center, which stays when a floating toolbar without a FAB collapses
 * @slot leading Items before the center, hidden when a floating toolbar without a FAB collapses
 * @slot trailing Items after the center, hidden when a floating toolbar without a FAB collapses
 * @event update:expanded The toolbar collapsed or expanded on scroll (`collapseOnScroll`)
 */
import { computed, onMounted, onUnmounted, onUpdated, ref, useSlots, watch } from 'vue'
import { motionSprings, shouldReduceMotion } from '../composables/motion'
import { DEFAULT_EFFECTS, useSpring } from '../composables/_useSpring'
import { isRtl } from '../composables/_rtl'
import { onToolbarKey } from '../composables/_toolbarKeys'
import MToolbarFab from './_MToolbarFab.vue'

const props = withDefaults(defineProps<{
  /**
   * Docked (edge-attached, full width/height: M3's docked toolbar, Compose's `FlexibleBottomAppBar`) or floating
   * (rounded pill: Compose's `HorizontalFloatingToolbar` / `VerticalFloatingToolbar`)
   */
  variant?: 'docked' | 'floating'
  /** Layout direction */
  orientation?: 'horizontal' | 'vertical'
  /**
   * Background color scheme: `surface` is M3's standard toolbar (surfaceContainer), `primary` the vibrant one
   * (primaryContainer); `secondary` and `tertiary` are extras, not in M3
   */
  color?: 'surface' | 'primary' | 'secondary' | 'tertiary'
  /** Where the #fab slot renders relative to the toolbar body */
  fabPosition?: 'start' | 'end' | 'none'
  /**
   * Item alignment along the main axis. Default `between` for a docked toolbar, Compose's default arrangement
   * (`FlexibleHorizontalArrangement`, SpaceBetween), and `center` for a floating one. `fixed` is the docked one's
   * other arrangement: centered, 32px between the items' 48px boxes, so 40px between icon buttons
   * (`FlexibleFixedHorizontalArrangement`). `start` and `end` are extras
   */
  align?: 'start' | 'center' | 'end' | 'between' | 'fixed'
  /**
   * Draw a divider line along a docked toolbar's inner edge (the look before 2.0.0; M3's docked toolbar has none).
   * Default `false`
   */
  divider?: boolean
  /**
   * Pad a horizontal docked toolbar by the bottom and side safe areas (gesture bar, notch), as Compose's
   * `windowInsets` does, for one that sits at the bottom of the screen. Default `false`
   */
  safeArea?: boolean
  /**
   * Collapse a floating toolbar as the content scrolls down and expand it as it scrolls back up (40px each way):
   * `true` follows the window, or pass the scrolling element (or a CSS selector for it). Off by default
   */
  // `object`: Vue's compiler drops the DOM type HTMLElement from the runtime check, which then rejected an element
  collapseOnScroll?: boolean | string | HTMLElement | object | null
  /**
   * Slide the whole toolbar off `hideDirection`'s edge as the content scrolls down, following it pixel for pixel,
   * and back as it scrolls up; when the scroll stops it finishes showing or hiding, whichever is nearer (Compose's
   * exitAlwaysScrollBehavior). `true` follows the window, or pass the scrolling element (or a CSS selector for
   * it); with collapseOnScroll too, both follow collapseOnScroll's. Off by default
   */
  // `object`: Vue's compiler drops the DOM type HTMLElement from the runtime check, which then rejected an element
  hideOnScroll?: boolean | string | HTMLElement | object | null
  /**
   * Which edge hideOnScroll slides it off: the window's, or the nearest ancestor that clips it. Default
   * `'bottom'`; `start` / `end` follow the page direction
   */
  hideDirection?: 'bottom' | 'top' | 'start' | 'end'
}>(), {
  variant: 'docked',
  orientation: 'horizontal',
  color: 'surface',
  fabPosition: 'none',
  align: undefined,
  divider: false,
  safeArea: false,
  collapseOnScroll: false,
  hideOnScroll: false,
  hideDirection: 'bottom',
})

/** A floating toolbar's state: collapsed, it shows only the FAB, or only its center without one. Default `true` */
const expanded = defineModel<boolean>('expanded', { default: true })

const slots = useSlots()

const colorClasses = computed(() => {
  const map: Record<string, string> = {
    surface: 'bg-surface-container text-on-surface',
    primary: 'bg-primary-container text-on-primary-container',
    secondary: 'bg-secondary-container text-on-secondary-container',
    tertiary: 'bg-tertiary-container text-on-tertiary-container',
  }
  return map[props.color] ?? map.surface
})

const align = computed(() => props.align ?? (props.variant === 'floating' ? 'center' : 'between'))
const alignClass = computed(() => {
  const map: Record<string, string> = {
    start: 'justify-start',
    center: 'justify-center',
    end: 'justify-end',
    between: 'justify-between',
    fixed: 'justify-center',
  }
  return map[align.value] ?? 'justify-center'
})

// Space between items: none, as Compose's toolbars lay their content out in plain Rows/Columns (its icon buttons
// are 48dp apart through their minimum interactive size, and so are MIconButtons); 32dp with align="fixed"
// (FlexibleFixedHorizontalArrangement's spacedBy(DockedToolbarTokens.ContainerMaxSpacing))
const gapClass = computed(() => (align.value === 'fixed' ? 'gap-8' : ''))
const isVertical = computed(() => props.orientation === 'vertical')
const floating = computed(() => props.variant === 'floating')
const hasFab = computed(() => !!slots.fab && props.fabPosition !== 'none')
// A floating toolbar with a FAB collapses into it; one without, to its center
const fabMode = computed(() => floating.value && hasFab.value)
const sections = computed(() => !!(slots.leading || slots.trailing))
const collapsible = computed(() => floating.value && (hasFab.value || sections.value))
// The standard floating toolbar's FAB is PrimaryContainer, the vibrant one's TertiaryContainer
const fabColor = computed(() => (props.color === 'surface' ? 'primary' : 'tertiary'))
// What a collapsed toolbar hides is out of reach for keyboard and assistive technology
// Keyboard focus inside (focus-visible) stands in for Compose's touch exploration check: while it's there the toolbar
// shows expanded whatever `expanded` says, without changing it, and scrolling leaves it alone. Escape is our stand-in
// for its custom "Collapse" accessibility action (forceCollapse), until focus leaves.
const focusInside = ref(false)
const forceCollapse = ref(false)
const open = computed(() => !forceCollapse.value && (focusInside.value || expanded.value))
const hidden = computed(() => collapsible.value && !open.value)

// ── Collapse: one spring (FloatingToolbarDefaults.animationSpec = Expressive FastSpatial) for the progress, in a
// rAF loop that writes sizes (layout, so not a Web Animation). Like Compose: with a FAB, the toolbar keeps its
// footprint and clips toward the FAB, which grows from 56 to 80dp; without, #leading/#trailing shrink toward the
// center. Settled expanded, every size is left to the layout (style cleared), so content changes reflow normally.
const FAB_MIN = 56
const FAB_MAX = 80
const region = ref<HTMLElement>()
const body = ref<HTMLElement>()
const inner = ref<HTMLElement>()
const fabBox = ref<HTMLElement>()
const leadClip = ref<HTMLElement>()
const leadInner = ref<HTMLElement>()
const trailClip = ref<HTMLElement>()
const trailInner = ref<HTMLElement>()
const shadow = ref<HTMLElement>()

let progress = open.value ? 1 : 0
let velocity = 0
let raf = 0
let last = 0
let full = 0
let lead = 0
let trail = 0
const reduceMotion = () => shouldReduceMotion()
const size = () => (isVertical.value ? 'height' : 'width')
const measure = (el?: HTMLElement) => (el ? (isVertical.value ? el.offsetHeight : el.offsetWidth) : 0)

function write() {
  const settled = !raf
  const p = Math.max(0, progress)
  const axis = size()
  const done = settled && progress === 1
  if (fabMode.value) {
    if (region.value) region.value.style[axis] = done ? '' : `${full}px`
    if (body.value) body.value.style[axis] = done ? '' : `${full * p}px`
    // The pill's elevation, Level1 expanded to Level0 collapsed, follows the progress (Compose lerps the shadow
    // elevation by expandedProgress): a shadow layer behind the pill, sized with it, fading
    if (shadow.value) {
      shadow.value.style[axis] = done ? '' : `${full * p}px`
      shadow.value.style.opacity = done ? '' : `${Math.min(1, p)}`
    }
    const fab = Math.max(0, FAB_MIN + (FAB_MAX - FAB_MIN) * (1 - progress))
    if (fabBox.value) {
      fabBox.value.style.width = `${fab}px`
      fabBox.value.style.height = `${fab}px`
    }
  } else if (floating.value) {
    if (leadClip.value) leadClip.value.style[axis] = done ? '' : `${lead * p}px`
    if (trailClip.value) trailClip.value.style[axis] = done ? '' : `${trail * p}px`
  }
}

function frame(now: number) {
  let dt = Math.min((now - last) / 1000, 1 / 30)
  last = now
  const { stiffness: k, dampingRatio } = motionSprings.expressive.fastSpatial
  const c = 2 * dampingRatio * Math.sqrt(k)
  const target = open.value ? 1 : 0
  while (dt > 0) {
    const h = Math.min(dt, 0.004)
    dt -= h
    velocity += (-k * (progress - target) - c * velocity) * h
    progress += velocity * h
  }
  if (Math.abs(progress - target) < 0.001 && Math.abs(velocity) < 0.01) {
    progress = target
    velocity = 0
    raf = 0
  } else raf = requestAnimationFrame(frame)
  write()
}

function animate() {
  // Natural sizes, read while every size is still the layout's (expanded) or from the unclipped inner content
  full = measure(inner.value)
  lead = measure(leadInner.value)
  trail = measure(trailInner.value)
  if (!collapsible.value || reduceMotion()) {
    cancelAnimationFrame(raf)
    raf = 0
    progress = open.value ? 1 : 0
    velocity = 0
    write()
    return
  }
  if (!raf) {
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }
}

watch(open, animate)
onMounted(() => {
  full = measure(inner.value)
  lead = measure(leadInner.value)
  trail = measure(trailInner.value)
  write()
})

// ── Balanced padding (Compose's minimumInteractiveBalancedPadding, on the center of a toolbar without a FAB): while
// neither #leading nor #trailing shows, the center gets extra room so the gap from the pill's edge to the first
// item's visible box matches the gap above it. Items take 48px through their minimum interactive margin, so a wide
// icon button (52x40) sits 4px below the top but 0px from the side. Read off the elements that carry that margin
// (Compose's MinimumInteractiveTop/LeftAlignmentLine, merged with min), sprung in and out on DefaultEffects.
const center = ref<HTMLElement>()
let balance = 0
const balanceTarget = () => (floating.value && !fabMode.value && !(open.value && sections.value) ? 100 : 0)
useSpring(() => [balanceTarget()], ([v]) => { balance = v! / 100; writeBalance() }, DEFAULT_EFFECTS)

function writeBalance() {
  const el = sections.value ? center.value : body.value
  if (!el || fabMode.value || !floating.value) return
  // The body's own 8px padding (p-2) stays under the extra
  const base = sections.value ? 0 : 8
  let dx = 0
  let dy = 0
  if (balance > 0) {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    const left = r.left + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0)
    const right = r.right - (parseFloat(cs.borderRightWidth) || 0) - (parseFloat(cs.paddingRight) || 0)
    const top = r.top + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0)
    const rtl = isRtl(el)
    let h = Infinity
    let v = Infinity
    for (const item of el.querySelectorAll<HTMLElement>('.m3-min-interactive, .m3-min-interactive-block')) {
      const b = item.getBoundingClientRect()
      h = Math.min(h, Math.max(0, rtl ? right - b.right : b.left - left))
      v = Math.min(v, Math.max(0, b.top - top))
    }
    if (h !== Infinity) {
      dx = Math.max(0, (v - h) * 2) * balance
      dy = Math.max(0, (h - v) * 2) * balance
    }
  }
  el.style.padding = dx || dy ? `${base + dy / 2}px ${base + dx / 2}px` : ''
}
onMounted(writeBalance)
onUpdated(writeBalance)
// A re-render (new items) may change the natural sizes: a collapsed toolbar keeps the new ones
onUpdated(() => {
  if (raf || progress === 1) return
  full = measure(inner.value)
  lead = measure(leadInner.value)
  trail = measure(trailInner.value)
  write()
})

// ── collapseOnScroll: Compose's floatingToolbarVerticalNestedScroll. The content's offset (minus the scroll
// position) is compared with a threshold 40dp behind the last switch, so small back-and-forth scrolls don't flicker.
const SCROLL_THRESHOLD = 40
let scroller: HTMLElement | Window | null = null
let lastTop = 0
let threshold = 0
const scrollTop = () => (!scroller ? 0 : scroller === window ? window.scrollY : (scroller as HTMLElement).scrollTop)
const resetThreshold = () => (threshold = -lastTop + (expanded.value ? -SCROLL_THRESHOLD : SCROLL_THRESHOLD))

function onScroll() {
  const top = scrollTop()
  const delta = lastTop - top
  lastTop = top
  // Keyboard focus inside keeps it in view and open (Compose drops the scroll behavior under TalkBack)
  if (focusInside.value) return
  if (props.hideOnScroll) followScroll(delta)
  if (!props.collapseOnScroll) return
  const offset = -top
  if (delta < 0 && offset <= threshold) {
    threshold = offset + SCROLL_THRESHOLD
    expanded.value = false
  } else if (delta > 0 && offset >= threshold) {
    threshold = offset - SCROLL_THRESHOLD
    expanded.value = true
  }
}

function attachScroll() {
  scroller?.removeEventListener('scroll', onScroll)
  scroller = null
  const target = props.collapseOnScroll || props.hideOnScroll
  if (!target || typeof window === 'undefined') return
  scroller = target === true ? window : typeof target === 'string' ? document.querySelector<HTMLElement>(target) : (target as HTMLElement)
  if (!scroller) return
  scroller.addEventListener('scroll', onScroll, { passive: true })
  lastTop = scrollTop()
  resetThreshold()
}

onMounted(() => {
  attachScroll()
  watch(() => [props.collapseOnScroll, props.hideOnScroll], attachScroll)
  watch(() => [props.hideOnScroll, props.hideDirection], () => { clearTimeout(settleTimer); exit.value = 0; exitSpring.snap() })
  // Expanded or collapsed some other way (the FAB): scrolling switches it again from here
  watch(expanded, resetThreshold)
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  clearTimeout(settleTimer)
  scroller?.removeEventListener('scroll', onScroll)
})

// ── hideOnScroll: Compose's ExitAlwaysFloatingToolbarScrollBehavior. The offset (0 shown, -limit gone, the limit
// being how far the toolbar is from the edge plus its own size) follows the scroll; once the scroll stops (Compose:
// the fling ends) it settles to the nearer end on DefaultEffects.
const root = ref<HTMLElement>()
const exit = ref(0)
let exitLimit = 0
let settleTimer: ReturnType<typeof setTimeout> | undefined
const exitSpring = useSpring(() => [exit.value], ([v]) => writeExit(v!), DEFAULT_EFFECTS)

function writeExit(v: number) {
  const el = root.value
  if (!el) return
  if (Math.abs(v) < 0.01) {
    el.style.transform = ''
    return
  }
  const d = props.hideDirection
  el.style.transform = d === 'bottom' ? `translateY(${-v}px)`
    : d === 'top' ? `translateY(${v}px)`
      : `translateX(calc(var(--m3-dir, 1) * ${d === 'start' ? v : -v}px))`
}

// Compose: "Make sure that an offscreen toolbar is not keyboard focusable" (focusProperties canFocus = false unless
// the offset is 0)
const offscreen = computed(() => exit.value !== 0)

// The box it slides out of: the nearest ancestor that clips along that axis, else the window
function clipRect(el: HTMLElement) {
  const x = props.hideDirection === 'start' || props.hideDirection === 'end'
  if (getComputedStyle(el).position !== 'fixed') {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (/auto|scroll|hidden|clip/.test(x ? cs.overflowX : cs.overflowY)) return p.getBoundingClientRect()
    }
  }
  return { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight }
}

function measureExit(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const c = clipRect(el)
  const v = Math.abs(exit.value)
  const rtl = isRtl(el)
  // Where the toolbar would be without the current offset, then its distance past the edge
  switch (props.hideDirection) {
    case 'top': return r.bottom + v - c.top
    case 'bottom': return c.bottom - (r.top - v)
    case 'start': return rtl ? c.right - (r.left - v) : r.right + v - c.left
    default: return rtl ? r.right + v - c.left : c.right - (r.left - v)
  }
}

function followScroll(delta: number) {
  const el = root.value
  if (!el || !delta) return
  exitLimit = Math.max(0, measureExit(el))
  exit.value = Math.min(0, Math.max(-exitLimit, exit.value + delta))
  exitSpring.snap()
  clearTimeout(settleTimer)
  settleTimer = setTimeout(settleExit, 150)
}

function settleExit() {
  if (exit.value < 0 && exit.value > -exitLimit) exit.value = -exit.value / exitLimit < 0.5 ? 0 : -exitLimit
}

// Keyboard focus coming in shows it expanded; while it stays inside, scrolling leaves it alone
function onFocusIn(e: FocusEvent) {
  let visible = true
  try { visible = (e.target as HTMLElement).matches(':focus-visible') } catch { /* no :focus-visible support */ }
  if (!visible) return
  focusInside.value = true
  clearTimeout(settleTimer)
}
function onFocusOut(e: FocusEvent) {
  if (root.value?.contains(e.relatedTarget as Node | null)) return
  focusInside.value = false
  forceCollapse.value = false
}
// Escape: the "Collapse" action. Focus on something that closes moves to what stays (the FAB, or the center)
// WAI-ARIA toolbar keys (shared with MContextualToolbar): arrows along the bar move between its controls, Home/End
// to the ends; a control that uses arrows itself (a slider, a spin button, a text field) keeps them
const OWN_ARROWS = '[role="slider"], [role="spinbutton"], [role="combobox"], [role="listbox"], [role="tablist"], [role="radiogroup"], [role="menu"]'
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') {
    if (!(e.target as Element | null)?.closest?.(OWN_ARROWS) && onToolbarKey(e, root.value, isVertical.value)) e.preventDefault()
    return
  }
  if (!focusInside.value || !collapsible.value || !open.value) return
  e.preventDefault()
  e.stopPropagation()
  const active = document.activeElement as HTMLElement | null
  forceCollapse.value = true
  const keep = fabMode.value ? fabBox.value : center.value
  if (active && keep && !keep.contains(active)) {
    keep.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')?.focus()
  }
}

// Starting sizes for the server render and the first paint, set once (the loop writes them from then on)
const startCollapsed = !expanded.value
// Strings, which compare equal from one render to the next, so a re-render never patches them back over what the
// loop wrote (an object literal would be a new one each time)
const fabStart = `width: ${startCollapsed ? FAB_MAX : FAB_MIN}px; height: ${startCollapsed ? FAB_MAX : FAB_MIN}px`
const clipStart = startCollapsed ? `${props.orientation === 'vertical' ? 'height' : 'width'}: 0px` : undefined
const shadowStart = startCollapsed ? `${clipStart}; opacity: 0` : undefined
</script>

<template>
  <div
    ref="root"
    role="toolbar"
    :aria-orientation="isVertical ? 'vertical' : 'horizontal'"
    class="flex items-center gap-2 [--m3-content-color:currentColor]"
    :class="[
      isVertical ? 'flex-col' : 'flex-row',
      fabMode ? (isVertical ? 'min-w-20 max-h-full' : 'min-h-20 max-w-full') : '',
    ]"
    :inert="offscreen || undefined"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @keydown="onKeydown"
  >
    <!-- FAB start -->
    <div v-if="hasFab && fabPosition === 'start'" class="relative size-14 shrink-0">
      <div ref="fabBox" class="absolute" :class="isVertical ? 'top-0 left-1/2 -translate-x-1/2' : 'start-0 top-1/2 -translate-y-1/2'" :style="fabStart">
        <MToolbarFab :color="fabColor"><slot name="fab" /></MToolbarFab>
      </div>
    </div>

    <!-- Floating with a FAB: the pill clips toward the FAB inside a region that keeps the toolbar's footprint.
         Too long for the room left, the region shrinks and the pill scrolls (Compose's horizontalScroll /
         verticalScroll on the toolbar's Row / Column) -->
    <div
      v-if="fabMode"
      ref="region"
      class="relative flex"
      :class="[isVertical ? 'min-h-0 flex-col' : 'min-w-0 flex-row', fabPosition === 'end' ? 'justify-end' : 'justify-start']"
    >
      <!-- The pill's shadow, a layer of its own so it can fade with the collapse -->
      <div
        ref="shadow"
        aria-hidden="true"
        data-toolbar-shadow
        class="pointer-events-none absolute rounded-full shadow-elevation-1"
        :class="isVertical ? ['inset-x-0', fabPosition === 'end' ? 'bottom-0' : 'top-0', 'h-full max-h-full'] : ['inset-y-0', fabPosition === 'end' ? 'end-0' : 'start-0', 'w-full max-w-full']"
        :style="shadowStart"
      />
      <div
        ref="body"
        class="relative scrollbar-none rounded-full"
        :class="[isVertical ? 'max-h-full w-16 overflow-y-auto overflow-x-hidden' : 'h-16 max-w-full overflow-x-auto overflow-y-hidden', colorClasses]"
        :style="clipStart"
        :inert="hidden || undefined"
      >
        <div
          ref="inner"
          class="flex shrink-0 items-center"
          :class="[isVertical ? 'h-max w-16 flex-col py-2' : 'h-16 w-max flex-row px-2', alignClass, gapClass]"
        >
          <slot name="leading" />
          <slot />
          <slot name="trailing" />
        </div>
      </div>
    </div>

    <!-- Toolbar body -->
    <div
      v-else
      ref="body"
      class="flex items-center"
      :class="[
        sections ? '' : gapClass,
        isVertical ? 'flex-col' : 'flex-row',
        isVertical ? (floating ? 'p-2 min-w-16' : 'py-4 w-16')
          : floating ? 'p-2 min-h-16'
            : safeArea ? 'h-[calc(4rem+var(--m3-safe-bottom))] pb-(--m3-safe-bottom) ps-[calc(1rem+var(--m3-safe-start))] pe-[calc(1rem+var(--m3-safe-end))]'
              : 'px-4 h-16',
        alignClass,
        colorClasses,
        floating ? 'rounded-full' : '',
        floating && hasFab ? 'shadow-elevation-1' : '',
        variant === 'docked' ? (isVertical ? 'h-full' : 'w-full') : '',
        variant === 'docked' && divider ? (isVertical ? 'border-e border-outline-variant' : 'border-t border-outline-variant') : '',
      ]"
    >
      <template v-if="sections">
        <!-- Each side closes toward the center: its content is anchored to the center-facing edge -->
        <div
          v-if="$slots.leading"
          ref="leadClip"
          class="flex shrink-0 overflow-hidden"
          :class="isVertical ? 'flex-col justify-end' : 'flex-row justify-end'"
          :style="floating ? clipStart : undefined"
          :inert="hidden || undefined"
        >
          <div ref="leadInner" class="flex shrink-0 items-center" :class="[gapClass, isVertical ? 'flex-col' : 'flex-row']">
            <slot name="leading" />
          </div>
        </div>
        <div ref="center" data-toolbar-center class="flex items-center" :class="[gapClass, isVertical ? 'flex-col' : 'flex-row']">
          <slot />
        </div>
        <div
          v-if="$slots.trailing"
          ref="trailClip"
          class="flex shrink-0 overflow-hidden"
          :class="isVertical ? 'flex-col justify-start' : 'flex-row justify-start'"
          :style="floating ? clipStart : undefined"
          :inert="hidden || undefined"
        >
          <div ref="trailInner" class="flex shrink-0 items-center" :class="[gapClass, isVertical ? 'flex-col' : 'flex-row']">
            <slot name="trailing" />
          </div>
        </div>
      </template>
      <slot v-else />
    </div>

    <!-- FAB end -->
    <div v-if="hasFab && fabPosition === 'end'" class="relative size-14 shrink-0">
      <div ref="fabBox" class="absolute" :class="isVertical ? 'bottom-0 left-1/2 -translate-x-1/2' : 'end-0 top-1/2 -translate-y-1/2'" :style="fabStart">
        <MToolbarFab :color="fabColor"><slot name="fab" /></MToolbarFab>
      </div>
    </div>
  </div>
</template>

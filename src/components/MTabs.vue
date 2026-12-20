<script lang="ts">
/** A tab of `MTabs`. Give it a `label`, or an `ariaLabel` for an icon-only tab (Compose's `PrimaryIconTabs` sample). */
export type TabItem = {
  value: string | number
  /** Icon name (Material Symbols) */
  icon?: string
  disabled?: boolean
  /** Number shown in a badge on the label (on the icon of an icon-only tab); 0 hides it */
  badge?: number
  /** A small dot badge instead of a number */
  badgeDot?: boolean
  /** Past this the badge reads "max+" (default: MBadge's, app-wide with `defaults.MBadge.max`) */
  badgeMax?: number
  /** The tab element's id (default: generated), for a panel's `aria-labelledby` */
  id?: string
  /** Id of the panel this tab shows, set as `aria-controls` */
  panelId?: string
} & (
  | { label: string; /** Accessible name instead of the label */ ariaLabel?: string }
  | { label?: undefined; /** Accessible name of an icon-only tab, also shown as its tooltip */ ariaLabel: string }
)
</script>

<script setup lang="ts">
/**
 * Switches between different views or content sections. The indicator animates via two independent springs
 * (offset and width), not a CSS transition — see the component source for details. The row is a WAI-ARIA tablist:
 * one tab in the Tab order, the arrow keys (and Home/End) move between tabs, Enter or Space picks one.
 *
 * @slot indicator A custom indicator instead of the bar, as Compose TabRow's `indicator` with
 *   `Modifier.tabIndicatorOffset`: drawn over the row in a box that covers the selected tab (its full width and height)
 *   and moves and resizes on the same springs. Receives `{ index, tab }` of the selected tab.
 * @slot tab Custom content for each tab instead of its icon and label (Compose's `FancyTab` sample), inside the tab,
 *   which keeps its click, keys, state layer and ripple. Receives `{ tab, index, selected }`.
 * @event update:modelValue Emitted with the value of the tab you picked.
 * @event update:tabs With `reorderable`: the tabs in their new order (v-model:tabs)
 * @event reorder With `reorderable`: emitted alongside update:tabs with the source and destination indices
 */
import { computed, nextTick, onMounted, onUnmounted, onUpdated, ref, useId, watch } from 'vue'
import { watchUnique } from '../composables/_devWarn'
import { shouldReduceMotion } from '../composables/motion'
import MIcon from './MIcon.vue'
import MBadge from './MBadge.vue'
import { isRtl, logicalKey } from '../composables/_rtl'
import { vRipple } from '../directives/vRipple'
import { vTooltip } from '../directives/vTooltip'
import { useReorder } from '../composables/_useReorder'
import { useLocale } from '../composables/useLocale'

type Tab = TabItem

const props = withDefaults(defineProps<{
  /** Active tab value (v-model) */
  modelValue: string | number
  /** Tab definitions (see `TabItem`) */
  tabs: Tab[]
  /**
   * Primary (Compose's `PrimaryTabRow`): a short indicator as wide as the tab's content, with a stretch animation.
   * Secondary (`SecondaryTabRow`): an indicator as wide as the whole tab.
   */
  variant?: 'primary' | 'secondary'
  /** Fixed (default, M3 `TabRow`): tabs evenly share the available width, no scrolling — use for 2-5 tabs. Scrollable (M3 `ScrollableTabRow`): tabs keep their natural width (at least 90px) and the row scrolls horizontally when they overflow — use for many tabs. */
  scrollable?: boolean
  /**
   * Where a tab's icon goes: `top`, stacked above the label in a 64px tab (Compose's `Tab`), or `leading`,
   * beside the label in a 48px tab (Compose's `LeadingIconTab`). Defaults to `top` for primary tabs and
   * `leading` for secondary ones.
   */
  iconPosition?: 'top' | 'leading'
  /** Space before the first and after the last tab of a scrollable row, in px (Compose's `edgePadding`, 52dp by default) */
  edgePadding?: number
  /** The 1px divider under the row (Compose's `divider`, a `HorizontalDivider`) */
  divider?: boolean
  /** Narrowest a tab of a scrollable row gets, whatever its content, in px (Compose's `minTabWidth`, `ScrollableTabRowMinTabWidth` = 90dp) */
  minTabWidth?: number
  /**
   * Lets the user drag tabs into a new order (a long press first on touch) or move the focused one with
   * Ctrl+Shift and the arrow keys, Home or End. Bind `v-model:tabs` to keep the order; disabled tabs can't be picked up
   */
  reorderable?: boolean
}>(), { variant: 'primary', scrollable: false, edgePadding: 52, divider: true, minTabWidth: 90, reorderable: false })

const leading = computed(() => (props.iconPosition ?? (props.variant === 'primary' ? 'top' : 'leading')) === 'leading')

const emit = defineEmits<{
  'update:modelValue': [string | number]
  'update:tabs': [Tab[]]
  reorder: [{ from: number; to: number; tabs: Tab[] }]
}>()
const t = useLocale()
const slots = defineSlots<{
  indicator?: (props: { index: number; tab: Tab | undefined }) => unknown
  tab?: (props: { tab: Tab; index: number; selected: boolean }) => unknown
}>()
const selectedIndex = computed(() => props.tabs.findIndex((t) => t.value === props.modelValue))

const tabEls = ref<HTMLElement[]>([])
const rowEl = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const indicatorEl = ref<HTMLElement | null>(null)
const indicatorLeft = ref(0)
const indicatorWidth = ref(0)

function getTabRect(index: number) {
  const el = tabEls.value[index]
  if (!el) return null
  return { left: el.offsetLeft, width: el.offsetWidth }
}

// Ported from androidx.compose.material3.TabRow's TabIndicatorOffsetNode: the
// offset and width are two *independent* springs (same spec for both — M3's
// DefaultSpatial motion token: dampingRatio 0.9, stiffness 700), not a single
// choreographed "stretch then snap". The stretch look emerges on its own
// from the two springs covering different distances under identical
// physics, and retargeting mid-flight (rapid tab switching) stays smooth
// since velocity carries over — a real spring simulation, not a CSS
// transition, is what makes that possible.
const DAMPING = 0.9
const STIFFNESS = 700
const DAMPING_COEF = 2 * DAMPING * Math.sqrt(STIFFNESS)

let offsetPos = 0, offsetVel = 0, offsetTarget = 0
let widthPos = 0, widthVel = 0, widthTarget = 0
let rafId = 0
let lastTime = 0

function stepSpring(pos: number, vel: number, target: number, dt: number): [number, number] {
  const accel = -STIFFNESS * (pos - target) - DAMPING_COEF * vel
  const newVel = vel + accel * dt
  return [pos + newVel * dt, newVel]
}

function tick(now: number) {
  // Timed by the rAF clock alone: its first timestamp is the frame's start, often *before* the click that started
  // the animation (measured in Chrome: up to -15ms against performance.now()), and a negative step made the
  // indicator leap on the first frame. The first frame counts as one 60Hz frame instead.
  const dt = lastTime ? Math.min(Math.max((now - lastTime) / 1000, 0), 1 / 30) : 1 / 60
  lastTime = now
  ;[offsetPos, offsetVel] = stepSpring(offsetPos, offsetVel, offsetTarget, dt)
  ;[widthPos, widthVel] = stepSpring(widthPos, widthVel, widthTarget, dt)
  indicatorLeft.value = offsetPos
  indicatorWidth.value = widthPos

  const settled =
    Math.abs(offsetPos - offsetTarget) < 0.5 && Math.abs(offsetVel) < 0.5 &&
    Math.abs(widthPos - widthTarget) < 0.5 && Math.abs(widthVel) < 0.5
  if (settled) {
    offsetPos = offsetTarget; widthPos = widthTarget
    indicatorLeft.value = offsetPos; indicatorWidth.value = widthPos
    rafId = 0
    return
  }
  rafId = requestAnimationFrame(tick)
}

function ensureRaf() {
  if (rafId) return
  lastTime = 0
  rafId = requestAnimationFrame(tick)
}

// ScrollableTabRow keeps the selected tab in view: on every selection change it
// animates the row's scroll so the tab is centered, clamped to the row's ends
// (Compose's `calculateTabOffset`). Only the row scrolls, never the page, so
// no scrollIntoView.
function scrollToTab(rect: { left: number; width: number }, smooth: boolean) {
  const row = rowEl.value
  if (!props.scrollable || !row) return
  const max = row.scrollWidth - row.clientWidth
  if (max <= 0) return
  const fromLeft = Math.round(Math.min(Math.max(rect.left + rect.width / 2 - row.clientWidth / 2, 0), max))
  // Right to left, scrollLeft runs from 0 (scrolled to the right end, where the row starts) down to -max
  const left = isRtl(row) ? fromLeft - max : fromLeft
  if (Math.abs(left - row.scrollLeft) < 1) return
  const reduce = shouldReduceMotion()
  const behavior: ScrollBehavior = smooth && !reduce ? 'smooth' : 'auto'
  if (typeof row.scrollTo === 'function') row.scrollTo({ left, behavior })
  else row.scrollLeft = left
}

// The value whose tab was last brought into view: tabs that arrive after mount
// (loaded async) still get scrolled to once, without a later `:tabs` literal
// re-render pulling the row back from wherever the user scrolled it.
let shownValue: unknown = Symbol('none')

function measureTarget() {
  const idx = props.tabs.findIndex((t) => t.value === props.modelValue)
  const rect = getTabRect(idx)
  if (!rect) return null
  // PrimaryTabRow's indicator is as wide as the tab's content (tabIndicatorOffset with matchContentSize: the
  // tab's intrinsic width minus its 16dp text padding on each side, at least 24dp), centered in the tab.
  // A custom indicator gets the whole tab, as Compose's tabIndicatorOffset without matchContentSize.
  if (props.variant === 'primary' && !slots.indicator) {
    const content = tabEls.value[idx]?.querySelector<HTMLElement>('[data-tab-content]')
    const width = Math.max(Math.min(content?.offsetWidth ?? rect.width, rect.width - 32), 24)
    return { rect, offset: rect.left + (rect.width - width) / 2, width }
  }
  return { rect, offset: rect.left, width: rect.width }
}

function snapIndicator() {
  offsetPos = offsetTarget; offsetVel = 0
  widthPos = widthTarget; widthVel = 0
  indicatorLeft.value = offsetPos
  indicatorWidth.value = widthPos
}

function updateIndicator(animate = true, scroll: 'none' | 'instant' | 'smooth' = 'none') {
  nextTick(() => {
    const m = measureTarget()
    if (!m) return
    // Checked here, not when the call was made: a new `:tabs` array arriving in the same tick as the new value
    // (an inline literal re-rendered by the v-model update) queues an instant scroll after the smooth one, and
    // running it would cut the smooth scroll short, jumping the row while the indicator springs over (issue #4)
    if (scroll === 'instant' && shownValue === props.modelValue) scroll = 'none'
    if (scroll !== 'none') {
      shownValue = props.modelValue
      if (scroll === 'smooth') manualScroll = false
      scrollToTab(m.rect, scroll === 'smooth')
    }
    offsetTarget = m.offset
    widthTarget = m.width
    if (animate) ensureRaf()
    else snapIndicator()
  })
}

// Tabs can change size after mount: a Material Symbols icon is drawn as its
// ligature name ("fact_check") until the font loads, so the tab is far wider
// at first. Re-measure without animation whenever the row or a tab resizes,
// and re-center the active tab unless the user has scrolled the row by hand
// since it was last centered for them.
let manualScroll = false
function markManualScroll() { manualScroll = true }
const SCROLL_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])
function onRowKeydown(e: KeyboardEvent) { if (SCROLL_KEYS.has(e.key)) manualScroll = true }

function relayout() {
  const m = measureTarget()
  if (!m) return
  if (Math.abs(m.offset - offsetTarget) >= 0.5 || Math.abs(m.width - widthTarget) >= 0.5) {
    offsetTarget = m.offset
    widthTarget = m.width
    snapIndicator()
  }
  if (!manualScroll) scrollToTab(m.rect, false)
}

let ro: ResizeObserver | null = null
const observed = new Set<Element>()
const lastSize = new WeakMap<Element, string>()
let listenedRow: HTMLElement | null = null

function onResize(entries: ResizeObserverEntry[]) {
  let changed = false
  for (const e of entries) {
    const key = `${e.contentRect.width}x${e.contentRect.height}`
    // The first notification of every newly observed element only reports
    // its current size: ignore it, so it can't cut short a running animation.
    if (lastSize.has(e.target) && lastSize.get(e.target) !== key) changed = true
    lastSize.set(e.target, key)
  }
  if (changed) relayout()
}

function syncObserved() {
  const row = rowEl.value
  if (row !== listenedRow) {
    listenedRow?.removeEventListener('wheel', markManualScroll)
    listenedRow?.removeEventListener('touchmove', markManualScroll)
    listenedRow?.removeEventListener('keydown', onRowKeydown)
    row?.addEventListener('wheel', markManualScroll, { passive: true })
    row?.addEventListener('touchmove', markManualScroll, { passive: true })
    row?.addEventListener('keydown', onRowKeydown)
    listenedRow = row
  }
  if (!ro) return
  const want = new Set<Element>()
  if (row) want.add(row)
  // The tabs and their content: a label can change width inside a fixed tab (its font loading)
  if (contentEl.value) for (const el of contentEl.value.querySelectorAll(':scope > button, :scope > button > [data-tab-content]')) want.add(el)
  for (const el of observed) if (!want.has(el)) { ro.unobserve(el); observed.delete(el) }
  for (const el of want) if (!observed.has(el)) { ro.observe(el); observed.add(el) }
}

let mounted = false
onMounted(() => {
  mounted = true
  updateIndicator(false, 'instant')
  if (typeof ResizeObserver !== 'undefined') ro = new ResizeObserver(onResize)
  syncObserved()
  // Fallback for browsers or layouts where the font swap doesn't resize an
  // observed box (and for the first paint before the observer reports).
  document.fonts?.ready.then(() => { if (mounted) relayout() })
})
onUpdated(syncObserved)
onUnmounted(() => {
  mounted = false
  if (rafId) cancelAnimationFrame(rafId)
  ro?.disconnect(); ro = null; observed.clear()
  listenedRow?.removeEventListener('wheel', markManualScroll)
  listenedRow?.removeEventListener('touchmove', markManualScroll)
  listenedRow?.removeEventListener('keydown', onRowKeydown)
  listenedRow = null
})
watch(() => props.modelValue, () => updateIndicator(true, 'smooth'))
// Animated (not a hard snap) here too: a consumer passing an inline `:tabs="[...]"`
// literal gets a brand-new array reference on every unrelated parent re-render,
// which would otherwise race with — and instantly override — an in-flight
// modelValue-triggered animation. Re-running the same animated update is a
// no-op when the target hasn't actually moved, so this is safe either way.
watch(() => props.tabs, () => updateIndicator(true, shownValue === props.modelValue ? 'none' : 'instant'), { deep: true })
watch(leading, () => updateIndicator(true))

// ---------- Reordering (`reorderable`) ----------
// The drag engine is MDragDropList's (`_useReorder`) on the horizontal axis, in logical order under RTL.
// The indicator keeps its own springs on the tabs' natural layout and rides on the selected tab's drag offset
// as a transform, so it moves with that tab while it's dragged or pushed aside. When the new order lands, the
// FLIP step re-bases the tab's offset from its new slot, and the indicator's springs shift by the same amount
// (a change of origin, not a snap), so the indicator keeps following the tab into place.
function moveTab(from: number, to: number) {
  const next = [...props.tabs]
  next.splice(to, 0, next.splice(from, 1)[0]!)
  emit('update:tabs', next)
  emit('reorder', { from, to, tabs: next })
}

function shiftIndicator(offset: number) {
  const el = indicatorEl.value
  if (el) el.style.transform = offset ? `translateX(${offset}px)` : ''
}

const reorder = useReorder<Tab>({
  items: () => props.tabs,
  keyOf: (tab) => tab.value,
  axis: 'x',
  root: contentEl,
  enabled: () => props.reorderable,
  flip: () => props.reorderable,
  isLocked: (tab) => !!tab.disabled,
  scrollEl: () => (props.scrollable ? rowEl.value : null),
  commit: moveTab,
  onWrite: (id, offset) => { if (id === props.modelValue) shiftIndicator(offset) },
  onRebase: (id, before, after) => {
    if (id !== props.modelValue) return
    offsetPos += after - before
    offsetTarget += after - before
    indicatorLeft.value = offsetPos
  },
})
watch(() => props.modelValue, (v) => shiftIndicator(reorder.offsetOf(v)))

const tabsHintId = `m3-tabs-hint-${useId()}`
// The tab moved with the keys, refocused once Vue has moved its element
let refocusValue: string | number | null = null
onUpdated(() => {
  if (refocusValue === null) return
  const i = props.tabs.findIndex((tab) => tab.value === refocusValue)
  refocusValue = null
  if (i < 0) return
  focusIndex.value = i
  if (document.activeElement !== tabEls.value[i]) tabEls.value[i]?.focus({ preventScroll: true })
})

function onReorderKey(e: KeyboardEvent): boolean {
  if (!props.reorderable || !e.shiftKey || !(e.ctrlKey || e.metaKey)) return false
  const key = logicalKey(e, contentEl.value)
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return false
  e.preventDefault()
  const i = props.tabs.findIndex((_, j) => tabEls.value[j] === e.target)
  const tab = props.tabs[i]
  if (!tab || tab.disabled) return true
  const to = key === 'ArrowLeft' ? i - 1 : key === 'ArrowRight' ? i + 1 : key === 'Home' ? 0 : props.tabs.length - 1
  if (reorder.move(i, to)) {
    refocusValue = tab.value
    reorder.say(t.reorderMoved, to)
  }
  return true
}

function select(tab: Tab) {
  if (!tab.disabled) emit('update:modelValue', tab.value)
}

const uid = useId()
const tabId = (tab: Tab, i: number) => tab.id ?? `m3-tab-${uid}-${i}`
// Tab.kt's TabBaselineLayout: the large height only with both an icon and a label; either alone (a text tab, an
// icon-only tab) is a 48dp tab. Large is PrimaryNavigationTabTokens.LargeContainerHeight, 64dp (Tab.kt hardcodes 72)
const stacked = (tab: Tab) => !leading.value && !!tab.icon && !!tab.label

// WAI-ARIA tabs: a single tab stop (the tab last moved to with the keys, else the selected one, else the first
// enabled one); the arrow keys, Home and End move focus between enabled tabs, and Enter/Space (the button's own
// click) picks one: the "manual activation" pattern, so moving through tabs never loads their panels.
const focusIndex = ref<number | null>(null)
const tabStop = computed(() => {
  const ok = (i: number | null): i is number => i != null && i >= 0 && !!props.tabs[i] && !props.tabs[i]!.disabled
  if (ok(focusIndex.value)) return focusIndex.value
  if (ok(selectedIndex.value)) return selectedIndex.value
  return props.tabs.findIndex((t) => !t.disabled)
})
watch(() => props.modelValue, () => { focusIndex.value = null })

function onTabsKeydown(e: KeyboardEvent) {
  if (onReorderKey(e)) return
  const enabled = props.tabs.flatMap((t, i) => (t.disabled ? [] : [i]))
  if (!enabled.length) return
  const pos = enabled.indexOf(tabStop.value)
  let next: number
  switch (logicalKey(e, contentEl.value)) {
    case 'ArrowRight': next = enabled[(pos + 1) % enabled.length]!; break
    case 'ArrowLeft': next = enabled[(pos - 1 + enabled.length) % enabled.length]!; break
    case 'Home': next = enabled[0]!; break
    case 'End': next = enabled[enabled.length - 1]!; break
    default: return
  }
  e.preventDefault()
  focusIndex.value = next
  tabEls.value[next]?.focus()
}
function onTabsFocusout(e: FocusEvent) {
  if (!contentEl.value?.contains(e.relatedTarget as Node | null)) focusIndex.value = null
}

// Compose's Tab: a bounded ripple, and its hover/focus/press state layer, in the *selected* content color
// (primary for primary tabs, on-surface for secondary ones) even on an unselected tab
const rippleColor = computed(() => (props.variant === 'primary' ? 'var(--color-primary)' : 'var(--color-on-surface)'))

// Dev mode: tabs are told apart by their value
watchUnique('MTabs', () => props.tabs, (t) => t.value)
</script>

<template>
  <div :class="divider && 'border-b border-outline-variant'">
    <div ref="rowEl" :class="scrollable ? 'overflow-x-auto' : 'overflow-x-hidden'" style="scrollbar-width: none">
      <!-- Content-width box: clips the indicator so it never widens the scroll area -->
      <div
        ref="contentEl"
        role="tablist"
        class="relative flex overflow-hidden"
        :class="scrollable ? 'w-max min-w-full' : 'w-full'"
        :style="scrollable && edgePadding ? { paddingInline: `${edgePadding}px` } : undefined"
        @keydown="onTabsKeydown"
        @focusout="onTabsFocusout"
        @contextmenu="reorder.onContextMenu"
      >
        <button
          v-for="(tab, i) in tabs"
          :id="tabId(tab, i)"
          :key="tab.value"
          :ref="(el) => { if (el) tabEls[i] = el as HTMLElement; if (reorderable) reorder.setEl(tab.value, el) }"
          v-ripple="{ disabled: tab.disabled, color: rippleColor }"
          v-tooltip="{ text: tab.ariaLabel, disabled: !!tab.label }"
          type="button"
          role="tab"
          :aria-selected="tab.value === modelValue"
          :aria-controls="tab.panelId"
          :aria-label="tab.ariaLabel"
          :aria-describedby="reorderable && !tab.disabled ? tabsHintId : undefined"
          :data-lifted="reorderable && reorder.isLifted(tab.value) ? '' : undefined"
          :tabindex="i === tabStop ? 0 : -1"
          class="relative flex items-center justify-center px-4 text-title-small transition-colors duration-150 outline-none before:pointer-events-none before:absolute before:inset-0 before:opacity-0 before:transition-opacity before:duration-150 enabled:hover:before:opacity-[0.08] enabled:focus-visible:before:opacity-[0.1] enabled:active:before:opacity-[0.1] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-solid focus-visible:outline-secondary"
          :class="[
            variant === 'primary' ? 'before:bg-primary' : 'before:bg-on-surface',
            // Lifted while dragged: ListTokens' dragged item (elevation level 4, 16% state layer), as MDragDropList
            reorderable && !tab.disabled && 'select-none [-webkit-touch-callout:none] data-[lifted]:z-10 data-[lifted]:rounded-md data-[lifted]:bg-surface data-[lifted]:shadow-elevation-4 data-[lifted]:before:opacity-[0.16]',
            reorder.draggingId.value === tab.value && 'cursor-grabbing',
            // Scrollable: at least minTabWidth (ScrollableTabRowMinTabWidth, 90dp), in :style
            scrollable ? 'shrink-0' : 'flex-1 min-w-0',
            // Tab: 16dp text padding; 64dp with an icon above the label (the text's baseline 14dp over the
            // indicator), else 48dp. LeadingIconTab: 48dp, 8dp from the icon to the label.
            stacked(tab) ? 'min-h-16 pb-1.5' : 'min-h-12',
            tab.value === modelValue
              ? variant === 'primary' ? 'text-primary' : 'text-on-surface'
              : tab.disabled
                ? 'cursor-not-allowed text-on-surface/38'
                : 'cursor-pointer text-on-surface-variant hover:text-on-surface focus-visible:text-on-surface active:text-on-surface',
          ]"
          :style="scrollable ? { minWidth: `${minTabWidth}px` } : undefined"
          :disabled="tab.disabled"
          @click="select(tab)"
          @pointerdown="reorderable && reorder.onPointerDown($event, i)"
        >
          <span
            data-tab-content
            class="inline-flex max-w-full items-center justify-center"
            :class="leading ? 'flex-row gap-2' : 'flex-col gap-1'"
          >
            <slot name="tab" :tab="tab" :index="i" :selected="tab.value === modelValue">
              <template v-if="tab.icon">
                <!-- The badge sits on the label (Compose's sample wraps the Text in a BadgedBox), on the icon without one -->
                <MBadge v-if="!tab.label && (tab.badge != null || tab.badgeDot)" :count="tab.badge" :dot="tab.badgeDot" :max="tab.badgeMax">
                  <MIcon :name="tab.icon" :size="24" />
                </MBadge>
                <MIcon v-else :name="tab.icon" :size="24" />
              </template>
              <!-- A label wider than a fixed tab wraps to two lines (Compose's two-line tab), breaking a long word,
                   then ends in "…", rather than spilling onto the next tab -->
              <MBadge v-if="tab.label && (tab.badge != null || tab.badgeDot)" :count="tab.badge" :dot="tab.badgeDot" :max="tab.badgeMax" class="min-w-0 max-w-full">
                <span class="m3-tab-label line-clamp-2 text-center [overflow-wrap:anywhere]">{{ tab.label }}</span>
              </MBadge>
              <span v-else-if="tab.label" class="m3-tab-label line-clamp-2 min-w-0 max-w-full text-center [overflow-wrap:anywhere]">{{ tab.label }}</span>
            </slot>
          </span>
        </button>
        <div
          v-if="$slots.indicator"
          ref="indicatorEl"
          class="pointer-events-none absolute inset-y-0 z-20"
          data-tabs-indicator
          :style="{ left: `${indicatorLeft}px`, width: `${indicatorWidth}px` }"
        >
          <slot name="indicator" :index="selectedIndex" :tab="tabs[selectedIndex]" />
        </div>
        <div
          v-else
          ref="indicatorEl"
          class="pointer-events-none absolute bottom-0 z-20 h-[3px] bg-primary"
          :class="variant === 'primary' && 'rounded-t-full'"
          :style="{ left: `${indicatorLeft}px`, width: `${indicatorWidth}px` }"
        />
      </div>
    </div>
    <template v-if="reorderable">
      <span :id="tabsHintId" class="sr-only">{{ t.reorderTabsHint }}</span>
    </template>
  </div>
</template>


<script setup lang="ts">
/**
 * A collapsed search field that expands into a docked panel or a fullscreen overlay, with results shown below
 * the input. The expanded panel is teleported to `<body>`; `class`, `style` and other attributes you pass land on
 * the collapsed bar. So with a fullscreen variant you can hide the bar (e.g. `class="hidden"` on phones) and open
 * search from your own icon button through `v-model:expanded`. The docked panels open over the bar, so they need
 * the bar visible.
 *
 * @slot leading Overrides the collapsed bar's leading icon
 * @slot trailing Trailing content in both the collapsed bar and the expanded header (e.g. an avatar)
 * @slot default Results/suggestions content, shown below the input while expanded
 * @event update:modelValue Emitted on every input change — powers v-model
 * @event search Emitted when Enter is pressed in the input, with the current query
 * @event update:expanded Emitted when the expanded state changes — powers v-model:expanded
 * @event click With `trigger`: the collapsed bar was clicked, or Enter/Space pressed on it (open your own search)
 */
import MPortal from './_MPortal.vue'
import { computed, inject, ref, watch, onMounted, onUnmounted, nextTick, useId } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MSpinner from './MSpinner.vue'
import { useLocale } from '../composables/useLocale'
import { searchAppBarKey } from '../composables/_searchAppBar'
import { useScrollLock } from '../composables/_useScrollLock'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useModalLayer } from '../composables/_useModalLayer'
import { useFocusTrap, focusableIn } from '../composables/_useFocusTrap'
import { DEFAULT_SPATIAL, FAST_SPATIAL, SLOW_SPATIAL } from '../composables/_useSpring'
import { playSamples, prefersReducedMotion, sampleAt, sampleSpring } from '../composables/_springAnimation'
import { isRtl } from '../composables/_rtl'
import type { SpringSpec } from '../composables/motion'

// Root is a fragment (bar div + a sibling Teleport for the expanded overlay panel), so Vue
// can't auto-apply a consumer's class/attrs to either one — forward them onto the bar div below.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Search query (v-model) */
    modelValue?: string
    /** Controls the expanded/collapsed state — also works uncontrolled if omitted. */
    expanded?: boolean
    /** Defaults to the locale's "Search..." */
    placeholder?: string
    /** 'docked' grows into a rounded panel over the bar, down to 2/3 of the screen height (default; Compose's
     *  ExpandedDockedSearchBar).
     *  'docked-gap' (M3 Expressive's ExpandedDockedSearchBarWithGap, for medium and large screens) keeps the bar
     *  as it is and opens the results in their own dropdown 2dp below it, over a scrim, down to half the screen.
     *  'fullscreen' takes over the whole viewport, matching M3's mobile
     *  search pattern — the leading icon becomes a back button either way.
     *  'fullscreen-contained' (M3 Expressive's ExpandedFullScreenContainedSearchBar) also takes the whole
     *  viewport, on surface-container-low, but keeps the input in its pill shape, with no divider. */
    variant?: 'docked' | 'docked-gap' | 'fullscreen' | 'fullscreen-contained'
    /** Icon shown in the collapsed bar */
    leadingIcon?: string
    /** Which side of the *collapsed* bar the leading icon sits on. The
     *  expanded panel's back button always stays at the start regardless —
     *  that's a near-universal "go back" convention. */
    iconPosition?: 'start' | 'end'
    /** Centers the input/placeholder text instead of the M3-standard start
     *  alignment (an iOS-style look some apps use for the collapsed bar). */
    textAlign?: 'start' | 'center'
    /** Shows a spinner in the expanded header instead of the clear button */
    loading?: boolean
    /** Shows a clear (×) button once there is a query */
    clearable?: boolean
    /** Disables the collapsed bar */
    disabled?: boolean
    /**
     * Full-screen variants: pads the expanded view by the safe areas (notch, status and gesture bars), as Compose's
     * `windowInsets` does, when the page draws under them (viewport-fit=cover, Capacitor)
     */
    safeArea?: boolean
    /**
     * The collapsed bar only opens a search you draw yourself (a command palette, a spotlight): it's a button with
     * the bar's look, a state layer and a keyboard focus ring, emitting `click` on a click, Enter or Space; it never
     * expands or takes typing. It shows `modelValue` when there is one, else the placeholder. A plus: Compose's
     * SearchBar has no such mode (its InputField can only be `readOnly`, still focusable and expanding on focus)
     */
    trigger?: boolean
  }>(),
  {
    safeArea: true,
    trigger: false,
    modelValue: '',
    variant: 'docked',
    leadingIcon: 'search',
    iconPosition: 'start',
    textAlign: 'start',
    loading: false,
    clearable: true,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [string]
  'update:expanded': [boolean]
  search: [string]
  click: [MouseEvent]
}>()

const locale = useLocale()
const id = useId()
const fullscreen = computed(() => props.variant === 'fullscreen' || props.variant === 'fullscreen-contained')
const contained = computed(() => props.variant === 'fullscreen-contained')
const gap = computed(() => props.variant === 'docked-gap')
// Inside an MAppBarWithSearch the bar is flat and darkens when content scrolls under the app bar
const appBar = inject(searchAppBarKey, null)

const barEl = ref<HTMLElement | null>(null)
const pillEl = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const resultsEl = ref<HTMLElement | null>(null)
const panelPos = ref({ top: '0px', left: '0px', width: '0px' })

function computePanelPos() {
  const el = pillEl.value ?? barEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  panelPos.value = { top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px` }
}

const expanded = ref(props.expanded ?? false)
watch(
  () => props.expanded,
  (v) => { if (v !== undefined && v !== expanded.value) expanded.value = v },
)
// Sync, so a docked panel is placed before it renders however it was opened (a focus, or v-model:expanded); and
// the input gets the focus on every expansion, as Compose's LaunchedEffect { focusRequester.requestFocus() }
watch(
  expanded,
  (v) => {
    emit('update:expanded', v)
    if (!v) return
    if (!fullscreen.value) computePanelPos()
    nextTick(() => inputEl.value?.focus({ preventScroll: true }))
  },
  { flush: 'sync' },
)

function open() {
  if (props.disabled || props.trigger || expanded.value) return
  expanded.value = true
}

function close() {
  if (!expanded.value) return
  expanded.value = false
}

function onInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLInputElement).value)
}

function onClear() {
  emit('update:modelValue', '')
  nextTick(() => inputEl.value?.focus())
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Collapsing uses the key: keep it from also closing a dialog around the bar
    if (expanded.value) e.stopPropagation()
    close()
    inputEl.value?.blur()
  } else if (e.key === 'Enter') {
    emit('search', props.modelValue)
  } else if (e.key === 'ArrowDown' && expanded.value && resultsEl.value) {
    // Down moves on to the suggestions, as Compose's InputField does (focusManager.moveFocus(Down))
    const first = focusableIn(resultsEl.value)[0]
    if (first) {
      e.preventDefault()
      first.focus()
    }
  }
}

function onOutsideClick(e: MouseEvent) {
  if (fullscreen.value || !expanded.value) return
  const t = e.target as Node
  if (barEl.value?.contains(t) || panelEl.value?.contains(t)) return
  close()
}

function onScroll(e: Event) {
  if (fullscreen.value || !expanded.value) return
  if (panelEl.value?.contains(e.target as Node)) return
  close()
}

onMounted(() => {
  document.addEventListener('mousedown', onOutsideClick)
  window.addEventListener('scroll', onScroll, true)
  // Mounted already expanded: the watcher above hasn't run
  if (expanded.value && !fullscreen.value) computePanelPos()
})
onUnmounted(() => {
  document.removeEventListener('mousedown', onOutsideClick)
  window.removeEventListener('scroll', onScroll, true)
  stopMotion()
})

useScrollLock(() => expanded.value && fullscreen.value)
// Expanded, it's a popup (or a modal view): Escape collapses it first, wherever the focus is
useEscapeStack(() => expanded.value, () => close())
// The full-screen views are dialogs in Compose (BasicEdgeToEdgeDialog): stacked by opening order like the library's
// other modal surfaces, with the focus kept inside. It isn't handed back to the collapsed bar: focusing it expands.
const layer = useModalLayer(() => expanded.value && fullscreen.value)
useFocusTrap(() => panelEl.value, () => expanded.value && fullscreen.value, {
  initialFocus: () => inputEl.value,
  restoreFocus: false,
})

/*
 * Expand/collapse, after androidx SearchBar.kt. One progress p (0 collapsed, 1 expanded) springs with the state's
 * specs (rememberSearchBarState: SlowSpatial out, DefaultSpatial back; rememberContainedSearchBarState: FastSpatial
 * both ways; rememberSearchBarWithGapState: DefaultSpatial out, FastSpatial back), and every part is a function of
 * it, sampled up front and played as Web Animations (see _springAnimation.ts):
 *  - fullscreen (FullScreenSearchBarLayout): the surface grows from the bar's bounds to the screen, its corners
 *    going from 28dp to 0; the input row moves from the bar to the top, its ends following the bar's ends; the
 *    divider and results fade in with p and move with the row.
 *  - fullscreen-contained: the surface (surface-container-low) fades in with p at full size; the pill moves and
 *    widens from the bar; the results fade on their own tween (Short2 after Short1, standard accelerate; out:
 *    Short2, standard decelerate: AnimationForContentFadeIn/OutSpec).
 *  - docked (DockedSearchBarLayoutImpl): the panel, as wide as the bar, opens down to lerp(bar height, 2/3 of the
 *    screen, p), never past its own height (at least 240dp).
 *  - docked-gap: the scrim follows p; the dropdown slides down from half its height and fades on the tween above,
 *    clipped like the docked panel (down to half the screen).
 */
let progress = expanded.value ? 1 : 0
let samples: number[] = []
let lead: Animation | null = null
let running: Animation[] = []

function stopMotion() {
  if (lead) progress = sampleAt(samples, lead.currentTime)
  for (const a of running) a.cancel()
  running = []
  lead = null
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

interface Part { el: HTMLElement | null; frame: (p: number) => Keyframe }

function parts(root: HTMLElement): Part[] {
  const q = (sel: string) => root.querySelector<HTMLElement>(sel)
  const measured = (pillEl.value ?? barEl.value)?.getBoundingClientRect()
  if (!measured) return []
  let bar: { left: number; top: number; right: number; bottom: number; width: number; height: number } = measured
  if (!measured.width || !measured.height) {
    // A hidden bar (opened from the app's own button): Compose's fallback for empty collapsed bounds,
    // SearchBarMinWidth (360dp) by InputFieldHeight (56dp), at the top start corner
    const width = Math.min(360, window.innerWidth)
    const left = isRtl(root) ? window.innerWidth - width : 0
    bar = { left, top: 0, right: left + width, bottom: 56, width, height: 56 }
  }
  const content = q('[data-sv-content]')
  if (!fullscreen.value) {
    const box = gap.value ? q('[data-sv-box]') : root
    if (!box) return []
    const h = box.offsetHeight
    const maxH = window.innerHeight * (gap.value ? 1 / 2 : 2 / 3)
    const cut = (p: number) => Math.max(0, h - Math.max(0, Math.min(h, lerp(bar.height, maxH, p))))
    const list: Part[] = [
      { el: box, frame: (p) => ({ clipPath: `inset(0px 0px ${cut(p)}px 0px${gap.value ? '' : ' round 28px'})` }) },
    ]
    if (gap.value) {
      const dh = content?.offsetHeight ?? 0
      list.push({ el: q('[data-sv-scrim]'), frame: (p) => ({ opacity: String(clamp01(p)) }) })
      list.push({ el: content, frame: (p) => ({ transform: `translateY(${(-dh / 2) * (1 - p)}px)` }) })
    }
    return list
  }
  const field = q('[data-sv-field]')
  if (!field) return []
  const f = field.getBoundingClientRect()
  const rtl = isRtl(root)
  // The row's start and end edges go from the bar's to their own; its middle follows (Compose centers a row whose
  // width lerps: the same thing)
  const startD = rtl ? bar.right - f.right : bar.left - f.left
  const endD = rtl ? bar.left - f.left : bar.right - f.right
  const dy = bar.top + bar.height / 2 - (f.top + f.height / 2)
  const move = (p: number, x: number) => `translate(${x * (1 - p)}px, ${dy * (1 - p)}px)`
  const list: Part[] = [
    { el: q('[data-sv-end]'), frame: (p) => ({ transform: `translateX(${(endD - startD) * (1 - p)}px)` }) },
  ]
  if (contained.value) {
    const extra = Math.max(0, f.width - bar.width)
    const clip = (p: number) => {
      const c = extra * (1 - clamp01(p))
      return rtl ? `inset(0px 0px 0px ${c}px round 28px)` : `inset(0px ${c}px 0px 0px round 28px)`
    }
    list.push({ el: field, frame: (p) => ({ transform: move(p, startD), clipPath: clip(p) }) })
    list.push({ el: q('[data-sv-surface]'), frame: (p) => ({ opacity: String(clamp01(p)) }) })
    list.push({ el: content, frame: (p) => ({ transform: move(p, 0) }) })
  } else {
    const r = root.getBoundingClientRect()
    const radius = bar.height / 2
    const clip = (p: number) => {
      const k = 1 - clamp01(p)
      const t = Math.max(0, bar.top - r.top) * k
      const right = Math.max(0, r.right - bar.right) * k
      const b = Math.max(0, r.bottom - bar.bottom) * k
      const l = Math.max(0, bar.left - r.left) * k
      return `inset(${t}px ${right}px ${b}px ${l}px round ${radius * k}px)`
    }
    list.push({ el: root, frame: (p) => ({ clipPath: clip(p) }) })
    list.push({ el: field, frame: (p) => ({ transform: move(p, startD) }) })
    list.push({ el: content, frame: (p) => ({ transform: move(p, startD), opacity: String(clamp01(p)) }) })
  }
  return list
}

function play(root: HTMLElement, to: 0 | 1, spring: SpringSpec, done: () => void) {
  stopMotion()
  const from = progress
  progress = to
  if (from === to || prefersReducedMotion() || typeof root.animate !== 'function') return done()
  const list = parts(root)
  // Collapsing: the end state inline underneath, so nothing flashes between the last frame and the removal
  if (to === 0) for (const part of list) if (part.el) Object.assign(part.el.style, part.frame(0))
  samples = sampleSpring(from, to, 0, spring, 0.001)
  for (const part of list) {
    const a = playSamples(part.el, samples, part.frame)
    if (a) running.push(a)
  }
  const fade = contained.value || gap.value ? root.querySelector<HTMLElement>('[data-sv-content]') : null
  if (fade) {
    if (to === 0) fade.style.opacity = '0'
    const a = fade.animate(
      [{ opacity: to ? 0 : 1 }, { opacity: to }],
      to
        ? { duration: 100, delay: 50, easing: 'cubic-bezier(0.3, 0, 1, 1)', fill: 'backwards' }
        : { duration: 100, easing: 'cubic-bezier(0, 0, 0, 1)' },
    )
    a.finished.catch(() => {})
    running.push(a)
  }
  const mine = running[0]
  if (!mine) return done()
  lead = mine
  mine.onfinish = () => {
    if (lead !== mine) return
    lead = null
    running = []
    done()
  }
}

function onEnter(el: Element, done: () => void) {
  play(el as HTMLElement, 1, contained.value ? FAST_SPATIAL : gap.value ? DEFAULT_SPATIAL : SLOW_SPATIAL, done)
}

function onLeave(el: Element, done: () => void) {
  play(el as HTMLElement, 0, contained.value || gap.value ? FAST_SPATIAL : DEFAULT_SPATIAL, done)
}

const rootClass = computed(() => {
  if (gap.value) return 'fixed inset-0 z-500'
  // DockedExpandedTableMinHeight (240dp) and DockedExpandedTableMaxHeightScreenRatio (2/3 of the window)
  if (!fullscreen.value) {
    return 'fixed z-500 flex max-h-[66.667dvh] min-h-[min(240px,66.667dvh)] flex-col overflow-hidden rounded-[28px] bg-surface-container-high'
  }
  return [
    'fixed inset-0 flex flex-col overflow-hidden',
    contained.value ? '' : 'bg-surface-container-high',
    props.safeArea ? 'pt-(--m3-safe-top) pb-(--m3-safe-bottom) ps-(--m3-safe-start) pe-(--m3-safe-end)' : '',
  ].join(' ')
})

// Around the 56dp input row: the full-screen header is 72dp (SearchBarVerticalPadding, 8dp above and below); the
// contained pill sits 8dp from the sides, 4dp from the top and 8dp above the results (FullScreenSearchBarLayout's
// isContained: FullScreenExpandedHorizontalPadding, AppBarWithSearchVerticalPadding)
const headerClass = computed(() =>
  contained.value ? 'relative shrink-0 px-2 pt-1 pb-2' : props.variant === 'fullscreen' ? 'shrink-0 py-2' : 'shrink-0',
)
</script>

<template>
  <div ref="barEl" class="relative w-full" v-bind="$attrs">
    <!-- Flat, told apart by its color: Compose's SearchBarDefaults.ShadowElevation is Level0 for every variant
         (SearchBarTokens.ContainerElevation's Level3 isn't used by any of them). Hidden, not removed, while
         expanded: the bar keeps its place in the page, as Compose's collapsed SearchBar does under the expanded
         view. Icon 24dp, 16dp from the edge and 16dp from the text (SearchBarTokens IconSize, LeadingSpace,
         LeadingLeadingIconIconLabelSpace, LabelTrailingTrailingIconIconSpace, TrailingSpace) -->
    <div
      ref="pillEl"
      class="relative flex h-14 items-center gap-4 rounded-full px-4 transition-[background-color] duration-150"
      :class="[
        trigger ? '' : 'focus-within:outline focus-within:outline-2 focus-within:outline-secondary focus-within:-outline-offset-2',
        disabled ? 'pointer-events-none opacity-[0.38]' : '',
        appBar?.scrolled.value ? 'bg-surface-container-highest' : 'bg-surface-container-high',
        expanded ? 'invisible' : '',
      ]"
    >
      <!-- SearchBarDefaults.inputFieldColors: leadingIconColor on-surface (the trailing one is on-surface-variant) -->
      <span class="inline-flex shrink-0 items-center [--m3-content-color:var(--color-on-surface)]" :class="iconPosition === 'end' ? 'order-last' : ''">
        <slot name="leading">
          <MIcon :name="leadingIcon" :size="24" class="text-on-surface" />
        </slot>
      </span>
      <!-- trigger: one button over the whole pill (the click target, state layer and focus ring); the text under it
           is only drawn. The trailing slot sits above it, so its own controls still work -->
      <button
        v-if="trigger"
        type="button"
        data-search-trigger
        class="group absolute inset-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary focus-visible:outline-solid"
        :aria-label="modelValue || (placeholder ?? locale.search)"
        aria-haspopup="dialog"
        :disabled="disabled"
        @click="emit('click', $event)"
      >
        <span class="pointer-events-none absolute inset-0 rounded-full bg-on-surface opacity-0 transition-opacity group-hover:opacity-8 group-focus-visible:opacity-10 group-active:opacity-10" />
      </button>
      <span
        v-if="trigger"
        aria-hidden="true"
        class="pointer-events-none w-full min-w-0 truncate text-body-large"
        :class="[modelValue ? 'text-on-surface' : 'text-on-surface-variant', textAlign === 'center' ? 'text-center' : '']"
      >{{ modelValue || (placeholder ?? locale.search) }}</span>
      <input
        v-else
        :id="id"
        type="text"
        role="searchbox"
        :value="modelValue"
        :placeholder="placeholder ?? locale.search"
        :disabled="disabled"
        :aria-expanded="expanded"
        class="w-full min-w-0 bg-transparent text-body-large text-on-surface outline-none placeholder:text-on-surface-variant text-ellipsis"
        :class="textAlign === 'center' ? 'text-center' : ''"
        @focus="open"
        @input="onInput"
        @keydown="onKeydown"
      />
      <button
        :aria-label="locale.clearSearch"
        v-if="clearable && modelValue && !disabled && !trigger"
        type="button"
        class="-mx-2 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
        @mousedown.prevent="onClear"
      >
        <MIcon name="close" :size="24" />
      </button>
      <span v-if="trigger && $slots.trailing" class="relative inline-flex shrink-0 items-center"><slot name="trailing" /></span>
      <slot v-else name="trailing" />
    </div>
  </div>

  <MPortal>
    <Transition :css="false" @enter="onEnter" @leave="onLeave">
      <div
        v-if="expanded"
        ref="panelEl"
        data-search-view
        :class="rootClass"
        :style="fullscreen ? { zIndex: layer } : gap ? undefined : panelPos"
        :role="fullscreen ? 'dialog' : undefined"
        :aria-modal="fullscreen ? 'true' : undefined"
        :aria-label="fullscreen ? placeholder ?? locale.search : undefined"
      >
        <!-- With gap: ScrimTokens (scrim at 32%), over the page, dismissing on a click -->
        <div v-if="gap" data-sv-scrim class="absolute inset-0 bg-scrim/32" @click="close" />
        <div v-if="contained" data-sv-surface class="absolute inset-0 bg-surface-container-low" />
        <div
          :data-sv-box="gap ? '' : undefined"
          :class="gap ? 'absolute flex flex-col' : 'contents'"
          :style="gap ? panelPos : undefined"
        >
          <div :class="headerClass">
            <!-- The back button's icon 16dp from the edge and the text 16dp after it (SearchViewTokens LeadingSpace,
                 LeadingLeadingIconIconLabelSpace): 4px of padding plus the button's 4px minimum-interactive margin
                 before its 40px container, and its end margin pulled in to -8px; contained and with gap, the row is
                 the bar's pill -->
            <div
              data-sv-field
              class="flex h-14 items-center gap-4 ps-1 pe-4"
              :class="contained || gap ? 'rounded-full bg-surface-container-high' : ''"
            >
              <MIconButton
                icon="arrow_back"
                :label="locale.close"
                variant="standard"
                class="-me-2 shrink-0"
                style="color: var(--color-on-surface)"
                @click="close"
              />
              <input
                ref="inputEl"
                type="text"
                role="searchbox"
                :value="modelValue"
                :placeholder="placeholder ?? locale.search"
                class="w-full min-w-0 bg-transparent text-body-large text-on-surface outline-none placeholder:text-on-surface-variant text-ellipsis"
                :class="textAlign === 'center' ? 'text-center' : ''"
                @input="onInput"
                @keydown="onKeydown"
              />
              <div data-sv-end class="flex shrink-0 items-center gap-4 empty:hidden">
                <MSpinner v-if="loading" :size="20" class="shrink-0 text-on-surface-variant" />
                <button
                  :aria-label="locale.clearSearch"
                  v-else-if="clearable && modelValue"
                  type="button"
                  class="-mx-2 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
                  @mousedown.prevent="onClear"
                >
                  <MIcon name="close" :size="24" />
                </button>
                <slot name="trailing" />
              </div>
            </div>
          </div>

          <!-- With gap: the dropdown, 2dp under the bar (ContainedDockedBarResultsGap), 12dp corners
               (dockedDropdownShape), no divider, at most half the screen with the bar (1/2 ratio) -->
          <div
            data-sv-content
            class="flex min-h-0 flex-col"
            :class="gap ? 'mt-0.5 max-h-[calc(50dvh-58px)] overflow-hidden rounded-[12px] bg-surface-container-high' : 'relative flex-1'"
          >
            <div v-if="!contained && !gap" class="h-px shrink-0 bg-outline" />
            <!-- The expanded content: LocalContentColor provides contentColorFor(colors.containerColor) -->
            <div ref="resultsEl" class="min-h-0 flex-1 overflow-y-auto [--m3-content-color:var(--color-on-surface)]">
              <slot />
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </MPortal>
</template>

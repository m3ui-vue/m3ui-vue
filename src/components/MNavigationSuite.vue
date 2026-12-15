<script setup lang="ts">
/**
 * One navigation that adapts to the space, after Material 3's `NavigationSuiteScaffold`: a short navigation bar
 * at the bottom on phones, the same bar with icons beside labels on a phone in landscape, and a navigation rail
 * on the side from tablets up. Give it your destinations and your content; it picks MShortNavigationBar or
 * MNavigationRail by its own size (see useWindowSizeClass) and swaps them without remounting the content. It
 * has no default size, so give it the app's height, e.g. `class="h-dvh"`.
 *
 * @slot default The app content. It scrolls on its own and keeps its state when the navigation swaps. layout is
 *   the navigation in use; topBar the selector of the `#top-bar` area, for a page's own bar (a Teleport with `defer`
 *   and `to` topBar)
 * @slot top-bar A top app bar above the content, outside its scroll: an MTopAppBar there follows the content's
 *   scroll on its own (no `scrollTarget`), and with `contentShape="panel"` takes the frame's color
 * @slot fab Primary action, e.g. an MFab: in the rail's (or drawer's) header, or floating above the bar (`fabAlign`)
 * @event update:modelValue Emitted when a destination is picked (v-model)
 * @event update:expanded Emitted when the rail expands or collapses (v-model:expanded): its modal panel closing
 *   on the scrim, Escape or a pick, or the rail giving way to the bar
 */
import { computed, nextTick, onMounted, provide, ref, useId, watch } from 'vue'
import { SUITE_SCROLL_KEY } from '../composables/_suiteScroll'
import MNavigationRail from './MNavigationRail.vue'
import MShortNavigationBar from './MShortNavigationBar.vue'
import MNavigationBar from './MNavigationBar.vue'
import MNavigationDrawer from './MNavigationDrawer.vue'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { useSpring } from '../composables/_useSpring'
import { isHydrating } from '../composables/_hydration'
import { initialState } from '../composables/_ssrState'
import type { ItemLink } from '../composables/_useItemLink'
import { colorOf, containerColorStyle } from '../composables/_colorRole'

export interface NavigationSuiteItem {
  value: string | number
  label: string
  icon: string
  /** Icon while selected, e.g. a filled glyph (Compose's samples swap to a filled icon) */
  selectedIcon?: string
  /** Plus, not in Compose: overrides the suite's `fillSelected` for this item */
  fillSelected?: boolean
  badge?: number
  badgeDot?: boolean
  disabled?: boolean
  /** Makes the item a link: a vue-router location (rendered as RouterLink), or a URL without vue-router. */
  to?: ItemLink
  /** Where the item sits in a rail: top, center or bottom (MNavigationRail's `section`); the bars ignore it */
  section?: 'top' | 'center' | 'bottom'
}

/**
 * The navigations' colors, Compose's `NavigationSuiteColors` (NavigationSuiteDefaults.colors): each an M3 role
 * (`surface-container`) or any CSS color, given to whichever navigation is shown as its `containerColor` /
 * `contentColor`. Unset ones keep that component's defaults
 */
export interface NavigationSuiteColors {
  shortNavigationBarContainerColor?: string
  shortNavigationBarContentColor?: string
  navigationBarContainerColor?: string
  navigationBarContentColor?: string
  navigationRailContainerColor?: string
  navigationRailContentColor?: string
  navigationDrawerContainerColor?: string
  navigationDrawerContentColor?: string
}

/**
 * The navigation component in use: a short bar (icons over labels, or beside them), or a rail. The older types
 * Compose still offers can be forced too: `bar-classic` (the 80dp MNavigationBar), `rail-classic` (the 80dp
 * NavigationRail look) and `drawer` (a permanent MNavigationDrawer)
 */
export type NavigationSuiteLayout = 'bar' | 'bar-medium' | 'rail' | 'rail-expanded' | 'bar-classic' | 'rail-classic' | 'drawer' | 'none'

const props = withDefaults(defineProps<{
  /** Selected destination (v-model) */
  modelValue: string | number
  /** Destinations, the same shape MNavigationRail and MShortNavigationBar take */
  items: NavigationSuiteItem[]
  /**
   * 'auto' picks by the component's own size: compact width → short bar, compact height (a phone in landscape)
   * → short bar with icons beside labels, anything else → rail. Any other value forces that navigation; 'none'
   * hides it at once (see `visible` to slide it away). 'bar-classic', 'rail-classic' and 'drawer' are the older
   * navigation types Compose's NavigationSuiteScaffold still offers; 'auto' never picks them
   */
  // 'auto' picks by the component's own size, as M3's NavigationSuiteScaffold does
  // (`navigationSuiteType`): compact width → short bar; compact height (a phone in landscape)
  // → short bar with icons beside labels; anything else → collapsed rail. Set it to force one.
  layout?: 'auto' | NavigationSuiteLayout
  /** The line between the rail and the content (MNavigationRail's `divider`). M3 draws none. Default: on, off with `contentShape="panel"` (the panel is the edge) */
  railDivider?: boolean
  /**
   * Expands the rail (v-model:expanded), e.g. from a menu button in `#menu`: items get their labels beside the
   * icons. In the layout by default (the content gives way); over the content with `modal`
   */
  expanded?: boolean
  /**
   * The expanded rail opens as a panel over the content, with a scrim, instead of pushing it (MNavigationRail's
   * `modal`): the collapsed rail stays put, so nothing reflows. Not in Compose's NavigationSuiteScaffold, which
   * has no modal rail
   */
  modal?: boolean
  /**
   * Shows or hides the navigation: it slides out (the rail toward its edge, the bar down) on a DefaultSpatial
   * spring and the content takes its space, like Compose's NavigationSuiteScaffoldState hide()/show(). For
   * full-screen content or hiding on scroll. `layout="none"` removes it at once instead
   */
  visible?: boolean
  /** Where the primary action (`#fab`) floats above the bar (Compose's primaryActionContentHorizontalAlignment) */
  fabAlign?: 'start' | 'center' | 'end'
  /** Vertical alignment of the rail's items without a `section` of their own (Compose's navigationItemVerticalArrangement) */
  railAlignment?: 'top' | 'center' | 'bottom'
  /**
   * Draw the selected item's `icon` filled (the Material Symbols FILL axis, eased in over 200ms) instead of naming
   * a second `selectedIcon`, in whichever navigation is shown. A plus, not in Compose (its samples swap to a filled
   * icon). An item's `selectedIcon` wins; an item's own `fillSelected` overrides this
   */
  fillSelected?: boolean
  /**
   * Background of the whole scaffold behind the content, as NavigationSuiteScaffold's `containerColor`: an M3 role
   * or any CSS color. Defaults to surface
   */
  containerColor?: string
  /**
   * Content color of the scaffold (`contentColor`): the text color and `--m3-content-color` of the content.
   * Defaults to the role that goes on `containerColor` (`contentColorFor`)
   */
  contentColor?: string
  /** The navigations' container and content colors (Compose's `navigationSuiteColors`, see `NavigationSuiteColors`) */
  colors?: NavigationSuiteColors
  /**
   * How the content sits next to a rail or drawer. `'flat'` (default): on the scaffold, edge to edge. `'panel'`: the
   * rail, the `#top-bar` and what's around the content are one frame (`containerColor`, default surface-container)
   * and the content is a surface panel with its corner by the rail rounded (28dp), as Google's web apps do. With the
   * bar at the bottom (phones) it stays flat. Not in Compose
   */
  contentShape?: 'flat' | 'panel'
}>(), { contentShape: 'flat', layout: 'auto', railDivider: undefined, expanded: false, modal: false, visible: true, fabAlign: 'end', railAlignment: 'top', fillSelected: false })

const emit = defineEmits<{ 'update:modelValue': [string | number]; 'update:expanded': [boolean] }>()

defineSlots<{
  /** The app's content. Scrolls on its own, next to or above the navigation. `topBar`: where a page's own bar teleports */
  default?: (props: { layout: NavigationSuiteLayout; topBar: string }) => unknown
  /** A top app bar above the content, outside its scroll (it follows the content's scroll on its own) */
  'top-bar'?: () => unknown
  /** A menu button over the FAB in the rail's header (the rail only: the bar has none). `expanded`: whether this copy is in an expanded rail (a modal rail renders it in the collapsed rail and in its panel) */
  menu?: (props: { expanded: boolean }) => unknown
  /** Primary action (e.g. a FAB): the rail's header, or floating above the bar at the bottom end. `expanded` as in `menu`: bind it to an extended MFab's `expanded` */
  fab?: (props: { expanded: boolean }) => unknown
}>()

const root = ref<HTMLElement>()
const { widthClass, heightClass } = useWindowSizeClass(root)

const resolved = computed<NavigationSuiteLayout>(() => {
  if (props.layout !== 'auto') return props.layout
  if (widthClass.value === 'compact') return 'bar'
  if (heightClass.value === 'compact') return 'bar-medium'
  return 'rail'
})
// The panel's frame: the scaffold, the rail and the top bar in one color, the content a surface panel inside it
const panel = computed(() => props.contentShape === 'panel' && (isRail.value || isDrawer.value || allLayouts.value))
const frameColor = computed(() => props.containerColor ?? (props.contentShape === 'panel' ? 'surface-container' : undefined))
// The frame color only while there's a frame (a rail or drawer beside the content): with the bar at the bottom the
// scaffold is the plain one. While the server's size is a guess, the rail's media query paints it (--m3-suite-frame)
const rootColorStyle = computed(() => {
  const framed = panel.value && !allLayouts.value
  const style: Record<string, string | undefined> = containerColorStyle(framed ? frameColor.value : props.containerColor, props.contentColor)
  if (allLayouts.value && props.contentShape === 'panel') style['--m3-suite-frame'] = colorOf(frameColor.value)
  return style
})
const railColor = computed(() => c.value.navigationRailContainerColor ?? (props.contentShape === 'panel' ? frameColor.value : undefined))
const drawerColor = computed(() => c.value.navigationDrawerContainerColor ?? (props.contentShape === 'panel' ? frameColor.value : undefined))
// A bar in #top-bar is part of the panel at rest (surface, no corner) and joins the frame once content scrolls under it
// (its scrolled color is the frame's): the content's corner then rounds (CSS below, from the bar's data-scrolled)
const topBarStyle = computed(() => {
  if (!panel.value || allLayouts.value) return undefined
  return { '--m3-app-bar-scrolled-container': colorOf(frameColor.value) }
})

// The content's scroll, for an MTopAppBar inside the suite (or teleported into #top-bar) without a scrollTarget
const scrollEl = ref<HTMLElement | null>(null)
provide(SUITE_SCROLL_KEY, scrollEl)
const topBarId = `m3-suite-top-bar-${useId()}`
const topBar = `#${topBarId}`

defineExpose({
  /** The element the content scrolls in */
  scrollEl,
  /** Selector of the `#top-bar` area, for a deferred Teleport's `to` */
  topBar,
})

const c = computed(() => props.colors ?? {})

const isRail = computed(() => resolved.value === 'rail' || resolved.value === 'rail-expanded' || resolved.value === 'rail-classic')
const isBar = computed(() => resolved.value === 'bar' || resolved.value === 'bar-medium' || resolved.value === 'bar-classic')
const isDrawer = computed(() => resolved.value === 'drawer')
const drawerSections = computed(() => [{ items: props.items }])
// Compose's PrimaryActionContentPadding (16dp) from the start or end edge, or centered
const fabClass = computed(() => ({ start: 'start-4', center: 'left-1/2 -translate-x-1/2', end: 'end-4' })[props.fabAlign])

// Server rendering (and hydrating it) at a size the server only guessed (a first visit without the cookie or the
// client hints: Safari, Firefox) or doesn't know at all: render every navigation 'auto' could pick and let media
// queries show the right one from the first paint. Once mounted it has measured itself and keeps only that one; it
// used to render the guess and jump on hydration when the window wasn't what the user agent suggested (a narrow
// desktop window, a phone held sideways, an iPad passing for a Mac)
const viewport = typeof window === 'undefined' || isHydrating() ? initialState()?.viewport : null
const guessing = ref(viewport !== null && (!viewport || !!viewport.guessed))
onMounted(() => { guessing.value = false })
const allLayouts = computed(() => guessing.value && props.layout === 'auto')

// layout 'rail-expanded' forces the in-layout expanded rail; a modal rail only expands from v-model:expanded
const railExpanded = computed(() => props.expanded || (!props.modal && resolved.value === 'rail-expanded'))
// The rail giving way to the bar (the window narrowing) closes it, so it doesn't reopen by surprise later
watch(isRail, (rail) => { if (!rail && props.expanded) emit('update:expanded', false) })

/*
 * Show/hide (NavigationSuiteScaffoldLayout): one progress, 1 shown, on Compose's own AnimationSpec there
 * (dampingRatio 0.9, stiffness 700). A rail or drawer slides out past the start edge and the content widens by as
 * much; a bar slides down and the content grows taller, the FAB floating above it riding along. Both are a
 * negative margin on the navigation's wrapper (the root clips it), written once per frame: it's layout, so rAF.
 */
const SUITE_SPRING = { dampingRatio: 0.9, stiffness: 700 }
const navShown = ref(props.visible)
let navP = props.visible ? 1 : 0
function applyNav() {
  for (const el of root.value?.querySelectorAll<HTMLElement>(':scope > [data-suite-nav]') ?? []) {
    const side = el.dataset.suiteNav === 'side'
    const size = side ? el.offsetWidth : el.offsetHeight
    const off = navP >= 1 ? '' : `${-(1 - navP) * size}px`
    el.style.marginInlineStart = side ? off : ''
    el.style.marginBottom = side ? '' : off
  }
}
useSpring(() => [props.visible ? 1 : 0], ([p]) => {
  navP = p!
  applyNav()
  // Gone: out of the page's focus and accessibility order too
  if (p === 0 && !props.visible) navShown.value = false
}, SUITE_SPRING)
watch(() => props.visible, (v) => {
  if (!v) return
  navShown.value = true
  // Rendered again: put it where the spring has it before the first paint
  nextTick(applyNav)
})
// The navigation in use changed while (partly) hidden: the new one starts where the old one was
watch(resolved, () => nextTick(applyNav))
</script>

<template>
  <div ref="root" class="flex overflow-hidden bg-surface" :style="rootColorStyle" :class="[allLayouts ? 'm3-suite-guess' : isBar ? 'flex-col' : 'flex-row', allLayouts && contentShape === 'panel' && 'm3-suite-framed']">
    <!-- No default size: give it the app's height (e.g. h-dvh) so the bar sits at the bottom. -->
    <div
      v-if="allLayouts || isRail || isDrawer"
      v-show="navShown"
      data-suite-nav="side"
      class="flex shrink-0"
      :class="allLayouts && 'm3-suite-rail'"
      :inert="!visible || undefined"
    >
      <MNavigationDrawer
        v-if="isDrawer"
        :model-value="true"
        :fill-selected="fillSelected"
        :container-color="drawerColor"
        :content-color="c.navigationDrawerContentColor"
        :modal="false"
        :selected="modelValue"
        :sections="drawerSections"
        @select="emit('update:modelValue', $event)"
      >
        <template v-if="$slots.fab" #header><div class="px-4 pt-4 pb-2"><slot name="fab" :expanded="true" /></div></template>
      </MNavigationDrawer>
      <MNavigationRail
        v-else
        :model-value="modelValue"
        :fill-selected="fillSelected"
        :items="items"
        :container-color="railColor"
        :content-color="c.navigationRailContentColor"
        :expanded="railExpanded"
        :modal="modal"
        :divider="railDivider ?? contentShape !== 'panel'"
        :alignment="railAlignment"
        :variant="resolved === 'rail-classic' ? 'classic' : 'wide'"
        @update:model-value="emit('update:modelValue', $event)"
        @update:expanded="emit('update:expanded', $event)"
      >
        <template v-if="$slots.menu" #menu="{ expanded: e }"><slot name="menu" :expanded="e" /></template>
        <template v-if="$slots.fab" #fab="{ expanded: e }"><slot name="fab" :expanded="e" /></template>
      </MNavigationRail>
    </div>

    <!-- Same element in every layout, so the content keeps its state when the navigation swaps. -->
    <div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <!-- #top-bar, and where pages teleport their own bar: above the content, outside its scroll -->
      <div :id="topBarId" data-suite-top-bar class="shrink-0" :class="panel && !allLayouts && 'm3-suite-panel-bar'" :style="topBarStyle">
        <slot name="top-bar" />
      </div>
      <div
        ref="scrollEl"
        data-suite-content
        class="min-h-0 flex-1 overflow-auto"
        :class="panel && (allLayouts ? 'm3-suite-panel' : 'm3-suite-panel-content bg-surface text-on-surface')"
      >
        <slot :layout="resolved" :top-bar="topBar" />
      </div>
      <div v-if="(allLayouts || !(isRail || isDrawer)) && $slots.fab" class="absolute bottom-4" :class="[fabClass, allLayouts && 'm3-suite-float']">
        <slot name="fab" :expanded="false" />
      </div>
    </div>

    <template v-if="allLayouts">
      <div
        v-for="medium in [false, true]"
        v-show="navShown"
        :key="String(medium)"
        data-suite-nav="bottom"
        :class="['shrink-0', medium ? 'm3-suite-bar-medium' : 'm3-suite-bar']"
        :inert="!visible || undefined"
      >
        <MShortNavigationBar
          :model-value="modelValue"
          :fill-selected="fillSelected"
          :container-color="c.shortNavigationBarContainerColor"
          :content-color="c.shortNavigationBarContentColor"
          :items="items"
          :arrangement="medium ? 'centered' : 'equal'"
          :icon-position="medium ? 'start' : 'top'"
          @update:model-value="emit('update:modelValue', $event)"
        />
      </div>
    </template>
    <div v-else-if="isBar" v-show="navShown" data-suite-nav="bottom" class="shrink-0" :inert="!visible || undefined">
      <MNavigationBar
        v-if="resolved === 'bar-classic'"
        :model-value="modelValue"
        :fill-selected="fillSelected"
        :container-color="c.navigationBarContainerColor"
        :content-color="c.navigationBarContentColor"
        :items="items"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <MShortNavigationBar
        v-else
        :model-value="modelValue"
        :fill-selected="fillSelected"
        :container-color="c.shortNavigationBarContainerColor"
        :content-color="c.shortNavigationBarContentColor"
        :items="items"
        :arrangement="resolved === 'bar-medium' ? 'centered' : 'equal'"
        :icon-position="resolved === 'bar-medium' ? 'start' : 'top'"
        @update:model-value="emit('update:modelValue', $event)"
      />
    </div>
  </div>
</template>

<style>
/* contentShape panel: a top bar at rest is part of the panel (surface, flush with the content, no corner); once
   content scrolls under it the bar takes the frame's color and the content's corner by the rail rounds. Without a
   bar the content's corner is always round */
.m3-suite-panel-content {
  border-start-start-radius: var(--radius-xl, 28px);
  transition: border-start-start-radius 200ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-suite-panel-bar:has(header:not([data-scrolled])) + .m3-suite-panel-content {
  border-start-start-radius: 0;
}
/* Only while the server's size was a guess (see `guessing`): the size classes of useWindowSizeClass as media
   queries on the window, compact width (< 600px) → bar, else compact height (< 480px) → bar with icons beside the
   labels, else the rail */
.m3-suite-guess {
  flex-direction: row;
}
@media (min-width: 600px) and (min-height: 480px) {
  /* Guessing a rail: the frame and the panel are drawn already */
  .m3-suite-guess.m3-suite-framed {
    background-color: var(--m3-suite-frame);
  }
  .m3-suite-panel {
    border-start-start-radius: var(--radius-xl, 28px);
    transition: border-start-start-radius 200ms cubic-bezier(0.2, 0, 0, 1);
    background-color: var(--color-surface);
    color: var(--color-on-surface);
  }
  .m3-suite-guess > .m3-suite-bar,
  .m3-suite-guess > .m3-suite-bar-medium,
  .m3-suite-guess .m3-suite-float {
    display: none !important;
  }
}
@media (max-width: 599.98px) {
  .m3-suite-guess {
    flex-direction: column;
  }
  .m3-suite-guess > .m3-suite-rail,
  .m3-suite-guess > .m3-suite-bar-medium {
    display: none !important;
  }
}
@media (min-width: 600px) and (max-height: 479.98px) {
  .m3-suite-guess {
    flex-direction: column;
  }
  .m3-suite-guess > .m3-suite-rail,
  .m3-suite-guess > .m3-suite-bar {
    display: none !important;
  }
}
</style>

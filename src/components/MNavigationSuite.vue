<script setup lang="ts">
/**
 * One navigation that adapts to the space, after Material 3's `NavigationSuiteScaffold`: a short navigation bar
 * at the bottom on phones, the same bar with icons beside labels on a phone in landscape, and a navigation rail
 * on the side from tablets up. Give it your destinations and your content; it picks MShortNavigationBar or
 * MNavigationRail by its own size (see useWindowSizeClass) and swaps them without remounting the content. It
 * has no default size, so give it the app's height, e.g. `class="h-dvh"`.
 *
 * @slot default The app content. It scrolls on its own and keeps its state when the navigation swaps. layout is
 *   the navigation in use
 * @slot fab Primary action, e.g. an MFab: in the rail's header, or floating at the bottom end above the bar
 * @event update:modelValue Emitted when a destination is picked (v-model)
 * @event update:expanded Emitted when the rail expands or collapses (v-model:expanded): its modal panel closing
 *   on the scrim, Escape or a pick, or the rail giving way to the bar
 */
import { computed, onMounted, ref, watch } from 'vue'
import MNavigationRail from './MNavigationRail.vue'
import MShortNavigationBar from './MShortNavigationBar.vue'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { isHydrating } from '../composables/_hydration'
import { initialState } from '../composables/_ssrState'
import type { ItemLink } from '../composables/_useItemLink'

export interface NavigationSuiteItem {
  value: string | number
  label: string
  icon: string
  badge?: number
  badgeDot?: boolean
  disabled?: boolean
  /** Makes the item a link: a vue-router location (rendered as RouterLink), or a URL without vue-router. */
  to?: ItemLink
}

/** The navigation component in use: a short bar (icons over labels, or beside them), or a rail. */
export type NavigationSuiteLayout = 'bar' | 'bar-medium' | 'rail' | 'rail-expanded' | 'none'

const props = withDefaults(defineProps<{
  /** Selected destination (v-model) */
  modelValue: string | number
  /** Destinations, the same shape MNavigationRail and MShortNavigationBar take */
  items: NavigationSuiteItem[]
  /**
   * 'auto' picks by the component's own size: compact width → short bar, compact height (a phone in landscape)
   * → short bar with icons beside labels, anything else → rail. Any other value forces that navigation; 'none'
   * hides it
   */
  // 'auto' picks by the component's own size, as M3's NavigationSuiteScaffold does
  // (`navigationSuiteType`): compact width → short bar; compact height (a phone in landscape)
  // → short bar with icons beside labels; anything else → collapsed rail. Set it to force one.
  layout?: 'auto' | NavigationSuiteLayout
  /** The line between the rail and the content (MNavigationRail's `divider`). M3 draws none */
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
}>(), { layout: 'auto', railDivider: true, expanded: false, modal: false })

const emit = defineEmits<{ 'update:modelValue': [string | number]; 'update:expanded': [boolean] }>()

defineSlots<{
  /** The app's content. Scrolls on its own, next to or above the navigation. */
  default?: (props: { layout: NavigationSuiteLayout }) => unknown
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
const isRail = computed(() => resolved.value === 'rail' || resolved.value === 'rail-expanded')
const isBar = computed(() => resolved.value === 'bar' || resolved.value === 'bar-medium')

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
</script>

<template>
  <div ref="root" class="flex overflow-hidden bg-surface" :class="allLayouts ? 'm3-suite-guess' : isBar ? 'flex-col' : 'flex-row'">
    <!-- No default size: give it the app's height (e.g. h-dvh) so the bar sits at the bottom. -->
    <MNavigationRail
      v-if="allLayouts || isRail"
      :model-value="modelValue"
      :items="items"
      :expanded="railExpanded"
      :modal="modal"
      :divider="railDivider"
      class="shrink-0"
      :class="allLayouts && 'm3-suite-rail'"
      @update:model-value="emit('update:modelValue', $event)"
      @update:expanded="emit('update:expanded', $event)"
    >
      <template v-if="$slots.menu" #menu="{ expanded: e }"><slot name="menu" :expanded="e" /></template>
      <template v-if="$slots.fab" #fab="{ expanded: e }"><slot name="fab" :expanded="e" /></template>
    </MNavigationRail>

    <!-- Same element in every layout, so the content keeps its state when the navigation swaps. -->
    <div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div class="min-h-0 flex-1 overflow-auto">
        <slot :layout="resolved" />
      </div>
      <div v-if="(allLayouts || !isRail) && $slots.fab" class="absolute end-4 bottom-4" :class="allLayouts && 'm3-suite-float'">
        <slot name="fab" :expanded="false" />
      </div>
    </div>

    <template v-if="allLayouts">
      <MShortNavigationBar
        v-for="medium in [false, true]"
        :key="String(medium)"
        :model-value="modelValue"
        :items="items"
        :arrangement="medium ? 'centered' : 'equal'"
        :icon-position="medium ? 'start' : 'top'"
        class="shrink-0"
        :class="medium ? 'm3-suite-bar-medium' : 'm3-suite-bar'"
        @update:model-value="emit('update:modelValue', $event)"
      />
    </template>
    <MShortNavigationBar
      v-else-if="isBar"
      :model-value="modelValue"
      :items="items"
      :arrangement="resolved === 'bar-medium' ? 'centered' : 'equal'"
      :icon-position="resolved === 'bar-medium' ? 'start' : 'top'"
      class="shrink-0"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>

<style>
/* Only while the server's size was a guess (see `guessing`): the size classes of useWindowSizeClass as media
   queries on the window, compact width (< 600px) → bar, else compact height (< 480px) → bar with icons beside the
   labels, else the rail */
.m3-suite-guess {
  flex-direction: row;
}
@media (min-width: 600px) and (min-height: 480px) {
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

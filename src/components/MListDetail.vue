<script setup lang="ts">
/**
 * Material 3's list-detail layout: a list of items and the details of the selected one. When there's room
 * (840px and up, the expanded width class) both panes sit side by side; on smaller screens only one shows, the
 * detail sliding in over the list when you open an item and back out on `back()`. It measures its own width, so
 * it adapts inside a column or a dialog too. Both panes stay mounted, so the list keeps its scroll position. It
 * has no default size: give it a height so each pane scrolls on its own. With `resizable`, a drag handle between
 * the panes resizes the list, settling to the closest anchor (M3's pane expansion). With `detail-adapt="levitate"` (or
 * `extra-adapt`), a one-pane layout floats that pane over the others instead of replacing them (M3's levitate
 * adapt strategy), over a scrim that dismisses it like Escape does; `detail-levitate-when="always"` floats it with two
 * panes too, and `levitate-resize` lets the user resize it by dragging, docked to an edge (M3's drag to resize).
 *
 * @slot list The list pane. Scrolls on its own and keeps its scroll position while the detail is open
 * @slot detail The detail pane. back() returns to the list; show a back button only when !twoPane. `levitated` is true while it floats over the list
 * @slot extra An optional third pane with supplementary content (a task list, a mini calendar…), always beside the other two from 1200px (Compose expands it whenever a partition is free), and while `showExtra` is true: beside the detail from 840px, alone below that (or floating over the others with `extra-adapt="levitate"`). close() hides it
 * @slot levitate-handle The look of a resizable levitated pane's drag handle (default: a 32×4px pill), `state` is 'default', 'dragged', 'expanded' or 'collapsed'
 * @event update:showDetail Emitted with false when the detail slot calls back(), or a levitated detail is dismissed (scrim, Escape)
 * @event update:showExtra Emitted with false when the extra slot calls close(), or a levitated extra pane is dismissed (scrim, Escape)
 * @event resize Emitted with the anchor a pane resize settled to
 */
import { computed, ref, useSlots } from 'vue'
import MDragHandle from './MDragHandle.vue'
import MLevitateHandle from './_MLevitateHandle.vue'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { usePaneResize, type PaneAnchor } from '../composables/_usePaneResize'
import {
  LEVITATE_HEIGHT, LEVITATE_WIDTH, levitateAlignClasses, levitatedPaneStyle, useDragToResize, useLevitatedPane,
  type DockedEdge, type DragToResizeValue, type LevitateAlign,
} from '../composables/_useLevitatedPane'
import { useLocale } from '../composables/useLocale'

/*
 * M3 list-detail canonical layout, after androidx ListDetailPaneScaffold +
 * calculatePaneScaffoldDirective: from the expanded width class (840px) up, list and detail
 * sit side by side with a 24dp spacer and the list at its preferred width (360dp, 412dp from
 * large); below that only one pane shows, the detail when it's the current destination
 * (`showDetail`), the list otherwise. Measured on the component itself, not the window.
 */
const props = withDefaults(defineProps<{
  /** Whether the detail is the current destination. One-pane layouts show it instead of the list. */
  showDetail?: boolean
  /** Whether the extra pane (`#extra`) is open (the current destination). It takes the list's place with two panes, and the whole space with one. From 1200px it's always shown. */
  showExtra?: boolean
  /** Extra pane width when it sits beside the others. Defaults to M3's 360px (412px from the large width class). */
  extraWidth?: string
  /** List pane width in the two-pane layout. Defaults to M3's 360px (412px from the large width class). */
  listWidth?: string
  /** With exactly two panes shown, a drag handle between them resizes the first one (the list, or the detail when the list gave way), settling to the closest of `anchors`. No handle with three. */
  resizable?: boolean
  /** List widths the resize settles to: px numbers or `'NN%'` of the space. 0 hides the list, `'100%'` the detail. Or Compose's anchor kinds, handle positions from the start edge: `{ proportion: 0.3 }` of the width, `{ fromStart: 240 }` / `{ fromEnd: 240 }` px (`PaneExpansionAnchor.Proportion`, `Offset.fromStart` / `fromEnd`). Defaults to `[0, 360, 412, '50%', '100%']`. */
  anchors?: PaneAnchor[]
  /** Remembers the resized width in localStorage under this key. Without it, a resize lasts until the page reloads. */
  resizeKey?: string
  /** One pane, detail open: `'hide'` shows the detail instead of the list; `'levitate'` floats it over the list (M3's `AdaptStrategy.Levitate`). */
  detailAdapt?: 'hide' | 'levitate'
  /** One pane, extra pane open: `'hide'` shows it instead of the others; `'levitate'` floats it over them. */
  extraAdapt?: 'hide' | 'levitate'
  /** Where a levitated pane sits in the layout. `start`/`end` follow the text direction. */
  levitateAlign?: LevitateAlign
  /** A scrim behind a levitated pane: blocks the panes under it (focus stays in the levitated one) and dismisses it on click. */
  levitateScrim?: boolean
  /** Levitated pane width, capped to the layout. Defaults to M3's 360px. */
  levitateWidth?: string
  /** Levitated pane height, capped to the layout. Defaults to M3's 420px. */
  levitateHeight?: string
  /** With `detailAdapt="levitate"`: when the detail floats. Only with one pane (`'single-pane'`, Compose's `.onlyIfSinglePane()`), or with two panes too (`'always'`, a bare `AdaptStrategy.Levitate`: hidden until it's opened; the list, and the extra pane in the partition it leaves, fill the layout). */
  detailLevitateWhen?: 'single-pane' | 'always'
  /** With `extraAdapt="levitate"`: when the extra pane floats, only with one pane (`'single-pane'`) or with two panes too (`'always'`). */
  extraLevitateWhen?: 'single-pane' | 'always'
  /** A levitated pane can be resized by dragging (Compose's `DragToResizeState`): the edge that stays put. `top`/`bottom` resize its height, `start`/`end` its width. */
  levitateResize?: DockedEdge
  /** Smallest size of a resized levitated pane, in px. Defaults to M3's 48px (`MinPaneWidth`/`MinPaneHeight`). */
  levitateMinSize?: number
  /** Largest size of a resized levitated pane, in px. Never more than the layout. */
  levitateMaxSize?: number
  /** With `levitateResize`: a drag handle row at the top of the pane (`#levitate-handle` replaces its look). Without it the whole pane drags (outside its controls) and a click on it resizes. */
  levitateHandle?: boolean
  /** Accessible name of the levitated pane. Defaults to Compose's pane titles: 'Primary pane' (detail), 'Tertiary pane' (extra). */
  levitateLabel?: string
}>(), { showDetail: false, showExtra: false, resizable: false, detailAdapt: 'hide', extraAdapt: 'hide', levitateAlign: 'center', levitateScrim: true, detailLevitateWhen: 'single-pane', extraLevitateWhen: 'single-pane', levitateHandle: true })

const emit = defineEmits<{ 'update:showDetail': [boolean]; 'update:showExtra': [boolean]; resize: [PaneAnchor] }>()

defineSlots<{
  list?: (props: { twoPane: boolean }) => unknown
  /** `back()` returns to the list (sets `showDetail` to false). */
  detail?: (props: { twoPane: boolean; back: () => void; levitated: boolean }) => unknown
  /** `close()` hides the extra pane (sets `showExtra` to false). */
  extra?: (props: { twoPane: boolean; close: () => void; levitated: boolean }) => unknown
  /** The look of a resizable levitated pane's drag handle (the row around it still drags and clicks). `state`: 'default', 'dragged', 'expanded' or 'collapsed'. */
  'levitate-handle'?: (props: { state: DragToResizeValue }) => unknown
}>()
const slots = useSlots()

const root = ref<HTMLElement>()
const { widthClass, width: rootWidth, height: rootHeight } = useWindowSizeClass(root)
const twoPane = computed(() => widthClass.value !== 'compact' && widthClass.value !== 'medium')
// PaneScaffoldDirective's maxHorizontalPartitions: 1 below expanded, 2 at expanded, 3 from large
const partitions = computed(() => (!twoPane.value ? 1 : widthClass.value === 'expanded' ? 2 : 3))
const preferred = computed(() => (partitions.value === 3 ? '412px' : '360px'))
const width = computed(() => props.listWidth ?? preferred.value)
const back = () => emit('update:showDetail', false)
const closeExtra = () => emit('update:showExtra', false)

// Each pane's Levitate strategy applies to one-pane layouts only (`.onlyIfSinglePane()`), or to any with its
// levitate-when 'always' (a bare AdaptStrategy.Levitate: calculateThreePaneScaffoldValue levitates the current
// destination and skips a pane that can only levitate when it isn't, whatever the partitions)
const detailCan = computed(() => !twoPane.value || props.detailLevitateWhen === 'always')
const extraCan = computed(() => !twoPane.value || props.extraLevitateWhen === 'always')
const detailLevitates = computed(() => detailCan.value && props.detailAdapt === 'levitate')
const extraLevitates = computed(() => extraCan.value && props.extraAdapt === 'levitate')

// The extra pane is shown while it's the current destination. Where it doesn't fit beside both
// others, the list gives way first (ListDetailPaneScaffold's Hide adapt strategy); with one pane,
// it takes the whole space.
const extraOpen = computed(() => props.showExtra && !!slots.extra)
// calculateThreePaneScaffoldValue expands panes by priority while partitions remain: with three partitions the
// extra pane is always expanded beside list and detail; with two, while it's the current destination (the list
// gives way), or in the partition a detail that can only levitate leaves. Two panes, a detail that can only
// levitate is never in the row.
const detailInRow = computed(() => twoPane.value && !detailLevitates.value)
const extraInRow = computed(() =>
  !!slots.extra && partitions.value > 1 && !extraLevitates.value &&
    (props.showExtra || !detailInRow.value || partitions.value === 3),
)
const listOut = computed(() => extraInRow.value && partitions.value === 2 && detailInRow.value)
const extraW = computed(() => props.extraWidth ?? preferred.value)

// Pane expansion applies when exactly two panes are expanded (ThreePaneScaffold: `expandedPanes.size == 2`), the
// handle between them, the first one resized: list and detail, list and extra (the detail levitates), or detail
// and extra (the list gave way). Three panes: no handle.
type PaneName = 'list' | 'detail' | 'extra'
const pair = computed<[PaneName, PaneName] | null>(() => {
  if (!twoPane.value) return null
  const row = ([!listOut.value && 'list', detailInRow.value && 'detail', extraInRow.value && 'extra'] as const)
    .filter(Boolean) as PaneName[]
  return row.length === 2 ? [row[0]!, row[1]!] : null
})
const resizing = computed(() => props.resizable && !!pair.value)
// The expanded pane with the highest priority (detail, then list) takes the room the others leave
// (measureAndPlacePartitionsInBounds): with the extra pane, the first pane's width before any resize
const listFills = computed(() => twoPane.value && !detailInRow.value && !(resizing.value && pair.value?.[0] === 'list'))
const leftover = computed(() => {
  const w = /^[\d.]+px$/.test(extraW.value) ? parseFloat(extraW.value) : 360
  return `${Math.max(0, rootWidth.value - w - 24)}px`
})
const listEl = ref<HTMLElement>()
const detailEl = ref<HTMLElement>()
const extraEl = ref<HTMLElement>()
const handleEl = ref<HTMLElement>()
const firstEl = computed(() => (pair.value?.[0] === 'detail' ? detailEl.value : listEl.value))
const t = useLocale()
const resize = usePaneResize({
  pane: firstEl,
  handle: handleEl,
  enabled: () => resizing.value,
  side: 'start',
  width: rootWidth,
  anchors: () => props.anchors,
  initial: () => (pair.value?.[1] === 'extra' ? leftover.value : width.value),
  storageKey: () => props.resizeKey,
  onChange: (a) => emit('resize', a),
})
const collapsedPane = (name: PaneName) =>
  resizing.value &&
  ((pair.value![0] === name && resize.collapsed.value === 'pane') || (pair.value![1] === name && resize.collapsed.value === 'other'))
const listCollapsed = computed(() => collapsedPane('list'))
const detailCollapsed = computed(() => collapsedPane('detail'))
const extraCollapsed = computed(() => collapsedPane('extra'))
// The resized first pane keeps its written width; with the extra pane second, that one takes the rest
const detailFirst = computed(() => resizing.value && pair.value![0] === 'detail')
const extraSecond = computed(() => resizing.value && pair.value![1] === 'extra')
// The handle's touch target: 48dp centered on it, shifted inward when it sits at an edge of the layout
// (ThreePaneScaffold's measureAndPlaceDragHandleIfNeeded keeps the whole 48dp inside)
const handleHit = computed(() =>
  resize.collapsed.value === 'pane' ? 'start-0 -end-6' : resize.collapsed.value === 'other' ? '-start-6 end-0' : '-start-3 -end-3',
)

// One pane: which pane fills the layout (calculateThreePaneScaffoldValue): the current destination,
// unless its strategy is to levitate, then the one before it. A levitated pane floats on top.
const extraBase = computed(() => extraOpen.value && props.extraAdapt !== 'levitate')
const detailBase = computed(() => !extraBase.value && props.showDetail && props.detailAdapt !== 'levitate')
const extraFloats = computed(() => extraOpen.value && extraLevitates.value)
// A pane that can only levitate stays hidden when it isn't the current destination
const detailFloats = computed(() => !extraOpen.value && props.showDetail && detailLevitates.value)

const detailScrimEl = ref<HTMLElement>()
const extraScrimEl = ref<HTMLElement>()
const detailLev = useLevitatedPane({
  active: () => detailFloats.value,
  snap: () => !detailCan.value,
  pane: detailEl,
  scrim: detailScrimEl,
  modal: () => props.levitateScrim,
  dismiss: back,
})
const extraLev = useLevitatedPane({
  active: () => extraFloats.value,
  snap: () => !extraCan.value,
  pane: extraEl,
  scrim: extraScrimEl,
  modal: () => props.levitateScrim,
  dismiss: closeExtra,
})
const detailLevitated = computed(() => detailLev.shown.value && detailCan.value)
const extraLevitated = computed(() => extraLev.shown.value && extraCan.value)
// ThreePaneScaffoldValue.isInteractable: under a levitated pane with a scrim, the other panes take no focus and
// leave the accessibility tree (clearAndSetSemantics)
const underScrim = computed(() => props.levitateScrim && (detailFloats.value || extraFloats.value))

// Drag to resize (DragToResizeState), one state per levitated pane like one per AdaptStrategy.Levitate
const resizeOptions = (pane: typeof detailEl, active: () => boolean) => ({
  edge: () => props.levitateResize,
  active,
  pane,
  scaffold: () => ({ width: rootWidth.value, height: rootHeight.value }),
  preferred: () => ({ width: props.levitateWidth ?? LEVITATE_WIDTH, height: props.levitateHeight ?? LEVITATE_HEIGHT }),
  min: () => props.levitateMinSize,
  max: () => props.levitateMaxSize,
})
const detailResize = useDragToResize(resizeOptions(detailEl, () => detailLevitated.value))
const extraResize = useDragToResize(resizeOptions(extraEl, () => extraLevitated.value))
const resizeHandle = computed(() => !!props.levitateResize && props.levitateHandle)
// No handle: the whole pane drags (levitatedProperties)
const paneDrag = (r: typeof detailResize, on: boolean) => (on && props.levitateResize && !props.levitateHandle ? r.paneHandlers : {})

const levitateClass = computed(() => [levitateAlignClasses(props.levitateAlign), 'rounded-lg bg-surface-container-highest shadow-elevation-5'])
const levitateStyle = (layer: number) =>
  levitatedPaneStyle({ width: props.levitateWidth, height: props.levitateHeight, resize: props.levitateResize, handle: props.levitateHandle, layer })

// One pane: all stay mounted (the list keeps its scroll position and the detail its state),
// the hidden ones are moved aside, made invisible and `inert`.
const listHidden = computed(() => (!twoPane.value && (extraBase.value || detailBase.value)) || listOut.value || listCollapsed.value)
const detailHidden = computed(() =>
  (!twoPane.value && !detailBase.value && !detailFloats.value) || detailCollapsed.value || (twoPane.value && !detailInRow.value && !detailFloats.value),
)
const extraHidden = computed(() => (twoPane.value ? !extraInRow.value && !extraFloats.value : !extraBase.value && !extraFloats.value))
// Not interactable: hidden, or under a levitated pane's scrim
const listInert = computed(() => listHidden.value || underScrim.value)
const detailInert = computed(() => detailHidden.value || (underScrim.value && !detailFloats.value))
const extraInert = computed(() => extraHidden.value || extraCollapsed.value || (underScrim.value && !extraFloats.value))
</script>

<template>
  <div ref="root" class="relative flex overflow-hidden" :class="twoPane && !resizing ? 'gap-6' : ''">
    <!-- No default size: give it a height so each pane scrolls on its own. -->
    <div
      ref="listEl"
      class="min-h-0 overflow-auto"
      :class="twoPane ? [listFills ? 'min-w-0 flex-1' : 'shrink-0', listCollapsed && 'invisible', listOut && 'invisible absolute inset-y-0 start-0'] : ['m3-ld-pane absolute inset-0', listHidden && 'm3-ld-list-hidden']"
      :style="twoPane && !resizing && !listFills ? { width } : undefined"
      :role="listInert ? undefined : 'region'"
      :aria-label="listInert ? undefined : t.paneSecondary"
      :inert="listInert || undefined"
      :aria-hidden="listInert || undefined"
    >
      <slot name="list" :two-pane="twoPane" />
    </div>
    <div
      v-if="resizing"
      ref="handleEl"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      :aria-label="t.paneResize"
      :aria-valuenow="resize.position.value"
      :aria-valuetext="resize.valueText.value"
      :aria-description="resize.actionText.value"
      aria-valuemin="0"
      aria-valuemax="100"
      class="group relative z-1 flex w-6 shrink-0 cursor-col-resize items-center justify-center outline-none"
      style="touch-action: none"
      :inert="underScrim || undefined"
      v-on="resize.handlers"
    >
      <!-- The 48dp touch target (minimumInteractiveComponentSize) reaches 12dp into each pane, and stays 48dp at an edge -->
      <span class="absolute inset-y-0" :class="handleHit" aria-hidden="true" />
      <MDragHandle
        :dragging="resize.dragging.value"
        class="group-focus-visible:[&>span]:outline-2 group-focus-visible:[&>span]:outline-offset-2 group-focus-visible:[&>span]:outline-secondary"
      />
    </div>
    <div
      v-if="detailLevitated && levitateScrim"
      ref="detailScrimEl"
      class="absolute inset-0 bg-scrim/32"
      :class="!detailFloats && 'pointer-events-none'"
      :style="{ zIndex: detailLev.layer.value }"
      aria-hidden="true"
      @click="back"
    />
    <div
      ref="detailEl"
      class="min-h-0 min-w-0 overflow-auto"
      :class="detailLevitated ? levitateClass : [detailFirst ? 'order-first shrink-0' : 'flex-1', twoPane ? [detailCollapsed && 'invisible', !detailInRow && 'hidden'] : ['m3-ld-pane absolute inset-0', detailHidden && 'm3-ld-detail-hidden', detailLev.instant.value && 'm3-ld-instant']]"
      :style="detailLevitated ? levitateStyle(detailLev.layer.value) : undefined"
      :role="detailInert ? undefined : 'region'"
      :aria-label="detailInert ? undefined : detailLevitated && levitateLabel ? levitateLabel : t.panePrimary"
      :inert="detailInert || undefined"
      :aria-hidden="detailInert || undefined"
      v-on="paneDrag(detailResize, detailLevitated)"
    >
      <MLevitateHandle
        v-if="detailLevitated && resizeHandle"
        :state="detailResize.state.value"
        :next="detailResize.nextState()"
        :handlers="detailResize.handleHandlers"
      >
        <template v-if="$slots['levitate-handle']" #default>
          <slot name="levitate-handle" :state="detailResize.state.value" />
        </template>
      </MLevitateHandle>
      <slot name="detail" :two-pane="twoPane" :back="back" :levitated="detailFloats" />
    </div>
    <template v-if="$slots.extra">
      <div
        v-if="extraLevitated && levitateScrim"
        ref="extraScrimEl"
        class="absolute inset-0 bg-scrim/32"
        :class="!extraFloats && 'pointer-events-none'"
        :style="{ zIndex: extraLev.layer.value }"
        aria-hidden="true"
        @click="closeExtra"
      />
      <div
        ref="extraEl"
        class="min-h-0 overflow-auto"
        :class="extraLevitated ? levitateClass : twoPane ? [extraSecond ? 'min-w-0 flex-1' : 'shrink-0', !extraInRow && 'hidden', extraCollapsed && 'invisible'] : ['m3-ld-pane absolute inset-0', extraHidden && 'm3-ld-detail-hidden', extraLev.instant.value && 'm3-ld-instant']"
        :style="extraInRow && !extraSecond ? { width: extraW } : extraLevitated ? levitateStyle(extraLev.layer.value) : undefined"
        :role="extraInert ? undefined : 'region'"
        :aria-label="extraInert ? undefined : extraLevitated && levitateLabel ? levitateLabel : t.paneTertiary"
        :inert="extraInert || undefined"
        :aria-hidden="extraInert || undefined"
        v-on="paneDrag(extraResize, extraLevitated)"
      >
        <MLevitateHandle
          v-if="extraLevitated && resizeHandle"
          :state="extraResize.state.value"
          :next="extraResize.nextState()"
          :handlers="extraResize.handleHandlers"
        >
          <template v-if="$slots['levitate-handle']" #default>
            <slot name="levitate-handle" :state="extraResize.state.value" />
          </template>
        </MLevitateHandle>
        <slot name="extra" :two-pane="twoPane" :close="closeExtra" :levitated="extraFloats" />
      </div>
    </template>
  </div>
</template>

<style scoped>
/* Visibility flips at the end of a hide (and at the start of a show) so the pane fades out first. */
.m3-ld-pane {
  transition:
    transform 0.4s cubic-bezier(0.2, 0, 0, 1),
    opacity 0.2s linear,
    visibility 0s;
}
.m3-ld-list-hidden {
  transform: translateX(calc(-12% * var(--m3-dir, 1)));
  opacity: 0;
  visibility: hidden;
  transition:
    transform 0.4s cubic-bezier(0.2, 0, 0, 1),
    opacity 0.2s linear,
    visibility 0s 0.4s;
}
.m3-ld-detail-hidden {
  transform: translateX(calc(100% * var(--m3-dir, 1)));
  opacity: 0;
  visibility: hidden;
  transition:
    transform 0.4s cubic-bezier(0.2, 0, 0, 1),
    opacity 0.2s linear 0.2s,
    visibility 0s 0.4s;
}
/* Back in place after a levitated pane's exit fade: hidden right away, no slide */
.m3-ld-instant {
  transition: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .m3-ld-pane,
  .m3-ld-list-hidden,
  .m3-ld-detail-hidden {
    transition: visibility 0s;
  }
}
/* createM3UI({ reducedMotion: 'always' }) */
:root[data-m3-motion='reduce'] .m3-ld-pane,
:root[data-m3-motion='reduce'] .m3-ld-list-hidden,
:root[data-m3-motion='reduce'] .m3-ld-detail-hidden {
  transition: visibility 0s;
}

</style>

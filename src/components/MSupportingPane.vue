<script setup lang="ts">
/**
 * Material 3's supporting pane layout: main content plus a narrower pane that supports it, like related videos
 * next to a player, a cart next to a product or comments next to a document. With room for two panes (840px and
 * up) the supporting pane sits beside the main one; on smaller screens it moves under it, or into a bottom
 * sheet with `single-pane="sheet"`, or floats over the main one with `single-pane="levitate"`. It measures its own width, not the window's. With `resizable`, a drag handle
 * between the panes resizes the supporting pane, settling to the closest anchor (M3's pane expansion).
 * `supporting-levitate-when` / `extra-levitate-when="always"` float a levitating pane with two panes too, and `levitate-resize` lets the user resize
 * it by dragging, docked to an edge (M3's drag to resize).
 *
 * @slot main The main content
 * @slot supporting Content that supports the main pane: related items, a summary, details, tools. `levitated` is true while it floats over the main pane
 * @slot extra An optional third pane, always beside the other two from 1200px (Compose expands it whenever a partition is free), and while `showExtra` is true: in the supporting pane's place from 840px, alone below that (or floating over the others with `extra-adapt="levitate"`). close() hides it
 * @slot levitate-handle The look of a resizable levitated pane's drag handle (default: a 32×4px pill), `state` is 'default', 'dragged', 'expanded' or 'collapsed'
 * @event update:open Emitted when the sheet or levitated pane is dismissed, or closed because both panes fit again
 * @event update:showExtra Emitted with false when the extra slot calls close(), or a levitated extra pane is dismissed (scrim, Escape)
 * @event resize Emitted with the anchor a pane resize settled to
 */
import { computed, ref, useSlots, watch } from 'vue'
import MBottomSheet from './MBottomSheet.vue'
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
 * M3 supporting-pane canonical layout, after androidx SupportingPaneScaffold: from the
 * expanded width class (840px) up, the supporting pane sits beside the main one with a 24dp
 * spacer at its preferred width (360dp, 412dp from large). Below that, its default adapt
 * strategy is `Reflow(Main)`: it moves under the main pane ('below' here). 'sheet' follows
 * the `Levitate` bottom-sheet sample instead: hidden until opened, then in a bottom sheet.
 * 'levitate' is `AdaptStrategy.Levitate` itself: hidden until opened, then floating over the
 * main pane (see _useLevitatedPane).
 * Measured on the component itself, not the window.
 */
const props = withDefaults(defineProps<{
  /** Where the supporting pane goes when there's room for only one pane: under the main one, in a bottom sheet, or floating over the main one (`levitate`). */
  singlePane?: 'below' | 'sheet' | 'levitate'
  /** With `singlePane="sheet"` or `"levitate"`: whether the supporting pane is open (v-model:open). */
  open?: boolean
  /** With `singlePane="sheet"`: the sheet's title. */
  sheetTitle?: string
  /** Whether the extra pane (`#extra`) is open (the current destination). It takes the supporting pane's place with two panes, and the whole space with one. From 1200px it's always shown. */
  showExtra?: boolean
  /** Extra pane width when it sits beside the others. Defaults to M3's 360px (412px from the large width class). */
  extraWidth?: string
  /** Supporting pane width in the two-pane layout. Defaults to M3's 360px (412px from the large width class). */
  supportingWidth?: string
  /** With exactly two panes shown, a drag handle between them resizes the one at the end (the supporting pane, or the extra pane in its place), settling to the closest of `anchors`. No handle with three. */
  resizable?: boolean
  /** Supporting pane widths the resize settles to: px numbers or `'NN%'` of the space. 0 hides the supporting pane, `'100%'` the main one. Or Compose's anchor kinds, handle positions from the start edge (where the main pane ends): `{ proportion: 0.7 }` of the width, `{ fromStart: 600 }` / `{ fromEnd: 360 }` px (`PaneExpansionAnchor.Proportion`, `Offset.fromStart` / `fromEnd`). Defaults to `[0, 360, 412, '50%', '100%']`. */
  anchors?: PaneAnchor[]
  /** Remembers the resized width in localStorage under this key. Without it, a resize lasts until the page reloads. */
  resizeKey?: string
  /** One pane, extra pane open: `'hide'` shows it instead of the others; `'levitate'` floats it over them (M3's `AdaptStrategy.Levitate`). */
  extraAdapt?: 'hide' | 'levitate'
  /** Where a levitated pane sits in the layout. `start`/`end` follow the text direction. */
  levitateAlign?: LevitateAlign
  /** A scrim behind a levitated pane: blocks the panes under it (focus stays in the levitated one) and dismisses it on click. */
  levitateScrim?: boolean
  /** Levitated pane width, capped to the layout. Defaults to M3's 360px. */
  levitateWidth?: string
  /** Levitated pane height, capped to the layout. Defaults to M3's 420px. */
  levitateHeight?: string
  /** With `singlePane="levitate"`: when the supporting pane floats. Only with one pane (`'single-pane'`, Compose's `.onlyIfSinglePane()`), or with two panes too (`'always'`, a bare `AdaptStrategy.Levitate`: hidden until opened; the main pane, and the extra pane in the partition it leaves, fill the layout). */
  supportingLevitateWhen?: 'single-pane' | 'always'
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
  /** Accessible name of the levitated pane. Defaults to Compose's pane titles: 'Secondary pane' (supporting), 'Tertiary pane' (extra). */
  levitateLabel?: string
}>(), { singlePane: 'below', open: false, showExtra: false, resizable: false, extraAdapt: 'hide', levitateAlign: 'center', levitateScrim: true, supportingLevitateWhen: 'single-pane', extraLevitateWhen: 'single-pane', levitateHandle: true })

const emit = defineEmits<{ 'update:open': [boolean]; 'update:showExtra': [boolean]; resize: [PaneAnchor] }>()

defineSlots<{
  main?: (props: { twoPane: boolean }) => unknown
  supporting?: (props: { twoPane: boolean; levitated: boolean }) => unknown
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
const width = computed(() => props.supportingWidth ?? preferred.value)
const closeExtra = () => emit('update:showExtra', false)

// Each pane's Levitate strategy applies to one-pane layouts only (`.onlyIfSinglePane()`), or to any with its
// levitate-when 'always' (a bare AdaptStrategy.Levitate: hidden until it's the current destination, then floats)
const supCan = computed(() => !twoPane.value || props.supportingLevitateWhen === 'always')
const extraCan = computed(() => !twoPane.value || props.extraLevitateWhen === 'always')
// Levitated panes: the supporting pane while open, the extra pane while shown
const inLayer = computed(() => supCan.value && props.singlePane === 'levitate')
const extraInLayer = computed(() => extraCan.value && props.extraAdapt === 'levitate')

// The extra pane is shown while it's the current destination. Where it doesn't fit beside both
// others the supporting pane gives way (SupportingPaneScaffold's Hide adapt strategy); with one
// pane it takes the whole space.
const extraOpen = computed(() => props.showExtra && !!slots.extra)
// calculateThreePaneScaffoldValue expands panes by priority while partitions remain: with three partitions the
// extra pane is always expanded beside main and supporting; with two, while it's the current destination (the
// supporting pane gives way), or in the partition a supporting pane that can only levitate leaves. The main pane
// takes the room left.
const extraInRow = computed(() =>
  !!slots.extra && partitions.value > 1 && !extraInLayer.value &&
    (props.showExtra || inLayer.value || partitions.value === 3),
)
const supportingOut = computed(() => extraInRow.value && partitions.value === 2)
const extraW = computed(() => props.extraWidth ?? preferred.value)
// Pane expansion applies when exactly two panes are expanded (ThreePaneScaffold: `expandedPanes.size == 2`), the
// handle between them: main and supporting, or main and extra (the supporting pane gave way or levitates). The
// pane at the end is resized. Three panes: no handle.
const supportingInRow = computed(() => twoPane.value && !inLayer.value && !supportingOut.value)
const endPane = computed<'supporting' | 'extra' | null>(() => {
  if (!twoPane.value) return null
  if (supportingInRow.value && extraInRow.value) return null
  return supportingInRow.value ? 'supporting' : extraInRow.value ? 'extra' : null
})
const resizing = computed(() => props.resizable && !!endPane.value)
const supportingEl = ref<HTMLElement>()
const extraRowEl = ref<HTMLElement>()
const handleEl = ref<HTMLElement>()
const t = useLocale()
const resize = usePaneResize({
  pane: computed(() => (endPane.value === 'extra' ? extraRowEl.value : supportingEl.value)),
  handle: handleEl,
  enabled: () => resizing.value,
  side: 'end',
  width: rootWidth,
  anchors: () => props.anchors,
  initial: () => (endPane.value === 'extra' ? extraW.value : width.value),
  storageKey: () => props.resizeKey,
  onChange: (a) => emit('resize', a),
})
const supportingCollapsed = computed(() => resizing.value && endPane.value === 'supporting' && resize.collapsed.value === 'pane')
const extraCollapsed = computed(() => resizing.value && endPane.value === 'extra' && resize.collapsed.value === 'pane')
const mainCollapsed = computed(() => resizing.value && resize.collapsed.value === 'other')
// The handle's touch target: 48dp centered on it, shifted inward when it sits at an edge of the layout
// (ThreePaneScaffold's measureAndPlaceDragHandleIfNeeded keeps the whole 48dp inside)
const handleHit = computed(() =>
  resize.collapsed.value === 'other' ? 'start-0 -end-6' : resize.collapsed.value === 'pane' ? '-start-6 end-0' : '-start-3 -end-3',
)
const inSheet = computed(() => !twoPane.value && props.singlePane === 'sheet')

// Levitated panes float in a layer: pinned to the visible part of the scrolling column (sticky) with one pane,
// over the whole layout with two.
const supFloatEl = ref<HTMLElement>()
const extraFloatEl = ref<HTMLElement>()
const supScrimEl = ref<HTMLElement>()
const extraScrimEl = ref<HTMLElement>()
const dismissSupporting = () => emit('update:open', false)
const supFloats = computed(() => inLayer.value && props.open)
const extraFloats = computed(() => extraInLayer.value && extraOpen.value)
const supLev = useLevitatedPane({
  active: () => supFloats.value,
  snap: () => !supCan.value,
  pane: supFloatEl,
  scrim: supScrimEl,
  modal: () => props.levitateScrim,
  dismiss: dismissSupporting,
})
const extraLev = useLevitatedPane({
  active: () => extraFloats.value,
  snap: () => !extraCan.value,
  pane: extraFloatEl,
  scrim: extraScrimEl,
  modal: () => props.levitateScrim,
  dismiss: closeExtra,
})
const supShown = computed(() => supLev.shown.value && supCan.value)
const extraShown = computed(() => extraLev.shown.value && extraCan.value)
// A modal levitated pane: the column under it doesn't scroll, and the other panes take no focus and leave the
// accessibility tree (ThreePaneScaffoldValue.isInteractable)
const scrollLocked = computed(() => props.levitateScrim && (supFloats.value || extraFloats.value))
// In the one-pane column the extra pane replaces the others, unless it levitates
const extraReplaces = computed(() => extraOpen.value && !extraInLayer.value)
// Pane titles (AnimatedPane's paneTitle) go on every interactable pane: shown, and not under a levitated pane's scrim
const mainInert = computed(() => mainCollapsed.value || scrollLocked.value || (!twoPane.value && extraReplaces.value))
const supInert = computed(() =>
  supportingCollapsed.value || supportingOut.value || scrollLocked.value || (!twoPane.value && extraReplaces.value),
)
const extraRowInert = computed(() => scrollLocked.value || extraCollapsed.value || !(twoPane.value ? extraInRow.value : extraOpen.value))

// Drag to resize (DragToResizeState), one state per levitated pane like one per AdaptStrategy.Levitate
const resizeOptions = (pane: typeof supFloatEl, active: () => boolean) => ({
  edge: () => props.levitateResize,
  active,
  pane,
  scaffold: () => ({ width: rootWidth.value, height: rootHeight.value }),
  preferred: () => ({ width: props.levitateWidth ?? LEVITATE_WIDTH, height: props.levitateHeight ?? LEVITATE_HEIGHT }),
  min: () => props.levitateMinSize,
  max: () => props.levitateMaxSize,
})
const supResize = useDragToResize(resizeOptions(supFloatEl, () => supShown.value))
const extraResize = useDragToResize(resizeOptions(extraFloatEl, () => extraShown.value))
const resizeHandle = computed(() => !!props.levitateResize && props.levitateHandle)
// No handle: the whole pane drags (levitatedProperties)
const paneDrag = (r: typeof supResize) => (props.levitateResize && !props.levitateHandle ? r.paneHandlers : {})

const levitateClass = computed(() => [levitateAlignClasses(props.levitateAlign), 'overflow-auto rounded-lg bg-surface-container-highest shadow-elevation-5'])
const levitateStyle = (layer: number) =>
  levitatedPaneStyle({ width: props.levitateWidth, height: props.levitateHeight, resize: props.levitateResize, handle: props.levitateHandle, layer })
// Once the pane fits beside the main one, an open sheet (or a pane that levitates with one pane only) would pop
// back up on the next narrowing.
watch(twoPane, (two) => {
  if (two && props.open && !inLayer.value) emit('update:open', false)
})
</script>

<template>
  <div ref="root" class="flex" :class="[twoPane || scrollLocked ? 'overflow-hidden' : 'overflow-y-auto', !twoPane && 'flex-col', !resizing && 'gap-6', twoPane && (supShown || extraShown) && 'relative']">
    <!--
      Two panes: each scrolls on its own (give the component a height). One pane, 'below': the
      whole thing scrolls as a single column.
    -->
    <div
      class="min-w-0"
      :class="twoPane ? ['min-h-0 flex-1 overflow-auto', mainCollapsed && 'invisible'] : ['shrink-0', extraReplaces && 'hidden']"
      :role="mainInert ? undefined : 'region'"
      :aria-label="mainInert ? undefined : t.panePrimary"
      :inert="mainCollapsed || scrollLocked || undefined"
      :aria-hidden="mainCollapsed || scrollLocked || undefined"
    >
      <slot name="main" :two-pane="twoPane" />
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
      :inert="scrollLocked || undefined"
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
      v-if="!inSheet && !inLayer"
      ref="supportingEl"
      :class="twoPane ? ['min-h-0 shrink-0 overflow-auto', supportingCollapsed && 'invisible', supportingOut && 'hidden'] : ['shrink-0', extraReplaces && 'hidden']"
      :style="twoPane && !resizing ? { width } : undefined"
      :role="supInert ? undefined : 'region'"
      :aria-label="supInert ? undefined : t.paneSecondary"
      :inert="supportingCollapsed || supportingOut || scrollLocked || undefined"
      :aria-hidden="supportingCollapsed || supportingOut || scrollLocked || undefined"
    >
      <slot name="supporting" :two-pane="twoPane" :levitated="false" />
    </div>
    <MBottomSheet
      v-else-if="inSheet"
      :model-value="open"
      :title="sheetTitle"
      @update:model-value="emit('update:open', $event)"
    >
      <slot name="supporting" :two-pane="false" :levitated="false" />
    </MBottomSheet>
    <template v-if="$slots.extra">
      <div
        v-if="!extraInLayer"
        ref="extraRowEl"
        v-show="twoPane ? extraInRow : extraOpen"
        :class="twoPane ? ['min-h-0 shrink-0 overflow-auto', extraCollapsed && 'invisible'] : 'shrink-0'"
        :style="extraInRow && !(resizing && endPane === 'extra') ? { width: extraW } : undefined"
        :role="extraRowInert ? undefined : 'region'"
        :aria-label="extraRowInert ? undefined : t.paneTertiary"
        :inert="extraCollapsed || scrollLocked || undefined"
        :aria-hidden="extraCollapsed || scrollLocked || undefined"
      >
        <slot name="extra" :two-pane="twoPane" :close="closeExtra" :levitated="false" />
      </div>
    </template>
    <!--
      Levitated panes: a zero-height layer stuck to the top of the scrolling column (shown first, its gap taken
      back), as tall as the component, so they float over what's visible whatever the scroll. With two panes
      (levitate-when 'always') the layer covers the layout.
    -->
    <div v-if="supShown || extraShown" :class="twoPane ? 'absolute inset-0' : 'sticky top-0 order-first -mb-6 h-0 shrink-0'">
      <div class="absolute inset-x-0 top-0" :style="{ height: `${rootHeight}px` }">
        <template v-if="supShown">
          <div
            v-if="levitateScrim"
            ref="supScrimEl"
            class="absolute inset-0 bg-scrim/32"
            :class="!(inLayer && open) && 'pointer-events-none'"
            :style="{ zIndex: supLev.layer.value }"
            aria-hidden="true"
            @click="dismissSupporting"
          />
          <div
            ref="supFloatEl"
            :class="levitateClass"
            :style="levitateStyle(supLev.layer.value)"
            :role="supFloats ? 'region' : undefined"
            :aria-label="supFloats ? levitateLabel ?? t.paneSecondary : undefined"
            :inert="!supFloats || undefined"
            v-on="paneDrag(supResize)"
          >
            <MLevitateHandle v-if="resizeHandle" :state="supResize.state.value" :next="supResize.nextState()" :handlers="supResize.handleHandlers">
              <template v-if="$slots['levitate-handle']" #default>
                <slot name="levitate-handle" :state="supResize.state.value" />
              </template>
            </MLevitateHandle>
            <slot name="supporting" :two-pane="twoPane" :levitated="true" />
          </div>
        </template>
        <template v-if="extraShown && $slots.extra">
          <div
            v-if="levitateScrim"
            ref="extraScrimEl"
            class="absolute inset-0 bg-scrim/32"
            :class="!extraOpen && 'pointer-events-none'"
            :style="{ zIndex: extraLev.layer.value }"
            aria-hidden="true"
            @click="closeExtra"
          />
          <div
            ref="extraFloatEl"
            :class="levitateClass"
            :style="levitateStyle(extraLev.layer.value)"
            :role="extraFloats ? 'region' : undefined"
            :aria-label="extraFloats ? levitateLabel ?? t.paneTertiary : undefined"
            :inert="!extraFloats || undefined"
            v-on="paneDrag(extraResize)"
          >
            <MLevitateHandle v-if="resizeHandle" :state="extraResize.state.value" :next="extraResize.nextState()" :handlers="extraResize.handleHandlers">
              <template v-if="$slots['levitate-handle']" #default>
                <slot name="levitate-handle" :state="extraResize.state.value" />
              </template>
            </MLevitateHandle>
            <slot name="extra" :two-pane="twoPane" :close="closeExtra" :levitated="true" />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

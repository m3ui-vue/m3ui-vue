<script setup lang="ts">
/**
 * Material 3's list-detail layout: a list of items and the details of the selected one. When there's room
 * (840px and up, the expanded width class) both panes sit side by side; on smaller screens only one shows, the
 * detail sliding in over the list when you open an item and back out on `back()`. It measures its own width, so
 * it adapts inside a column or a dialog too. Both panes stay mounted, so the list keeps its scroll position. It
 * has no default size: give it a height so each pane scrolls on its own. With `resizable`, a drag handle between
 * the panes resizes the list, settling to the closest anchor (M3's pane expansion). With `detail-adapt="levitate"` (or
 * `extra-adapt`), a one-pane layout floats that pane over the others instead of replacing them (M3's levitate
 * adapt strategy), over a scrim that dismisses it like Escape does.
 *
 * @slot list The list pane. Scrolls on its own and keeps its scroll position while the detail is open
 * @slot detail The detail pane. back() returns to the list; show a back button only when !twoPane. `levitated` is true while it floats over the list
 * @slot extra An optional third pane with supplementary content (a task list, a mini calendar…), shown while `showExtra` is true: beside the other two from 1200px, beside the detail from 840px, alone below that (or floating over the others with `extra-adapt="levitate"`). close() hides it
 * @event update:showDetail Emitted with false when the detail slot calls back(), or a levitated detail is dismissed (scrim, Escape)
 * @event update:showExtra Emitted with false when the extra slot calls close(), or a levitated extra pane is dismissed (scrim, Escape)
 * @event resize Emitted with the anchor a pane resize settled to
 */
import { computed, ref, useSlots } from 'vue'
import MDragHandle from './MDragHandle.vue'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { usePaneResize, type PaneAnchor } from '../composables/_usePaneResize'
import { LEVITATE_HEIGHT, LEVITATE_WIDTH, levitateAlignClasses, useLevitatedPane, type LevitateAlign } from '../composables/_useLevitatedPane'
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
  /** Whether the extra pane (`#extra`) is open. It takes the list's place with two panes, and the whole space with one. */
  showExtra?: boolean
  /** Extra pane width when it sits beside the others. Defaults to M3's 360px (412px from the large width class). */
  extraWidth?: string
  /** List pane width in the two-pane layout. Defaults to M3's 360px (412px from the large width class). */
  listWidth?: string
  /** Two panes: a drag handle between them resizes the list, settling to the closest of `anchors`. */
  resizable?: boolean
  /** List widths the resize settles to: px numbers or `'NN%'` of the space. 0 hides the list, `'100%'` the detail. Defaults to `[0, 360, 412, '50%', '100%']`. */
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
}>(), { showDetail: false, showExtra: false, resizable: false, detailAdapt: 'hide', extraAdapt: 'hide', levitateAlign: 'center', levitateScrim: true })

const emit = defineEmits<{ 'update:showDetail': [boolean]; 'update:showExtra': [boolean]; resize: [PaneAnchor] }>()

defineSlots<{
  list?: (props: { twoPane: boolean }) => unknown
  /** `back()` returns to the list (sets `showDetail` to false). */
  detail?: (props: { twoPane: boolean; back: () => void; levitated: boolean }) => unknown
  /** `close()` hides the extra pane (sets `showExtra` to false). */
  extra?: (props: { twoPane: boolean; close: () => void; levitated: boolean }) => unknown
}>()
const slots = useSlots()

const root = ref<HTMLElement>()
const { widthClass, width: rootWidth } = useWindowSizeClass(root)
const twoPane = computed(() => widthClass.value !== 'compact' && widthClass.value !== 'medium')
// PaneScaffoldDirective's maxHorizontalPartitions: 1 below expanded, 2 at expanded, 3 from large
const partitions = computed(() => (!twoPane.value ? 1 : widthClass.value === 'expanded' ? 2 : 3))
const preferred = computed(() => (partitions.value === 3 ? '412px' : '360px'))
const width = computed(() => props.listWidth ?? preferred.value)
const back = () => emit('update:showDetail', false)
const closeExtra = () => emit('update:showExtra', false)

// The extra pane is shown while it's the current destination. Where it doesn't fit beside both
// others, the list gives way first (ListDetailPaneScaffold's Hide adapt strategy); with one pane,
// it takes the whole space.
const extraOpen = computed(() => props.showExtra && !!slots.extra)
const extraInRow = computed(() => extraOpen.value && partitions.value > 1)
const listOut = computed(() => extraOpen.value && partitions.value === 2)
const extraW = computed(() => props.extraWidth ?? preferred.value)
const rowWidth = computed(() => {
  if (!extraInRow.value) return rootWidth.value
  const w = /^[\d.]+px$/.test(extraW.value) ? parseFloat(extraW.value) : 360
  return Math.max(0, rootWidth.value - w - 24)
})

const resizing = computed(() => props.resizable && twoPane.value && !listOut.value)
const listEl = ref<HTMLElement>()
const handleEl = ref<HTMLElement>()
const t = useLocale()
const resize = usePaneResize({
  pane: listEl,
  handle: handleEl,
  enabled: () => resizing.value,
  side: 'start',
  width: rowWidth,
  anchors: () => props.anchors,
  initial: () => width.value,
  storageKey: () => props.resizeKey,
  onChange: (a) => emit('resize', a),
})
const listCollapsed = computed(() => resizing.value && resize.collapsed.value === 'pane')
const detailCollapsed = computed(() => resizing.value && resize.collapsed.value === 'other')
// The handle's touch target: 48dp centered on it, shifted inward when it sits at an edge of the layout
// (ThreePaneScaffold's measureAndPlaceDragHandleIfNeeded keeps the whole 48dp inside)
const handleHit = computed(() =>
  resize.collapsed.value === 'pane' ? 'start-0 -end-6' : resize.collapsed.value === 'other' ? '-start-6 end-0' : '-start-3 -end-3',
)

// One pane: which pane fills the layout (calculateThreePaneScaffoldValue): the current destination,
// unless its strategy is to levitate, then the one before it. A levitated pane floats on top.
const extraBase = computed(() => extraOpen.value && props.extraAdapt !== 'levitate')
const detailBase = computed(() => !extraBase.value && props.showDetail && props.detailAdapt !== 'levitate')
const extraFloats = computed(() => !twoPane.value && extraOpen.value && props.extraAdapt === 'levitate')
// A pane that can only levitate stays hidden when it isn't the current destination
const detailFloats = computed(() => !twoPane.value && !extraOpen.value && props.showDetail && props.detailAdapt === 'levitate')

const detailEl = ref<HTMLElement>()
const extraEl = ref<HTMLElement>()
const detailScrimEl = ref<HTMLElement>()
const extraScrimEl = ref<HTMLElement>()
const detailLev = useLevitatedPane({
  active: () => detailFloats.value,
  snap: () => twoPane.value,
  pane: detailEl,
  scrim: detailScrimEl,
  modal: () => props.levitateScrim,
  dismiss: back,
})
const extraLev = useLevitatedPane({
  active: () => extraFloats.value,
  snap: () => twoPane.value,
  pane: extraEl,
  scrim: extraScrimEl,
  modal: () => props.levitateScrim,
  dismiss: closeExtra,
})
const detailLevitated = computed(() => detailLev.shown.value && !twoPane.value)
const extraLevitated = computed(() => extraLev.shown.value && !twoPane.value)
const levitateClass = computed(() => [levitateAlignClasses(props.levitateAlign), 'rounded-lg bg-surface-container-highest shadow-elevation-5'])
const levitateStyle = (layer: number) => ({
  width: props.levitateWidth ?? LEVITATE_WIDTH,
  height: props.levitateHeight ?? LEVITATE_HEIGHT,
  maxWidth: '100%',
  maxHeight: '100%',
  zIndex: layer,
})

// One pane: all stay mounted (the list keeps its scroll position and the detail its state),
// the hidden ones are moved aside, made invisible and `inert`.
const listHidden = computed(() => (!twoPane.value && (extraBase.value || detailBase.value)) || listOut.value || listCollapsed.value)
const detailHidden = computed(() => (!twoPane.value && !detailBase.value && !detailFloats.value) || detailCollapsed.value)
const extraHidden = computed(() => (twoPane.value ? !extraOpen.value : !extraBase.value && !extraFloats.value))
</script>

<template>
  <div ref="root" class="relative flex overflow-hidden" :class="twoPane && !resizing ? 'gap-6' : ''">
    <!-- No default size: give it a height so each pane scrolls on its own. -->
    <div
      ref="listEl"
      class="min-h-0 overflow-auto"
      :class="twoPane ? ['shrink-0', listCollapsed && 'invisible', listOut && 'invisible absolute inset-y-0 start-0'] : ['m3-ld-pane absolute inset-0', listHidden && 'm3-ld-list-hidden']"
      :style="twoPane && !resizing ? { width } : undefined"
      :inert="listHidden || undefined"
      :aria-hidden="listHidden || undefined"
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
      aria-valuemin="0"
      aria-valuemax="100"
      class="group relative z-1 flex w-6 shrink-0 cursor-col-resize items-center justify-center outline-none"
      style="touch-action: none"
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
      :class="detailLevitated ? levitateClass : ['flex-1', twoPane ? detailCollapsed && 'invisible' : ['m3-ld-pane absolute inset-0', detailHidden && 'm3-ld-detail-hidden', detailLev.instant.value && 'm3-ld-instant']]"
      :style="detailLevitated ? levitateStyle(detailLev.layer.value) : undefined"
      :inert="detailHidden || undefined"
      :aria-hidden="detailHidden || undefined"
    >
      <slot name="detail" :two-pane="twoPane" :back="back" :levitated="detailFloats" />
    </div>
    <template v-if="$slots.extra">
      <!-- With resizing the root has no gap: the handle is the first spacer, this the second -->
      <div v-if="extraInRow && resizing" class="w-6 shrink-0" aria-hidden="true" />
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
        :class="extraLevitated ? levitateClass : twoPane ? ['shrink-0', !extraOpen && 'hidden'] : ['m3-ld-pane absolute inset-0', extraHidden && 'm3-ld-detail-hidden', extraLev.instant.value && 'm3-ld-instant']"
        :style="extraInRow ? { width: extraW } : extraLevitated ? levitateStyle(extraLev.layer.value) : undefined"
        :inert="extraHidden || undefined"
        :aria-hidden="extraHidden || undefined"
      >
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

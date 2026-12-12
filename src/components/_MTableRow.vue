<script setup lang="ts">
// A row of the table family (see _tableStyle.ts). Standard: a plain <tr> (or <div>) the table styles itself.
// Expressive: a segmented tile whose corners spring by interaction like the expressive ListItem (shapeForInteraction:
// pressed > selected > focused > hovered), with the large corners at the outer ends of its run, written as two CSS
// variables the cells read (a table row can't round itself: its first and last cells do).
import { computed, ref, watch } from 'vue'
import { useSpring } from '../composables/_useSpring'
import { isExpressiveTable, ROW_HOVERED, ROW_LARGE, ROW_REST, type TableVariant } from '../composables/_tableStyle'

const props = withDefaults(defineProps<{
  variant?: TableVariant
  /** 'tr' in the tables, 'div' in MVirtualTable */
  as?: 'tr' | 'div'
  /** First / last tile of its run (large outer corners) */
  first?: boolean
  last?: boolean
  /** A tile hangs below this one (an open detail): keep the bottom corners small */
  joinedBelow?: boolean
  /** This tile hangs below the row above (the detail itself): keep the top corners small */
  joinedAbove?: boolean
  /** Closed detail: no gap above it, so it takes no room */
  collapsed?: boolean
  selected?: boolean
  /** Corners react to hover / press / focus (a row you can click) */
  interactive?: boolean
  /** Hover state layer */
  hoverLayer?: boolean
  /** Striped: the alternate tile color */
  alt?: boolean
  /** What a row opens below itself (expanded content, a compact layout's other fields): a tone of its own */
  detail?: boolean
}>(), { variant: 'standard', as: 'tr', hoverLayer: true })

const expressive = computed(() => isExpressiveTable(props.variant))
const el = ref<HTMLElement | null>(null)
const hovered = ref(false)
const pressed = ref(false)
const focused = ref(false)

const radii = computed<number[]>(() => {
  if (!expressive.value) return []
  const top0 = props.joinedAbove ? ROW_REST : props.first ? ROW_LARGE : ROW_REST
  const bottom0 = props.joinedBelow ? ROW_REST : props.last ? ROW_LARGE : ROW_REST
  const i = props.interactive
  const r = i && pressed.value ? ROW_LARGE
    : props.selected ? ROW_LARGE
      : i && focused.value ? ROW_LARGE
        : i && hovered.value ? ROW_HOVERED
          : null
  if (r === null) return [top0, bottom0]
  return [props.joinedAbove ? ROW_REST : r, props.joinedBelow ? ROW_REST : r]
})

const { snap } = useSpring(() => radii.value, (v) => {
  const e = el.value
  if (!e) return
  if (!v.length) {
    e.style.removeProperty('--m3-row-rt')
    e.style.removeProperty('--m3-row-rb')
    return
  }
  e.style.setProperty('--m3-row-rt', `${v[0]}px`)
  e.style.setProperty('--m3-row-rb', `${v[1]}px`)
})
// A change of place in the table (sorting, paging, a detail opening) isn't an interaction: jump there
watch(() => [props.first, props.last, props.joinedAbove, props.joinedBelow, props.variant], () => snap())

const CONTROL = 'input, textarea, select, button, a, label, [contenteditable]'
function onEnter(e: PointerEvent) { if (e.pointerType !== 'touch') hovered.value = true }
function onLeave() { hovered.value = false; pressed.value = false }
function onDown(e: PointerEvent) {
  const t = e.target as Element | null
  if (t?.closest(CONTROL) && el.value?.contains(t.closest(CONTROL))) return
  pressed.value = true
}
function onUp() { pressed.value = false }
function onFocusIn(e: FocusEvent) { focused.value = !!(e.target as Element | null)?.matches?.(':focus-visible') }
function onFocusOut() { focused.value = false }

const classes = computed(() => expressive.value && [
  props.as === 'div' ? 'm3-table-xrow-box' : 'm3-table-xrow',
  props.selected && 'm3-table-xrow-selected',
  props.alt && 'm3-table-xrow-alt',
  props.detail && 'm3-table-xrow-detail',
  props.collapsed && 'm3-table-xrow-collapsed',
  props.hoverLayer && 'm3-table-xrow-hover',
  pressed.value && props.interactive && 'm3-table-xrow-pressed',
])
</script>

<template>
  <component
    :is="as"
    ref="el"
    :class="classes"
    @pointerenter="expressive && onEnter($event)"
    @pointerleave="expressive && onLeave()"
    @pointerdown="expressive && onDown($event)"
    @pointerup="expressive && onUp()"
    @pointercancel="expressive && onUp()"
    @focusin="expressive && onFocusIn($event)"
    @focusout="expressive && onFocusOut()"
  >
    <slot />
  </component>
</template>

<style>
/* Expressive table rows (see _tableStyle.ts). The 2dp gap between tiles is a transparent top border with the
   background clipped to the padding box, so a closed detail row (no border) takes no room at all; the top corners
   get 2px more vertical radius to make up for that border. */
.m3-table-x {
  --m3-table-row: var(--color-surface-container);
  --m3-table-row-alt: var(--color-surface-container-high);
  --m3-table-detail: var(--color-surface-container-highest);
}
.m3-table-x-contained {
  --m3-table-row: var(--color-surface);
  --m3-table-row-alt: var(--color-surface-container-low);
  --m3-table-detail: var(--color-surface-container-high);
}

.m3-table-xrow, .m3-table-xrow-box { color: var(--color-on-surface); --m3-row-bg: var(--m3-table-row); }
.m3-table-xrow-alt { --m3-row-bg: var(--m3-table-row-alt); }
.m3-table-xrow-detail { --m3-row-bg: var(--m3-table-detail); }
.m3-table-xrow-selected { color: var(--color-on-secondary-container); --m3-row-bg: var(--color-secondary-container); }

.m3-table-xrow > td, .m3-table-xrow-box {
  background-color: var(--m3-row-bg);
  border-top: 2px solid transparent;
  background-clip: padding-box;
  transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-table-xrow-collapsed > td { border-top-width: 0; }

.m3-table-xrow > td:first-child {
  border-start-start-radius: var(--m3-row-rt, 4px) calc(var(--m3-row-rt, 4px) + 2px);
  border-end-start-radius: var(--m3-row-rb, 4px);
}
.m3-table-xrow > td:last-child {
  border-start-end-radius: var(--m3-row-rt, 4px) calc(var(--m3-row-rt, 4px) + 2px);
  border-end-end-radius: var(--m3-row-rb, 4px);
}
.m3-table-xrow-box {
  border-radius: var(--m3-row-rt, 4px) var(--m3-row-rt, 4px) var(--m3-row-rb, 4px) var(--m3-row-rb, 4px) /
    calc(var(--m3-row-rt, 4px) + 2px) calc(var(--m3-row-rt, 4px) + 2px) var(--m3-row-rb, 4px) var(--m3-row-rb, 4px);
}

/* State layer in the content color (OnSurface, OnSecondaryContainer when selected): 8% hovered, 10% pressed */
.m3-table-xrow-hover:hover > td, .m3-table-xrow-box.m3-table-xrow-hover:hover {
  background-image: linear-gradient(color-mix(in srgb, currentColor 8%, transparent), color-mix(in srgb, currentColor 8%, transparent));
}
.m3-table-xrow-pressed > td, .m3-table-xrow-box.m3-table-xrow-pressed {
  background-image: linear-gradient(color-mix(in srgb, currentColor 10%, transparent), color-mix(in srgb, currentColor 10%, transparent)) !important;
}
@media (hover: none) {
  .m3-table-xrow-hover:hover > td, .m3-table-xrow-box.m3-table-xrow-hover:hover { background-image: none; }
}
</style>

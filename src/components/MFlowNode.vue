<script lang="ts">
export type FlowNodeStatus = 'success' | 'warning' | 'error' | 'info' | 'neutral'
</script>

<script setup lang="ts">
import MIcon from './MIcon.vue'
/**
 * MFlow's default node, also for `#node-<type>` slots of your own: an M3 card with an icon, a label and a
 * subtitle, and a handle on each side edges run through (target where they arrive, source where they leave; the
 * sides follow MFlow's `direction` or the node's `sourcePosition`/`targetPosition`). Selected it gets a primary
 * outline; lifted while dragged (elevation level 4, like MKanban's cards). With MFlow's `levels` it shows less as the
 * view zooms out (its icon and status, big; then its name too) at the same size, so edges don't move. Not an M3 spec
 * component.
 *
 * @slot default Below the header, inside the card
 * @slot icon Instead of the `icon`
 * @slot trailing At the end of the header (a status, a menu button). Controls in it don't start a drag
 */
import { computed, inject, ref } from 'vue'
import { FLOW_KEY, FLOW_NODE_KEY, type FlowPosition } from '../composables/useFlow'
import { globalDefault } from '../composables/_useDefaults'
import { schemeSpring, useSpring } from '../composables/_useSpring'
import MFlowHandle from './MFlowHandle.vue'
import MShapeIcon from './MShapeIcon.vue'

const props = withDefaults(defineProps<{
  label?: string
  subtitle?: string
  /** Material Symbol */
  icon?: string
  variant?: 'outlined' | 'filled' | 'elevated'
  /** The icon container's color role */
  color?: 'primary' | 'secondary' | 'tertiary' | 'error' | 'neutral'
  /** Which handles it draws */
  handles?: 'both' | 'source' | 'target' | 'none'
  sourcePosition?: FlowPosition
  targetPosition?: FlowPosition
  /** A status dot on the icon */
  status?: FlowNodeStatus
  /** The status in words, for screen readers and as the dot's tooltip */
  statusLabel?: string
  /**
   * M3 Expressive's look: the icon on a shape that morphs under the pointer and when selected, rounder corners that
   * grow with the selection, on a tonal container, and expressive handles. The same size. `createM3UI({ expressive: true })` turns it on
   */
  expressive?: boolean
}>(), {
  expressive: () => globalDefault('MFlowNode', 'expressive', false),
  variant: 'outlined',
  color: 'primary',
  handles: 'both',
})

const flow = inject(FLOW_KEY, null)
const state = inject(FLOW_NODE_KEY, null)
const selected = computed(() => state?.selected.value ?? false)
const dragging = computed(() => state?.dragging.value ?? false)
const sides = computed(() => {
  const n = state?.node.value
  const d = n && flow ? flow.sidePositions(n) : { source: 'right' as FlowPosition, target: 'left' as FlowPosition }
  return { source: props.sourcePosition ?? d.source, target: props.targetPosition ?? d.target }
})

const VARIANT = {
  outlined: 'bg-surface border-outline-variant',
  filled: 'bg-surface-container-highest border-transparent',
  elevated: 'bg-surface-container-low border-transparent shadow-elevation-1',
}
const ICON = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  error: 'bg-error-container text-on-error-container',
  neutral: 'bg-surface-container-highest text-on-surface-variant',
}
const STATUS = {
  success: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-error',
  info: 'bg-info',
  neutral: 'bg-outline',
}

const level = computed(() => (state && flow ? flow.level.value : 'near'))
const over = ref(false)
// Corners: M3's medium (12px), or in the expressive look large (16px) growing to extra-large (28px) when selected
const root = ref<HTMLElement>()
useSpring(
  () => [!props.expressive ? 12 : selected.value ? 28 : 16],
  ([v]) => { if (root.value) root.value.style.borderRadius = props.expressive || v !== 12 ? `${v}px` : '' },
  schemeSpring('fastSpatial', () => 'expressive'),
)
</script>

<template>
  <div
    ref="root"
    class="m3-flow-card rounded-md border text-on-surface transition-[box-shadow,border-color,background-color,color] duration-200"
    :class="[
      VARIANT[variant],
      selected && 'border-primary! ring-1 ring-primary',
      expressive && selected && 'bg-secondary-container! text-on-secondary-container!',
      dragging ? 'shadow-elevation-4!' : variant === 'elevated' ? 'hover:shadow-elevation-2' : 'hover:shadow-elevation-1',
    ]"
    :data-level="level"
    @pointerenter="over = $event.pointerType !== 'touch'"
    @pointerleave="over = false"
  >
    <div class="m3-flow-card-detail flex items-center gap-3 p-3">
      <slot name="icon">
        <span v-if="icon && expressive" class="relative shrink-0">
          <MShapeIcon :icon="icon" :color="color" :size="40" :icon-size="22" :hover="false" :variant="selected && color !== 'neutral' ? 'filled' : 'tonal'" :selected="selected || over" />
          <span v-if="status" class="m3-flow-card-status" :class="STATUS[status]" :title="statusLabel" />
        </span>
        <span v-else-if="icon" class="relative flex size-10 shrink-0 items-center justify-center rounded-sm" :class="ICON[color]">
          <MIcon :name="icon" :size="24" />
          <span v-if="status" class="m3-flow-card-status" :class="STATUS[status]" :title="statusLabel" />
        </span>
      </slot>
      <div class="min-w-0 flex-1">
        <div v-if="label" class="truncate text-title-small">
          <span v-if="status && !icon" class="me-1.5 inline-block size-2 rounded-full align-middle" :class="STATUS[status]" :title="statusLabel" />{{ label }}
        </div>
        <div v-if="subtitle" class="truncate text-body-small" :class="expressive && selected ? 'text-on-secondary-container' : 'text-on-surface-variant'">{{ subtitle }}</div>
        <span v-if="status && statusLabel" class="sr-only">{{ statusLabel }}</span>
      </div>
      <div v-if="$slots.trailing" class="shrink-0" data-flow-nodrag>
        <slot name="trailing" />
      </div>
    </div>
    <div v-if="$slots.default" class="m3-flow-card-detail px-3 pb-3">
      <slot />
    </div>
    <!-- From farther away, over the detail (which keeps its place, and so the node its size) -->
    <Transition name="m3-flow-level">
      <div v-if="level !== 'near'" class="m3-flow-card-glance" aria-hidden="true">
        <span v-if="icon" class="relative flex h-full max-h-20 shrink-0 items-center">
          <MShapeIcon v-if="expressive" :icon="icon" :color="color" :size="52" :icon-size="32" :hover="false" :variant="selected && color !== 'neutral' ? 'filled' : 'tonal'" :selected="selected || over" />
          <span v-else class="flex size-13 items-center justify-center rounded-md" :class="ICON[color]"><MIcon :name="icon" :size="36" /></span>
          <span v-if="status" class="m3-flow-card-status m3-flow-card-status-big" :class="STATUS[status]" />
        </span>
        <span v-if="label && (level === 'mid' || !icon)" class="min-w-0 truncate text-title-large font-medium">{{ label }}</span>
        <span v-if="status && !icon" class="size-5 shrink-0 rounded-full" :class="STATUS[status]" />
      </div>
    </Transition>
    <MFlowHandle v-if="state && (handles === 'both' || handles === 'target')" type="target" :position="sides.target" :expressive="expressive" />
    <MFlowHandle v-if="state && (handles === 'both' || handles === 'source')" type="source" :position="sides.source" :expressive="expressive" />
  </div>
</template>

<style>
/* Defaults in the base layer, so a width or position class of yours on the node wins */
@layer base {
  .m3-flow-card {
    position: relative;
    min-width: 11rem;
    max-width: 18rem;
  }
}
.m3-flow-card-status {
  position: absolute;
  inset-block-start: -2px;
  inset-inline-end: -2px;
  width: 12px;
  height: 12px;
  border-radius: 9999px;
  border: 2px solid var(--color-surface);
}
.m3-flow-card-status-big {
  inset-block-start: 0;
  inset-inline-end: -6px;
  width: 22px;
  height: 22px;
  border-width: 3px;
}
.m3-flow-card-detail {
  transition: opacity 150ms linear, visibility 150ms;
}
.m3-flow-card:not([data-level='near']) > .m3-flow-card-detail {
  opacity: 0;
  visibility: hidden;
}
.m3-flow-card-glance {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  overflow: hidden;
  padding: 4px 12px;
  pointer-events: none;
}
.m3-flow-level-enter-active, .m3-flow-level-leave-active { transition: opacity 150ms linear; }
.m3-flow-level-enter-from, .m3-flow-level-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .m3-flow-card-detail, .m3-flow-level-enter-active, .m3-flow-level-leave-active { transition: none; }
}
</style>
